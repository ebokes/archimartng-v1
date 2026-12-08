import 'server-only'

import { notFound, redirect } from 'next/navigation'
import { MarketplaceAccountAccessError } from './marketplace-account-authorization'
import { MarketplaceFlowAccessError } from './marketplace-enquiry-engagement-authorization'
import { protectedSignInHref } from './protected-return-path'

export function handleClientEngagementPageError(
  error: unknown,
  requested: string,
): never {
  if (
    error instanceof MarketplaceAccountAccessError ||
    error instanceof MarketplaceFlowAccessError
  ) {
    if (error.status === 401) redirect(protectedSignInHref('client', requested))
    notFound()
  }
  throw error
}
