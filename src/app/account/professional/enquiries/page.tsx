import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { MarketplaceAccountAccessError } from '@/lib/marketplace-account-authorization'
import { MarketplaceFlowAccessError } from '@/lib/marketplace-enquiry-engagement-authorization'
import { marketplaceFlowReaders } from '@/lib/marketplace-flow-readers'
import { requireApprovedProfessional } from '@/lib/require-marketplace-account'
import {
  isLocalEnquiryAcceptanceEnabled,
  isLocalEnquiryWorkflowEnabled,
} from '@/lib/phase2-enquiry-gate'
import { EnquiryResponseForm } from './response-form'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Assigned enquiries | Archimart',
  robots: { index: false, follow: false },
}

export default async function AssignedEnquiriesPage() {
  if (!isLocalEnquiryWorkflowEnabled()) notFound()
  let rows
  let acceptanceEnabled = false
  try {
    const account = await requireApprovedProfessional()
    acceptanceEnabled = isLocalEnquiryAcceptanceEnabled(account.authSubject)
    rows = await marketplaceFlowReaders.listAssignedProfessionalEnquiries()
  } catch (error) {
    if (
      (error instanceof MarketplaceAccountAccessError ||
        error instanceof MarketplaceFlowAccessError) &&
      error.status === 401
    )
      redirect('/account/professional/sign-in')
    notFound()
  }
  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <Link href="/account/professional/status" className="text-sm underline">
        ← Professional account
      </Link>
      <h1 className="mt-8 text-3xl font-semibold">Assigned enquiries</h1>
      <div className="mt-8 space-y-5">
        {rows.length === 0 ? (
          <p>No enquiries are assigned to you.</p>
        ) : (
          rows.map((row) => (
            <section
              key={row.id}
              className="rounded-lg border border-border p-5"
            >
              <p className="text-xs text-muted-foreground">
                {row.createdAt.toLocaleDateString()} ·{' '}
                {row.status.replaceAll('_', ' ')}
              </p>
              <p className="mt-3 whitespace-pre-wrap text-sm">
                {row.message ?? ''}
              </p>
              {row.status === 'pending_professional_response' && (
                <EnquiryResponseForm
                  enquiryId={row.id}
                  acceptanceEnabled={acceptanceEnabled}
                />
              )}
            </section>
          ))
        )}
      </div>
    </main>
  )
}
