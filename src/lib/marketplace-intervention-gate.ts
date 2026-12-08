import 'server-only'

import { isLocalEnquiryWorkflowEnabled } from './phase2-enquiry-gate'

export function isLocalMarketplaceInterventionEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return (
    isLocalEnquiryWorkflowEnabled(env) &&
    env.MARKETPLACE_PHASE2_INTERVENTIONS_ENABLED === 'true'
  )
}
