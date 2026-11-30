'use client'

import { useActionState } from 'react'
import Link from 'next/link'
import { submitAuthenticatedEnquiryAction } from './actions'

export function AuthenticatedEnquiryForm({ slug }: { slug: string }) {
  const [state, action, pending] = useActionState(
    submitAuthenticatedEnquiryAction,
    {
      message: '',
      submitted: false,
    },
  )
  return (
    <form action={action} className="mt-8 space-y-5">
      <input type="hidden" name="slug" value={slug} />
      <label className="block text-sm font-medium">
        Your enquiry
        <textarea
          name="message"
          required
          minLength={20}
          maxLength={4000}
          className="mt-2 min-h-40 w-full rounded-lg border border-border bg-background p-3"
        />
      </label>
      <label className="block text-sm font-medium">
        Phone (optional)
        <input
          name="phone"
          maxLength={40}
          autoComplete="tel"
          className="mt-2 w-full rounded-lg border border-border bg-background p-3"
        />
      </label>
      <label className="flex gap-2 text-sm">
        <input type="checkbox" name="consentAccepted" value="yes" required />I
        agree to Archimart using my account contact details to handle this
        enquiry and showing my message to the assigned professional, as
        described in the{' '}
        <Link href="/privacy" className="underline">
          privacy notice
        </Link>
        .
      </label>
      <button
        type="submit"
        disabled={pending || state.submitted}
        className="rounded-lg bg-navy px-5 py-3 text-sm font-semibold text-white disabled:opacity-50"
      >
        {pending ? 'Submitting…' : 'Send enquiry'}
      </button>
      {state.message && (
        <p role="status" className="text-sm">
          {state.message}
        </p>
      )}
    </form>
  )
}
