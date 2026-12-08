import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { MarketplaceAccountAccessError } from '@/lib/marketplace-account-authorization'
import { MarketplaceFlowAccessError } from '@/lib/marketplace-enquiry-engagement-authorization'
import { marketplaceFlowReaders } from '@/lib/marketplace-flow-readers'
import { isLocalEnquiryWorkflowEnabled } from '@/lib/phase2-enquiry-gate'
import { protectedSignInHref } from '@/lib/protected-return-path'
import { isLocalMarketplaceInterventionEnabled } from '@/lib/marketplace-intervention-gate'
import { MarketplaceInterventionForm } from '@/components/marketplace-intervention-form'
import { clientInterventionAction } from '@/app/marketplace-intervention-actions'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Your enquiries | Archimart',
  robots: { index: false, follow: false },
}

export default async function OwnEnquiriesPage() {
  if (!isLocalEnquiryWorkflowEnabled()) notFound()
  let rows
  try {
    rows = await marketplaceFlowReaders.listOwnClientEnquiries()
  } catch (error) {
    if (
      (error instanceof MarketplaceAccountAccessError ||
        error instanceof MarketplaceFlowAccessError) &&
      error.status === 401
    )
      redirect(protectedSignInHref('client', '/account/enquiries'))
    if (
      (error instanceof MarketplaceAccountAccessError ||
        error instanceof MarketplaceFlowAccessError) &&
      error.status === 403
    )
      return (
        <main className="mx-auto max-w-3xl px-5 py-12">
          <h1 className="text-3xl font-semibold">
            Client account access unavailable
          </h1>
          <p className="mt-4 text-sm text-muted-foreground">
            Enquiry history requires an active, verified client account.
          </p>
        </main>
      )
    throw error
  }
  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <Link href="/account" className="text-sm underline">
        ← Account
      </Link>
      <h1 className="mt-8 text-3xl font-semibold">Your enquiries</h1>
      {rows.length === 0 ? (
        <p className="mt-8 text-sm">No authenticated enquiries yet.</p>
      ) : (
        <ul className="mt-8 space-y-3">
          {rows.map((row) => (
            <li
              key={row.id}
              className="rounded-lg border border-border p-4 text-sm"
            >
              <span>{row.createdAt.toLocaleDateString()}</span> ·{' '}
              <span>{row.status.replaceAll('_', ' ')}</span>
              {isLocalMarketplaceInterventionEnabled() &&
                (row.status === 'new' ||
                  row.status === 'pending_professional_response') && (
                  <MarketplaceInterventionForm
                    id={row.id}
                    operation="cancel_enquiry"
                    label="Cancel enquiry"
                    action={clientInterventionAction}
                  />
                )}
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
