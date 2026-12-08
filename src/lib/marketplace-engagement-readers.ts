import 'server-only'

import { and, desc, eq, sql } from 'drizzle-orm'
import { db } from '@/db'
import {
  marketplaceEngagementEvents,
  marketplaceEngagements,
} from '@/db/schema'
import { createMarketplaceEngagementReaders } from './marketplace-engagement-reader-boundary'
import {
  requireApprovedProfessional,
  requireClientAccount,
} from './require-marketplace-account'

const fields = {
  id: marketplaceEngagements.id,
  enquiryId: marketplaceEngagements.enquiryId,
  clientAccountId: marketplaceEngagements.clientAccountId,
  professionalAccountId: marketplaceEngagements.professionalAccountId,
  status: marketplaceEngagements.status,
  createdAt: marketplaceEngagements.createdAt,
}

export const marketplaceEngagementReaders = createMarketplaceEngagementReaders({
  requireClient: requireClientAccount,
  requireProfessional: requireApprovedProfessional,
  listClient: (accountId) =>
    db
      .select(fields)
      .from(marketplaceEngagements)
      .where(eq(marketplaceEngagements.clientAccountId, accountId))
      .orderBy(desc(marketplaceEngagements.createdAt))
      .limit(50),
  listProfessional: (accountId) =>
    db
      .select(fields)
      .from(marketplaceEngagements)
      .where(eq(marketplaceEngagements.professionalAccountId, accountId))
      .orderBy(desc(marketplaceEngagements.createdAt))
      .limit(50),
  getClient: async (accountId, id) => {
    const [row] = await db
      .select(fields)
      .from(marketplaceEngagements)
      .where(
        and(
          eq(marketplaceEngagements.id, id),
          eq(marketplaceEngagements.clientAccountId, accountId),
        ),
      )
      .limit(1)
    return row ?? null
  },
  getProfessional: async (accountId, id) => {
    const [row] = await db
      .select(fields)
      .from(marketplaceEngagements)
      .where(
        and(
          eq(marketplaceEngagements.id, id),
          eq(marketplaceEngagements.professionalAccountId, accountId),
        ),
      )
      .limit(1)
    return row ?? null
  },
  listEvents: (id) =>
    db
      .select({
        engagementId: marketplaceEngagementEvents.engagementId,
        action: marketplaceEngagementEvents.action,
        actorKind: marketplaceEngagementEvents.actorKind,
        nextStatus: marketplaceEngagementEvents.nextStatus,
        detail: sql<
          string | null
        >`CASE WHEN ${marketplaceEngagementEvents.actorKind} = 'professional'
      AND ${marketplaceEngagementEvents.action} IN ('progress_updated', 'completion_proposed')
      THEN ${marketplaceEngagementEvents.detail} ELSE NULL END`,
        createdAt: marketplaceEngagementEvents.createdAt,
      })
      .from(marketplaceEngagementEvents)
      .where(eq(marketplaceEngagementEvents.engagementId, id))
      .orderBy(desc(marketplaceEngagementEvents.createdAt))
      .limit(100),
})
