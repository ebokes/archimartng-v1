'use client'

import { useActionState, useEffect, useRef } from 'react'
import type { InterventionFormState } from '@/app/marketplace-intervention-actions'

type Operation =
  | 'cancel_enquiry'
  | 'request_cancellation'
  | 'dispute'
  | 'reassign'
  | 'decide_cancellation'
  | 'resolve_dispute'
  | 'close_engagement'

export function MarketplaceInterventionForm({
  id,
  operation,
  label,
  action,
  requestId,
  replacements,
  outcomes,
}: {
  id: string
  operation: Operation
  label: string
  action: (
    state: InterventionFormState,
    data: FormData,
  ) => Promise<InterventionFormState>
  requestId?: string
  replacements?: readonly { id: string; name: string }[]
  outcomes?: readonly { value: string; label: string }[]
}) {
  const submitted = useRef(false)
  const [state, submit, pending] = useActionState(action, {
    status: 'idle',
    message: '',
    reason: '',
    attempt: 0,
  } satisfies InterventionFormState)
  useEffect(() => {
    if (state.status !== 'saved') submitted.current = false
  }, [state.status, state.attempt])
  return (
    <form
      action={submit}
      aria-busy={pending}
      onSubmit={(event) => {
        if (submitted.current) event.preventDefault()
        else submitted.current = true
      }}
      className="mt-5 space-y-3 rounded-lg border border-border p-5"
    >
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="operation" value={operation} />
      {requestId && <input type="hidden" name="requestId" value={requestId} />}
      {replacements && (
        <label className="block text-sm font-medium">
          Eligible replacement Professional
          <select
            name="replacementId"
            required
            defaultValue={state.replacementId ?? ''}
            className="mt-2 w-full rounded-lg border border-border bg-background p-3"
          >
            <option value="" disabled>
              Select a Professional
            </option>
            {replacements.map((replacement) => (
              <option key={replacement.id} value={replacement.id}>
                {replacement.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {outcomes && (
        <label className="block text-sm font-medium">
          Decision
          <select
            name="outcome"
            required
            defaultValue={state.outcome ?? outcomes[0]?.value}
            className="mt-2 w-full rounded-lg border border-border bg-background p-3"
          >
            {outcomes.map((choice) => (
              <option key={choice.value} value={choice.value}>
                {choice.label}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="block text-sm font-medium">
        Reason
        <textarea
          name="reason"
          required
          maxLength={2000}
          defaultValue={state.reason}
          rows={3}
          className="mt-2 w-full rounded-lg border border-border bg-background p-3"
        />
      </label>
      <button
        type="submit"
        disabled={pending || state.status === 'saved'}
        className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {pending ? 'Saving…' : label}
      </button>
      {state.message && (
        <p
          role={state.status === 'error' ? 'alert' : 'status'}
          className="text-sm"
        >
          {state.message}
        </p>
      )}
    </form>
  )
}
