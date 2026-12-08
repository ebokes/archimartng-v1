'use client'

import { useActionState } from 'react'
import { confirmEngagementCompletionAction } from './actions'

export function EngagementConfirmationForm({
  engagementId,
}: {
  engagementId: string
}) {
  const [state, action, pending] = useActionState(
    confirmEngagementCompletionAction,
    {
      message: '',
      completed: false,
    },
  )
  return (
    <form action={action} className="mt-8 rounded-lg border border-border p-5">
      <input type="hidden" name="engagementId" value={engagementId} />
      <p className="text-sm">
        Confirm completion only after reviewing the Professional&apos;s
        proposal.
      </p>
      <button
        type="submit"
        disabled={pending || state.completed}
        className="mt-4 rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
      >
        {pending ? 'Confirming…' : 'Confirm completion'}
      </button>
      {state.message && (
        <p role="status" className="mt-3 text-sm">
          {state.message}
        </p>
      )}
    </form>
  )
}
