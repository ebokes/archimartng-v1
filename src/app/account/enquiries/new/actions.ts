'use server'

import { submitAuthenticatedProfessionalEnquiry } from '@/lib/marketplace-enquiry-workflow-server'
import { isLocalEnquiryWorkflowEnabled } from '@/lib/phase2-enquiry-gate'

export type EnquiryFormState = { message: string; submitted: boolean }

export async function submitAuthenticatedEnquiryAction(
  _state: EnquiryFormState,
  formData: FormData,
): Promise<EnquiryFormState> {
  if (!isLocalEnquiryWorkflowEnabled())
    return { message: 'This page is unavailable.', submitted: false }
  const allowed = ['slug', 'message', 'phone', 'consentAccepted']
  if (
    [...formData.keys()].some(
      (key) => key !== '$ACTION_KEY' && !allowed.includes(key),
    ) ||
    allowed.some((key) => formData.getAll(key).length > 1)
  )
    return { message: 'Check the form and try again.', submitted: false }
  try {
    await submitAuthenticatedProfessionalEnquiry({
      slug: formData.get('slug'),
      message: formData.get('message'),
      phone: formData.get('phone') ?? '',
      consentAccepted: formData.get('consentAccepted'),
    })
    return { message: 'Your enquiry was recorded.', submitted: true }
  } catch {
    return {
      message:
        'Could not submit this enquiry. Check the listing and try again later.',
      submitted: false,
    }
  }
}
