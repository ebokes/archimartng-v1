export function isMarketplaceAccountId(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    value,
  )
}

export function isLocalClosureManagementEnabled(
  env: NodeJS.ProcessEnv = process.env,
) {
  return (
    env.NODE_ENV === 'development' &&
    !env.VERCEL_ENV &&
    env.MARKETPLACE_ACCOUNT_CLOSURE_ENABLED === 'true'
  )
}

export function isLocalDisputeManagementEnabled(
  env: NodeJS.ProcessEnv = process.env,
) {
  return (
    env.NODE_ENV === 'development' &&
    !env.VERCEL_ENV &&
    env.MARKETPLACE_PROFILE_DISPUTE_ENABLED === 'true'
  )
}
