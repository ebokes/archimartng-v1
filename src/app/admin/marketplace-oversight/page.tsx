import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { handleAdminPageError } from '@/lib/admin-page-error'
import {
  adminMarketplaceOversightNavigation,
  authorizeAdminMarketplaceOversightIndex,
  isLocalMarketplaceOversightEnabled,
} from '@/lib/admin-marketplace-oversight-boundary'
import { requireAdmin } from '@/lib/require-admin'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Marketplace oversight | Archimart',
  robots: { index: false, follow: false },
}

export default async function AdminMarketplaceOversightPage() {
  let allowed: boolean
  try {
    allowed = await authorizeAdminMarketplaceOversightIndex({
      enabled: isLocalMarketplaceOversightEnabled,
      requireAdministrator: requireAdmin,
    })
  } catch (error) {
    handleAdminPageError(error, '/admin/marketplace-oversight')
  }
  if (!allowed) notFound()

  return (
    <main className="min-h-screen bg-background px-5 py-10 text-foreground sm:px-8">
      <div className="mx-auto max-w-5xl">
        <Link
          href="/admin"
          className="text-sm text-muted-foreground hover:text-foreground"
        >
          ← Dashboard
        </Link>
        <h1 className="mt-8 text-3xl font-semibold">Marketplace oversight</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Review authenticated V2 activity. Anonymous V1 enquiries remain in the
          existing administrator review queue.
        </p>
        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {adminMarketplaceOversightNavigation.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              className="rounded-xl border border-border bg-card p-6 hover:border-gold"
            >
              <h2 className="text-lg font-semibold">{item.title} →</h2>
              <p className="mt-2 text-sm text-muted-foreground">
                {item.description}
              </p>
            </Link>
          ))}
        </div>
      </div>
    </main>
  )
}
