import 'server-only'

import {
  isClientSessionAdmissionEnabled,
  isProfessionalSessionAdmissionEnabled,
} from './client-session-admission'

export function isLocalEnquiryWorkflowEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return (
    env.NODE_ENV === 'development' &&
    !env.VERCEL_ENV &&
    env.MARKETPLACE_PHASE2_ENQUIRIES_ENABLED === 'true' &&
    isClientSessionAdmissionEnabled(env) &&
    isProfessionalSessionAdmissionEnabled(env)
  )
}

// The PRD requires a conversation on acceptance. A separately reviewed
// conversation schema and implementation must precede activation.
export function isLocalEnquiryAcceptanceEnabled() {
  return false
}
