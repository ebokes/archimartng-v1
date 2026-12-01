import 'server-only'

import { notFound, redirect } from 'next/navigation'
import { MarketplaceAccountAccessError } from './marketplace-account-authorization'
import { MarketplaceFlowAccessError } from './marketplace-enquiry-engagement-authorization'
import { protectedSignInHref } from './protected-return-path'
import { requireProfessionalStatus } from './require-marketplace-account'

export async function handleApprovedProfessionalPageError(
  error: unknown,
  requested: string,
  getStatus: typeof requireProfessionalStatus = requireProfessionalStatus,
): Promise<never> {
  if (
    error instanceof MarketplaceAccountAccessError ||
    error instanceof MarketplaceFlowAccessError
  ) {
    if (error.status === 401)
      redirect(protectedSignInHref('professional', requested))
    // Only an active pending or rejected professional sees the private status.
    const account = await getStatus().catch((statusError) => {
      if (statusError instanceof MarketplaceAccountAccessError) notFound()
      throw statusError
    })
    if (
      account.approvalStatus === 'pending' ||
      account.approvalStatus === 'rejected'
    )
      redirect('/account/professional/status')
    notFound()
  }
  throw error
}
