import 'server-only'

import { and, desc, eq } from 'drizzle-orm'
import { authDb } from '@/db/auth-client'
import {
  admins,
  marketplaceAccountClosureRequests,
  professionalAccounts,
  professionalProfileDisputeEvents,
  professionals,
} from '@/db/schema'
import {
  isLocalClosureManagementEnabled,
  isLocalDisputeManagementEnabled,
} from './marketplace-account-management-gates'
import { requireMarketplaceStatus } from './require-marketplace-account'
import { requireAdmin } from './require-admin'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function getOwnClosureRequest() {
  if (!isLocalClosureManagementEnabled()) return null
  const account = await requireMarketplaceStatus()
  const [request] = await authDb
    .select({
      id: marketplaceAccountClosureRequests.id,
      requestedAt: marketplaceAccountClosureRequests.requestedAt,
    })
    .from(marketplaceAccountClosureRequests)
    .where(
      and(
        eq(marketplaceAccountClosureRequests.accountId, account.id),
        eq(marketplaceAccountClosureRequests.status, 'pending'),
      ),
    )
    .limit(1)
  return {
    pending: Boolean(request),
    requestedAt: request?.requestedAt ?? null,
  }
}

export async function getAdminClosureRequests(accountId: string) {
  await requireAdmin()
  if (!isLocalClosureManagementEnabled() || !uuid.test(accountId)) return []
  return authDb
    .select({
      id: marketplaceAccountClosureRequests.id,
      status: marketplaceAccountClosureRequests.status,
      requestedAt: marketplaceAccountClosureRequests.requestedAt,
      decidedAt: marketplaceAccountClosureRequests.decidedAt,
      decisionReason: marketplaceAccountClosureRequests.decisionReason,
      actorName: admins.name,
    })
    .from(marketplaceAccountClosureRequests)
    .leftJoin(
      admins,
      eq(admins.id, marketplaceAccountClosureRequests.decidedByAdminId),
    )
    .where(eq(marketplaceAccountClosureRequests.accountId, accountId))
    .orderBy(desc(marketplaceAccountClosureRequests.requestedAt))
    .limit(50)
}

export async function getAdminDisputeDetails(accountId: string) {
  await requireAdmin()
  if (!isLocalDisputeManagementEnabled() || !uuid.test(accountId)) return null
  const [owner] = await authDb
    .select({
      profileId: professionalAccounts.profileId,
      heldAt: professionalAccounts.ownershipDisputeOpenedAt,
      profileName: professionals.displayName,
    })
    .from(professionalAccounts)
    .leftJoin(
      professionals,
      eq(professionals.id, professionalAccounts.profileId),
    )
    .where(eq(professionalAccounts.accountId, accountId))
    .limit(1)
  if (!owner?.profileId) return null
  const events = await authDb
    .select({
      id: professionalProfileDisputeEvents.id,
      action: professionalProfileDisputeEvents.action,
      reason: professionalProfileDisputeEvents.reason,
      createdAt: professionalProfileDisputeEvents.createdAt,
      actorName: admins.name,
    })
    .from(professionalProfileDisputeEvents)
    .innerJoin(
      admins,
      eq(admins.id, professionalProfileDisputeEvents.actorAdminId),
    )
    .where(eq(professionalProfileDisputeEvents.accountId, accountId))
    .orderBy(desc(professionalProfileDisputeEvents.createdAt))
    .limit(50)
  return { ...owner, events }
}
