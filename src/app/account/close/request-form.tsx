'use client'

import { useActionState } from 'react'
import { requestAccountClosureAction } from './actions'

export function ClosureRequestForm() {
  const [state, action, pending] = useActionState(requestAccountClosureAction, {
    saved: false,
    error: null,
  })
  return (
    <form
      action={action}
      className="mt-6 rounded-xl border border-border bg-card p-6"
    >
      <p className="text-sm leading-6">
        Requesting closure starts a manual identity and retention review. Your
        account remains open until an administrator approves the request.
      </p>
      {state.error && (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.saved && (
        <p role="status" className="mt-4 text-sm">
          Request recorded for administrator review.
        </p>
      )}
      <button
        type="submit"
        disabled={pending || state.saved}
        className="mt-5 rounded-lg bg-navy px-5 py-3 text-sm font-semibold text-white disabled:opacity-60"
      >
        {pending ? 'Submitting…' : 'Request account closure'}
      </button>
    </form>
  )
}
