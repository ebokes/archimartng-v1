import 'server-only'

import {
  authorizeAdministratorOversight,
  authorizeAssignedProfessionalEnquiryAccess,
  authorizeClientEngagementAccess,
  authorizeClientEnquiryAccess,
  authorizeProfessionalEngagementAccess,
  MarketplaceFlowAccessError,
  type LinkedEngagement,
  type LinkedEnquiry,
  type MarketplaceParticipant,
} from './marketplace-enquiry-engagement-authorization'
import { MarketplaceAccountServiceError } from './marketplace-account-resolver'

type Account = NonNullable<MarketplaceParticipant['account']>
type EnquiryRow = LinkedEnquiry & { createdAt: Date; message?: string }
type EngagementRow = LinkedEngagement & { createdAt: Date }
type EventRow = {
  id: string
  action: string
  actorKind: string
  actorAccountId: string | null
  actorAdminId: string | null
  previousStatus: string | null
  nextStatus: string
  reason: string | null
  createdAt: Date
}

type Dependencies = {
  requireClient: () => Promise<Account>
  requireProfessional: () => Promise<Account>
  requireAdministrator: () => Promise<{ id: string }>
  listClientEnquiries: (accountId: string) => Promise<EnquiryRow[]>
  listProfessionalEnquiries: (accountId: string) => Promise<EnquiryRow[]>
  listAdministratorEnquiries: () => Promise<EnquiryRow[]>
  listClientEngagements: (accountId: string) => Promise<EngagementRow[]>
  listProfessionalEngagements: (accountId: string) => Promise<EngagementRow[]>
  listAdministratorEngagements: () => Promise<EngagementRow[]>
  listAdministratorEnquiryEvents: (enquiryId: string) => Promise<EventRow[]>
  listAdministratorEngagementEvents: (
    engagementId: string,
  ) => Promise<EventRow[]>
}

function participant(account: Account): MarketplaceParticipant {
  // requireClient/requireProfessional already checked the validated Better Auth
  // session, verified email, active state and absence of an admins record.
  return {
    identity: { id: account.authSubject, emailVerified: true },
    account,
    hasAdministratorRecord: false,
  }
}

async function query<T>(read: () => Promise<T>): Promise<T> {
  try {
    return await read()
  } catch {
    throw new MarketplaceAccountServiceError()
  }
}

export function createMarketplaceFlowReaders(dependencies: Dependencies) {
  return {
    async listOwnClientEnquiries(): Promise<EnquiryRow[]> {
      const account = await dependencies.requireClient()
      const rows = await query(() =>
        dependencies.listClientEnquiries(account.id),
      )
      for (const row of rows)
        authorizeClientEnquiryAccess(participant(account), row)
      return rows
    },
    async listAssignedProfessionalEnquiries(): Promise<EnquiryRow[]> {
      const account = await dependencies.requireProfessional()
      const rows = await query(() =>
        dependencies.listProfessionalEnquiries(account.id),
      )
      for (const row of rows)
        authorizeAssignedProfessionalEnquiryAccess(participant(account), row)
      return rows
    },
    async listOwnClientEngagements(): Promise<EngagementRow[]> {
      const account = await dependencies.requireClient()
      const rows = await query(() =>
        dependencies.listClientEngagements(account.id),
      )
      for (const row of rows)
        authorizeClientEngagementAccess(participant(account), row)
      return rows
    },
    async listAssignedProfessionalEngagements(): Promise<EngagementRow[]> {
      const account = await dependencies.requireProfessional()
      const rows = await query(() =>
        dependencies.listProfessionalEngagements(account.id),
      )
      for (const row of rows)
        authorizeProfessionalEngagementAccess(participant(account), row)
      return rows
    },
    async listAdministratorEnquiries(): Promise<EnquiryRow[]> {
      const admin = await dependencies.requireAdministrator()
      authorizeAdministratorOversight({ id: admin.id, isActive: true })
      return query(dependencies.listAdministratorEnquiries)
    },
    async listAdministratorEngagements(): Promise<EngagementRow[]> {
      const admin = await dependencies.requireAdministrator()
      authorizeAdministratorOversight({ id: admin.id, isActive: true })
      return query(dependencies.listAdministratorEngagements)
    },
    async listAdministratorEnquiryEvents(
      enquiryId: string,
    ): Promise<EventRow[]> {
      const admin = await dependencies.requireAdministrator()
      authorizeAdministratorOversight({ id: admin.id, isActive: true })
      if (!enquiryId) throw new MarketplaceFlowAccessError(403)
      return query(() => dependencies.listAdministratorEnquiryEvents(enquiryId))
    },
    async listAdministratorEngagementEvents(
      engagementId: string,
    ): Promise<EventRow[]> {
      const admin = await dependencies.requireAdministrator()
      authorizeAdministratorOversight({ id: admin.id, isActive: true })
      if (!engagementId) throw new MarketplaceFlowAccessError(403)
      return query(() =>
        dependencies.listAdministratorEngagementEvents(engagementId),
      )
    },
  }
}
