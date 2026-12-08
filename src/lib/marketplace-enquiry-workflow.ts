import 'server-only'

import { z } from 'zod'
import {
  authorizeAutomaticProfessionalAssignment,
  authorizeClientEnquirySubmission,
  authorizeProfessionalEnquiryResponse,
  type MarketplaceParticipant,
} from './marketplace-enquiry-engagement-authorization'
import { transitionMarketplaceEnquiry } from './marketplace-enquiry-engagement-lifecycle'

export const authenticatedEnquiryInput = z.strictObject({
  slug: z.string().trim().min(1).max(160),
  message: z.string().trim().min(20).max(4000),
  phone: z.string().trim().max(40),
  consentAccepted: z.literal('yes'),
})

// Keep the anonymous V1 consent version unchanged. This version records the
// authenticated form's explicit disclosure to the assigned professional.
export const AUTHENTICATED_ENQUIRY_CONSENT_VERSION =
  'enquiry-v2-authenticated-1'

export class MarketplaceEnquiryWorkflowError extends Error {
  constructor(readonly code: 'unavailable' | 'invalid' | 'conflict') {
    super('Enquiry operation unavailable')
    this.name = 'MarketplaceEnquiryWorkflowError'
  }
}

type Account = NonNullable<MarketplaceParticipant['account']>
type SubmissionContext = {
  client: MarketplaceParticipant
  professional: MarketplaceParticipant
  target: {
    id: string
    publicationStatus: string
    ownerAccountId: string | null
    ownershipDisputeOpen: boolean
  }
  name: string
  email: string
  save: (values: {
    name: string
    email: string
    phone: string | null
    message: string
    consentAccepted: true
    consentVersion: string
    professionalId: string
    clientAccountId: string
    assignedProfessionalAccountId: string
  }) => Promise<string>
}
type ResponseContext = {
  professional: MarketplaceParticipant
  target: {
    profileId: string | null
    ownedProfileId: string | null
    ownershipDisputeOpen: boolean
  }
  enquiry: {
    id: string
    clientAccountId: string
    assignedProfessionalAccountId: string | null
    status:
      | 'new'
      | 'pending_professional_response'
      | 'accepted'
      | 'declined'
      | 'cancelled'
  } | null
  save: (
    decision: 'accepted' | 'declined',
    reason: string | null,
  ) => Promise<void>
}

export function createMarketplaceEnquiryWorkflow(deps: {
  enabled: () => boolean
  acceptanceEnabled: (subject: string) => boolean
  requireClient: () => Promise<Account>
  requireProfessional: () => Promise<Account>
  consumeLimit: (accountId: string) => Promise<boolean>
  withLockedSubmission: <T>(
    account: Account,
    slug: string,
    run: (context: SubmissionContext) => Promise<T>,
  ) => Promise<T>
  withLockedResponse: <T>(
    account: Account,
    enquiryId: string,
    run: (context: ResponseContext) => Promise<T>,
  ) => Promise<T>
}) {
  return {
    async submit(raw: unknown) {
      if (!deps.enabled())
        throw new MarketplaceEnquiryWorkflowError('unavailable')
      const parsed = authenticatedEnquiryInput.safeParse(raw)
      if (!parsed.success) throw new MarketplaceEnquiryWorkflowError('invalid')
      const account = await deps.requireClient()
      if (!(await deps.consumeLimit(account.id)))
        throw new MarketplaceEnquiryWorkflowError('unavailable')
      try {
        return await deps.withLockedSubmission(
          account,
          parsed.data.slug,
          async (ctx) => {
            if (
              ctx.client.identity?.id !== account.authSubject ||
              ctx.client.account?.id !== account.id ||
              !ctx.name.trim() ||
              !ctx.email.trim()
            )
              throw new MarketplaceEnquiryWorkflowError('unavailable')
            authorizeClientEnquirySubmission(ctx.client, ctx.target)
            authorizeAutomaticProfessionalAssignment(
              ctx.professional,
              ctx.target,
            )
            const assignee = ctx.professional.account!.id
            return ctx.save({
              name: ctx.name,
              email: ctx.email,
              phone: parsed.data.phone || null,
              message: parsed.data.message,
              consentAccepted: true,
              consentVersion: AUTHENTICATED_ENQUIRY_CONSENT_VERSION,
              professionalId: ctx.target.id,
              clientAccountId: account.id,
              assignedProfessionalAccountId: assignee,
            })
          },
        )
      } catch (error) {
        if (error instanceof MarketplaceEnquiryWorkflowError) throw error
        throw new MarketplaceEnquiryWorkflowError('unavailable')
      }
    },
    async respond(
      enquiryId: string,
      decision: 'accepted' | 'declined',
      reason = '',
    ) {
      if (!deps.enabled())
        throw new MarketplaceEnquiryWorkflowError('unavailable')
      if (
        !/^[0-9a-f-]{36}$/i.test(enquiryId) ||
        !['accepted', 'declined'].includes(decision)
      )
        throw new MarketplaceEnquiryWorkflowError('invalid')
      const account = await deps.requireProfessional()
      if (
        decision === 'accepted' &&
        !deps.acceptanceEnabled(account.authSubject)
      )
        throw new MarketplaceEnquiryWorkflowError('unavailable')
      try {
        return await deps.withLockedResponse(
          account,
          enquiryId,
          async (ctx) => {
            if (
              ctx.professional.identity?.id !== account.authSubject ||
              ctx.professional.account?.id !== account.id
            )
              throw new MarketplaceEnquiryWorkflowError('unavailable')
            authorizeProfessionalEnquiryResponse(ctx.professional, ctx.enquiry)
            if (
              !ctx.enquiry ||
              !ctx.target.profileId ||
              ctx.target.profileId !== ctx.target.ownedProfileId ||
              ctx.target.ownershipDisputeOpen
            )
              throw new MarketplaceEnquiryWorkflowError('unavailable')
            transitionMarketplaceEnquiry({
              current: 'pending_professional_response',
              next: decision,
              actor: { kind: 'professional' },
            })
            await ctx.save(
              decision,
              decision === 'declined'
                ? reason.trim().slice(0, 1000) || null
                : null,
            )
          },
        )
      } catch (error) {
        if (error instanceof MarketplaceEnquiryWorkflowError) throw error
        throw new MarketplaceEnquiryWorkflowError('unavailable')
      }
    },
  }
}
