import 'server-only'

import type {
  MarketplaceAccountRecord,
  MarketplaceIdentity,
} from './marketplace-account-authorization'
import type {
  MarketplaceEngagementStatus,
  MarketplaceEnquiryStatus,
} from './marketplace-enquiry-engagement-lifecycle'

// Supply acting-user identity from the validated session and all account/link
// state from persisted rows. For an automatic assignee, load the Better Auth
// identity and account from the database. Submitted IDs/roles are not authority.
export type MarketplaceParticipant = {
  identity: MarketplaceIdentity | null
  account: (MarketplaceAccountRecord & { id: string }) | null
  hasAdministratorRecord: boolean
}

export type LinkedEnquiry = {
  id: string
  clientAccountId: string | null
  assignedProfessionalAccountId: string | null
  status: MarketplaceEnquiryStatus
}

export type LinkedEngagement = {
  id: string
  enquiryId: string
  clientAccountId: string
  professionalAccountId: string
  status: MarketplaceEngagementStatus
}

export class MarketplaceFlowAccessError extends Error {
  constructor(readonly status: 401 | 403) {
    super(status === 401 ? 'Unauthorized' : 'Forbidden')
    this.name = 'MarketplaceFlowAccessError'
  }
}

function requireParticipant(
  participant: MarketplaceParticipant,
  role: 'client' | 'professional',
): MarketplaceAccountRecord & { id: string } {
  const { identity, account } = participant
  if (!identity?.id) throw new MarketplaceFlowAccessError(401)
  if (
    participant.hasAdministratorRecord !== false ||
    identity.emailVerified !== true ||
    !account?.id ||
    account.authSubject !== identity.id ||
    account.status !== 'active' ||
    account.role !== role ||
    (role === 'client' && account.approvalStatus !== null) ||
    (role === 'professional' && account.approvalStatus !== 'approved')
  )
    throw new MarketplaceFlowAccessError(403)
  return account!
}

export function authorizeClientEnquirySubmission(
  participant: MarketplaceParticipant,
  target: { id: string; publicationStatus: string },
): void {
  requireParticipant(participant, 'client')
  if (!target.id || target.publicationStatus !== 'published')
    throw new MarketplaceFlowAccessError(403)
}

// An automatic assignment is only for a published professional listing with
// a trusted, current owner. Plan and unowned-listing assignments need admin review.
export function authorizeAutomaticProfessionalAssignment(
  professional: MarketplaceParticipant,
  target: {
    id: string
    publicationStatus: string
    ownerAccountId: string | null
    ownershipDisputeOpen: boolean
  },
): void {
  const account = requireParticipant(professional, 'professional')
  if (
    !target.id ||
    target.publicationStatus !== 'published' ||
    target.ownerAccountId !== account.id ||
    target.ownershipDisputeOpen !== false
  )
    throw new MarketplaceFlowAccessError(403)
}

export function authorizeClientEnquiryAccess(
  participant: MarketplaceParticipant,
  enquiry: LinkedEnquiry | null,
): void {
  const account = requireParticipant(participant, 'client')
  if (!enquiry?.id || enquiry.clientAccountId !== account.id)
    throw new MarketplaceFlowAccessError(403)
}

export function authorizeAssignedProfessionalEnquiryAccess(
  participant: MarketplaceParticipant,
  enquiry: LinkedEnquiry | null,
): void {
  const account = requireParticipant(participant, 'professional')
  if (!enquiry?.id || enquiry.assignedProfessionalAccountId !== account.id)
    throw new MarketplaceFlowAccessError(403)
}

export function authorizeProfessionalEnquiryResponse(
  participant: MarketplaceParticipant,
  enquiry: LinkedEnquiry | null,
): void {
  authorizeAssignedProfessionalEnquiryAccess(participant, enquiry)
  if (enquiry?.status !== 'pending_professional_response')
    throw new MarketplaceFlowAccessError(403)
}

export function authorizeClientEngagementAccess(
  participant: MarketplaceParticipant,
  engagement: LinkedEngagement | null,
): void {
  const account = requireParticipant(participant, 'client')
  if (!engagement?.id || engagement.clientAccountId !== account.id)
    throw new MarketplaceFlowAccessError(403)
}

export function authorizeProfessionalEngagementAccess(
  participant: MarketplaceParticipant,
  engagement: LinkedEngagement | null,
): void {
  const account = requireParticipant(participant, 'professional')
  if (!engagement?.id || engagement.professionalAccountId !== account.id)
    throw new MarketplaceFlowAccessError(403)
}

export function authorizeProfessionalProgressUpdate(
  participant: MarketplaceParticipant,
  engagement: LinkedEngagement | null,
): void {
  authorizeProfessionalEngagementAccess(participant, engagement)
  if (engagement?.status !== 'accepted' && engagement?.status !== 'in_progress')
    throw new MarketplaceFlowAccessError(403)
}

export function authorizeClientCompletionDecision(
  participant: MarketplaceParticipant,
  engagement: LinkedEngagement | null,
): void {
  authorizeClientEngagementAccess(participant, engagement)
  if (engagement?.status !== 'completion_proposed')
    throw new MarketplaceFlowAccessError(403)
}

// The caller must call requireAdmin() for every protected read and write.
// This pure check only validates the trusted result of that call.
export function authorizeAdministratorOversight(
  administrator: { id: string; isActive: boolean } | null,
): void {
  if (!administrator?.id?.trim() || administrator.isActive !== true)
    throw new MarketplaceFlowAccessError(403)
}
