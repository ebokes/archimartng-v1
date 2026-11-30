import 'server-only'

import { and, eq, sql } from 'drizzle-orm'
import { headers } from 'next/headers'
import { authDb } from '@/db/auth-client'
import { session, user } from '@/db/auth-schema'
import {
  admins,
  marketplaceAccountClosureRequests,
  marketplaceAccountEvents,
  marketplaceAccounts,
  professionalAccounts,
} from '@/db/schema'
import { auth } from './auth'
import {
  createMarketplaceClosureApprovalBoundary,
  createMarketplaceClosureRequestBoundary,
  MarketplaceAccountClosureError,
} from './marketplace-account-closure-boundary'
import { requireAdmin } from './require-admin'

function localOnly() {
  if (process.env.NODE_ENV !== 'development' || process.env.VERCEL_ENV)
    throw new MarketplaceAccountClosureError()
}

// Deliberately unmounted until migration 0006 is approved and verified.
export const requestOwnMarketplaceAccountClosure =
  createMarketplaceClosureRequestBoundary({
    async getIdentity() {
      localOnly()
      const current = await auth.api.getSession({ headers: await headers() })
      return current?.user
        ? { id: current.user.id, emailVerified: current.user.emailVerified }
        : null
    },
    withLockedAccount: (subject, operation) =>
      authDb.transaction(async (tx) => {
        const identityLock = await tx.execute(
          sql`SELECT id FROM auth."user" WHERE id = ${subject} FOR UPDATE`,
        )
        if (identityLock.length !== 1) return operation(null)
        const [candidate] = await tx
          .select({ id: marketplaceAccounts.id })
          .from(marketplaceAccounts)
          .where(eq(marketplaceAccounts.authSubject, subject))
          .limit(1)
        if (!candidate) return operation(null)
        const accountLock = await tx.execute(
          sql`SELECT id FROM marketplace_accounts WHERE id = ${candidate.id} FOR UPDATE`,
        )
        if (accountLock.length !== 1) return operation(null)
        return operation({
          async findState() {
            const [row] = await tx
              .select({
                id: marketplaceAccounts.id,
                authSubject: marketplaceAccounts.authSubject,
                role: marketplaceAccounts.role,
                status: marketplaceAccounts.status,
                emailVerified: user.emailVerified,
                professionalId: professionalAccounts.accountId,
                approvalStatus: professionalAccounts.approvalStatus,
              })
              .from(marketplaceAccounts)
              .innerJoin(user, eq(user.id, marketplaceAccounts.authSubject))
              .leftJoin(
                professionalAccounts,
                eq(professionalAccounts.accountId, marketplaceAccounts.id),
              )
              .where(eq(marketplaceAccounts.id, candidate.id))
              .limit(1)
            if (!row || row.authSubject !== subject) return null
            const [admin] = await tx
              .select({ id: admins.id })
              .from(admins)
              .where(eq(admins.authSubject, subject))
              .limit(1)
            return {
              id: row.id,
              authSubject: row.authSubject,
              role: row.role,
              status: row.status,
              emailVerified: row.emailVerified,
              hasAdministratorRecord: Boolean(admin),
              hasProfessionalAccount: row.professionalId !== null,
              approvalStatus: row.approvalStatus,
            }
          },
          async createRequest(accountId, at) {
            if (accountId !== candidate.id)
              throw new MarketplaceAccountClosureError()
            await tx.insert(marketplaceAccountClosureRequests).values({
              accountId,
              requestedAt: at,
            })
          },
        })
      }),
  })

// Deliberately unmounted; no admin route or action calls this before migration.
export const approveAdminMarketplaceAccountClosure =
  createMarketplaceClosureApprovalBoundary({
    async requireAdministrator() {
      const admin = await requireAdmin()
      localOnly()
      return { id: admin.id }
    },
    withLockedAccount: (accountId, adminId, requestId, operation) =>
      authDb.transaction(async (tx) => {
        const adminLock = await tx.execute(
          sql`SELECT id FROM admins WHERE id = ${adminId} AND is_active = true FOR UPDATE`,
        )
        if (adminLock.length !== 1) return operation(null)
        const [candidate] = await tx
          .select({
            role: marketplaceAccounts.role,
            authSubject: marketplaceAccounts.authSubject,
          })
          .from(marketplaceAccounts)
          .where(eq(marketplaceAccounts.id, accountId))
          .limit(1)
        if (!candidate) return operation(null)
        if (candidate.role === 'professional') {
          const professionalLock = await tx.execute(
            sql`SELECT account_id FROM professional_accounts WHERE account_id = ${accountId} FOR UPDATE`,
          )
          if (professionalLock.length !== 1) return operation(null)
        }
        const identityLock = await tx.execute(
          sql`SELECT id FROM auth."user" WHERE id = ${candidate.authSubject} FOR UPDATE`,
        )
        if (identityLock.length !== 1) return operation(null)
        const accountLock = await tx.execute(
          sql`SELECT id FROM marketplace_accounts WHERE id = ${accountId} FOR UPDATE`,
        )
        if (accountLock.length !== 1) return operation(null)
        const requestLock = await tx.execute(
          sql`SELECT id FROM marketplace_account_closure_requests WHERE id = ${requestId} AND account_id = ${accountId} FOR UPDATE`,
        )
        if (requestLock.length !== 1) return operation(null)
        return operation({
          async findState() {
            const [row] = await tx
              .select({
                authSubject: marketplaceAccounts.authSubject,
                role: marketplaceAccounts.role,
                status: marketplaceAccounts.status,
                emailVerified: user.emailVerified,
                professionalId: professionalAccounts.accountId,
                approvalStatus: professionalAccounts.approvalStatus,
              })
              .from(marketplaceAccounts)
              .innerJoin(user, eq(user.id, marketplaceAccounts.authSubject))
              .leftJoin(
                professionalAccounts,
                eq(professionalAccounts.accountId, marketplaceAccounts.id),
              )
              .where(eq(marketplaceAccounts.id, accountId))
              .limit(1)
            if (!row || row.authSubject !== candidate.authSubject) return null
            const [admin] = await tx
              .select({ id: admins.id })
              .from(admins)
              .where(eq(admins.authSubject, row.authSubject))
              .limit(1)
            return {
              authSubject: row.authSubject,
              role: row.role,
              status: row.status,
              emailVerified: row.emailVerified,
              hasAdministratorRecord: Boolean(admin),
              hasProfessionalAccount: row.professionalId !== null,
              approvalStatus: row.approvalStatus,
            }
          },
          async pendingRequestExists() {
            const [row] = await tx
              .select({ id: marketplaceAccountClosureRequests.id })
              .from(marketplaceAccountClosureRequests)
              .where(
                and(
                  eq(marketplaceAccountClosureRequests.id, requestId),
                  eq(marketplaceAccountClosureRequests.accountId, accountId),
                  eq(marketplaceAccountClosureRequests.status, 'pending'),
                ),
              )
              .limit(1)
            return Boolean(row)
          },
          async close(current, at) {
            const [changed] = await tx
              .update(marketplaceAccounts)
              .set({ status: 'closed', closedAt: at, updatedAt: at })
              .where(
                and(
                  eq(marketplaceAccounts.id, accountId),
                  eq(marketplaceAccounts.status, current),
                ),
              )
              .returning({ id: marketplaceAccounts.id })
            return Boolean(changed)
          },
          async approveRequest(at, actorAdminId, reason) {
            const [changed] = await tx
              .update(marketplaceAccountClosureRequests)
              .set({
                status: 'approved',
                decidedAt: at,
                decidedByAdminId: actorAdminId,
                decisionReason: reason,
              })
              .where(
                and(
                  eq(marketplaceAccountClosureRequests.id, requestId),
                  eq(marketplaceAccountClosureRequests.accountId, accountId),
                  eq(marketplaceAccountClosureRequests.status, 'pending'),
                ),
              )
              .returning({ id: marketplaceAccountClosureRequests.id })
            return Boolean(changed)
          },
          async recordEvent(at, actorAdminId, reason) {
            await tx.insert(marketplaceAccountEvents).values({
              accountId,
              action: 'account_closed',
              actorAdminId,
              reason,
              createdAt: at,
            })
          },
          async revokeSessions(subject) {
            if (subject !== candidate.authSubject)
              throw new MarketplaceAccountClosureError()
            await tx.delete(session).where(eq(session.userId, subject))
          },
        })
      }),
  })
