import 'server-only'

import { hasUnexpectedEnquiryActionFields } from './marketplace-enquiry-action-fields'

export type InterventionFormState = {
  status: 'idle' | 'saved' | 'error'
  message: string
  reason: string
  replacementId?: string
  outcome?: string
  attempt: number
}

type Operation =
  | 'cancel_enquiry'
  | 'request_cancellation'
  | 'dispute'
  | 'reassign'
  | 'decide_cancellation'
  | 'resolve_dispute'
  | 'close_engagement'

type Dependencies = {
  enabled: () => boolean
  run: (
    operation: Operation,
    input: {
      id: string
      reason: string
      role: 'client' | 'professional' | 'administrator'
      replacementId?: string
      requestId?: string
      outcome?: string
    },
  ) => Promise<void>
  revalidate: (operation: Operation, id: string) => void
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const allowed: Record<Operation, readonly string[]> = {
  cancel_enquiry: ['id', 'reason', 'operation'],
  request_cancellation: ['id', 'reason', 'operation'],
  dispute: ['id', 'reason', 'operation'],
  reassign: ['id', 'reason', 'operation', 'replacementId'],
  decide_cancellation: ['id', 'reason', 'operation', 'requestId', 'outcome'],
  resolve_dispute: ['id', 'reason', 'operation', 'outcome'],
  close_engagement: ['id', 'reason', 'operation'],
}
const roles: Record<
  Operation,
  readonly ('client' | 'professional' | 'administrator')[]
> = {
  cancel_enquiry: ['client'],
  request_cancellation: ['client', 'professional'],
  dispute: ['client', 'professional'],
  reassign: ['administrator'],
  decide_cancellation: ['administrator'],
  resolve_dispute: ['administrator'],
  close_engagement: ['administrator'],
}

export function createInterventionAction(
  deps: Dependencies,
  role: 'client' | 'professional' | 'administrator',
) {
  return async function action(
    previous: InterventionFormState,
    data: FormData,
  ): Promise<InterventionFormState> {
    const reason =
      typeof data.get('reason') === 'string' ? String(data.get('reason')) : ''
    const replacementId = data.get('replacementId')
    const requestId = data.get('requestId')
    const outcome = data.get('outcome')
    const error = (message: string): InterventionFormState => ({
      status: 'error',
      message,
      reason,
      replacementId:
        typeof replacementId === 'string' ? replacementId : undefined,
      outcome: typeof outcome === 'string' ? outcome : undefined,
      attempt: previous.attempt + 1,
    })
    if (!deps.enabled()) return error('This action is unavailable.')
    const operation = data.get('operation')
    if (typeof operation !== 'string' || !Object.hasOwn(allowed, operation))
      return error('Invalid request.')
    const selected = operation as Operation
    if (
      !roles[selected].includes(role) ||
      hasUnexpectedEnquiryActionFields(data, allowed[selected])
    )
      return error('Invalid request.')
    const id = data.get('id')
    if (
      typeof id !== 'string' ||
      !uuid.test(id) ||
      !reason.trim() ||
      reason.trim().length > 2000 ||
      (selected === 'reassign' &&
        (typeof replacementId !== 'string' || !uuid.test(replacementId))) ||
      (selected === 'decide_cancellation' &&
        (typeof requestId !== 'string' ||
          !uuid.test(requestId) ||
          (outcome !== 'approve_close' && outcome !== 'decline_keep_open'))) ||
      (selected === 'resolve_dispute' &&
        outcome !== 'resume' &&
        outcome !== 'close')
    )
      return error('Check the form and try again.')
    try {
      await deps.run(selected, {
        id,
        reason: reason.trim(),
        role,
        replacementId:
          typeof replacementId === 'string' ? replacementId : undefined,
        requestId: typeof requestId === 'string' ? requestId : undefined,
        outcome: typeof outcome === 'string' ? outcome : undefined,
      })
    } catch {
      return error(
        'Could not record this change. Refresh and review the current status.',
      )
    }
    try {
      deps.revalidate(selected, id)
    } catch {
      /* The transaction has already committed. */
    }
    return {
      status: 'saved',
      message: 'Change recorded. Refresh to review the current status.',
      reason: '',
      attempt: previous.attempt + 1,
    }
  }
}
