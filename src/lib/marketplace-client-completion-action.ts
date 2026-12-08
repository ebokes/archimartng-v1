import 'server-only'

import { MarketplaceAccountAccessError } from './marketplace-account-authorization'
import { MarketplaceFlowAccessError } from './marketplace-enquiry-engagement-authorization'
import { hasUnexpectedEnquiryActionFields } from './marketplace-enquiry-action-fields'

export type ConfirmationState = {
  status: 'idle' | 'error' | 'saved'
  message: string
  attempt: number
}

type CommittedDetail = {
  engagement: { status: string }
  events: Array<{ action: string; actorKind: string; nextStatus: string }>
}

type Dependencies = {
  enabled: () => boolean
  confirm: (engagementId: string) => Promise<void>
  readCommitted: (engagementId: string) => Promise<CommittedDetail>
  revalidate: (engagementId: string) => void
  refresh: () => void
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function errorState(attempt: number, message: string): ConfirmationState {
  return { status: 'error', message, attempt }
}

export function createClientCompletionAction(deps: Dependencies) {
  return async function confirmCompletionAction(
    previous: ConfirmationState,
    formData: FormData,
  ): Promise<ConfirmationState> {
    const attempt = previous.attempt + 1
    if (!deps.enabled()) return errorState(attempt, 'This page is unavailable.')
    if (previous.status === 'saved') return previous
    if (hasUnexpectedEnquiryActionFields(formData, ['engagementId']))
      return errorState(attempt, 'Invalid confirmation. Refresh and try again.')
    const engagementId = formData.get('engagementId')
    if (typeof engagementId !== 'string' || !uuid.test(engagementId))
      return errorState(attempt, 'Invalid confirmation. Refresh and try again.')

    try {
      await deps.confirm(engagementId)
      // A resolved transaction is followed by a fresh, owner-scoped read. A
      // transient read failure may show an error after a commit, so the UI
      // always asks the Client to refresh before any further attempt.
      const detail = await deps.readCommitted(engagementId)
      if (
        detail.engagement.status !== 'completed' ||
        !detail.events.some(
          (event) =>
            event.action === 'completed' &&
            event.actorKind === 'client' &&
            event.nextStatus === 'completed',
        )
      )
        return errorState(
          attempt,
          'Completion status is unconfirmed. Refresh and review before trying again.',
        )
      deps.revalidate(engagementId)
      deps.refresh()
      return { status: 'saved', message: 'Completion confirmed.', attempt }
    } catch (error) {
      if (
        (error instanceof MarketplaceAccountAccessError ||
          error instanceof MarketplaceFlowAccessError) &&
        error.status === 401
      )
        return errorState(
          attempt,
          'Please sign in and review this engagement again.',
        )
      return errorState(
        attempt,
        'Could not confirm completion. Refresh and review the current status.',
      )
    }
  }
}
