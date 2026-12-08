import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import {
  adminMarketplaceOversight,
  isLocalMarketplaceOversightEnabled,
} from '@/lib/admin-marketplace-oversight'
import { handleAdminPageError } from '@/lib/admin-page-error'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Authenticated enquiries | Archimart',
  robots: { index: false, follow: false },
}

export default async function AdminMarketplaceEnquiriesPage() {
  if (!isLocalMarketplaceOversightEnabled()) notFound()
  let rows: Awaited<ReturnType<typeof adminMarketplaceOversight.listEnquiries>>
  try {
    rows = await adminMarketplaceOversight.listEnquiries()
  } catch (error) {
    handleAdminPageError(error, '/admin/marketplace-oversight/enquiries')
  }
  if (!rows) notFound()
  return (
    <main className="min-h-screen bg-background px-5 py-10 text-foreground sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link href="/admin" className="text-sm underline">
          ← Dashboard
        </Link>
        <h1 className="mt-8 text-3xl font-semibold">
          Authenticated V2 enquiries
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Latest 50 account-linked enquiries. Anonymous V1 enquiries remain in
          the separate{' '}
          <Link href="/admin/enquiries" className="underline">
            V1 review queue
          </Link>
          .
        </p>
        <Link
          href="/admin/marketplace-oversight/engagements"
          className="mt-5 inline-block text-sm underline"
        >
          View engagements →
        </Link>
        {rows.length === 0 ? (
          <p className="mt-8 rounded-xl border border-dashed border-border p-8 text-sm text-muted-foreground">
            No authenticated V2 enquiries yet.
          </p>
        ) : (
          <ul className="mt-8 space-y-3">
            {rows.map((row) => (
              <li
                key={row.id}
                className="rounded-xl border border-border bg-card p-5"
              >
                <Link
                  href={`/admin/marketplace-oversight/enquiries/${row.id}`}
                  className="font-semibold underline"
                >
                  {row.clientName} · {row.status.replaceAll('_', ' ')}
                </Link>
                <p className="mt-2 text-sm text-muted-foreground">
                  Assigned Professional:{' '}
                  {row.professionalName ?? 'Not assigned'} · Submitted{' '}
                  {row.createdAt.toLocaleString('en-NG')}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </main>
  )
}
