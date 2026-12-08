'use client'

import { useActionState } from 'react'
import { respondToEnquiryAction } from './actions'

export function EnquiryResponseForm({
  enquiryId,
  acceptanceEnabled,
}: {
  enquiryId: string
  acceptanceEnabled: boolean
}) {
  const [state, action, pending] = useActionState(respondToEnquiryAction, {
    message: '',
    completed: false,
  })
  return (
    <form action={action} className="mt-4 space-y-3">
      <input type="hidden" name="enquiryId" value={enquiryId} />
      <label className="block text-sm">
        Response reason (optional for decline)
        <textarea
          name="reason"
          maxLength={1000}
          className="mt-1 w-full rounded-lg border border-border bg-background p-2"
        />
      </label>
      <div className="flex gap-3">
        <button
          name="decision"
          value="declined"
          disabled={pending || state.completed}
          className="rounded-lg border border-border px-4 py-2 text-sm disabled:opacity-50"
        >
          Decline
        </button>
        <button
          name="decision"
          value="accepted"
          disabled={pending || state.completed || !acceptanceEnabled}
          className="rounded-lg bg-navy px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          Accept
        </button>
      </div>
      {!acceptanceEnabled && (
        <p className="text-xs text-muted-foreground">
          Acceptance remains unavailable until the required conversation
          foundation is approved and verified.
        </p>
      )}
      {state.message && (
        <p role="status" className="text-sm">
          {state.message}
        </p>
      )}
    </form>
  )
}
