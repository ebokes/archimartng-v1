import 'server-only'

import {
  authorizeClientEngagementAccess,
  authorizeProfessionalEngagementAccess,
  MarketplaceFlowAccessError,
  type LinkedEngagement,
  type MarketplaceParticipant,
} from './marketplace-enquiry-engagement-authorization'
import { MarketplaceAccountServiceError } from './marketplace-account-resolver'

export type EngagementSummary = LinkedEngagement & { createdAt: Date }
type StoredEvent = {
  engagementId: string
  action: string
  actorKind: string
  nextStatus: string
  detail: string | null
  createdAt: Date
}
type Account = NonNullable<MarketplaceParticipant['account']>
type ReaderDependencies = {
  requireClient: () => Promise<Account>
  requireProfessional: () => Promise<Account>
  listClient: (accountId: string) => Promise<EngagementSummary[]>
  listProfessional: (accountId: string) => Promise<EngagementSummary[]>
  getClient: (
    accountId: string,
    id: string,
  ) => Promise<EngagementSummary | null>
  getProfessional: (
    accountId: string,
    id: string,
  ) => Promise<EngagementSummary | null>
  listEvents: (id: string) => Promise<StoredEvent[]>
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function participant(account: Account): MarketplaceParticipant {
  return {
    identity: { id: account.authSubject, emailVerified: true },
    account,
    hasAdministratorRecord: false,
  }
}

async function read<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch {
    throw new MarketplaceAccountServiceError()
  }
}

export function createMarketplaceEngagementReaders(deps: ReaderDependencies) {
  async function list(role: 'client' | 'professional') {
    const account =
      role === 'client'
        ? await deps.requireClient()
        : await deps.requireProfessional()
    const rows = await read(() =>
      role === 'client'
        ? deps.listClient(account.id)
        : deps.listProfessional(account.id),
    )
    for (const row of rows) {
      if (role === 'client')
        authorizeClientEngagementAccess(participant(account), row)
      else authorizeProfessionalEngagementAccess(participant(account), row)
    }
    return rows
  }

  async function detail(role: 'client' | 'professional', id: string) {
    if (!uuid.test(id)) throw new MarketplaceFlowAccessError(403)
    const account =
      role === 'client'
        ? await deps.requireClient()
        : await deps.requireProfessional()
    const engagement = await read(() =>
      role === 'client'
        ? deps.getClient(account.id, id)
        : deps.getProfessional(account.id, id),
    )
    if (role === 'client')
      authorizeClientEngagementAccess(participant(account), engagement)
    else authorizeProfessionalEngagementAccess(participant(account), engagement)
    const events = await read(() => deps.listEvents(id))
    if (events.some((event) => event.engagementId !== id))
      throw new MarketplaceAccountServiceError()
    return {
      engagement: engagement!,
      events: events.map(
        ({ action, actorKind, nextStatus, detail, createdAt }) => ({
          action,
          actorKind,
          nextStatus,
          detail:
            actorKind === 'professional' &&
            (action === 'progress_updated' || action === 'completion_proposed')
              ? detail
              : null,
          createdAt,
        }),
      ),
    }
  }

  return {
    listClient: () => list('client'),
    listProfessional: () => list('professional'),
    getClient: (id: string) => detail('client', id),
    getProfessional: (id: string) => detail('professional', id),
  }
}
