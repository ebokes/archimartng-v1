import { selectedProfessionalSlug } from './professional-enquiry-navigation'

export type ProtectedArea = 'client' | 'professional' | 'admin'

const signInRoutes: Record<ProtectedArea, string> = {
  client: '/account/sign-in',
  professional: '/account/professional/sign-in',
  admin: '/admin/sign-in',
}

const defaultRoutes: Record<ProtectedArea, string> = {
  client: '/account',
  professional: '/account/professional/status',
  admin: '/admin',
}

const uuid = '[0-9a-fA-F-]{36}'
const engagementPathId =
  '[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}'
const adminPath = new RegExp(
  `^/admin(?:/(?:enquiries|applications|plans|professionals|marketplace-accounts|professional-accounts)(?:/(?:new|${uuid})(?:/edit)?)?)?$`,
)
const adminOversightPath = new RegExp(
  `^/admin/marketplace-oversight(?:/(?:enquiries|engagements)(?:/${engagementPathId})?)?$`,
)

export function safeReturnDestination(
  area: ProtectedArea,
  candidate: unknown,
): string {
  const fallback = defaultRoutes[area]
  if (
    typeof candidate !== 'string' ||
    candidate.length > 300 ||
    !candidate.startsWith('/') ||
    candidate.startsWith('//') ||
    /[\\\s\x00-\x1f#%]/.test(candidate)
  )
    return fallback

  const [pathname, query, extra] = candidate.split('?')
  if (extra !== undefined || pathname === signInRoutes[area]) return fallback
  if (area === 'client') {
    if (
      query === undefined &&
      [
        '/account',
        '/account/enquiries',
        '/account/engagements',
        '/account/close',
        '/account/professional/onboard',
      ].includes(pathname)
    )
      return pathname
    if (
      query === undefined &&
      new RegExp(`^/account/engagements/${engagementPathId}$`).test(pathname)
    )
      return pathname
    if (pathname === '/account/enquiries/new' && query) {
      const params = new URLSearchParams(query)
      const slug = selectedProfessionalSlug(params.get('professional'))
      if (slug && [...params.keys()].length === 1)
        return `/account/enquiries/new?professional=${slug}`
    }
    return fallback
  }
  if (area === 'professional') {
    if (candidate === '/account/close?from=professional') return candidate
    return query === undefined &&
      [
        '/account/professional/status',
        '/account/professional/profile',
        '/account/professional/enquiries',
        '/account/professional/engagements',
      ].includes(pathname)
      ? pathname
      : query === undefined &&
          new RegExp(
            `^/account/professional/engagements/${engagementPathId}$`,
          ).test(pathname)
        ? pathname
        : fallback
  }
  if (pathname === '/admin/professionals/new' && query) {
    const params = new URLSearchParams(query)
    const id = params.get('applicationId')
    if (
      id &&
      new RegExp(`^${uuid}$`).test(id) &&
      [...params.keys()].length === 1
    )
      return `/admin/professionals/new?applicationId=${id}`
  }
  return query === undefined &&
    (adminPath.test(pathname) || adminOversightPath.test(pathname))
    ? pathname
    : fallback
}

export function protectedSignInHref(
  area: ProtectedArea,
  requested: string,
): string {
  const destination = safeReturnDestination(area, requested)
  return `${signInRoutes[area]}?returnTo=${encodeURIComponent(destination)}`
}
