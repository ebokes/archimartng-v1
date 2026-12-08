import 'server-only'

import { desc, eq } from 'drizzle-orm'
import { db } from '@/db'
import {
  marketplaceEngagementEvents,
  marketplaceEngagements,
  marketplaceEnquiries,
  marketplaceEnquiryEvents,
  enquiries,
} from '@/db/schema'
import { requireAdmin } from './require-admin'
import {
  requireApprovedProfessional,
  requireClientAccount,
} from './require-marketplace-account'
import { createMarketplaceFlowReaders } from './marketplace-flow-reader-boundary'

const enquiryFields = {
  id: marketplaceEnquiries.enquiryId,
  clientAccountId: marketplaceEnquiries.clientAccountId,
  assignedProfessionalAccountId:
    marketplaceEnquiries.assignedProfessionalAccountId,
  status: marketplaceEnquiries.status,
  createdAt: marketplaceEnquiries.createdAt,
}

const engagementFields = {
  id: marketplaceEngagements.id,
  enquiryId: marketplaceEngagements.enquiryId,
  clientAccountId: marketplaceEngagements.clientAccountId,
  professionalAccountId: marketplaceEngagements.professionalAccountId,
  status: marketplaceEngagements.status,
  createdAt: marketplaceEngagements.createdAt,
}

export const marketplaceFlowReaders = createMarketplaceFlowReaders({
  requireClient: requireClientAccount,
  requireProfessional: requireApprovedProfessional,
  requireAdministrator: requireAdmin,
  listClientEnquiries: (accountId) =>
    db
      .select(enquiryFields)
      .from(marketplaceEnquiries)
      .where(eq(marketplaceEnquiries.clientAccountId, accountId))
      .orderBy(desc(marketplaceEnquiries.createdAt))
      .limit(50),
  listProfessionalEnquiries: (accountId) =>
    db
      .select({ ...enquiryFields, message: enquiries.message })
      .from(marketplaceEnquiries)
      .innerJoin(enquiries, eq(enquiries.id, marketplaceEnquiries.enquiryId))
      .where(eq(marketplaceEnquiries.assignedProfessionalAccountId, accountId))
      .orderBy(desc(marketplaceEnquiries.createdAt))
      .limit(50),
  listAdministratorEnquiries: () =>
    db
      .select(enquiryFields)
      .from(marketplaceEnquiries)
      .orderBy(desc(marketplaceEnquiries.createdAt))
      .limit(50),
  listClientEngagements: (accountId) =>
    db
      .select(engagementFields)
      .from(marketplaceEngagements)
      .where(eq(marketplaceEngagements.clientAccountId, accountId))
      .orderBy(desc(marketplaceEngagements.createdAt))
      .limit(50),
  listProfessionalEngagements: (accountId) =>
    db
      .select(engagementFields)
      .from(marketplaceEngagements)
      .where(eq(marketplaceEngagements.professionalAccountId, accountId))
      .orderBy(desc(marketplaceEngagements.createdAt))
      .limit(50),
  listAdministratorEngagements: () =>
    db
      .select(engagementFields)
      .from(marketplaceEngagements)
      .orderBy(desc(marketplaceEngagements.createdAt))
      .limit(50),
  listAdministratorEnquiryEvents: (enquiryId) =>
    db
      .select({
        id: marketplaceEnquiryEvents.id,
        action: marketplaceEnquiryEvents.action,
        actorKind: marketplaceEnquiryEvents.actorKind,
        actorAccountId: marketplaceEnquiryEvents.actorAccountId,
        actorAdminId: marketplaceEnquiryEvents.actorAdminId,
        previousStatus: marketplaceEnquiryEvents.previousStatus,
        nextStatus: marketplaceEnquiryEvents.nextStatus,
        reason: marketplaceEnquiryEvents.reason,
        createdAt: marketplaceEnquiryEvents.createdAt,
      })
      .from(marketplaceEnquiryEvents)
      .where(eq(marketplaceEnquiryEvents.enquiryId, enquiryId))
      .orderBy(desc(marketplaceEnquiryEvents.createdAt))
      .limit(100),
  listAdministratorEngagementEvents: (engagementId) =>
    db
      .select({
        id: marketplaceEngagementEvents.id,
        action: marketplaceEngagementEvents.action,
        actorKind: marketplaceEngagementEvents.actorKind,
        actorAccountId: marketplaceEngagementEvents.actorAccountId,
        actorAdminId: marketplaceEngagementEvents.actorAdminId,
        previousStatus: marketplaceEngagementEvents.previousStatus,
        nextStatus: marketplaceEngagementEvents.nextStatus,
        reason: marketplaceEngagementEvents.reason,
        createdAt: marketplaceEngagementEvents.createdAt,
      })
      .from(marketplaceEngagementEvents)
      .where(eq(marketplaceEngagementEvents.engagementId, engagementId))
      .orderBy(desc(marketplaceEngagementEvents.createdAt))
      .limit(100),
})
