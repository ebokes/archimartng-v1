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
  title: 'Engagement oversight | Archimart',
  robots: { index: false, follow: false },
}

export default async function AdminEngagementsPage() {
  if (!isLocalMarketplaceOversightEnabled()) notFound()
  let rows: Awaited<
    ReturnType<typeof adminMarketplaceOversight.listEngagements>
  >
  try {
    rows = await adminMarketplaceOversight.listEngagements()
  } catch (error) {
    handleAdminPageError(error, '/admin/marketplace-oversight/engagements')
  }
  if (!rows) notFound()
  return (
    <main className="min-h-screen bg-background px-5 py-10 text-foreground sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link href="/admin" className="text-sm underline">
          ← Dashboard
        </Link>
        <h1 className="mt-8 text-3xl font-semibold">Engagement oversight</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Latest 50 authenticated engagements. Activity and restricted reasons
          appear on each detail page.
        </p>
        <Link
          href="/admin/marketplace-oversight/enquiries"
          className="mt-5 inline-block text-sm underline"
        >
          View V2 enquiries →
        </Link>
        {rows.length === 0 ? (
          <p className="mt-8 rounded-xl border border-dashed border-border p-8 text-sm text-muted-foreground">
            No authenticated engagements yet.
          </p>
        ) : (
          <ul className="mt-8 space-y-3">
            {rows.map((row) => (
              <li
                key={row.id}
                className="rounded-xl border border-border bg-card p-5"
              >
                <Link
                  href={`/admin/marketplace-oversight/engagements/${row.id}`}
                  className="font-semibold underline"
                >
                  {row.clientName} · {row.professionalName}
                </Link>
                <p className="mt-2 text-sm text-muted-foreground">
                  {row.status.replaceAll('_', ' ')} · Created{' '}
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
