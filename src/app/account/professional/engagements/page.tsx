import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { handleApprovedProfessionalPageError } from '@/lib/approved-professional-page-error'
import { marketplaceEngagementReaders } from '@/lib/marketplace-engagement-readers'
import { isLocalEnquiryWorkflowEnabled } from '@/lib/phase2-enquiry-gate'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Assigned engagements | Archimart',
  robots: { index: false, follow: false },
}

export default async function ProfessionalEngagementsPage() {
  if (!isLocalEnquiryWorkflowEnabled()) notFound()
  let rows
  try {
    rows = await marketplaceEngagementReaders.listProfessional()
  } catch (error) {
    return handleApprovedProfessionalPageError(
      error,
      '/account/professional/engagements',
    )
  }
  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <Link href="/account/professional/status" className="text-sm underline">
        ← Professional account
      </Link>
      <h1 className="mt-8 text-3xl font-semibold">Assigned engagements</h1>
      {rows.length === 0 ? (
        <p className="mt-8">No engagements assigned to you.</p>
      ) : (
        <ul className="mt-8 space-y-3">
          {rows.map((row) => (
            <li key={row.id} className="rounded-lg border border-border p-4">
              <Link
                href={`/account/professional/engagements/${row.id}`}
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
