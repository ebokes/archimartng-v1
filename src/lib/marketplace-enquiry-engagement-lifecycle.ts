import 'server-only'

export type MarketplaceEnquiryStatus =
  | 'new'
  | 'pending_professional_response'
  | 'accepted'
  | 'declined'
  | 'cancelled'

export type MarketplaceEngagementStatus =
  | 'accepted'
  | 'in_progress'
  | 'completion_proposed'
  | 'completed'
  | 'disputed'
  | 'administratively_closed'

export type MarketplaceFlowActor =
  | { kind: 'client' }
  | { kind: 'professional' }
  | { kind: 'administrator'; adminId: string }
  | { kind: 'server_assignment' }

export class MarketplaceFlowError extends Error {
  constructor(
    readonly code: 'forbidden' | 'invalid_transition' | 'missing_reason',
  ) {
    super(code)
    this.name = 'MarketplaceFlowError'
  }
}

function requireAdministratorReason(
  actor: MarketplaceFlowActor,
  reason: string | undefined,
): void {
  // The caller must obtain adminId from requireAdmin(), not submitted fields.
  if (actor.kind !== 'administrator' || !actor.adminId.trim())
    throw new MarketplaceFlowError('forbidden')
  if (!reason?.trim()) throw new MarketplaceFlowError('missing_reason')
}

// Call after re-reading the current row and authorizing the actor and assignment.
// The server_assignment actor is reserved for a server-verified published target.
export function transitionMarketplaceEnquiry(input: {
  current: MarketplaceEnquiryStatus
  next: MarketplaceEnquiryStatus
  actor: MarketplaceFlowActor
  reason?: string
}): { status: MarketplaceEnquiryStatus; engagementEligible: boolean } {
  const { current, next, actor } = input
  if (current === next) throw new MarketplaceFlowError('invalid_transition')

  if (current === 'new' && next === 'pending_professional_response') {
    if (actor.kind === 'administrator') {
      requireAdministratorReason(actor, input.reason)
    } else if (actor.kind !== 'server_assignment') {
      throw new MarketplaceFlowError('forbidden')
    }
  } else if (
    current === 'pending_professional_response' &&
    (next === 'accepted' || next === 'declined')
  ) {
    if (actor.kind !== 'professional')
      throw new MarketplaceFlowError('forbidden')
  } else if (
    current === 'declined' &&
    next === 'pending_professional_response'
  ) {
    requireAdministratorReason(actor, input.reason)
  } else if (
    (current === 'new' || current === 'pending_professional_response') &&
    next === 'cancelled'
  ) {
    if (actor.kind === 'administrator')
      requireAdministratorReason(actor, input.reason)
    else if (actor.kind !== 'client')
      throw new MarketplaceFlowError('forbidden')
    else if (!input.reason?.trim())
      throw new MarketplaceFlowError('missing_reason')
  } else {
    throw new MarketplaceFlowError('invalid_transition')
  }

  return { status: next, engagementEligible: next === 'accepted' }
}

// A progress event may be recorded without a status change while in_progress;
// it is a separate operation from these status transitions.
export function transitionMarketplaceEngagement(input: {
  current: MarketplaceEngagementStatus
  next: MarketplaceEngagementStatus
  actor: MarketplaceFlowActor
  reason?: string
}): MarketplaceEngagementStatus {
  const { current, next, actor } = input
  if (current === next) throw new MarketplaceFlowError('invalid_transition')

  if (
    (current === 'accepted' && next === 'in_progress') ||
    (current === 'in_progress' && next === 'completion_proposed')
  ) {
    if (actor.kind !== 'professional')
      throw new MarketplaceFlowError('forbidden')
  } else if (current === 'completion_proposed' && next === 'completed') {
    if (actor.kind !== 'client') throw new MarketplaceFlowError('forbidden')
  } else if (
    (current === 'accepted' ||
      current === 'in_progress' ||
      current === 'completion_proposed' ||
      current === 'completed') &&
    next === 'disputed'
  ) {
    if (actor.kind !== 'client' && actor.kind !== 'professional')
      throw new MarketplaceFlowError('forbidden')
    if (!input.reason?.trim()) throw new MarketplaceFlowError('missing_reason')
  } else if (
    current === 'disputed' &&
    (next === 'accepted' ||
      next === 'in_progress' ||
      next === 'completion_proposed' ||
      next === 'completed')
  ) {
    requireAdministratorReason(actor, input.reason)
  } else if (
    (current === 'accepted' ||
      current === 'in_progress' ||
      current === 'completion_proposed' ||
      current === 'disputed') &&
    next === 'administratively_closed'
  ) {
    requireAdministratorReason(actor, input.reason)
  } else {
    throw new MarketplaceFlowError('invalid_transition')
  }

  return next
}
