'use server'

import { revalidatePath } from 'next/cache'
import { hasUnexpectedEnquiryActionFields } from '@/lib/marketplace-enquiry-action-fields'
import { recordProfessionalEngagementActivity } from '@/lib/marketplace-engagement-workflow-server'
import { isLocalEnquiryWorkflowEnabled } from '@/lib/phase2-enquiry-gate'

export type ActivityState = { message: string; completed: boolean }

export async function recordEngagementActivityAction(
  _state: ActivityState,
  formData: FormData,
): Promise<ActivityState> {
  if (!isLocalEnquiryWorkflowEnabled())
    return { message: 'This page is unavailable.', completed: false }
  if (
    hasUnexpectedEnquiryActionFields(formData, [
      'engagementId',
      'expectedStatus',
      'action',
      'detail',
    ])
  )
    return { message: 'Invalid update.', completed: false }
  const action = formData.get('action')
  const expectedStatus = formData.get('expectedStatus')
  if (
    (action !== 'progress_updated' && action !== 'completion_proposed') ||
    (expectedStatus !== 'accepted' && expectedStatus !== 'in_progress')
  )
    return { message: 'Invalid update.', completed: false }
  const engagementId = String(formData.get('engagementId') ?? '')
  try {
    await recordProfessionalEngagementActivity({
      engagementId,
      expectedStatus,
      action,
      detail: String(formData.get('detail') ?? ''),
    })
    revalidatePath(`/account/professional/engagements/${engagementId}`)
    revalidatePath(`/account/engagements/${engagementId}`)
    return {
      message:
        action === 'progress_updated'
          ? 'Progress recorded.'
          : 'Completion proposed for client confirmation.',
      completed: true,
    }
  } catch {
    return {
      message:
        'Could not record this update. Refresh and review the current status.',
      completed: false,
    }
  }
}
