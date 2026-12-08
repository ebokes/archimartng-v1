'use client'

import { useActionState } from 'react'
import {
  approveClosureAction,
  type ClosureApprovalState,
} from './closure-actions'

export function ClosureApprovalForm({
  accountId,
  requestId,
}: {
  accountId: string
  requestId: string
}) {
  const action = approveClosureAction.bind(null, accountId, requestId)
  const [state, submit, pending] = useActionState<
    ClosureApprovalState,
    FormData
  >(action, { saved: false, error: null })
  return (
    <form
      action={submit}
      className="mt-6 rounded-xl border border-border bg-card p-6"
    >
      <h3 className="text-lg font-semibold">Approve account closure</h3>
      <p className="mt-2 text-sm text-muted-foreground">
        Confirm the account-holder request and restricted manual verification
        before approval. Approval revokes sessions; retained records follow the
        approved policy.
      </p>
      {state.error && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.saved && (
        <p role="status" className="mt-3 text-sm">
          Closure approved. Refresh to review the account and history.
        </p>
      )}
      <label className="mt-4 block text-sm">
        Restricted case reference
        <input
          name="caseReference"
          required
          maxLength={80}
          pattern="[A-Za-z0-9_-]+"
          className="mt-1 block w-full rounded-lg border border-input bg-background p-2"
        />
      </label>
      <label className="mt-4 flex gap-2 text-sm">
        <input type="checkbox" name="verificationAttested" required />I
        independently verified the account-holder request and approval record.
      </label>
      <label className="mt-4 block text-sm">
        Administrative reason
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
        {pending ? 'Approving…' : 'Approve closure'}
      </button>
    </form>
  )
}
