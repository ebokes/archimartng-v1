import 'server-only'

import { and, eq, isNotNull, isNull, sql } from 'drizzle-orm'
import { authDb } from '@/db/auth-client'
import { user } from '@/db/auth-schema'
import {
  admins,
  marketplaceAccounts,
  professionalAccounts,
  professionalProfileDisputeEvents,
  professionals,
} from '@/db/schema'
import {
  createProfessionalProfileDisputeBoundary,
  ProfessionalProfileDisputeError,
} from './professional-profile-dispute-boundary'
import { requireAdmin } from './require-admin'

// No route invokes this before migration 0006 is reviewed and applied.
export const changeAdminProfessionalProfileDispute =
  createProfessionalProfileDisputeBoundary({
    async requireAdministrator() {
      const admin = await requireAdmin()
      if (process.env.NODE_ENV !== 'development' || process.env.VERCEL_ENV)
        throw new ProfessionalProfileDisputeError()
      return { id: admin.id }
    },
    withLockedOwnership: (accountId, adminId, operation) =>
      authDb.transaction(async (tx) => {
        const adminLock = await tx.execute(
          sql`SELECT id FROM admins WHERE id = ${adminId} AND is_active = true FOR UPDATE`,
        )
        if (adminLock.length !== 1) return operation(null)
        const professionalLock = await tx.execute(
          sql`SELECT account_id FROM professional_accounts WHERE account_id = ${accountId} FOR UPDATE`,
        )
        if (professionalLock.length !== 1) return operation(null)
        const identityLock = await tx.execute(
          sql`SELECT ma.id FROM marketplace_accounts ma JOIN auth."user" u ON u.id = ma.auth_subject WHERE ma.id = ${accountId} FOR UPDATE OF ma, u`,
        )
        if (identityLock.length !== 1) return operation(null)
        const [candidate] = await tx
          .select({ profileId: professionalAccounts.profileId })
          .from(professionalAccounts)
          .where(eq(professionalAccounts.accountId, accountId))
          .limit(1)
        if (!candidate?.profileId) return operation(null)
        const profileId = candidate.profileId
        const profileLock = await tx.execute(
          sql`SELECT id FROM professionals WHERE id = ${profileId} FOR UPDATE`,
        )
        if (profileLock.length !== 1) return operation(null)
        return operation({
          async findState() {
            const [row] = await tx
              .select({
                authSubject: marketplaceAccounts.authSubject,
                role: marketplaceAccounts.role,
                status: marketplaceAccounts.status,
                approvalStatus: professionalAccounts.approvalStatus,
                profileId: professionalAccounts.profileId,
                holdOpenedAt: professionalAccounts.ownershipDisputeOpenedAt,
              })
              .from(professionalAccounts)
              .innerJoin(
                marketplaceAccounts,
                eq(marketplaceAccounts.id, professionalAccounts.accountId),
              )
              .innerJoin(user, eq(user.id, marketplaceAccounts.authSubject))
              .where(eq(professionalAccounts.accountId, accountId))
              .limit(1)
            if (!row || row.profileId !== profileId) return null
            const [overlap] = await tx
              .select({ id: admins.id })
              .from(admins)
              .where(eq(admins.authSubject, row.authSubject))
              .limit(1)
            const [owner] = await tx
              .select({ accountId: professionalAccounts.accountId })
              .from(professionalAccounts)
              .where(eq(professionalAccounts.profileId, profileId))
              .limit(1)
            return {
              role: row.role,
              status: row.status,
              approvalStatus: row.approvalStatus,
              profileId: row.profileId,
              ownerAccountId: owner?.accountId ?? null,
              hasAdministratorRecord: Boolean(overlap),
              holdOpenedAt: row.holdOpenedAt,
            }
          },
          async changeHold(action, at, actorAdminId) {
            const [changed] = await tx
              .update(professionalAccounts)
              .set({
                ownershipDisputeOpenedAt: action === 'hold_opened' ? at : null,
                ownershipDisputeOpenedByAdminId:
                  action === 'hold_opened' ? actorAdminId : null,
                updatedAt: at,
              })
              .where(
                and(
                  eq(professionalAccounts.accountId, accountId),
                  eq(professionalAccounts.profileId, profileId),
                  action === 'hold_opened'
                    ? isNull(professionalAccounts.ownershipDisputeOpenedAt)
                    : isNotNull(professionalAccounts.ownershipDisputeOpenedAt),
                ),
              )
              .returning({ accountId: professionalAccounts.accountId })
            return Boolean(changed)
          },
          async recordEvent(action, targetProfileId, reason, at, actorAdminId) {
            if (targetProfileId !== profileId)
              throw new ProfessionalProfileDisputeError()
            await tx.insert(professionalProfileDisputeEvents).values({
              accountId,
              profileId,
              actorAdminId,
              action,
              reason,
              createdAt: at,
            })
          },
        })
      }),
  })
