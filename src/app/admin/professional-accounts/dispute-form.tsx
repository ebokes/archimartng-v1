'use client'

import { useActionState } from 'react'
import { saveDisputeAction } from './dispute-actions'

export function DisputeForm({
  accountId,
  held,
}: {
  accountId: string
  held: boolean
}) {
  const [state, submit, pending] = useActionState(
    saveDisputeAction.bind(null, accountId),
    { saved: false, error: null },
  )
  const action = held ? 'release' : 'open'
  return (
    <form
      action={submit}
      className="mt-6 rounded-xl border border-border bg-card p-6"
    >
      <h3 className="text-lg font-semibold">
        {held
          ? 'Release ownership dispute hold'
          : 'Place ownership dispute hold'}
      </h3>
      <p className="mt-2 text-sm text-muted-foreground">
        A hold blocks owner edits while keeping the private profile readable.
        Publication and verification do not change.
      </p>
      {state.error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.saved && (
        <p role="status" className="mt-3 text-sm">
          Decision recorded. Refresh to review the current hold and history.
        </p>
      )}
      <input type="hidden" name="action" value={action} />
      <label className="mt-4 block text-sm">
        Restricted administrative reason
        <textarea
          name="reason"
          required
          maxLength={900}
          rows={3}
          className="mt-1 block w-full rounded-lg border border-input bg-background p-2"
        />
      </label>
      <button
        disabled={pending || state.saved}
        className="mt-5 rounded-lg bg-navy px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? 'Saving…' : held ? 'Release hold' : 'Place hold'}
      </button>
    </form>
  )
}
