import 'server-only'

import {
  authorizeAutomaticProfessionalAssignment,
  authorizeClientEngagementAccess,
  authorizeClientEnquiryAccess,
  authorizeProfessionalEngagementAccess,
  type LinkedEngagement,
  type LinkedEnquiry,
  type MarketplaceParticipant,
} from './marketplace-enquiry-engagement-authorization'
import {
  transitionMarketplaceEngagement,
  transitionMarketplaceEnquiry,
  type MarketplaceEngagementStatus,
} from './marketplace-enquiry-engagement-lifecycle'

export class MarketplaceInterventionError extends Error {
  constructor(readonly code: 'invalid' | 'conflict' | 'unavailable') {
    super('Marketplace intervention unavailable')
    this.name = 'MarketplaceInterventionError'
  }
}

export function interventionReason(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 2000)
    throw new MarketplaceInterventionError('invalid')
  return value.trim()
}

export function planEnquiryReassignment(input: {
  adminId: string
  enquiry: LinkedEnquiry
  replacement: MarketplaceParticipant
  target: {
    id: string
    publicationStatus: string
    ownerAccountId: string | null
    ownershipDisputeOpen: boolean
  }
  reason: string
}) {
  const reason = interventionReason(input.reason)
  if (
    !input.adminId ||
    input.enquiry.status !== 'declined' ||
    input.enquiry.assignedProfessionalAccountId ===
      input.replacement.account?.id
  )
    throw new MarketplaceInterventionError('conflict')
  authorizeAutomaticProfessionalAssignment(input.replacement, input.target)
  transitionMarketplaceEnquiry({
    current: input.enquiry.status,
    next: 'pending_professional_response',
    actor: { kind: 'administrator', adminId: input.adminId },
    reason,
  })
  return {
    previousProfessionalAccountId: input.enquiry.assignedProfessionalAccountId,
    nextProfessionalAccountId: input.replacement.account!.id,
    reason,
  }
}

export function planClientEnquiryCancellation(input: {
  client: MarketplaceParticipant
  enquiry: LinkedEnquiry
  hasEngagement: boolean
  reason: string
}) {
  const reason = interventionReason(input.reason)
  authorizeClientEnquiryAccess(input.client, input.enquiry)
  if (input.hasEngagement) throw new MarketplaceInterventionError('conflict')
  transitionMarketplaceEnquiry({
    current: input.enquiry.status,
    next: 'cancelled',
    actor: { kind: 'client' },
    reason,
  })
  return {
    previousStatus: input.enquiry.status,
    nextStatus: 'cancelled' as const,
    reason,
  }
}

export function authorizeEngagementRequester(
  requester: MarketplaceParticipant,
  engagement: LinkedEngagement,
): 'client' | 'professional' {
  if (requester.account?.role === 'client') {
    authorizeClientEngagementAccess(requester, engagement)
    return 'client'
  }
  authorizeProfessionalEngagementAccess(requester, engagement)
  return 'professional'
}

export function planEngagementCancellationRequest(input: {
  requester: MarketplaceParticipant
  engagement: LinkedEngagement
  pendingRequest: boolean
  reason: string
}) {
  const reason = interventionReason(input.reason)
  const requesterKind = authorizeEngagementRequester(
    input.requester,
    input.engagement,
  )
  if (
    input.pendingRequest ||
    !['accepted', 'in_progress', 'completion_proposed'].includes(
      input.engagement.status,
    )
  )
    throw new MarketplaceInterventionError('conflict')
  return { requesterKind, reason, status: input.engagement.status }
}

export function planDisputeInitiation(input: {
  requester: MarketplaceParticipant
  engagement: LinkedEngagement
  reason: string
}) {
  const reason = interventionReason(input.reason)
  const requesterKind = authorizeEngagementRequester(
    input.requester,
    input.engagement,
  )
  transitionMarketplaceEngagement({
    current: input.engagement.status,
    next: 'disputed',
    actor: { kind: requesterKind },
    reason,
  })
  return {
    previousStatus: input.engagement.status,
    nextStatus: 'disputed' as const,
    requesterKind,
    reason,
  }
}

export function planDisputeResolution(input: {
  adminId: string
  engagement: LinkedEngagement
  disputedFrom: MarketplaceEngagementStatus | null
  outcome: 'resume' | 'close'
  reason: string
}) {
  const reason = interventionReason(input.reason)
  if (!input.adminId || input.engagement.status !== 'disputed')
    throw new MarketplaceInterventionError('conflict')
  const nextStatus =
    input.outcome === 'close' ? 'administratively_closed' : input.disputedFrom
  if (
    !nextStatus ||
    (input.outcome === 'resume' &&
      input.disputedFrom === 'administratively_closed') ||
    ![
      'accepted',
      'in_progress',
      'completion_proposed',
      'completed',
      'administratively_closed',
    ].includes(nextStatus)
  )
    throw new MarketplaceInterventionError('conflict')
  transitionMarketplaceEngagement({
    current: 'disputed',
    next: nextStatus,
    actor: { kind: 'administrator', adminId: input.adminId },
    reason,
  })
  return {
    nextStatus,
    reason,
    action:
      input.outcome === 'resume'
        ? ('dispute_resolved' as const)
        : ('administratively_closed' as const),
  }
}

export function planAdministrativeClosure(input: {
  adminId: string
  engagement: LinkedEngagement
  pendingCancellation: boolean
  reason: string
}) {
  const reason = interventionReason(input.reason)
  if (!input.adminId || input.pendingCancellation)
    throw new MarketplaceInterventionError('conflict')
  transitionMarketplaceEngagement({
    current: input.engagement.status,
    next: 'administratively_closed',
    actor: { kind: 'administrator', adminId: input.adminId },
    reason,
  })
  return {
    previousStatus: input.engagement.status,
    nextStatus: 'administratively_closed' as const,
    reason,
  }
}

export function planCancellationDecision(input: {
  adminId: string
  engagement: LinkedEngagement
  requestStatus: 'pending' | 'approved' | 'declined'
  outcome: 'approve_close' | 'decline_keep_open'
  reason: string
}) {
  const reason = interventionReason(input.reason)
  if (
    !input.adminId ||
    input.requestStatus !== 'pending' ||
    !['accepted', 'in_progress', 'completion_proposed'].includes(
      input.engagement.status,
    )
  )
    throw new MarketplaceInterventionError('conflict')
  if (input.outcome === 'approve_close') {
    transitionMarketplaceEngagement({
      current: input.engagement.status,
      next: 'administratively_closed',
      actor: { kind: 'administrator', adminId: input.adminId },
      reason,
    })
  }
  return {
    reason,
    nextStatus:
      input.outcome === 'approve_close'
        ? ('administratively_closed' as const)
        : input.engagement.status,
    action:
      input.outcome === 'approve_close'
        ? ('cancellation_approved' as const)
        : ('cancellation_declined' as const),
    requestStatus:
      input.outcome === 'approve_close'
        ? ('approved' as const)
        : ('declined' as const),
  }
}
