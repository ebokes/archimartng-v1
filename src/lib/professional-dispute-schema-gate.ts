// Migration 0006 was verified on Neon development. Keep the dependent route
// unavailable on Preview/Production until their separately approved rollout.
export function isProfessionalDisputeSchemaReady(
  env: NodeJS.ProcessEnv = process.env,
) {
  return env.NODE_ENV === 'development' && !env.VERCEL_ENV
}
