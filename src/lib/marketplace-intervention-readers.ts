import 'server-only'

import { and, desc, eq, isNull, ne } from 'drizzle-orm'
import { authDb } from '@/db/auth-client'
import { user } from '@/db/auth-schema'
import {
  admins,
  marketplaceAccounts,
  marketplaceEngagementCancellationRequests,
  marketplaceEngagements,
  professionalAccounts,
  professionals,
} from '@/db/schema'
import { isLocalMarketplaceInterventionEnabled } from './marketplace-intervention-gate'
import { MarketplaceInterventionError } from './marketplace-intervention-policy'
import { requireAdmin } from './require-admin'
import {
  requireApprovedProfessional,
  requireClientAccount,
} from './require-marketplace-account'

function gate() {
  if (!isLocalMarketplaceInterventionEnabled())
    throw new MarketplaceInterventionError('unavailable')
}

export const marketplaceInterventionReaders = {
  async listEligibleReplacements(excludeAccountId: string) {
    gate()
    await requireAdmin()
    return authDb
      .select({ id: professionalAccounts.accountId, name: user.name })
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
      .leftJoin(admins, eq(admins.authSubject, marketplaceAccounts.authSubject))
      .where(
        and(
          eq(marketplaceAccounts.role, 'professional'),
          eq(marketplaceAccounts.status, 'active'),
          eq(user.emailVerified, true),
          eq(professionalAccounts.approvalStatus, 'approved'),
          eq(professionals.publicationStatus, 'published'),
          isNull(professionalAccounts.ownershipDisputeOpenedAt),
          isNull(admins.id),
          ne(professionalAccounts.accountId, excludeAccountId),
        ),
      )
      .limit(50)
  },
  async getAdministratorCancellationRequest(engagementId: string) {
    gate()
    await requireAdmin()
    const [row] = await authDb
      .select({
        id: marketplaceEngagementCancellationRequests.id,
        requesterKind: marketplaceEngagementCancellationRequests.requesterKind,
        reason: marketplaceEngagementCancellationRequests.reason,
        requestedAt: marketplaceEngagementCancellationRequests.requestedAt,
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
    return row ?? null
  },
  async hasParticipantCancellationRequest(
    engagementId: string,
    role: 'client' | 'professional',
  ) {
    gate()
    const account =
      role === 'client'
        ? await requireClientAccount()
        : await requireApprovedProfessional()
    const [engagement] = await authDb
      .select({ id: marketplaceEngagements.id })
      .from(marketplaceEngagements)
      .where(
        and(
          eq(marketplaceEngagements.id, engagementId),
          eq(
            role === 'client'
              ? marketplaceEngagements.clientAccountId
              : marketplaceEngagements.professionalAccountId,
            account.id,
          ),
        ),
      )
      .limit(1)
    if (!engagement) throw new MarketplaceInterventionError('unavailable')
    const [row] = await authDb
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
    return Boolean(row)
  },
  async listRecentAdministratorDecisions(engagementId: string) {
    gate()
    await requireAdmin()
    return authDb
      .select({
        status: marketplaceEngagementCancellationRequests.status,
        reason: marketplaceEngagementCancellationRequests.reason,
        decisionReason:
          marketplaceEngagementCancellationRequests.decisionReason,
        requestedAt: marketplaceEngagementCancellationRequests.requestedAt,
        decidedAt: marketplaceEngagementCancellationRequests.decidedAt,
      })
      .from(marketplaceEngagementCancellationRequests)
      .where(
        eq(
          marketplaceEngagementCancellationRequests.engagementId,
          engagementId,
        ),
      )
      .orderBy(desc(marketplaceEngagementCancellationRequests.requestedAt))
      .limit(20)
  },
}
