import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { handleClientEngagementPageError } from '@/lib/client-engagement-page-error'
import { marketplaceEngagementReaders } from '@/lib/marketplace-engagement-readers'
import { isLocalEnquiryWorkflowEnabled } from '@/lib/phase2-enquiry-gate'
import { EngagementConfirmationForm } from './confirmation-form'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Engagement activity | Archimart',
  robots: { index: false, follow: false },
}

export default async function ClientEngagementDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  if (!isLocalEnquiryWorkflowEnabled()) notFound()
  const { id } = await params
  let detail
  try {
    detail = await marketplaceEngagementReaders.getClient(id)
  } catch (error) {
    handleClientEngagementPageError(error, `/account/engagements/${id}`)
  }
  return (
    <main className="mx-auto max-w-3xl px-5 py-12">
      <Link href="/account/engagements" className="text-sm underline">
        ← Your engagements
      </Link>
      <h1 className="mt-8 text-3xl font-semibold">Engagement activity</h1>
      <p className="mt-3 text-sm">
        Status: {detail.engagement.status.replaceAll('_', ' ')}
      </p>
      {detail.engagement.status === 'completion_proposed' ? (
        <EngagementConfirmationForm engagementId={detail.engagement.id} />
      ) : (
        <p className="mt-2 text-sm text-muted-foreground">
          {detail.engagement.status === 'completed'
            ? 'You confirmed completion.'
            : 'The Professional will propose completion when the work is ready for your review.'}
        </p>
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
