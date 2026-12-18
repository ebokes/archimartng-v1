import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { handleApprovedProfessionalPageError } from '@/lib/approved-professional-page-error'
import { marketplaceEngagementReaders } from '@/lib/marketplace-engagement-readers'
import { isLocalEnquiryWorkflowEnabled } from '@/lib/phase2-enquiry-gate'
import { EngagementActivityForm } from './progress-form'
import { isLocalMarketplaceInterventionEnabled } from '@/lib/marketplace-intervention-gate'
import { marketplaceInterventionReaders } from '@/lib/marketplace-intervention-readers'
import { MarketplaceInterventionForm } from '@/components/marketplace-intervention-form'
import { professionalInterventionAction } from '@/app/marketplace-intervention-actions'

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
  const interventionsEnabled = isLocalMarketplaceInterventionEnabled()
  const pendingCancellation = interventionsEnabled
    ? await marketplaceInterventionReaders.hasParticipantCancellationRequest(
        id,
        'professional',
      )
    : false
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
        detail.engagement.status === 'in_progress') &&
        !pendingCancellation && (
          <EngagementActivityForm
            engagementId={detail.engagement.id}
            expectedStatus={detail.engagement.status}
          />
        )}
      {interventionsEnabled &&
        !pendingCancellation &&
        [
          'accepted',
          'in_progress',
          'completion_proposed',
          'completed',
        ].includes(detail.engagement.status) && (
          <section aria-label="Engagement intervention">
            {detail.engagement.status !== 'completed' && (
              <MarketplaceInterventionForm
                id={id}
                operation="request_cancellation"
                label="Request cancellation review"
                action={professionalInterventionAction}
              />
            )}
            <MarketplaceInterventionForm
              id={id}
              operation="dispute"
              label="Open a dispute"
              action={professionalInterventionAction}
            />
          </section>
        )}
      {interventionsEnabled && pendingCancellation && (
        <p className="mt-4 text-sm">
          A cancellation request awaits administrator review.
        </p>
      )}
      {interventionsEnabled && detail.engagement.status === 'disputed' && (
        <p className="mt-4 text-sm">
          This engagement is under administrator dispute review.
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
