import 'server-only'

import { and, desc, eq, sql } from 'drizzle-orm'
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
  createMarketplaceEngagementWorkflow,
  MarketplaceEngagementWorkflowError,
} from './marketplace-engagement-workflow'
import { isLocalEnquiryWorkflowEnabled } from './phase2-enquiry-gate'
import { isLocalMarketplaceInterventionEnabled } from './marketplace-intervention-gate'
import { requireApprovedProfessional } from './require-marketplace-account'

const workflow = createMarketplaceEngagementWorkflow({
  enabled: isLocalEnquiryWorkflowEnabled,
  requireProfessional: requireApprovedProfessional,
  withLockedEngagement: (account, engagementId, run) =>
    authDb.transaction(async (tx) => {
      // This preliminary lookup confers no authority. Every relevant row is
      // locked and reread before a transition or event can be written.
      const [initial] = await tx
        .select({
          enquiryId: marketplaceEngagements.enquiryId,
          clientAccountId: marketplaceEngagements.clientAccountId,
          professionalAccountId: marketplaceEngagements.professionalAccountId,
        })
        .from(marketplaceEngagements)
        .where(eq(marketplaceEngagements.id, engagementId))
        .limit(1)
      if (!initial || initial.professionalAccountId !== account.id)
        throw new MarketplaceEngagementWorkflowError('unavailable')

      const professionalLock = await tx.execute(sql`
        SELECT pa.account_id FROM professional_accounts pa
        JOIN marketplace_accounts ma ON ma.id = pa.account_id
        JOIN auth.user u ON u.id = ma.auth_subject
        WHERE pa.account_id = ${account.id} FOR UPDATE OF pa, ma, u`)
      if (professionalLock.length !== 1)
        throw new MarketplaceEngagementWorkflowError('unavailable')
      const clientLock = await tx.execute(sql`
        SELECT ma.id FROM marketplace_accounts ma
        JOIN auth.user u ON u.id = ma.auth_subject
        WHERE ma.id = ${initial.clientAccountId} FOR UPDATE OF ma, u`)
      if (clientLock.length !== 1)
        throw new MarketplaceEngagementWorkflowError('unavailable')
      const enquiryLock = await tx.execute(sql`
        SELECT enquiry_id FROM marketplace_enquiries
        WHERE enquiry_id = ${initial.enquiryId} FOR UPDATE`)
      const engagementLock = await tx.execute(sql`
        SELECT id FROM marketplace_engagements WHERE id = ${engagementId} FOR UPDATE`)
      if (enquiryLock.length !== 1 || engagementLock.length !== 1)
        throw new MarketplaceEngagementWorkflowError('unavailable')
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
        if (pending) throw new MarketplaceEngagementWorkflowError('conflict')
      }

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
        .where(eq(professionalAccounts.accountId, account.id))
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
        .where(eq(marketplaceAccounts.id, initial.clientAccountId))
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
        !professional ||
        !client ||
        !enquiry ||
        !engagement ||
        professional.authSubject !== account.authSubject ||
        client.id !== initial.clientAccountId ||
        enquiry.id !== initial.enquiryId ||
        engagement.enquiryId !== initial.enquiryId ||
        engagement.clientAccountId !== initial.clientAccountId ||
        engagement.professionalAccountId !== account.id
      )
        throw new MarketplaceEngagementWorkflowError('unavailable')
      const adminRows = await tx
        .select({ authSubject: admins.authSubject })
        .from(admins)
        .where(
          sql`${admins.authSubject} IN (${professional.authSubject}, ${client.authSubject})`,
        )
      const hasAdmin = (subject: string) =>
        adminRows.some((row) => row.authSubject === subject)
      const [latestProgress] = await tx
        .select({ detail: marketplaceEngagementEvents.detail })
        .from(marketplaceEngagementEvents)
        .where(
          and(
            eq(marketplaceEngagementEvents.engagementId, engagementId),
            eq(marketplaceEngagementEvents.action, 'progress_updated'),
          ),
        )
        .orderBy(
          desc(marketplaceEngagementEvents.createdAt),
          desc(marketplaceEngagementEvents.id),
        )
        .limit(1)
      const snapshot = (row: typeof professional | typeof client) => ({
        identity: { id: row.authSubject, emailVerified: row.emailVerified },
        account: row,
        hasAdministratorRecord: hasAdmin(row.authSubject),
      })
      return run({
        professional: snapshot(professional),
        client: snapshot(client),
        enquiry,
        engagement,
        latestProgressDetail: latestProgress?.detail ?? null,
        async save(values) {
          const [updated] = await tx
            .update(marketplaceEngagements)
            .set({ status: values.nextStatus, updatedAt: new Date() })
            .where(
              and(
                eq(marketplaceEngagements.id, engagementId),
                eq(marketplaceEngagements.professionalAccountId, account.id),
                eq(marketplaceEngagements.status, values.previousStatus),
              ),
            )
            .returning({ id: marketplaceEngagements.id })
          if (!updated) throw new MarketplaceEngagementWorkflowError('conflict')
          await tx.insert(marketplaceEngagementEvents).values({
            engagementId,
            action: values.action,
            actorKind: 'professional',
            actorAccountId: account.id,
            previousStatus: values.previousStatus,
            nextStatus: values.nextStatus,
            detail: values.detail,
          })
        },
      })
    }),
})

export const recordProfessionalEngagementActivity = workflow
