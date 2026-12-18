import 'server-only'

import { and, desc, eq, sql } from 'drizzle-orm'
import { authDb } from '@/db/auth-client'
import { user } from '@/db/auth-schema'
import {
  admins,
  marketplaceAccounts,
  marketplaceConversations,
  marketplaceEngagementCancellationRequests,
  marketplaceEngagementEvents,
  marketplaceEngagements,
  marketplaceEnquiries,
  marketplaceEnquiryEvents,
  professionalAccounts,
  professionals,
} from '@/db/schema'
import { createMarketplaceInterventions } from './marketplace-interventions'
import { MarketplaceInterventionError } from './marketplace-intervention-policy'
import { isLocalMarketplaceInterventionEnabled } from './marketplace-intervention-gate'
import { requireAdmin } from './require-admin'
import {
  requireApprovedProfessional,
  requireClientAccount,
} from './require-marketplace-account'

type Tx = Parameters<Parameters<typeof authDb.transaction>[0]>[0]
type Administrator = { id: string; isActive: boolean; authSubject: string }

async function lockAdministrator(tx: Tx, admin: Administrator) {
  const locks =
    await tx.execute(sql`SELECT a.id FROM admins a JOIN auth.user u ON u.id=a.auth_subject
    WHERE a.id=${admin.id} FOR UPDATE OF a,u`)
  const [fresh] = await tx
    .select({
      id: admins.id,
      authSubject: admins.authSubject,
      isActive: admins.isActive,
    })
    .from(admins)
    .where(eq(admins.id, admin.id))
    .limit(1)
  const [overlap] = fresh
    ? await tx
        .select({ id: marketplaceAccounts.id })
        .from(marketplaceAccounts)
        .where(eq(marketplaceAccounts.authSubject, fresh.authSubject))
        .limit(1)
    : []
  if (
    locks.length !== 1 ||
    !fresh?.isActive ||
    fresh.authSubject !== admin.authSubject ||
    overlap
  )
    throw new MarketplaceInterventionError('unavailable')
  return fresh
}

async function lockedEngagement(tx: Tx, engagementId: string) {
  const [initial] = await tx
    .select({
      enquiryId: marketplaceEngagements.enquiryId,
      clientAccountId: marketplaceEngagements.clientAccountId,
      professionalAccountId: marketplaceEngagements.professionalAccountId,
    })
    .from(marketplaceEngagements)
    .where(eq(marketplaceEngagements.id, engagementId))
    .limit(1)
  if (!initial) throw new MarketplaceInterventionError('unavailable')
  const professionalLock =
    await tx.execute(sql`SELECT pa.account_id FROM professional_accounts pa
    JOIN marketplace_accounts ma ON ma.id=pa.account_id
    JOIN auth.user u ON u.id=ma.auth_subject
    WHERE pa.account_id=${initial.professionalAccountId} FOR UPDATE OF pa,ma,u`)
  const clientLock =
    await tx.execute(sql`SELECT ma.id FROM marketplace_accounts ma
    JOIN auth.user u ON u.id=ma.auth_subject WHERE ma.id=${initial.clientAccountId}
    FOR UPDATE OF ma,u`)
  const enquiryLock =
    await tx.execute(sql`SELECT enquiry_id FROM marketplace_enquiries
    WHERE enquiry_id=${initial.enquiryId} FOR UPDATE`)
  const engagementLock =
    await tx.execute(sql`SELECT id FROM marketplace_engagements
    WHERE id=${engagementId} FOR UPDATE`)
  if (
    [professionalLock, clientLock, enquiryLock, engagementLock].some(
      (rows) => rows.length !== 1,
    )
  )
    throw new MarketplaceInterventionError('unavailable')
  const [client] = await tx
    .select({
      id: marketplaceAccounts.id,
      authSubject: marketplaceAccounts.authSubject,
      role: marketplaceAccounts.role,
      status: marketplaceAccounts.status,
      approvalStatus: professionalAccounts.approvalStatus,
      emailVerified: user.emailVerified,
    })
    .from(marketplaceAccounts)
    .innerJoin(user, eq(user.id, marketplaceAccounts.authSubject))
    .leftJoin(
      professionalAccounts,
      eq(professionalAccounts.accountId, marketplaceAccounts.id),
    )
    .where(eq(marketplaceAccounts.id, initial.clientAccountId))
    .limit(1)
  const [professional] = await tx
    .select({
      id: marketplaceAccounts.id,
      authSubject: marketplaceAccounts.authSubject,
      role: marketplaceAccounts.role,
      status: marketplaceAccounts.status,
      approvalStatus: professionalAccounts.approvalStatus,
      emailVerified: user.emailVerified,
    })
    .from(professionalAccounts)
    .innerJoin(
      marketplaceAccounts,
      eq(marketplaceAccounts.id, professionalAccounts.accountId),
    )
    .innerJoin(user, eq(user.id, marketplaceAccounts.authSubject))
    .where(eq(professionalAccounts.accountId, initial.professionalAccountId))
    .limit(1)
  const [enquiry] = await tx
    .select({
      id: marketplaceEnquiries.enquiryId,
      clientAccountId: marketplaceEnquiries.clientAccountId,
      assignedProfessionalAccountId:
        marketplaceEnquiries.assignedProfessionalAccountId,
      status: marketplaceEnquiries.status,
    })
    .from(marketplaceEnquiries)
    .where(eq(marketplaceEnquiries.enquiryId, initial.enquiryId))
    .limit(1)
  const [engagement] = await tx
    .select({
      id: marketplaceEngagements.id,
      enquiryId: marketplaceEngagements.enquiryId,
      clientAccountId: marketplaceEngagements.clientAccountId,
      professionalAccountId: marketplaceEngagements.professionalAccountId,
      status: marketplaceEngagements.status,
    })
    .from(marketplaceEngagements)
    .where(eq(marketplaceEngagements.id, engagementId))
    .limit(1)
  const [conversation] = await tx
    .select({ id: marketplaceConversations.id })
    .from(marketplaceConversations)
    .where(eq(marketplaceConversations.engagementId, engagementId))
    .limit(1)
  if (
    !client ||
    !professional ||
    !enquiry ||
    !engagement ||
    !conversation ||
    engagement.enquiryId !== initial.enquiryId ||
    engagement.clientAccountId !== initial.clientAccountId ||
    engagement.professionalAccountId !== initial.professionalAccountId
  )
    throw new MarketplaceInterventionError('unavailable')
  const adminRows = await tx
    .select({ authSubject: admins.authSubject })
    .from(admins)
    .where(
      sql`${admins.authSubject} IN (${client.authSubject}, ${professional.authSubject})`,
    )
  const participant = (row: typeof client | typeof professional) => ({
    identity: { id: row.authSubject, emailVerified: row.emailVerified },
    account: row,
    hasAdministratorRecord: adminRows.some(
      (admin) => admin.authSubject === row.authSubject,
    ),
  })
  const [pending] = await tx
    .select({
      id: marketplaceEngagementCancellationRequests.id,
      status: marketplaceEngagementCancellationRequests.status,
    })
    .from(marketplaceEngagementCancellationRequests)
    .where(
      and(
        eq(
          marketplaceEngagementCancellationRequests.engagementId,
          engagementId,
        ),
        eq(marketplaceEngagementCancellationRequests.status, 'pending'),
      ),
    )
    .limit(1)
  const [lastDispute] = await tx
    .select({ previousStatus: marketplaceEngagementEvents.previousStatus })
    .from(marketplaceEngagementEvents)
    .where(
      and(
        eq(marketplaceEngagementEvents.engagementId, engagementId),
        eq(marketplaceEngagementEvents.action, 'disputed'),
      ),
    )
    .orderBy(
      desc(marketplaceEngagementEvents.createdAt),
      desc(marketplaceEngagementEvents.id),
    )
    .limit(1)
  return {
    client: participant(client),
    professional: participant(professional),
    enquiry,
    engagement,
    pendingCancellation: pending
      ? { id: pending.id, status: pending.status as 'pending' }
      : null,
    disputedFrom: lastDispute?.previousStatus ?? null,
  }
}

export const marketplaceInterventions = createMarketplaceInterventions({
  enabled: isLocalMarketplaceInterventionEnabled,
  requireClient: requireClientAccount,
  requireProfessional: requireApprovedProfessional,
  requireAdministrator: requireAdmin,
  withLockedReassignment: (admin, enquiryId, replacementId, run) =>
    authDb.transaction(async (tx) => {
      await lockAdministrator(tx, admin)
      const replacementLock =
        await tx.execute(sql`SELECT pa.account_id FROM professional_accounts pa
        JOIN marketplace_accounts ma ON ma.id=pa.account_id JOIN auth.user u ON u.id=ma.auth_subject
        WHERE pa.account_id=${replacementId} FOR UPDATE OF pa,ma,u`)
      const enquiryLock =
        await tx.execute(sql`SELECT enquiry_id FROM marketplace_enquiries
        WHERE enquiry_id=${enquiryId} FOR UPDATE`)
      if (replacementLock.length !== 1 || enquiryLock.length !== 1)
        throw new MarketplaceInterventionError('unavailable')
      const [replacement] = await tx
        .select({
          id: marketplaceAccounts.id,
          authSubject: marketplaceAccounts.authSubject,
          role: marketplaceAccounts.role,
          status: marketplaceAccounts.status,
          approvalStatus: professionalAccounts.approvalStatus,
          emailVerified: user.emailVerified,
          profileId: professionalAccounts.profileId,
          ownershipDisputeOpenedAt:
            professionalAccounts.ownershipDisputeOpenedAt,
        })
        .from(professionalAccounts)
        .innerJoin(
          marketplaceAccounts,
          eq(marketplaceAccounts.id, professionalAccounts.accountId),
        )
        .innerJoin(user, eq(user.id, marketplaceAccounts.authSubject))
        .where(eq(professionalAccounts.accountId, replacementId))
        .limit(1)
      if (!replacement?.profileId)
        throw new MarketplaceInterventionError('unavailable')
      const profileLock = await tx.execute(sql`SELECT id FROM professionals
        WHERE id=${replacement.profileId} FOR UPDATE`)
      const [profile] = await tx
        .select({
          id: professionals.id,
          publicationStatus: professionals.publicationStatus,
        })
        .from(professionals)
        .where(eq(professionals.id, replacement.profileId))
        .limit(1)
      const [overlap] = await tx
        .select({ id: admins.id })
        .from(admins)
        .where(eq(admins.authSubject, replacement.authSubject))
        .limit(1)
      const [enquiry] = await tx
        .select({
          id: marketplaceEnquiries.enquiryId,
          clientAccountId: marketplaceEnquiries.clientAccountId,
          assignedProfessionalAccountId:
            marketplaceEnquiries.assignedProfessionalAccountId,
          status: marketplaceEnquiries.status,
        })
        .from(marketplaceEnquiries)
        .where(eq(marketplaceEnquiries.enquiryId, enquiryId))
        .limit(1)
      const [existingEngagement] = await tx
        .select({ id: marketplaceEngagements.id })
        .from(marketplaceEngagements)
        .where(eq(marketplaceEngagements.enquiryId, enquiryId))
        .limit(1)
      if (profileLock.length !== 1 || !profile || !enquiry)
        throw new MarketplaceInterventionError('unavailable')
      await run({
        enquiry,
        hasEngagement: Boolean(existingEngagement),
        replacement: {
          identity: {
            id: replacement.authSubject,
            emailVerified: replacement.emailVerified,
          },
          account: replacement,
          hasAdministratorRecord: Boolean(overlap),
        },
        target: {
          id: profile.id,
          publicationStatus: profile.publicationStatus,
          ownerAccountId:
            replacement.profileId === profile.id ? replacement.id : null,
          ownershipDisputeOpen: replacement.ownershipDisputeOpenedAt !== null,
        },
        async save(values) {
          const [changed] = await tx
            .update(marketplaceEnquiries)
            .set({
              status: 'pending_professional_response',
              assignedProfessionalAccountId: values.nextProfessionalAccountId,
              updatedAt: new Date(),
            })
            .where(
              and(
                eq(marketplaceEnquiries.enquiryId, enquiryId),
                eq(marketplaceEnquiries.status, 'declined'),
                eq(
                  marketplaceEnquiries.assignedProfessionalAccountId,
                  values.previousProfessionalAccountId!,
                ),
              ),
            )
            .returning({ id: marketplaceEnquiries.enquiryId })
          if (!changed) throw new MarketplaceInterventionError('conflict')
          await tx.insert(marketplaceEnquiryEvents).values({
            enquiryId,
            action: 'reassigned',
            actorKind: 'administrator',
            actorAdminId: admin.id,
            previousStatus: 'declined',
            nextStatus: 'pending_professional_response',
            previousProfessionalAccountId: values.previousProfessionalAccountId,
            assignedProfessionalAccountId: values.nextProfessionalAccountId,
            reason: values.reason,
          })
        },
      })
    }),
  withLockedClientEnquiry: (account, enquiryId, run) =>
    authDb.transaction(async (tx) => {
      const clientLock =
        await tx.execute(sql`SELECT ma.id FROM marketplace_accounts ma
        JOIN auth.user u ON u.id=ma.auth_subject WHERE ma.id=${account.id} FOR UPDATE OF ma,u`)
      const enquiryLock =
        await tx.execute(sql`SELECT enquiry_id FROM marketplace_enquiries
        WHERE enquiry_id=${enquiryId} FOR UPDATE`)
      if (clientLock.length !== 1 || enquiryLock.length !== 1)
        throw new MarketplaceInterventionError('unavailable')
      const [client] = await tx
        .select({
          id: marketplaceAccounts.id,
          authSubject: marketplaceAccounts.authSubject,
          role: marketplaceAccounts.role,
          status: marketplaceAccounts.status,
          approvalStatus: professionalAccounts.approvalStatus,
          emailVerified: user.emailVerified,
        })
        .from(marketplaceAccounts)
        .innerJoin(user, eq(user.id, marketplaceAccounts.authSubject))
        .leftJoin(
          professionalAccounts,
          eq(professionalAccounts.accountId, marketplaceAccounts.id),
        )
        .where(eq(marketplaceAccounts.id, account.id))
        .limit(1)
      const [overlap] = client
        ? await tx
            .select({ id: admins.id })
            .from(admins)
            .where(eq(admins.authSubject, client.authSubject))
            .limit(1)
        : []
      const [enquiry] = await tx
        .select({
          id: marketplaceEnquiries.enquiryId,
          clientAccountId: marketplaceEnquiries.clientAccountId,
          assignedProfessionalAccountId:
            marketplaceEnquiries.assignedProfessionalAccountId,
          status: marketplaceEnquiries.status,
        })
        .from(marketplaceEnquiries)
        .where(eq(marketplaceEnquiries.enquiryId, enquiryId))
        .limit(1)
      const [existingEngagement] = await tx
        .select({ id: marketplaceEngagements.id })
        .from(marketplaceEngagements)
        .where(eq(marketplaceEngagements.enquiryId, enquiryId))
        .limit(1)
      if (!client || !enquiry)
        throw new MarketplaceInterventionError('unavailable')
      await run({
        enquiry,
        hasEngagement: Boolean(existingEngagement),
        client: {
          identity: {
            id: client.authSubject,
            emailVerified: client.emailVerified,
          },
          account: client,
          hasAdministratorRecord: Boolean(overlap),
        },
        async save(values) {
          const [changed] = await tx
            .update(marketplaceEnquiries)
            .set({ status: 'cancelled', updatedAt: new Date() })
            .where(
              and(
                eq(marketplaceEnquiries.enquiryId, enquiryId),
                eq(marketplaceEnquiries.clientAccountId, account.id),
                eq(marketplaceEnquiries.status, values.previousStatus),
              ),
            )
            .returning({ id: marketplaceEnquiries.enquiryId })
          if (!changed) throw new MarketplaceInterventionError('conflict')
          await tx.insert(marketplaceEnquiryEvents).values({
            enquiryId,
            action: 'cancelled',
            actorKind: 'client',
            actorAccountId: account.id,
            previousStatus: values.previousStatus,
            nextStatus: 'cancelled',
            assignedProfessionalAccountId:
              enquiry.assignedProfessionalAccountId,
            reason: values.reason,
          })
        },
      })
    }),
  withLockedEngagement: (actor, engagementId, run) =>
    authDb.transaction(async (tx) => {
      const admin =
        actor.kind === 'administrator'
          ? await lockAdministrator(tx, actor.administrator)
          : null
      const snapshot = await lockedEngagement(tx, engagementId)
      await run({
        ...snapshot,
        admin,
        async save(command) {
          if (command.kind === 'request_cancellation') {
            await tx.insert(marketplaceEngagementCancellationRequests).values({
              engagementId,
              requesterAccountId: command.actorAccountId,
              requesterKind: command.requesterKind,
              reason: command.reason,
            })
            await tx.insert(marketplaceEngagementEvents).values({
              engagementId,
              action: 'cancellation_requested',
              actorKind: command.requesterKind,
              actorAccountId: command.actorAccountId,
              previousStatus: command.previousStatus,
              nextStatus: command.previousStatus,
              reason: command.reason,
            })
            return
          }
          if (command.kind === 'decide_cancellation') {
            const [decided] = await tx
              .update(marketplaceEngagementCancellationRequests)
              .set({
                status: command.requestStatus,
                decisionReason: command.reason,
                decidedByAdminId: command.adminId,
                decidedAt: new Date(),
              })
              .where(
                and(
                  eq(
                    marketplaceEngagementCancellationRequests.id,
                    command.requestId,
                  ),
                  eq(
                    marketplaceEngagementCancellationRequests.engagementId,
                    engagementId,
                  ),
                  eq(
                    marketplaceEngagementCancellationRequests.status,
                    'pending',
                  ),
                ),
              )
              .returning({ id: marketplaceEngagementCancellationRequests.id })
            if (!decided) throw new MarketplaceInterventionError('conflict')
          }
          if (
            command.kind === 'dispute' ||
            command.kind === 'resolve_dispute' ||
            command.kind === 'close' ||
            (command.kind === 'decide_cancellation' &&
              command.nextStatus !== command.previousStatus)
          ) {
            const previous =
              command.kind === 'dispute'
                ? command.previousStatus
                : command.kind === 'resolve_dispute'
                  ? 'disputed'
                  : command.previousStatus
            const next =
              command.kind === 'dispute'
                ? 'disputed'
                : command.kind === 'resolve_dispute'
                  ? command.nextStatus
                  : command.kind === 'close'
                    ? 'administratively_closed'
                    : command.nextStatus
            const [changed] = await tx
              .update(marketplaceEngagements)
              .set({ status: next, updatedAt: new Date() })
              .where(
                and(
                  eq(marketplaceEngagements.id, engagementId),
                  eq(marketplaceEngagements.status, previous),
                ),
              )
              .returning({ id: marketplaceEngagements.id })
            if (!changed) throw new MarketplaceInterventionError('conflict')
          }
          await tx.insert(marketplaceEngagementEvents).values({
            engagementId,
            action:
              command.kind === 'dispute'
                ? 'disputed'
                : command.kind === 'resolve_dispute'
                  ? command.action
                  : command.kind === 'close'
                    ? 'administratively_closed'
                    : command.action,
            actorKind:
              command.kind === 'dispute'
                ? command.requesterKind
                : 'administrator',
            actorAccountId:
              command.kind === 'dispute' ? command.actorAccountId : null,
            actorAdminId: command.kind === 'dispute' ? null : command.adminId,
            previousStatus:
              command.kind === 'resolve_dispute'
                ? 'disputed'
                : command.previousStatus,
            nextStatus:
              command.kind === 'dispute'
                ? 'disputed'
                : command.kind === 'resolve_dispute'
                  ? command.nextStatus
                  : command.kind === 'close'
                    ? 'administratively_closed'
                    : command.nextStatus,
            reason: command.reason,
          })
        },
      })
    }),
})
