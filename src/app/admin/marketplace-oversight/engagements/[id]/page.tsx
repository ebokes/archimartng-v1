import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import {
  adminMarketplaceOversight,
  isLocalMarketplaceOversightEnabled,
} from '@/lib/admin-marketplace-oversight'
import { handleAdminPageError } from '@/lib/admin-page-error'
import { isLocalMarketplaceInterventionEnabled } from '@/lib/marketplace-intervention-gate'
import { marketplaceInterventionReaders } from '@/lib/marketplace-intervention-readers'
import { MarketplaceInterventionForm } from '@/components/marketplace-intervention-form'
import { administratorInterventionAction } from '@/app/marketplace-intervention-actions'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Engagement history | Archimart',
  robots: { index: false, follow: false },
}

export default async function AdminEngagementDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  if (!isLocalMarketplaceOversightEnabled()) notFound()
  const { id } = await params
  let detail: Awaited<
    ReturnType<typeof adminMarketplaceOversight.getEngagement>
  >
  try {
    detail = await adminMarketplaceOversight.getEngagement(id)
  } catch (error) {
    handleAdminPageError(
      error,
      `/admin/marketplace-oversight/engagements/${id}`,
    )
  }
  if (!detail) notFound()
  const { engagement, events } = detail
  const interventionsEnabled = isLocalMarketplaceInterventionEnabled()
  const pendingCancellation = interventionsEnabled
    ? await marketplaceInterventionReaders.getAdministratorCancellationRequest(
        id,
      )
    : null
  const cancellationHistory = interventionsEnabled
    ? await marketplaceInterventionReaders.listRecentAdministratorDecisions(id)
    : []
  return (
    <main className="min-h-screen bg-background px-5 py-10 text-foreground sm:px-8">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/admin/marketplace-oversight/engagements"
          className="text-sm underline"
        >
          ← Engagements
        </Link>
        <h1 className="mt-8 text-3xl font-semibold">Engagement history</h1>
        <div className="mt-6 rounded-xl border border-border bg-card p-5 text-sm">
          <p>Status: {engagement.status.replaceAll('_', ' ')}</p>
          <p className="mt-2">Client: {engagement.clientName}</p>
          <p className="mt-2">Professional: {engagement.professionalName}</p>
          <p className="mt-2">
            Created: {engagement.createdAt.toLocaleString('en-NG')}
          </p>
          <p className="mt-2">
            Last updated: {engagement.updatedAt.toLocaleString('en-NG')}
          </p>
          <p className="mt-4">
            <Link
              href={`/admin/marketplace-oversight/enquiries/${engagement.enquiryId}`}
              className="underline"
            >
              Inspect linked V2 enquiry
            </Link>
          </p>
          <p className="mt-2 break-all text-muted-foreground">
            Conversation anchor: {engagement.conversationId ?? 'Not recorded'}
            {engagement.conversationCreatedAt
              ? ` · Created ${engagement.conversationCreatedAt.toLocaleString('en-NG')}`
              : ''}
          </p>
          <p className="mt-2 text-muted-foreground">
            The anchor has no direct messages or chat interface.
          </p>
        </div>
        {interventionsEnabled && (
          <section aria-label="Restricted engagement intervention">
            <h2 className="mt-8 text-xl font-semibold">
              Administrator intervention
            </h2>
            {pendingCancellation && (
              <div className="mt-4 rounded-lg border border-border p-5 text-sm">
                <p>
                  Pending {pendingCancellation.requesterKind} cancellation
                  request ·{' '}
                  {pendingCancellation.requestedAt.toLocaleString('en-NG')}
                </p>
                <p className="mt-2 whitespace-pre-wrap">
                  Reason: {pendingCancellation.reason}
                </p>
                <MarketplaceInterventionForm
                  id={id}
                  requestId={pendingCancellation.id}
                  operation="decide_cancellation"
                  label="Record cancellation decision"
                  action={administratorInterventionAction}
                  outcomes={[
                    {
                      value: 'approve_close',
                      label: 'Approve and administratively close',
                    },
                    {
                      value: 'decline_keep_open',
                      label: 'Decline and keep current status',
                    },
                  ]}
                />
              </div>
            )}
            {engagement.status === 'disputed' && !pendingCancellation && (
              <MarketplaceInterventionForm
                id={id}
                operation="resolve_dispute"
                label="Resolve dispute"
                action={administratorInterventionAction}
                outcomes={[
                  { value: 'resume', label: 'Resume prior status' },
                  { value: 'close', label: 'Administratively close' },
                ]}
              />
            )}
            {!pendingCancellation &&
              [
                'accepted',
                'in_progress',
                'completion_proposed',
                'disputed',
              ].includes(engagement.status) && (
                <MarketplaceInterventionForm
                  id={id}
                  operation="close_engagement"
                  label="Administratively close engagement"
                  action={administratorInterventionAction}
                />
              )}
            {cancellationHistory.length > 0 && (
              <div className="mt-6">
                <h3 className="font-semibold">
                  Restricted cancellation requests
                </h3>
                <ol className="mt-3 space-y-3">
                  {cancellationHistory.map((request, index) => (
                    <li
                      key={`${request.requestedAt.toISOString()}-${index}`}
                      className="rounded-lg border border-border p-4 text-sm"
                    >
                      <p>
                        {request.status} ·{' '}
                        {request.requestedAt.toLocaleString('en-NG')}
                      </p>
                      <p className="mt-2 whitespace-pre-wrap">
                        Request: {request.reason}
                      </p>
                      {request.decisionReason && (
                        <p className="mt-2 whitespace-pre-wrap">
                          Decision: {request.decisionReason}
                        </p>
                      )}
                    </li>
                  ))}
                </ol>
              </div>
            )}
          </section>
        )}
        <h2 className="mt-8 text-xl font-semibold">
          Restricted activity history
        </h2>
        {events.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            No activity recorded.
          </p>
        ) : (
          <ol className="mt-4 space-y-3">
            {events.map((event) => (
              <li
                key={event.id}
                className="rounded-xl border border-border bg-card p-5 text-sm"
              >
                <p className="font-semibold">
                  {event.action.replaceAll('_', ' ')} ·{' '}
                  {event.nextStatus.replaceAll('_', ' ')}
                </p>
                <p className="mt-1 text-muted-foreground">
                  {event.actorAdminName ?? event.actorKind} ·{' '}
                  {event.createdAt.toLocaleString('en-NG')}
                </p>
                {event.detail && (
                  <p className="mt-2 whitespace-pre-wrap">{event.detail}</p>
                )}
                {event.reason && (
                  <p className="mt-2 whitespace-pre-wrap">
                    Reason: {event.reason}
                  </p>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </main>
  )
}
