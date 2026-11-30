import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { MarketplaceAccountAccessError } from '@/lib/marketplace-account-authorization'
import { MarketplaceFlowAccessError } from '@/lib/marketplace-enquiry-engagement-authorization'
import { marketplaceFlowReaders } from '@/lib/marketplace-flow-readers'
import { isLocalEnquiryWorkflowEnabled } from '@/lib/phase2-enquiry-gate'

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
      redirect('/account/sign-in')
    if (
      (error instanceof MarketplaceAccountAccessError ||
        error instanceof MarketplaceFlowAccessError) &&
      error.status === 403
    )
      return (
        <main className="mx-auto max-w-3xl px-5 py-12">
          <h1 className="text-3xl font-semibold">Client sign-in required</h1>
          <p className="mt-4 text-sm text-muted-foreground">
            Enquiry history requires your active client account. Sign out of any
            other account before signing in as a client.
          </p>
          <Link href="/account/sign-in" className="mt-6 inline-block underline">
            Go to client sign-in
          </Link>
        </main>
      )
    notFound()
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
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
