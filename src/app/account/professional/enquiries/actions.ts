'use server'

import { respondToAssignedEnquiry } from '@/lib/marketplace-enquiry-workflow-server'
import {
  isLocalEnquiryAcceptanceEnabled,
  isLocalEnquiryWorkflowEnabled,
} from '@/lib/phase2-enquiry-gate'

export type ResponseState = { message: string; completed: boolean }

export async function respondToEnquiryAction(
  _state: ResponseState,
  formData: FormData,
): Promise<ResponseState> {
  if (!isLocalEnquiryWorkflowEnabled())
    return { message: 'This page is unavailable.', completed: false }
  const allowed = ['enquiryId', 'decision', 'reason']
  if (
    [...formData.keys()].some(
      (key) => key !== '$ACTION_KEY' && !allowed.includes(key),
    ) ||
    allowed.some((key) => formData.getAll(key).length > 1)
  )
    return { message: 'Invalid response.', completed: false }
  const decision = formData.get('decision')
  if (decision !== 'accepted' && decision !== 'declined')
    return { message: 'Invalid response.', completed: false }
  if (decision === 'accepted' && !isLocalEnquiryAcceptanceEnabled())
    return { message: 'Acceptance is not available yet.', completed: false }
  try {
    await respondToAssignedEnquiry(
      String(formData.get('enquiryId') ?? ''),
      decision,
      String(formData.get('reason') ?? ''),
    )
    return {
      message:
        decision === 'declined' ? 'Enquiry declined.' : 'Enquiry accepted.',
      completed: true,
    }
  } catch {
    return {
      message: 'Could not record this response. Refresh and try again.',
      completed: false,
    }
  }
}
