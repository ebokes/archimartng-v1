import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { getOwnClosureRequest } from '@/lib/account-management-views'
import { isLocalClosureManagementEnabled } from '@/lib/marketplace-account-management-gates'
import { MarketplaceAccountAccessError } from '@/lib/marketplace-account-authorization'
import { ClosureRequestForm } from './request-form'
import { protectedSignInHref } from '@/lib/protected-return-path'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'Request account closure | Archimart',
  robots: { index: false, follow: false },
}

export default async function AccountClosurePage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>
}) {
  if (!isLocalClosureManagementEnabled()) notFound()
  const fromProfessional = (await searchParams).from === 'professional'
  let request: Awaited<ReturnType<typeof getOwnClosureRequest>>
  try {
    request = await getOwnClosureRequest()
  } catch (error) {
    if (error instanceof MarketplaceAccountAccessError) {
      if (error.status === 401)
        redirect(
          protectedSignInHref(
            fromProfessional ? 'professional' : 'client',
            fromProfessional
              ? '/account/close?from=professional'
              : '/account/close',
          ),
        )
      notFound()
    }
    throw error
  }
  if (!request) notFound()
  return (
    <main className="min-h-screen bg-background px-5 py-10 text-foreground">
      <div className="mx-auto max-w-2xl">
        <Link href="/" className="text-sm underline">
          ← Archimart
        </Link>
        <h1 className="mt-8 text-3xl font-semibold">Request account closure</h1>
        {request.pending ? (
          <p className="mt-6 rounded-xl border border-border bg-card p-6 text-sm">
            Your request is awaiting manual administrator review. No account
            data has been deleted.
          </p>
        ) : (
          <ClosureRequestForm />
        )}
      </div>
    </main>
  )
}
