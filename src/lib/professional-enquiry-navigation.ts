const professionalSlugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export function selectedProfessionalSlug(value: unknown): string | null {
  if (
    typeof value !== 'string' ||
    value.length > 160 ||
    !professionalSlugPattern.test(value)
  )
    return null
  return value
}

export function authenticatedProfessionalEnquiryPath(
  slug: string,
): `/account/enquiries/new?professional=${string}` {
  return `/account/enquiries/new?professional=${encodeURIComponent(slug)}`
}

export function professionalEnquirySignInPath(slug: string): string {
  return `/account/sign-in?professional=${encodeURIComponent(slug)}`
}

export function clientSignInDestination(
  selection: unknown,
  enquiriesEnabled: boolean,
): '/account' | `/account/enquiries/new?professional=${string}` {
  const slug = enquiriesEnabled ? selectedProfessionalSlug(selection) : null
  return slug ? authenticatedProfessionalEnquiryPath(slug) : '/account'
}
