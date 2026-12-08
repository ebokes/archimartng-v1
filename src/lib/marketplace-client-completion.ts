import 'server-only'

import {
  authorizeClientCompletionDecision,
  authorizeProfessionalEngagementAccess,
  type LinkedEngagement,
  type LinkedEnquiry,
  type MarketplaceParticipant,
} from './marketplace-enquiry-engagement-authorization'
import { transitionMarketplaceEngagement } from './marketplace-enquiry-engagement-lifecycle'

export class MarketplaceClientCompletionError extends Error {
  constructor(readonly code: 'invalid' | 'conflict' | 'unavailable') {
    super('Completion confirmation unavailable')
    this.name = 'MarketplaceClientCompletionError'
  }
}

type Account = NonNullable<MarketplaceParticipant['account']>
type Context = {
  client: MarketplaceParticipant
  professional: MarketplaceParticipant
  engagement: LinkedEngagement | null
  enquiry: LinkedEnquiry | null
  save: () => Promise<void>
}
type Dependencies = {
  enabled: () => boolean
  requireClient: () => Promise<Account>
  withLockedEngagement: (
    account: Account,
    engagementId: string,
    run: (context: Context) => Promise<void>,
  ) => Promise<void>
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function createMarketplaceClientCompletion(deps: Dependencies) {
  return async function confirmCompletion(engagementId: string): Promise<void> {
    if (!deps.enabled())
      throw new MarketplaceClientCompletionError('unavailable')
    if (!uuid.test(engagementId))
      throw new MarketplaceClientCompletionError('invalid')
    const account = await deps.requireClient()
    await deps.withLockedEngagement(account, engagementId, async (locked) => {
      const { client, professional, engagement, enquiry } = locked
      if (
        !engagement ||
        !enquiry ||
        client.account?.id !== account.id ||
        client.identity?.id !== account.authSubject ||
        engagement.id !== engagementId ||
        engagement.clientAccountId !== enquiry.clientAccountId ||
        engagement.professionalAccountId !==
          enquiry.assignedProfessionalAccountId ||
        engagement.enquiryId !== enquiry.id ||
        enquiry.status !== 'accepted'
      )
        throw new MarketplaceClientCompletionError('unavailable')
      authorizeClientCompletionDecision(client, engagement)
      authorizeProfessionalEngagementAccess(professional, engagement)
      transitionMarketplaceEngagement({
        current: engagement.status,
        next: 'completed',
        actor: { kind: 'client' },
      })
      await locked.save()
    })
  }
}
