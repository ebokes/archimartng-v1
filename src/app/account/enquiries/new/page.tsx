import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { MarketplaceAccountAccessError } from '@/lib/marketplace-account-authorization'
import { isLocalEnquiryWorkflowEnabled } from '@/lib/phase2-enquiry-gate'
import { requireClientAccount } from '@/lib/require-marketplace-account'
import { getPublishedProfessional } from '@/lib/professionals'
import {
  professionalEnquirySignInPath,
  selectedProfessionalSlug,
} from '@/lib/professional-enquiry-navigation'
import { AuthenticatedEnquiryForm } from './enquiry-form'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = {
  title: 'New enquiry | Archimart',
  robots: { index: false, follow: false },
}

export default async function NewEnquiryPage({
  searchParams,
}: {
  searchParams: Promise<{ professional?: string }>
}) {
  if (!isLocalEnquiryWorkflowEnabled()) notFound()
  const slug = selectedProfessionalSlug((await searchParams).professional)
  if (!slug) notFound()
  const signInPath = professionalEnquirySignInPath(slug)
  try {
    await requireClientAccount()
  } catch (error) {
    if (error instanceof MarketplaceAccountAccessError && error.status === 401)
      redirect(signInPath)
    if (error instanceof MarketplaceAccountAccessError && error.status === 403)
      return (
        <main className="mx-auto max-w-2xl px-5 py-12">
          <h1 className="text-3xl font-semibold">Client sign-in required</h1>
          <p className="mt-4 text-sm text-muted-foreground">
            This enquiry requires an active client account. Sign out of any
            other account before signing in as a client.
          </p>
          <Link href={signInPath} className="mt-6 inline-block underline">
            Go to client sign-in
          </Link>
        </main>
      )
    notFound()
  }
  const profile = await getPublishedProfessional(slug)
  if (!profile) notFound()
  return (
    <main className="mx-auto max-w-2xl px-5 py-12">
      <Link href="/account/enquiries" className="text-sm underline">
        ← Your enquiries
      </Link>
      <h1 className="mt-8 text-3xl font-semibold">
        Enquire about {profile.displayName}
      </h1>
      <p className="mt-3 text-sm text-muted-foreground">
        Your verified account name and email will be used for this enquiry. The
        professional must respond before an engagement can begin.
      </p>
      <AuthenticatedEnquiryForm slug={slug} />
    </main>
  )
}
