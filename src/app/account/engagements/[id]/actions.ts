'use server'

import { refresh, revalidatePath } from 'next/cache'
import {
  createClientCompletionAction,
  type ConfirmationState,
} from '@/lib/marketplace-client-completion-action'
import { confirmClientEngagementCompletion } from '@/lib/marketplace-client-completion-server'
import { marketplaceEngagementReaders } from '@/lib/marketplace-engagement-readers'
import { isLocalEnquiryWorkflowEnabled } from '@/lib/phase2-enquiry-gate'

export type { ConfirmationState }

const run = createClientCompletionAction({
  enabled: isLocalEnquiryWorkflowEnabled,
  confirm: confirmClientEngagementCompletion,
  readCommitted: marketplaceEngagementReaders.getClient,
  revalidate: (id) => {
    revalidatePath(`/account/engagements/${id}`)
    revalidatePath(`/account/professional/engagements/${id}`)
  },
  refresh,
})

export async function confirmEngagementCompletionAction(
  state: ConfirmationState,
  formData: FormData,
): Promise<ConfirmationState> {
  return run(state, formData)
}
