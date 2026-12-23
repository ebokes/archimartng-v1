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
  title: 'Authenticated enquiry history | Archimart',
  robots: { index: false, follow: false },
}

export default async function AdminMarketplaceEnquiryDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  if (!isLocalMarketplaceOversightEnabled()) notFound()
  const { id } = await params
  let detail: Awaited<ReturnType<typeof adminMarketplaceOversight.getEnquiry>>
  try {
    detail = await adminMarketplaceOversight.getEnquiry(id)
  } catch (error) {
    handleAdminPageError(error, `/admin/marketplace-oversight/enquiries/${id}`)
  }
  if (!detail) notFound()
  const { enquiry, events } = detail
  const replacements =
    isLocalMarketplaceInterventionEnabled() && enquiry.status === 'declined'
      ? await marketplaceInterventionReaders.listEligibleReplacements(
          enquiry.assignedProfessionalAccountId ?? '',
        )
      : []
  return (
    <main className="min-h-screen bg-background px-5 py-10 text-foreground sm:px-8">
      <div className="mx-auto max-w-4xl">
        <Link
          href="/admin/marketplace-oversight/enquiries"
          className="text-sm underline"
        >
          ← Authenticated enquiries
        </Link>
        <h1 className="mt-8 text-3xl font-semibold">V2 enquiry history</h1>
        <div className="mt-6 rounded-xl border border-border bg-card p-5 text-sm">
          <p>Status: {enquiry.status.replaceAll('_', ' ')}</p>
          <p className="mt-2">Client: {enquiry.clientName}</p>
          <p className="mt-2">
            Assigned Professional: {enquiry.professionalName ?? 'Not assigned'}
          </p>
          <p className="mt-2">
            Submitted: {enquiry.createdAt.toLocaleString('en-NG')}
          </p>
          <p className="mt-4 text-muted-foreground">
            This account-linked V2 status is separate from the V1 administrator
            review status.
          </p>
          <Link
            href={`/admin/enquiries/${enquiry.id}`}
            className="mt-3 inline-block underline"
          >
            Open V1-compatible enquiry record
          </Link>
        </div>
        {isLocalMarketplaceInterventionEnabled() &&
          enquiry.status === 'declined' &&
          replacements.length > 0 && (
            <section aria-label="Reassign declined enquiry">
              <h2 className="mt-8 text-xl font-semibold">
                Manual reassignment
              </h2>
              <MarketplaceInterventionForm
                id={id}
                operation="reassign"
                label="Reassign enquiry"
                action={administratorInterventionAction}
                replacements={replacements}
              />
            </section>
          )}
        <h2 className="mt-8 text-xl font-semibold">
          Assignment and response history
        </h2>
        {events.length === 0 ? (
          <p className="mt-4 text-sm text-muted-foreground">
            No history recorded.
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
                {(event.previousProfessionalAccountId ||
                  event.assignedProfessionalAccountId) && (
                  <p className="mt-2 break-all text-muted-foreground">
                    Assignment: {event.previousProfessionalAccountId ?? 'None'}{' '}
                    → {event.assignedProfessionalAccountId ?? 'None'}
                  </p>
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
