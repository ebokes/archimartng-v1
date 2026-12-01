import 'server-only'

import { notFound, redirect } from 'next/navigation'
import { AdminAccessError } from './admin-authorization'
import { protectedSignInHref } from './protected-return-path'

export function handleAdminPageError(error: unknown, requested: string): never {
  if (error instanceof AdminAccessError) {
    if (error.status === 401) redirect(protectedSignInHref('admin', requested))
    notFound()
  }
  throw error
}
