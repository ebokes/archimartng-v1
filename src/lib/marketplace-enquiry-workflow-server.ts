import 'server-only'

import { and, eq, gte, sql } from 'drizzle-orm'
import { headers } from 'next/headers'
import { authDb } from '@/db/auth-client'
import { user } from '@/db/auth-schema'
import {
  admins,
  enquiries,
  marketplaceAccounts,
  marketplaceConversations,
  marketplaceEngagementEvents,
  marketplaceEngagements,
  marketplaceEnquiries,
  marketplaceEnquiryEvents,
  professionalAccounts,
  professionals,
} from '@/db/schema'
import { accountRateLimiter } from './account-rate-limit-store'
import { trustedClientAddress } from './account-rate-limit-client'
import { createAcceptedEngagementConversation } from './marketplace-accepted-conversation'
import {
  createMarketplaceEnquiryWorkflow,
  MarketplaceEnquiryWorkflowError,
} from './marketplace-enquiry-workflow'
import {
  isLocalEnquiryAcceptanceEnabled,
  isLocalEnquiryWorkflowEnabled,
} from './phase2-enquiry-gate'
import {
  requireApprovedProfessional,
  requireClientAccount,
} from './require-marketplace-account'

function participant(row: {
  id: string
  authSubject: string
  role: 'client' | 'professional'
  status: 'active' | 'suspended' | 'closed'
  approvalStatus: 'pending' | 'approved' | 'rejected' | null
  emailVerified: boolean
  hasAdmin: boolean
}) {
  return {
    identity: { id: row.authSubject, emailVerified: row.emailVerified },
    account: row,
    hasAdministratorRecord: row.hasAdmin,
  }
}

const workflow = createMarketplaceEnquiryWorkflow({
  enabled: isLocalEnquiryWorkflowEnabled,
  acceptanceEnabled: isLocalEnquiryAcceptanceEnabled,
  requireClient: requireClientAccount,
  requireProfessional: requireApprovedProfessional,
  async consumeLimit(accountId) {
    const address = trustedClientAddress(await headers(), process.env)
    if (!address) return false
    const consume = accountRateLimiter()
    const [byAccount, byAddress] = await Promise.all([
      consume('phase2-enquiry-account', accountId, {
        windowSeconds: 3600,
        max: 5,
      }),
      consume('phase2-enquiry-ip', address, { windowSeconds: 3600, max: 20 }),
    ])
    return byAccount.allowed && byAddress.allowed
  },
  withLockedSubmission: (account, slug, run) =>
    authDb.transaction(async (tx) => {
      const lockedClient =
        await tx.execute(sql`SELECT ma.id FROM marketplace_accounts ma
        JOIN auth.user u ON u.id = ma.auth_subject WHERE ma.id = ${account.id}
        FOR UPDATE OF ma, u`)
      if (lockedClient.length !== 1)
        throw new MarketplaceEnquiryWorkflowError('unavailable')
      const [client] = await tx
        .select({
          id: marketplaceAccounts.id,
          authSubject: marketplaceAccounts.authSubject,
          role: marketplaceAccounts.role,
          status: marketplaceAccounts.status,
          emailVerified: user.emailVerified,
          name: user.name,
          email: user.email,
        })
        .from(marketplaceAccounts)
        .innerJoin(user, eq(user.id, marketplaceAccounts.authSubject))
        .where(eq(marketplaceAccounts.id, account.id))
        .limit(1)
      if (!client || client.authSubject !== account.authSubject)
        throw new MarketplaceEnquiryWorkflowError('unavailable')
      const [clientAdmin] = await tx
        .select({ id: admins.id })
        .from(admins)
        .where(eq(admins.authSubject, client.authSubject))
        .limit(1)
      const [clientProfessional] = await tx
        .select({ accountId: professionalAccounts.accountId })
        .from(professionalAccounts)
        .where(eq(professionalAccounts.accountId, account.id))
        .limit(1)
      if (clientProfessional)
        throw new MarketplaceEnquiryWorkflowError('unavailable')

      const [target] = await tx
        .select({
          id: professionals.id,
          publicationStatus: professionals.publicationStatus,
        })
        .from(professionals)
        .where(eq(professionals.slug, slug))
        .limit(1)
      if (!target) throw new MarketplaceEnquiryWorkflowError('unavailable')
      const ownerLock =
        await tx.execute(sql`SELECT account_id FROM professional_accounts
        WHERE profile_id = ${target.id} FOR UPDATE`)
      if (ownerLock.length !== 1)
        throw new MarketplaceEnquiryWorkflowError('unavailable')
      const ownerId = String(ownerLock[0].account_id)
      const ownerIdentityLock =
        await tx.execute(sql`SELECT ma.id FROM marketplace_accounts ma
        JOIN auth.user u ON u.id = ma.auth_subject WHERE ma.id = ${ownerId}
        FOR UPDATE OF ma, u`)
      if (ownerIdentityLock.length !== 1)
        throw new MarketplaceEnquiryWorkflowError('unavailable')
      await tx.execute(
        sql`SELECT id FROM professionals WHERE id = ${target.id} FOR UPDATE`,
      )
      const [owner] = await tx
        .select({
          id: marketplaceAccounts.id,
          authSubject: marketplaceAccounts.authSubject,
          role: marketplaceAccounts.role,
          status: marketplaceAccounts.status,
          approvalStatus: professionalAccounts.approvalStatus,
          profileId: professionalAccounts.profileId,
          ownershipDisputeOpenedAt:
            professionalAccounts.ownershipDisputeOpenedAt,
          emailVerified: user.emailVerified,
          publicationStatus: professionals.publicationStatus,
        })
        .from(professionalAccounts)
        .innerJoin(
          marketplaceAccounts,
          eq(marketplaceAccounts.id, professionalAccounts.accountId),
        )
        .innerJoin(user, eq(user.id, marketplaceAccounts.authSubject))
        .innerJoin(
          professionals,
          eq(professionals.id, professionalAccounts.profileId),
        )
        .where(eq(professionalAccounts.accountId, ownerId))
        .limit(1)
      if (
        !owner ||
        owner.profileId !== target.id ||
        owner.publicationStatus !== 'published'
      )
        throw new MarketplaceEnquiryWorkflowError('unavailable')
      const [ownerAdmin] = await tx
        .select({ id: admins.id })
        .from(admins)
        .where(eq(admins.authSubject, owner.authSubject))
        .limit(1)

      return run({
        client: participant({
          ...client,
          approvalStatus: null,
          hasAdmin: Boolean(clientAdmin),
        }),
        professional: participant({ ...owner, hasAdmin: Boolean(ownerAdmin) }),
        target: {
          id: target.id,
          publicationStatus: owner.publicationStatus,
          ownerAccountId: owner.profileId === target.id ? owner.id : null,
          ownershipDisputeOpen: owner.ownershipDisputeOpenedAt !== null,
        },
        name: client.name,
        email: client.email,
        async save(values) {
          // Locking the client account serializes submissions from that identity.
          const [duplicate] = await tx
            .select({ id: enquiries.id })
            .from(marketplaceEnquiries)
            .innerJoin(
              enquiries,
              eq(enquiries.id, marketplaceEnquiries.enquiryId),
            )
            .where(
              and(
                eq(marketplaceEnquiries.clientAccountId, account.id),
                eq(enquiries.professionalId, values.professionalId),
                eq(enquiries.message, values.message),
                gte(enquiries.createdAt, new Date(Date.now() - 10 * 60_000)),
              ),
            )
            .limit(1)
          if (duplicate) throw new MarketplaceEnquiryWorkflowError('conflict')
          const [v1] = await tx
            .insert(enquiries)
            .values({
              name: values.name,
              email: values.email,
              phone: values.phone,
              message: values.message,
              professionalId: values.professionalId,
              consentAccepted: true,
              consentVersion: values.consentVersion,
              consentedAt: new Date(),
            })
            .returning({ id: enquiries.id })
          await tx.insert(marketplaceEnquiries).values({
            enquiryId: v1.id,
            clientAccountId: values.clientAccountId,
            assignedProfessionalAccountId: values.assignedProfessionalAccountId,
            status: 'pending_professional_response',
          })
          await tx.insert(marketplaceEnquiryEvents).values([
            {
              enquiryId: v1.id,
              action: 'submitted',
              actorKind: 'client',
              actorAccountId: account.id,
              nextStatus: 'new',
            },
            {
              enquiryId: v1.id,
              action: 'assigned',
              actorKind: 'system',
              previousStatus: 'new',
              nextStatus: 'pending_professional_response',
              assignedProfessionalAccountId:
                values.assignedProfessionalAccountId,
            },
          ])
          return v1.id
        },
      })
    }),
  withLockedResponse: (account, enquiryId, run) =>
    authDb.transaction(async (tx) => {
      const lockedProfessional = await tx.execute(sql`SELECT pa.account_id
        FROM professional_accounts pa JOIN marketplace_accounts ma ON ma.id = pa.account_id
        JOIN auth.user u ON u.id = ma.auth_subject WHERE pa.account_id = ${account.id}
        FOR UPDATE OF pa, ma, u`)
      if (lockedProfessional.length !== 1)
        throw new MarketplaceEnquiryWorkflowError('unavailable')
      const [professional] = await tx
        .select({
          id: marketplaceAccounts.id,
          authSubject: marketplaceAccounts.authSubject,
          role: marketplaceAccounts.role,
          status: marketplaceAccounts.status,
          approvalStatus: professionalAccounts.approvalStatus,
          profileId: professionalAccounts.profileId,
          ownershipDisputeOpenedAt:
            professionalAccounts.ownershipDisputeOpenedAt,
          emailVerified: user.emailVerified,
        })
        .from(professionalAccounts)
        .innerJoin(
          marketplaceAccounts,
          eq(marketplaceAccounts.id, professionalAccounts.accountId),
        )
        .innerJoin(user, eq(user.id, marketplaceAccounts.authSubject))
        .where(eq(professionalAccounts.accountId, account.id))
        .limit(1)
      if (
        !professional ||
        professional.authSubject !== account.authSubject ||
        professional.ownershipDisputeOpenedAt
      )
        throw new MarketplaceEnquiryWorkflowError('unavailable')
      const [admin] = await tx
        .select({ id: admins.id })
        .from(admins)
        .where(eq(admins.authSubject, professional.authSubject))
        .limit(1)
      await tx.execute(
        sql`SELECT enquiry_id FROM marketplace_enquiries WHERE enquiry_id = ${enquiryId} FOR UPDATE`,
      )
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
      const targetLock = await tx.execute(
        sql`SELECT professional_id FROM enquiries WHERE id = ${enquiryId} FOR UPDATE`,
      )
      const targetProfileId =
        targetLock.length === 1 && targetLock[0].professional_id
          ? String(targetLock[0].professional_id)
          : null
      const profileLock = targetProfileId
        ? await tx.execute(
            sql`SELECT id FROM professionals WHERE id = ${targetProfileId} FOR UPDATE`,
          )
        : []
      return run({
        professional: participant({
          ...professional,
          hasAdmin: Boolean(admin),
        }),
        target: {
          profileId: profileLock.length === 1 ? targetProfileId : null,
          ownedProfileId: professional.profileId,
          ownershipDisputeOpen: professional.ownershipDisputeOpenedAt !== null,
        },
        enquiry: enquiry ?? null,
        async save(decision, reason) {
          const [existingEngagement] = await tx
            .select({ id: marketplaceEngagements.id })
            .from(marketplaceEngagements)
            .where(eq(marketplaceEngagements.enquiryId, enquiryId))
            .limit(1)
          if (existingEngagement)
            throw new MarketplaceEnquiryWorkflowError('conflict')
          const [changed] = await tx
            .update(marketplaceEnquiries)
            .set({ status: decision, updatedAt: new Date() })
            .where(
              and(
                eq(marketplaceEnquiries.enquiryId, enquiryId),
                eq(
                  marketplaceEnquiries.assignedProfessionalAccountId,
                  account.id,
                ),
                eq(
                  marketplaceEnquiries.status,
                  'pending_professional_response',
                ),
              ),
            )
            .returning({
              enquiryId: marketplaceEnquiries.enquiryId,
              status: marketplaceEnquiries.status,
              clientAccountId: marketplaceEnquiries.clientAccountId,
              assignedProfessionalAccountId:
                marketplaceEnquiries.assignedProfessionalAccountId,
            })
          if (!changed) throw new MarketplaceEnquiryWorkflowError('conflict')
          await tx.insert(marketplaceEnquiryEvents).values({
            enquiryId,
            action: decision,
            actorKind: 'professional',
            actorAccountId: account.id,
            previousStatus: 'pending_professional_response',
            nextStatus: decision,
            assignedProfessionalAccountId: account.id,
            reason,
          })
          if (decision === 'accepted') {
            await createAcceptedEngagementConversation(
              {
                id: changed.enquiryId,
                status: changed.status,
                clientAccountId: changed.clientAccountId,
                assignedProfessionalAccountId:
                  changed.assignedProfessionalAccountId,
              },
              account.id,
              {
                async createEngagement(values) {
                  const [engagement] = await tx
                    .insert(marketplaceEngagements)
                    .values({ ...values, status: 'accepted' })
                    .returning({ id: marketplaceEngagements.id })
                  return engagement.id
                },
                async createConversation(engagementId) {
                  await tx
                    .insert(marketplaceConversations)
                    .values({ engagementId })
                },
                async recordCreation(engagementId) {
                  await tx.insert(marketplaceEngagementEvents).values({
                    engagementId,
                    action: 'created',
                    actorKind: 'professional',
                    actorAccountId: account.id,
                    nextStatus: 'accepted',
                  })
                },
              },
            )
          }
        },
      })
    }),
})

export const submitAuthenticatedProfessionalEnquiry = workflow.submit
export const respondToAssignedEnquiry = workflow.respond
