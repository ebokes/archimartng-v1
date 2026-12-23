'use client'

import { useActionState, useEffect, useRef } from 'react'
import { confirmEngagementCompletionAction } from './actions'
import type { ConfirmationState } from './actions'

export function EngagementConfirmationForm({
  engagementId,
}: {
  engagementId: string
}) {
  const submitted = useRef(false)
  const [state, action, pending] = useActionState(
    confirmEngagementCompletionAction,
    {
      status: 'idle',
      message: '',
      attempt: 0,
    } satisfies ConfirmationState,
  )
  useEffect(() => {
    if (state.status !== 'saved') submitted.current = false
  }, [state.status, state.attempt])
  return (
    <form
      action={action}
      aria-busy={pending}
      onSubmit={(event) => {
        if (submitted.current) event.preventDefault()
        else submitted.current = true
      }}
      className="mt-8 rounded-lg border border-border p-5"
    >
      <input type="hidden" name="engagementId" value={engagementId} />
      <p className="text-sm">
        Confirm completion only after reviewing the Professional&apos;s
        proposal.
      </p>
      <button
        type="submit"
        disabled={pending || state.status === 'saved'}
        className="mt-4 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {pending ? 'Confirming…' : 'Confirm completion'}
      </button>
      {state.message && (
        <p
          role={state.status === 'error' ? 'alert' : 'status'}
          className="mt-3 text-sm"
        >
          {state.message}
        </p>
      )}
    </form>
  )
}
