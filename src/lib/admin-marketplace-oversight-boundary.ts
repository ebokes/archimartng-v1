import 'server-only'

import { MarketplaceAccountServiceError } from './marketplace-account-resolver'
import { isLocalEnquiryWorkflowEnabled } from './phase2-enquiry-gate'

export function adminEnquirySourceLabel(v2EnquiryId: string | null) {
  return v2EnquiryId ? 'Authenticated V2 link' : 'Anonymous V1 enquiry'
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isLocalMarketplaceOversightEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return isLocalEnquiryWorkflowEnabled(env)
}

export const adminMarketplaceOversightNavigation = [
  {
    href: '/admin/marketplace-oversight/enquiries',
    title: 'Authenticated V2 enquiries',
    description:
      'Review account-linked status, assignment and response history.',
  },
  {
    href: '/admin/marketplace-oversight/engagements',
    title: 'V2 engagements',
    description:
      'Inspect participant links, activity and conversation anchors.',
  },
] as const

export async function authorizeAdminMarketplaceOversightIndex(deps: {
  enabled: () => boolean
  requireAdministrator: () => Promise<unknown>
}) {
  if (!deps.enabled()) return false
  await deps.requireAdministrator()
  return true
}

export type AdminEnquiry = {
  id: string
  clientAccountId: string
  clientName: string
  assignedProfessionalAccountId: string | null
  professionalName: string | null
  status: string
  createdAt: Date
}

export type AdminEngagement = {
  id: string
  enquiryId: string
  clientAccountId: string
  clientName: string
  professionalAccountId: string
  professionalName: string
  status: string
  createdAt: Date
  updatedAt: Date
  conversationId: string | null
  conversationCreatedAt: Date | null
}

export type AdminFlowEvent = {
  id: string
  action: string
  actorKind: string
  actorAccountId: string | null
  actorAdminName: string | null
  previousStatus: string | null
  nextStatus: string
  previousProfessionalAccountId?: string | null
  assignedProfessionalAccountId?: string | null
  reason: string | null
  detail?: string | null
  createdAt: Date
}

type Dependencies = {
  requireAdministrator: () => Promise<unknown>
  enabled: () => boolean
  listEnquiries: () => Promise<AdminEnquiry[]>
  getEnquiry: (id: string) => Promise<AdminEnquiry | null>
  listEnquiryEvents: (id: string) => Promise<AdminFlowEvent[]>
  listEngagements: () => Promise<AdminEngagement[]>
  getEngagement: (id: string) => Promise<AdminEngagement | null>
  listEngagementEvents: (id: string) => Promise<AdminFlowEvent[]>
}

export function createAdminMarketplaceOversight(deps: Dependencies) {
  async function authorize() {
    await deps.requireAdministrator()
    if (!deps.enabled()) return false
    return true
  }

  async function read<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation()
    } catch {
      throw new MarketplaceAccountServiceError()
    }
  }

  return {
    async listEnquiries() {
      if (!(await authorize())) return null
      return read(deps.listEnquiries)
    },
    async getEnquiry(id: string) {
      if (!(await authorize()) || !uuid.test(id)) return null
      const enquiry = await read(() => deps.getEnquiry(id))
      if (!enquiry) return null
      const events = await read(() => deps.listEnquiryEvents(id))
      return { enquiry, events: events.reverse() }
    },
    async listEngagements() {
      if (!(await authorize())) return null
      return read(deps.listEngagements)
    },
    async getEngagement(id: string) {
      if (!(await authorize()) || !uuid.test(id)) return null
      const engagement = await read(() => deps.getEngagement(id))
      if (!engagement) return null
      const events = await read(() => deps.listEngagementEvents(id))
      return { engagement, events: events.reverse() }
    },
  }
}
