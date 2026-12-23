import 'server-only'

import {
  authorizeAdministratorOversight,
  authorizeClientEngagementAccess,
  authorizeProfessionalEngagementAccess,
  type LinkedEngagement,
  type LinkedEnquiry,
  type MarketplaceParticipant,
} from './marketplace-enquiry-engagement-authorization'
import type { MarketplaceEngagementStatus } from './marketplace-enquiry-engagement-lifecycle'
import {
  interventionReason,
  MarketplaceInterventionError,
  planAdministrativeClosure,
  planCancellationDecision,
  planClientEnquiryCancellation,
  planDisputeInitiation,
  planDisputeResolution,
  planEngagementCancellationRequest,
  planEnquiryReassignment,
} from './marketplace-intervention-policy'

type Account = NonNullable<MarketplaceParticipant['account']>
type Administrator = { id: string; isActive: boolean; authSubject: string }
type Actor =
  | { kind: 'client' | 'professional'; account: Account }
  | { kind: 'administrator'; administrator: Administrator }

type EngagementCommand =
  | {
      kind: 'request_cancellation'
      reason: string
      requesterKind: 'client' | 'professional'
      actorAccountId: string
      previousStatus: MarketplaceEngagementStatus
    }
  | {
      kind: 'dispute'
      reason: string
      requesterKind: 'client' | 'professional'
      actorAccountId: string
      previousStatus: MarketplaceEngagementStatus
    }
  | {
      kind: 'decide_cancellation'
      requestId: string
      reason: string
      action: 'cancellation_approved' | 'cancellation_declined'
      requestStatus: 'approved' | 'declined'
      previousStatus: MarketplaceEngagementStatus
      nextStatus: MarketplaceEngagementStatus
      adminId: string
    }
  | {
      kind: 'resolve_dispute'
      reason: string
      action: 'dispute_resolved' | 'administratively_closed'
      nextStatus: MarketplaceEngagementStatus
      adminId: string
    }
  | {
      kind: 'close'
      reason: string
      previousStatus: MarketplaceEngagementStatus
      adminId: string
    }

type EngagementContext = {
  client: MarketplaceParticipant
  professional: MarketplaceParticipant
  enquiry: LinkedEnquiry | null
  engagement: LinkedEngagement | null
  admin: { id: string; isActive: boolean } | null
  pendingCancellation: {
    id: string
    status: 'pending' | 'approved' | 'declined'
  } | null
  disputedFrom: MarketplaceEngagementStatus | null
  save: (command: EngagementCommand) => Promise<void>
}

type Dependencies = {
  enabled: () => boolean
  requireClient: () => Promise<Account>
  requireProfessional: () => Promise<Account>
  requireAdministrator: () => Promise<Administrator>
  withLockedReassignment: (
    admin: Administrator,
    enquiryId: string,
    replacementId: string,
    run: (context: {
      enquiry: LinkedEnquiry | null
      replacement: MarketplaceParticipant
      target: {
        id: string
        publicationStatus: string
        ownerAccountId: string | null
        ownershipDisputeOpen: boolean
      }
      hasEngagement: boolean
      save: (values: {
        previousProfessionalAccountId: string | null
        nextProfessionalAccountId: string
        reason: string
      }) => Promise<void>
    }) => Promise<void>,
  ) => Promise<void>
  withLockedClientEnquiry: (
    client: Account,
    enquiryId: string,
    run: (context: {
      client: MarketplaceParticipant
      enquiry: LinkedEnquiry | null
      hasEngagement: boolean
      save: (values: {
        previousStatus: 'new' | 'pending_professional_response'
        reason: string
      }) => Promise<void>
    }) => Promise<void>,
  ) => Promise<void>
  withLockedEngagement: (
    actor: Actor,
    engagementId: string,
    run: (context: EngagementContext) => Promise<void>,
  ) => Promise<void>
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function createMarketplaceInterventions(deps: Dependencies) {
  function validate(id: string, reason: string) {
    if (!deps.enabled()) throw new MarketplaceInterventionError('unavailable')
    if (!uuid.test(id)) throw new MarketplaceInterventionError('invalid')
    return interventionReason(reason)
  }

  function checkEngagement(context: EngagementContext, id: string) {
    const { engagement, enquiry } = context
    if (
      !engagement ||
      !enquiry ||
      engagement.id !== id ||
      engagement.enquiryId !== enquiry.id ||
      enquiry.status !== 'accepted' ||
      engagement.clientAccountId !== enquiry.clientAccountId ||
      engagement.professionalAccountId !== enquiry.assignedProfessionalAccountId
    )
      throw new MarketplaceInterventionError('unavailable')
    return engagement
  }

  function checkActor(
    context: EngagementContext,
    actor: Actor,
    engagement: LinkedEngagement,
  ) {
    if (actor.kind === 'administrator') {
      if (context.admin?.id !== actor.administrator.id)
        throw new MarketplaceInterventionError('unavailable')
      authorizeAdministratorOversight(context.admin)
    } else {
      const snapshot =
        actor.kind === 'client' ? context.client : context.professional
      if (
        snapshot.account?.id !== actor.account.id ||
        snapshot.identity?.id !== actor.account.authSubject
      )
        throw new MarketplaceInterventionError('unavailable')
      if (actor.kind === 'client')
        authorizeClientEngagementAccess(snapshot, engagement)
      else authorizeProfessionalEngagementAccess(snapshot, engagement)
    }
  }

  return {
    async reassignEnquiry(input: {
      enquiryId: string
      replacementProfessionalAccountId: string
      reason: string
    }) {
      const reason = validate(input.enquiryId, input.reason)
      if (!uuid.test(input.replacementProfessionalAccountId))
        throw new MarketplaceInterventionError('invalid')
      const admin = await deps.requireAdministrator()
      await deps.withLockedReassignment(
        admin,
        input.enquiryId,
        input.replacementProfessionalAccountId,
        async (context) => {
          if (
            !context.enquiry ||
            context.enquiry.id !== input.enquiryId ||
            context.hasEngagement
          )
            throw new MarketplaceInterventionError('conflict')
          const values = planEnquiryReassignment({
            adminId: admin.id,
            enquiry: context.enquiry,
            replacement: context.replacement,
            target: context.target,
            reason,
          })
          await context.save(values)
        },
      )
    },
    async cancelClientEnquiry(input: { enquiryId: string; reason: string }) {
      const reason = validate(input.enquiryId, input.reason)
      const client = await deps.requireClient()
      await deps.withLockedClientEnquiry(
        client,
        input.enquiryId,
        async (context) => {
          if (
            !context.enquiry ||
            context.enquiry.id !== input.enquiryId ||
            context.client.account?.id !== client.id ||
            context.client.identity?.id !== client.authSubject
          )
            throw new MarketplaceInterventionError('unavailable')
          const values = planClientEnquiryCancellation({
            client: context.client,
            enquiry: context.enquiry,
            hasEngagement: context.hasEngagement,
            reason,
          })
          await context.save({
            previousStatus: values.previousStatus as
              'new' | 'pending_professional_response',
            reason: values.reason,
          })
        },
      )
    },
    async requestCancellation(input: {
      engagementId: string
      reason: string
      role: 'client' | 'professional'
    }) {
      const reason = validate(input.engagementId, input.reason)
      const account =
        input.role === 'client'
          ? await deps.requireClient()
          : await deps.requireProfessional()
      const actor: Actor = { kind: input.role, account }
      await deps.withLockedEngagement(
        actor,
        input.engagementId,
        async (context) => {
          const engagement = checkEngagement(context, input.engagementId)
          checkActor(context, actor, engagement)
          const planned = planEngagementCancellationRequest({
            requester:
              input.role === 'client' ? context.client : context.professional,
            engagement,
            pendingRequest: Boolean(context.pendingCancellation),
            reason,
          })
          await context.save({
            kind: 'request_cancellation',
            reason: planned.reason,
            requesterKind: planned.requesterKind,
            actorAccountId: account.id,
            previousStatus: engagement.status,
          })
        },
      )
    },
    async initiateDispute(input: {
      engagementId: string
      reason: string
      role: 'client' | 'professional'
    }) {
      const reason = validate(input.engagementId, input.reason)
      const account =
        input.role === 'client'
          ? await deps.requireClient()
          : await deps.requireProfessional()
      const actor: Actor = { kind: input.role, account }
      await deps.withLockedEngagement(
        actor,
        input.engagementId,
        async (context) => {
          const engagement = checkEngagement(context, input.engagementId)
          checkActor(context, actor, engagement)
          if (context.pendingCancellation)
            throw new MarketplaceInterventionError('conflict')
          const planned = planDisputeInitiation({
            requester:
              input.role === 'client' ? context.client : context.professional,
            engagement,
            reason,
          })
          await context.save({
            kind: 'dispute',
            reason: planned.reason,
            requesterKind: planned.requesterKind,
            actorAccountId: account.id,
            previousStatus: engagement.status,
          })
        },
      )
    },
    async decideCancellation(input: {
      engagementId: string
      requestId: string
      outcome: 'approve_close' | 'decline_keep_open'
      reason: string
    }) {
      const reason = validate(input.engagementId, input.reason)
      if (
        !uuid.test(input.requestId) ||
        !['approve_close', 'decline_keep_open'].includes(input.outcome)
      )
        throw new MarketplaceInterventionError('invalid')
      const admin = await deps.requireAdministrator()
      await deps.withLockedEngagement(
        { kind: 'administrator', administrator: admin },
        input.engagementId,
        async (context) => {
          const engagement = checkEngagement(context, input.engagementId)
          checkActor(
            context,
            { kind: 'administrator', administrator: admin },
            engagement,
          )
          if (context.pendingCancellation?.id !== input.requestId)
            throw new MarketplaceInterventionError('conflict')
          const planned = planCancellationDecision({
            adminId: admin.id,
            engagement,
            requestStatus: context.pendingCancellation.status,
            outcome: input.outcome,
            reason,
          })
          await context.save({
            kind: 'decide_cancellation',
            requestId: input.requestId,
            reason: planned.reason,
            action: planned.action,
            requestStatus: planned.requestStatus,
            previousStatus: engagement.status,
            nextStatus: planned.nextStatus,
            adminId: admin.id,
          })
        },
      )
    },
    async resolveDispute(input: {
      engagementId: string
      outcome: 'resume' | 'close'
      reason: string
    }) {
      const reason = validate(input.engagementId, input.reason)
      if (!['resume', 'close'].includes(input.outcome))
        throw new MarketplaceInterventionError('invalid')
      const admin = await deps.requireAdministrator()
      await deps.withLockedEngagement(
        { kind: 'administrator', administrator: admin },
        input.engagementId,
        async (context) => {
          const engagement = checkEngagement(context, input.engagementId)
          checkActor(
            context,
            { kind: 'administrator', administrator: admin },
            engagement,
          )
          if (context.pendingCancellation)
            throw new MarketplaceInterventionError('conflict')
          const planned = planDisputeResolution({
            adminId: admin.id,
            engagement,
            disputedFrom: context.disputedFrom,
            outcome: input.outcome,
            reason,
          })
          await context.save({
            kind: 'resolve_dispute',
            reason: planned.reason,
            action: planned.action,
            nextStatus: planned.nextStatus,
            adminId: admin.id,
          })
        },
      )
    },
    async closeEngagement(input: { engagementId: string; reason: string }) {
      const reason = validate(input.engagementId, input.reason)
      const admin = await deps.requireAdministrator()
      await deps.withLockedEngagement(
        { kind: 'administrator', administrator: admin },
        input.engagementId,
        async (context) => {
          const engagement = checkEngagement(context, input.engagementId)
          checkActor(
            context,
            { kind: 'administrator', administrator: admin },
            engagement,
          )
          const planned = planAdministrativeClosure({
            adminId: admin.id,
            engagement,
            pendingCancellation: Boolean(context.pendingCancellation),
            reason,
          })
          await context.save({
            kind: 'close',
            reason: planned.reason,
            previousStatus: planned.previousStatus,
            adminId: admin.id,
          })
        },
      )
    },
  }
}
