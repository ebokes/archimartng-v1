import 'server-only'

import {
  authorizeClientEngagementAccess,
  authorizeProfessionalEngagementAccess,
  authorizeProfessionalProgressUpdate,
  type LinkedEngagement,
  type LinkedEnquiry,
  type MarketplaceParticipant,
} from './marketplace-enquiry-engagement-authorization'
import {
  transitionMarketplaceEngagement,
  type MarketplaceEngagementStatus,
} from './marketplace-enquiry-engagement-lifecycle'

export class MarketplaceEngagementWorkflowError extends Error {
  constructor(readonly code: 'invalid' | 'conflict' | 'unavailable') {
    super('Engagement update unavailable')
    this.name = 'MarketplaceEngagementWorkflowError'
  }
}

type Account = NonNullable<MarketplaceParticipant['account']>
type Context = {
  professional: MarketplaceParticipant
  client: MarketplaceParticipant
  engagement: LinkedEngagement | null
  enquiry: LinkedEnquiry | null
  latestProgressDetail: string | null
  save: (values: {
    action: 'progress_updated' | 'completion_proposed'
    detail: string
    previousStatus: MarketplaceEngagementStatus
    nextStatus: MarketplaceEngagementStatus
  }) => Promise<void>
}
type Dependencies = {
  enabled: () => boolean
  requireProfessional: () => Promise<Account>
  withLockedEngagement: (
    account: Account,
    engagementId: string,
    run: (context: Context) => Promise<void>,
  ) => Promise<void>
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function createMarketplaceEngagementWorkflow(deps: Dependencies) {
  return async function recordProfessionalActivity(input: {
    engagementId: string
    expectedStatus: MarketplaceEngagementStatus
    action: 'progress_updated' | 'completion_proposed'
    detail: string
  }): Promise<void> {
    if (!deps.enabled())
      throw new MarketplaceEngagementWorkflowError('unavailable')
    if (
      !uuid.test(input.engagementId) ||
      !['accepted', 'in_progress'].includes(input.expectedStatus) ||
      !['progress_updated', 'completion_proposed'].includes(input.action)
    )
      throw new MarketplaceEngagementWorkflowError('invalid')
    const detail = input.detail.trim()
    if (!detail || detail.length > 2000)
      throw new MarketplaceEngagementWorkflowError('invalid')
    const account = await deps.requireProfessional()
    await deps.withLockedEngagement(
      account,
      input.engagementId,
      async (locked) => {
        const { engagement, enquiry, professional, client } = locked
        if (
          !engagement ||
          !enquiry ||
          professional.account?.id !== account.id ||
          professional.identity?.id !== account.authSubject ||
          engagement.id !== input.engagementId ||
          engagement.clientAccountId !== enquiry.clientAccountId ||
          engagement.professionalAccountId !==
            enquiry.assignedProfessionalAccountId ||
          engagement.enquiryId !== enquiry.id ||
          enquiry.status !== 'accepted'
        )
          throw new MarketplaceEngagementWorkflowError('unavailable')
        authorizeProfessionalEngagementAccess(professional, engagement)
        authorizeClientEngagementAccess(client, engagement)
        if (engagement.status !== input.expectedStatus)
          throw new MarketplaceEngagementWorkflowError('conflict')
        if (input.action === 'progress_updated') {
          authorizeProfessionalProgressUpdate(professional, engagement)
          if (
            engagement.status === 'in_progress' &&
            locked.latestProgressDetail === detail
          )
            throw new MarketplaceEngagementWorkflowError('conflict')
          const nextStatus =
            engagement.status === 'accepted'
              ? transitionMarketplaceEngagement({
                  current: 'accepted',
                  next: 'in_progress',
                  actor: { kind: 'professional' },
                })
              : 'in_progress'
          await locked.save({
            action: 'progress_updated',
            detail,
            previousStatus: engagement.status,
            nextStatus,
          })
        } else {
          const nextStatus = transitionMarketplaceEngagement({
            current: engagement.status,
            next: 'completion_proposed',
            actor: { kind: 'professional' },
          })
          await locked.save({
            action: 'completion_proposed',
            detail,
            previousStatus: engagement.status,
            nextStatus,
          })
        }
      },
    )
  }
}
