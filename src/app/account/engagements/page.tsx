import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { handleClientEngagementPageError } from '@/lib/client-engagement-page-error'
import { marketplaceEngagementReaders } from '@/lib/marketplace-engagement-readers'
import { isLocalEnquiryWorkflowEnabled } from '@/lib/phase2-enquiry-gate'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Your engagements | Archimart',
  robots: { index: false, follow: false },
}

export default async function ClientEngagementsPage() {
  if (!isLocalEnquiryWorkflowEnabled()) notFound()
  let rows
  try {
    rows = await marketplaceEngagementReaders.listClient()
  } catch (error) {
    handleClientEngagementPageError(error, '/account/engagements')
  }
  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <Link href="/account" className="text-sm underline">
        ← Account
      </Link>
      <h1 className="mt-8 text-3xl font-semibold">Your engagements</h1>
      {rows.length === 0 ? (
        <p className="mt-8">No engagements yet.</p>
      ) : (
        <ul className="mt-8 space-y-3">
          {rows.map((row) => (
            <li key={row.id} className="rounded-lg border border-border p-4">
              <Link
                href={`/account/engagements/${row.id}`}
                className="font-semibold underline"
              >
                Engagement from {row.createdAt.toLocaleDateString()}
              </Link>
              <p className="mt-2 text-sm">
                Status: {row.status.replaceAll('_', ' ')}
              </p>
            </li>
          ))}
        </ul>
      )}
    </main>
  )
}
