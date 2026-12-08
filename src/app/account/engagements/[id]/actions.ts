'use server'

import { revalidatePath } from 'next/cache'
import { hasUnexpectedEnquiryActionFields } from '@/lib/marketplace-enquiry-action-fields'
import { confirmClientEngagementCompletion } from '@/lib/marketplace-client-completion-server'
import { isLocalEnquiryWorkflowEnabled } from '@/lib/phase2-enquiry-gate'

export type ConfirmationState = { message: string; completed: boolean }

export async function confirmEngagementCompletionAction(
  _state: ConfirmationState,
  formData: FormData,
): Promise<ConfirmationState> {
  if (!isLocalEnquiryWorkflowEnabled())
    return { message: 'This page is unavailable.', completed: false }
  if (hasUnexpectedEnquiryActionFields(formData, ['engagementId']))
    return { message: 'Invalid confirmation.', completed: false }
  const value = formData.get('engagementId')
  if (typeof value !== 'string')
    return { message: 'Invalid confirmation.', completed: false }
  try {
    await confirmClientEngagementCompletion(value)
    revalidatePath(`/account/engagements/${value}`)
    revalidatePath(`/account/professional/engagements/${value}`)
    return { message: 'Completion confirmed.', completed: true }
  } catch {
    return {
      message:
        'Could not confirm completion. Refresh and review the current status.',
      completed: false,
    }
  }
}
