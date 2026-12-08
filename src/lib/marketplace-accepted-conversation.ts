import 'server-only'

import { MarketplaceEnquiryWorkflowError } from './marketplace-enquiry-workflow'

// Call only inside the locked professional-response transaction. Participants
// come from the accepted enquiry and are stored on its engagement, not here.
export async function createAcceptedEngagementConversation(
  enquiry: {
    id: string
    status: string
    clientAccountId: string
    assignedProfessionalAccountId: string | null
  },
  professionalAccountId: string,
  writes: {
    createEngagement: (values: {
      enquiryId: string
      clientAccountId: string
      professionalAccountId: string
    }) => Promise<string>
    createConversation: (engagementId: string) => Promise<void>
    recordCreation: (engagementId: string) => Promise<void>
  },
) {
  if (
    !enquiry.id ||
    enquiry.status !== 'accepted' ||
    !enquiry.clientAccountId ||
    !professionalAccountId ||
    enquiry.clientAccountId === professionalAccountId ||
    enquiry.assignedProfessionalAccountId !== professionalAccountId
  )
    throw new MarketplaceEnquiryWorkflowError('conflict')

  const engagementId = await writes.createEngagement({
    enquiryId: enquiry.id,
    clientAccountId: enquiry.clientAccountId,
    professionalAccountId,
  })
  if (!engagementId) throw new MarketplaceEnquiryWorkflowError('conflict')
  await writes.createConversation(engagementId)
  await writes.recordCreation(engagementId)
}
