import 'server-only'

import { and, eq, sql } from 'drizzle-orm'
import { authDb } from '@/db/auth-client'
import { user } from '@/db/auth-schema'
import {
  admins,
  marketplaceAccounts,
  marketplaceEngagementEvents,
  marketplaceEngagementCancellationRequests,
  marketplaceEngagements,
  marketplaceEnquiries,
  professionalAccounts,
} from '@/db/schema'
import {
  createMarketplaceClientCompletion,
  MarketplaceClientCompletionError,
} from './marketplace-client-completion'
import { isLocalEnquiryWorkflowEnabled } from './phase2-enquiry-gate'
import { isLocalMarketplaceInterventionEnabled } from './marketplace-intervention-gate'
import { requireClientAccount } from './require-marketplace-account'

export const confirmClientEngagementCompletion =
  createMarketplaceClientCompletion({
    enabled: isLocalEnquiryWorkflowEnabled,
    requireClient: requireClientAccount,
    withLockedEngagement: (account, engagementId, run) =>
      authDb.transaction(async (tx) => {
        // This first lookup only locates rows to lock. It grants no authority.
        const [initial] = await tx
          .select({
            enquiryId: marketplaceEngagements.enquiryId,
            clientAccountId: marketplaceEngagements.clientAccountId,
            professionalAccountId: marketplaceEngagements.professionalAccountId,
          })
          .from(marketplaceEngagements)
          .where(eq(marketplaceEngagements.id, engagementId))
          .limit(1)
        if (!initial || initial.clientAccountId !== account.id)
          throw new MarketplaceClientCompletionError('unavailable')

        // Match the Professional operation's lock order to serialize competing updates.
        const professionalLock = await tx.execute(sql`
        SELECT pa.account_id FROM professional_accounts pa
        JOIN marketplace_accounts ma ON ma.id = pa.account_id
        JOIN auth.user u ON u.id = ma.auth_subject
        WHERE pa.account_id = ${initial.professionalAccountId}
        FOR UPDATE OF pa, ma, u`)
        const clientLock = await tx.execute(sql`
        SELECT ma.id FROM marketplace_accounts ma
        JOIN auth.user u ON u.id = ma.auth_subject
        WHERE ma.id = ${account.id} FOR UPDATE OF ma, u`)
        const enquiryLock = await tx.execute(sql`
        SELECT enquiry_id FROM marketplace_enquiries
        WHERE enquiry_id = ${initial.enquiryId} FOR UPDATE`)
        const engagementLock = await tx.execute(sql`
        SELECT id FROM marketplace_engagements WHERE id = ${engagementId} FOR UPDATE`)
        if (
          professionalLock.length !== 1 ||
          clientLock.length !== 1 ||
          enquiryLock.length !== 1 ||
          engagementLock.length !== 1
        )
          throw new MarketplaceClientCompletionError('unavailable')
        if (isLocalMarketplaceInterventionEnabled()) {
          const [pending] = await tx
            .select({ id: marketplaceEngagementCancellationRequests.id })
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
          if (pending) throw new MarketplaceClientCompletionError('conflict')
        }

        const [professional] = await tx
          .select({
            id: marketplaceAccounts.id,
            authSubject: marketplaceAccounts.authSubject,
            role: marketplaceAccounts.role,
            status: marketplaceAccounts.status,
            approvalStatus: professionalAccounts.approvalStatus,
            emailVerified: user.emailVerified,
            ownershipDisputeOpenedAt:
              professionalAccounts.ownershipDisputeOpenedAt,
          })
          .from(professionalAccounts)
          .innerJoin(
            marketplaceAccounts,
            eq(marketplaceAccounts.id, professionalAccounts.accountId),
          )
          .innerJoin(user, eq(user.id, marketplaceAccounts.authSubject))
          .where(
            eq(professionalAccounts.accountId, initial.professionalAccountId),
          )
          .limit(1)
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
        if (
          !client ||
          !professional ||
          !enquiry ||
          !engagement ||
          client.authSubject !== account.authSubject ||
          client.id !== initial.clientAccountId ||
          professional.id !== initial.professionalAccountId ||
          professional.ownershipDisputeOpenedAt !== null ||
          engagement.enquiryId !== initial.enquiryId ||
          engagement.clientAccountId !== account.id ||
          engagement.professionalAccountId !== initial.professionalAccountId
        )
          throw new MarketplaceClientCompletionError('unavailable')
        const adminRows = await tx
          .select({ authSubject: admins.authSubject })
          .from(admins)
          .where(
            sql`${admins.authSubject} IN (${client.authSubject}, ${professional.authSubject})`,
          )
        const snapshot = (row: typeof client | typeof professional) => ({
          identity: { id: row.authSubject, emailVerified: row.emailVerified },
          account: row,
          hasAdministratorRecord: adminRows.some(
            (admin) => admin.authSubject === row.authSubject,
          ),
        })
        await run({
          client: snapshot(client),
          professional: snapshot(professional),
          enquiry,
          engagement,
          async save() {
            const [updated] = await tx
              .update(marketplaceEngagements)
              .set({ status: 'completed', updatedAt: new Date() })
              .where(
                and(
                  eq(marketplaceEngagements.id, engagementId),
                  eq(marketplaceEngagements.clientAccountId, account.id),
                  eq(marketplaceEngagements.status, 'completion_proposed'),
                ),
              )
              .returning({ id: marketplaceEngagements.id })
            if (!updated) throw new MarketplaceClientCompletionError('conflict')
            await tx.insert(marketplaceEngagementEvents).values({
              engagementId,
              action: 'completed',
              actorKind: 'client',
              actorAccountId: account.id,
              previousStatus: 'completion_proposed',
              nextStatus: 'completed',
            })
          },
        })
      }),
  })
