'use server'

import { revalidatePath } from 'next/cache'
import {
  createInterventionAction,
  type InterventionFormState,
} from '@/lib/marketplace-intervention-action'
import { isLocalMarketplaceInterventionEnabled } from '@/lib/marketplace-intervention-gate'
import { marketplaceInterventions } from '@/lib/marketplace-interventions-server'

export type { InterventionFormState }

const run = async (
  operation: string,
  input: {
    id: string
    reason: string
    role: 'client' | 'professional' | 'administrator'
    replacementId?: string
    requestId?: string
    outcome?: string
  },
) => {
  switch (operation) {
    case 'cancel_enquiry':
      return marketplaceInterventions.cancelClientEnquiry({
        enquiryId: input.id,
        reason: input.reason,
      })
    case 'request_cancellation':
      return marketplaceInterventions.requestCancellation({
        engagementId: input.id,
        reason: input.reason,
        role: input.role as 'client' | 'professional',
      })
    case 'dispute':
      return marketplaceInterventions.initiateDispute({
        engagementId: input.id,
        reason: input.reason,
        role: input.role as 'client' | 'professional',
      })
    case 'reassign':
      return marketplaceInterventions.reassignEnquiry({
        enquiryId: input.id,
        replacementProfessionalAccountId: input.replacementId!,
        reason: input.reason,
      })
    case 'decide_cancellation':
      return marketplaceInterventions.decideCancellation({
        engagementId: input.id,
        requestId: input.requestId!,
        outcome: input.outcome as 'approve_close' | 'decline_keep_open',
        reason: input.reason,
      })
    case 'resolve_dispute':
      return marketplaceInterventions.resolveDispute({
        engagementId: input.id,
        outcome: input.outcome as 'resume' | 'close',
        reason: input.reason,
      })
    case 'close_engagement':
      return marketplaceInterventions.closeEngagement({
        engagementId: input.id,
        reason: input.reason,
      })
  }
}

function revalidate(operation: string, id: string) {
  if (operation === 'cancel_enquiry' || operation === 'reassign') {
    revalidatePath('/account/enquiries')
    revalidatePath('/account/professional/enquiries')
    revalidatePath(`/admin/marketplace-oversight/enquiries/${id}`)
  } else {
    revalidatePath(`/account/engagements/${id}`)
    revalidatePath(`/account/professional/engagements/${id}`)
    revalidatePath(`/admin/marketplace-oversight/engagements/${id}`)
  }
}

const client = createInterventionAction(
  { enabled: isLocalMarketplaceInterventionEnabled, run, revalidate },
  'client',
)
const professional = createInterventionAction(
  { enabled: isLocalMarketplaceInterventionEnabled, run, revalidate },
  'professional',
)
const administrator = createInterventionAction(
  { enabled: isLocalMarketplaceInterventionEnabled, run, revalidate },
  'administrator',
)

export async function clientInterventionAction(
  state: InterventionFormState,
  data: FormData,
) {
  return client(state, data)
}
export async function professionalInterventionAction(
  state: InterventionFormState,
  data: FormData,
) {
  return professional(state, data)
}
export async function administratorInterventionAction(
  state: InterventionFormState,
  data: FormData,
) {
  return administrator(state, data)
}
