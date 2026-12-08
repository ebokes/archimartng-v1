import Link from 'next/link'
import React from 'react'
import {
  authenticatedProfessionalEnquiryPath,
  professionalEnquirySignInPath,
} from '@/lib/professional-enquiry-navigation'

export function ProfessionalEnquiryChoices({
  slug,
  enabled,
}: {
  slug: string
  enabled: boolean
}) {
  if (!enabled) return null

  return (
    <section aria-label="Choose how to enquire" className="mt-9 space-y-5">
      <div className="rounded-xl border border-gold bg-gold-soft p-6">
        <h2 className="text-xl font-semibold">Enquire through Archimart</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">
          Sign in as a client to track your enquiry and receive a response from
          the assigned professional.
        </p>
        <Link
          href={authenticatedProfessionalEnquiryPath(slug)}
          className="mt-5 inline-flex rounded-lg bg-navy px-5 py-3 text-sm font-semibold text-navy-foreground"
        >
          Send Enquiry Through Archimart
        </Link>
        <p className="mt-3 text-sm text-muted-foreground">
          Already have a client account?{' '}
          <Link
            href={professionalEnquirySignInPath(slug)}
            className="font-medium text-foreground underline"
          >
            Sign in and continue
          </Link>
          .
        </p>
      </div>
      <div className="text-sm leading-6 text-muted-foreground">
        <Link
          href="#anonymous-enquiry"
          className="font-semibold text-foreground underline"
        >
          Enquire Without an Account
        </Link>
        <p>
          Anonymous enquiries follow the existing administrator-managed
          workflow.
        </p>
      </div>
    </section>
  )
}
