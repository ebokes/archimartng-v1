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

export function isLocalEnquiryAcceptanceConfigured(
  env: Record<string, string | undefined> = process.env,
) {
  return (
    isLocalEnquiryWorkflowEnabled(env) &&
    env.MARKETPLACE_PHASE2_ACCEPTANCE_ENABLED === 'true' &&
    Boolean(env.MARKETPLACE_PROFESSIONAL_TEST_SUBJECT)
  )
}

// The subject must come from a validated Better Auth session, never form data.
export function isLocalEnquiryAcceptanceEnabled(
  subject: string | undefined,
  env: Record<string, string | undefined> = process.env,
) {
  return (
    isLocalEnquiryAcceptanceConfigured(env) &&
    Boolean(subject) &&
    subject === env.MARKETPLACE_PROFESSIONAL_TEST_SUBJECT
  )
}
