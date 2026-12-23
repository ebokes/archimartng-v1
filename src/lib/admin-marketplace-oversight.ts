import 'server-only'

import { desc, eq } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { authDb } from '@/db/auth-client'
import { user } from '@/db/auth-schema'
import {
  admins,
  marketplaceAccounts,
  marketplaceConversations,
  marketplaceEngagementEvents,
  marketplaceEngagements,
  marketplaceEnquiries,
  marketplaceEnquiryEvents,
} from '@/db/schema'
import {
  createAdminMarketplaceOversight,
  isLocalMarketplaceOversightEnabled,
} from './admin-marketplace-oversight-boundary'
import { requireAdmin } from './require-admin'

export { isLocalMarketplaceOversightEnabled }

const client = alias(marketplaceAccounts, 'oversight_client')
const professional = alias(marketplaceAccounts, 'oversight_professional')
const clientUser = alias(user, 'oversight_client_user')
const professionalUser = alias(user, 'oversight_professional_user')

const enquiryFields = {
  id: marketplaceEnquiries.enquiryId,
  clientAccountId: marketplaceEnquiries.clientAccountId,
  clientName: clientUser.name,
  assignedProfessionalAccountId:
    marketplaceEnquiries.assignedProfessionalAccountId,
  professionalName: professionalUser.name,
  status: marketplaceEnquiries.status,
  createdAt: marketplaceEnquiries.createdAt,
}

function enquiryQuery() {
  return authDb
    .select(enquiryFields)
    .from(marketplaceEnquiries)
    .innerJoin(client, eq(client.id, marketplaceEnquiries.clientAccountId))
    .innerJoin(clientUser, eq(clientUser.id, client.authSubject))
    .leftJoin(
      professional,
      eq(professional.id, marketplaceEnquiries.assignedProfessionalAccountId),
    )
    .leftJoin(
      professionalUser,
      eq(professionalUser.id, professional.authSubject),
    )
}

const engagementFields = {
  id: marketplaceEngagements.id,
  enquiryId: marketplaceEngagements.enquiryId,
  clientAccountId: marketplaceEngagements.clientAccountId,
  clientName: clientUser.name,
  professionalAccountId: marketplaceEngagements.professionalAccountId,
  professionalName: professionalUser.name,
  status: marketplaceEngagements.status,
  createdAt: marketplaceEngagements.createdAt,
  updatedAt: marketplaceEngagements.updatedAt,
  conversationId: marketplaceConversations.id,
  conversationCreatedAt: marketplaceConversations.createdAt,
}

function engagementQuery() {
  return authDb
    .select(engagementFields)
    .from(marketplaceEngagements)
    .innerJoin(client, eq(client.id, marketplaceEngagements.clientAccountId))
    .innerJoin(clientUser, eq(clientUser.id, client.authSubject))
    .innerJoin(
      professional,
      eq(professional.id, marketplaceEngagements.professionalAccountId),
    )
    .innerJoin(
      professionalUser,
      eq(professionalUser.id, professional.authSubject),
    )
    .leftJoin(
      marketplaceConversations,
      eq(marketplaceConversations.engagementId, marketplaceEngagements.id),
    )
}

export const adminMarketplaceOversight = createAdminMarketplaceOversight({
  requireAdministrator: requireAdmin,
  enabled: isLocalMarketplaceOversightEnabled,
  listEnquiries: () =>
    enquiryQuery().orderBy(desc(marketplaceEnquiries.createdAt)).limit(50),
  getEnquiry: async (id) => {
    const [row] = await enquiryQuery()
      .where(eq(marketplaceEnquiries.enquiryId, id))
      .limit(1)
    return row ?? null
  },
  listEnquiryEvents: (id) =>
    authDb
      .select({
        id: marketplaceEnquiryEvents.id,
        action: marketplaceEnquiryEvents.action,
        actorKind: marketplaceEnquiryEvents.actorKind,
        actorAccountId: marketplaceEnquiryEvents.actorAccountId,
        actorAdminName: admins.name,
        previousStatus: marketplaceEnquiryEvents.previousStatus,
        nextStatus: marketplaceEnquiryEvents.nextStatus,
        previousProfessionalAccountId:
          marketplaceEnquiryEvents.previousProfessionalAccountId,
        assignedProfessionalAccountId:
          marketplaceEnquiryEvents.assignedProfessionalAccountId,
        reason: marketplaceEnquiryEvents.reason,
        createdAt: marketplaceEnquiryEvents.createdAt,
      })
      .from(marketplaceEnquiryEvents)
      .leftJoin(admins, eq(admins.id, marketplaceEnquiryEvents.actorAdminId))
      .where(eq(marketplaceEnquiryEvents.enquiryId, id))
      .orderBy(
        desc(marketplaceEnquiryEvents.createdAt),
        desc(marketplaceEnquiryEvents.id),
      )
      .limit(100),
  listEngagements: () =>
    engagementQuery().orderBy(desc(marketplaceEngagements.createdAt)).limit(50),
  getEngagement: async (id) => {
    const [row] = await engagementQuery()
      .where(eq(marketplaceEngagements.id, id))
      .limit(1)
    return row ?? null
  },
  listEngagementEvents: (id) =>
    authDb
      .select({
        id: marketplaceEngagementEvents.id,
        action: marketplaceEngagementEvents.action,
        actorKind: marketplaceEngagementEvents.actorKind,
        actorAccountId: marketplaceEngagementEvents.actorAccountId,
        actorAdminName: admins.name,
        previousStatus: marketplaceEngagementEvents.previousStatus,
        nextStatus: marketplaceEngagementEvents.nextStatus,
        reason: marketplaceEngagementEvents.reason,
        detail: marketplaceEngagementEvents.detail,
        createdAt: marketplaceEngagementEvents.createdAt,
      })
      .from(marketplaceEngagementEvents)
      .leftJoin(admins, eq(admins.id, marketplaceEngagementEvents.actorAdminId))
      .where(eq(marketplaceEngagementEvents.engagementId, id))
      .orderBy(
        desc(marketplaceEngagementEvents.createdAt),
        desc(marketplaceEngagementEvents.id),
      )
      .limit(100),
})
