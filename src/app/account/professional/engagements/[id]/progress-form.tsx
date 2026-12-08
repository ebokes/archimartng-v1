'use client'

import { useActionState } from 'react'
import { recordEngagementActivityAction } from './actions'

export function EngagementActivityForm({
  engagementId,
  expectedStatus,
}: {
  engagementId: string
  expectedStatus: 'accepted' | 'in_progress'
}) {
  const [state, action, pending] = useActionState(
    recordEngagementActivityAction,
    {
      message: '',
      completed: false,
    },
  )
  return (
    <form
      action={action}
      className="mt-8 space-y-3 rounded-lg border border-border p-5"
    >
      <input type="hidden" name="engagementId" value={engagementId} />
      <input type="hidden" name="expectedStatus" value={expectedStatus} />
      <label className="block text-sm font-medium">
        Progress or completion summary
        <textarea
          name="detail"
          required
          maxLength={2000}
          rows={4}
          className="mt-2 w-full rounded-lg border border-border bg-background p-3"
        />
      </label>
      <div className="flex flex-wrap gap-3">
        <button
          type="submit"
          name="action"
          value="progress_updated"
          disabled={pending || state.completed}
          className="rounded-lg bg-navy px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
        >
          {pending ? 'Saving…' : 'Record progress'}
        </button>
        {expectedStatus === 'in_progress' && (
          <button
            type="submit"
            name="action"
            value="completion_proposed"
            disabled={pending || state.completed}
            className="rounded-lg border border-border px-4 py-2 text-sm font-semibold disabled:opacity-50"
          >
            Propose completion
          </button>
        )}
      </div>
      {state.message && (
        <p role="status" className="text-sm">
          {state.message}
        </p>
      )}
    </form>
  )
}
