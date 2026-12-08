import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { handleApprovedProfessionalPageError } from '@/lib/approved-professional-page-error'
import { marketplaceEngagementReaders } from '@/lib/marketplace-engagement-readers'
import { isLocalEnquiryWorkflowEnabled } from '@/lib/phase2-enquiry-gate'
import { EngagementActivityForm } from './progress-form'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Assigned engagement activity | Archimart',
  robots: { index: false, follow: false },
}

export default async function ProfessionalEngagementDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  if (!isLocalEnquiryWorkflowEnabled()) notFound()
  const { id } = await params
  let detail
  try {
    detail = await marketplaceEngagementReaders.getProfessional(id)
  } catch (error) {
    return handleApprovedProfessionalPageError(
      error,
      `/account/professional/engagements/${id}`,
    )
  }
  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <Link
        href="/account/professional/engagements"
        className="text-sm underline"
      >
        ← Assigned engagements
      </Link>
      <h1 className="mt-8 text-3xl font-semibold">Engagement activity</h1>
      <p className="mt-3 text-sm">
        Status: {detail.engagement.status.replaceAll('_', ' ')}
      </p>
      {(detail.engagement.status === 'accepted' ||
        detail.engagement.status === 'in_progress') && (
        <EngagementActivityForm
          engagementId={detail.engagement.id}
          expectedStatus={detail.engagement.status}
        />
      )}
      <h2 className="mt-8 text-xl font-semibold">History</h2>
      <ol className="mt-4 space-y-3">
        {detail.events.map((event, index) => (
          <li
            key={`${event.createdAt.toISOString()}-${index}`}
            className="rounded-lg border border-border p-4 text-sm"
          >
            <p>
              {event.action.replaceAll('_', ' ')} ·{' '}
              {event.nextStatus.replaceAll('_', ' ')}
            </p>
            <p className="mt-1 text-muted-foreground">
              {event.createdAt.toLocaleString()}
            </p>
            {event.detail && (
              <p className="mt-2 whitespace-pre-wrap">{event.detail}</p>
            )}
          </li>
        ))}
      </ol>
    </main>
  )
}
