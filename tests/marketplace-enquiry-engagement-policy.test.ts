import assert from 'node:assert/strict'
import test from 'node:test'
import {
  authorizeAdministratorOversight,
  authorizeAssignedProfessionalEnquiryAccess,
  authorizeAutomaticProfessionalAssignment,
  authorizeClientCompletionDecision,
  authorizeClientEngagementAccess,
  authorizeClientEnquiryAccess,
  authorizeClientEnquirySubmission,
  authorizeProfessionalEngagementAccess,
  authorizeProfessionalEnquiryResponse,
  authorizeProfessionalProgressUpdate,
  MarketplaceFlowAccessError,
  type LinkedEngagement,
  type LinkedEnquiry,
  type MarketplaceParticipant,
} from '../src/lib/marketplace-enquiry-engagement-authorization'
import {
  MarketplaceFlowError,
  transitionMarketplaceEngagement,
  transitionMarketplaceEnquiry,
  type MarketplaceEngagementStatus,
  type MarketplaceEnquiryStatus,
  type MarketplaceFlowActor,
} from '../src/lib/marketplace-enquiry-engagement-lifecycle'

const admin: MarketplaceFlowActor = {
  kind: 'administrator',
  adminId: 'admin-1',
}
const professional: MarketplaceFlowActor = { kind: 'professional' }
const client: MarketplaceFlowActor = { kind: 'client' }
const server: MarketplaceFlowActor = { kind: 'server_assignment' }
const reason = 'Reviewed decision'

function flowRejects(run: () => unknown, code: MarketplaceFlowError['code']) {
  assert.throws(
    run,
    (error) => error instanceof MarketplaceFlowError && error.code === code,
  )
}

function accessRejects(run: () => unknown, status: 401 | 403 = 403) {
  assert.throws(
    run,
    (error) =>
      error instanceof MarketplaceFlowAccessError && error.status === status,
  )
}

const clientAccount: MarketplaceParticipant = {
  identity: { id: 'client-subject', emailVerified: true },
  account: {
    id: 'client-account',
    authSubject: 'client-subject',
    role: 'client',
    status: 'active',
    approvalStatus: null,
  },
  hasAdministratorRecord: false,
}
const professionalAccount: MarketplaceParticipant = {
  identity: { id: 'professional-subject', emailVerified: true },
  account: {
    id: 'professional-account',
    authSubject: 'professional-subject',
    role: 'professional',
    status: 'active',
    approvalStatus: 'approved',
  },
  hasAdministratorRecord: false,
}
const enquiry: LinkedEnquiry = {
  id: 'enquiry-1',
  clientAccountId: 'client-account',
  assignedProfessionalAccountId: 'professional-account',
  status: 'pending_professional_response',
}
const engagement: LinkedEngagement = {
  id: 'engagement-1',
  enquiryId: 'enquiry-1',
  clientAccountId: 'client-account',
  professionalAccountId: 'professional-account',
  status: 'accepted',
}

test('enquiry transition matrix denies all unlisted and repeated transitions', () => {
  const states: MarketplaceEnquiryStatus[] = [
    'new',
    'pending_professional_response',
    'accepted',
    'declined',
    'cancelled',
  ]
  const allowed = new Map<string, MarketplaceFlowActor>([
    ['new:pending_professional_response', server],
    ['new:cancelled', admin],
    ['pending_professional_response:accepted', professional],
    ['pending_professional_response:declined', professional],
    ['pending_professional_response:cancelled', admin],
    ['declined:pending_professional_response', admin],
  ])
  for (const current of states)
    for (const next of states) {
      const actor: MarketplaceFlowActor =
        allowed.get(`${current}:${next}`) ?? professional
      const run = (): ReturnType<typeof transitionMarketplaceEnquiry> =>
        transitionMarketplaceEnquiry({ current, next, actor, reason })
      if (allowed.has(`${current}:${next}`)) {
        assert.deepEqual(run(), {
          status: next,
          engagementEligible: next === 'accepted',
        })
      } else flowRejects(run, 'invalid_transition')
    }
})

test('assignment, cancellation and acceptance require the intended actor and reason', () => {
  assert.equal(
    transitionMarketplaceEnquiry({
      current: 'new',
      next: 'pending_professional_response',
      actor: admin,
      reason,
    }).status,
    'pending_professional_response',
  )
  flowRejects(
    () =>
      transitionMarketplaceEnquiry({
        current: 'new',
        next: 'pending_professional_response',
        actor: admin,
        reason: ' ',
      }),
    'missing_reason',
  )
  flowRejects(
    () =>
      transitionMarketplaceEnquiry({
        current: 'new',
        next: 'pending_professional_response',
        actor: client,
      }),
    'forbidden',
  )
  flowRejects(
    () =>
      transitionMarketplaceEnquiry({
        current: 'pending_professional_response',
        next: 'accepted',
        actor: client,
      }),
    'forbidden',
  )
  flowRejects(
    () =>
      transitionMarketplaceEnquiry({
        current: 'pending_professional_response',
        next: 'declined',
        actor: admin,
        reason,
      }),
    'forbidden',
  )
  assert.equal(
    transitionMarketplaceEnquiry({
      current: 'new',
      next: 'cancelled',
      actor: client,
      reason,
    }).status,
    'cancelled',
  )
  assert.equal(
    transitionMarketplaceEnquiry({
      current: 'pending_professional_response',
      next: 'cancelled',
      actor: client,
      reason,
    }).status,
    'cancelled',
  )
  flowRejects(
    () =>
      transitionMarketplaceEnquiry({
        current: 'declined',
        next: 'pending_professional_response',
        actor: professional,
      }),
    'forbidden',
  )
  flowRejects(
    () =>
      transitionMarketplaceEnquiry({
        current: 'declined',
        next: 'pending_professional_response',
        actor: admin,
        reason: ' ',
      }),
    'missing_reason',
  )
  flowRejects(
    () =>
      transitionMarketplaceEnquiry({
        current: 'new',
        next: 'cancelled',
        actor: admin,
        reason: '',
      }),
    'missing_reason',
  )
  flowRejects(
    () =>
      transitionMarketplaceEnquiry({
        current: 'new',
        next: 'cancelled',
        actor: { kind: 'administrator', adminId: '' },
        reason,
      }),
    'forbidden',
  )
})

test('engagement transition matrix denies unlisted and duplicate transitions', () => {
  const states: MarketplaceEngagementStatus[] = [
    'accepted',
    'in_progress',
    'completion_proposed',
    'completed',
    'disputed',
    'administratively_closed',
  ]
  const allowed = new Map<string, MarketplaceFlowActor>([
    ['accepted:in_progress', professional],
    ['accepted:disputed', client],
    ['accepted:administratively_closed', admin],
    ['in_progress:completion_proposed', professional],
    ['in_progress:disputed', client],
    ['in_progress:administratively_closed', admin],
    ['completion_proposed:completed', client],
    ['completion_proposed:disputed', client],
    ['completion_proposed:administratively_closed', admin],
    ['completed:disputed', client],
    ['disputed:administratively_closed', admin],
    ['disputed:accepted', admin],
    ['disputed:in_progress', admin],
    ['disputed:completion_proposed', admin],
    ['disputed:completed', admin],
  ])
  for (const current of states)
    for (const next of states) {
      const actor: MarketplaceFlowActor =
        allowed.get(`${current}:${next}`) ?? professional
      const run = (): ReturnType<typeof transitionMarketplaceEngagement> =>
        transitionMarketplaceEngagement({ current, next, actor, reason })
      if (allowed.has(`${current}:${next}`)) assert.equal(run(), next)
      else flowRejects(run, 'invalid_transition')
    }
})

test('completion is client-confirmed and intervention is reasoned administrator action', () => {
  flowRejects(
    () =>
      transitionMarketplaceEngagement({
        current: 'completion_proposed',
        next: 'completed',
        actor: professional,
      }),
    'forbidden',
  )
  flowRejects(
    () =>
      transitionMarketplaceEngagement({
        current: 'accepted',
        next: 'in_progress',
        actor: client,
      }),
    'forbidden',
  )
  flowRejects(
    () =>
      transitionMarketplaceEngagement({
        current: 'in_progress',
        next: 'disputed',
        actor: admin,
        reason: ' ',
      }),
    'forbidden',
  )
  flowRejects(
    () =>
      transitionMarketplaceEngagement({
        current: 'in_progress',
        next: 'administratively_closed',
        actor: { kind: 'administrator', adminId: '' },
        reason,
      }),
    'forbidden',
  )
  assert.equal(
    transitionMarketplaceEngagement({
      current: 'disputed',
      next: 'completed',
      actor: admin,
      reason,
    }),
    'completed',
  )
})

test('verified active clients can submit to published targets and view only linked enquiries', () => {
  assert.doesNotThrow(() =>
    authorizeClientEnquirySubmission(clientAccount, {
      id: 'plan-1',
      publicationStatus: 'published',
    }),
  )
  assert.doesNotThrow(() =>
    authorizeClientEnquiryAccess(clientAccount, enquiry),
  )
  accessRejects(() =>
    authorizeClientEnquirySubmission(clientAccount, {
      id: 'plan-1',
      publicationStatus: 'draft',
    }),
  )
  accessRejects(() =>
    authorizeClientEnquirySubmission(clientAccount, {
      id: '',
      publicationStatus: 'published',
    }),
  )
  accessRejects(() =>
    authorizeClientEnquiryAccess(clientAccount, {
      ...enquiry,
      clientAccountId: null,
    }),
  )
  accessRejects(() =>
    authorizeClientEnquiryAccess(clientAccount, {
      ...enquiry,
      clientAccountId: 'other-client',
    }),
  )
  accessRejects(() => authorizeClientEnquiryAccess(clientAccount, null))
})

test('only assigned approved professional can see and respond to a pending enquiry', () => {
  assert.doesNotThrow(() =>
    authorizeAssignedProfessionalEnquiryAccess(professionalAccount, enquiry),
  )
  assert.doesNotThrow(() =>
    authorizeProfessionalEnquiryResponse(professionalAccount, enquiry),
  )
  accessRejects(() =>
    authorizeProfessionalEnquiryResponse(professionalAccount, {
      ...enquiry,
      status: 'accepted',
    }),
  )
  accessRejects(() =>
    authorizeProfessionalEnquiryResponse(professionalAccount, {
      ...enquiry,
      assignedProfessionalAccountId: 'other-professional',
    }),
  )
  accessRejects(() =>
    authorizeProfessionalEnquiryResponse(professionalAccount, {
      ...enquiry,
      assignedProfessionalAccountId: null,
    }),
  )
  accessRejects(() =>
    authorizeProfessionalEnquiryResponse(clientAccount, enquiry),
  )
})

test('automatic assignment requires the current eligible owner of a published, undisputed listing', () => {
  const target = {
    id: 'profile-1',
    publicationStatus: 'published',
    ownerAccountId: 'professional-account',
    ownershipDisputeOpen: false,
  }
  assert.doesNotThrow(() =>
    authorizeAutomaticProfessionalAssignment(professionalAccount, target),
  )
  accessRejects(() =>
    authorizeAutomaticProfessionalAssignment(professionalAccount, {
      ...target,
      ownerAccountId: null,
    }),
  )
  accessRejects(() =>
    authorizeAutomaticProfessionalAssignment(professionalAccount, {
      ...target,
      ownerAccountId: 'another-owner',
    }),
  )
  accessRejects(() =>
    authorizeAutomaticProfessionalAssignment(professionalAccount, {
      ...target,
      publicationStatus: 'draft',
    }),
  )
  accessRejects(() =>
    authorizeAutomaticProfessionalAssignment(professionalAccount, {
      ...target,
      ownershipDisputeOpen: true,
    }),
  )
  accessRejects(() =>
    authorizeAutomaticProfessionalAssignment(professionalAccount, {
      ...target,
      ownershipDisputeOpen: undefined as unknown as boolean,
    }),
  )
  accessRejects(() =>
    authorizeAutomaticProfessionalAssignment(
      {
        ...professionalAccount,
        account: { ...professionalAccount.account!, approvalStatus: 'pending' },
      },
      target,
    ),
  )
})

test('participant gates deny missing, unverified, suspended, closed, inconsistent and admin-overlap accounts', () => {
  const candidates: MarketplaceParticipant[] = [
    { ...clientAccount, identity: null },
    { ...clientAccount, account: null },
    {
      ...clientAccount,
      identity: { id: 'other-subject', emailVerified: true },
    },
    {
      ...clientAccount,
      identity: { id: 'client-subject', emailVerified: false },
    },
    { ...clientAccount, hasAdministratorRecord: true },
    {
      ...clientAccount,
      hasAdministratorRecord: undefined as unknown as boolean,
    },
    {
      ...clientAccount,
      account: { ...clientAccount.account!, status: 'suspended' },
    },
    {
      ...clientAccount,
      account: { ...clientAccount.account!, status: 'closed' },
    },
    {
      ...clientAccount,
      account: { ...clientAccount.account!, approvalStatus: 'approved' },
    },
  ]
  for (const candidate of candidates)
    accessRejects(
      () => authorizeClientEnquiryAccess(candidate, enquiry),
      candidate.identity ? 403 : 401,
    )
  for (const approvalStatus of ['pending', 'rejected', null] as const) {
    accessRejects(() =>
      authorizeProfessionalEnquiryResponse(
        {
          ...professionalAccount,
          account: { ...professionalAccount.account!, approvalStatus },
        },
        enquiry,
      ),
    )
  }
  for (const status of ['suspended', 'closed'] as const) {
    accessRejects(() =>
      authorizeProfessionalEnquiryResponse(
        {
          ...professionalAccount,
          account: { ...professionalAccount.account!, status },
        },
        enquiry,
      ),
    )
  }
  accessRejects(() =>
    authorizeProfessionalEnquiryResponse(
      { ...professionalAccount, hasAdministratorRecord: true },
      enquiry,
    ),
  )
})

test('engagement access, progress and completion are owner-scoped', () => {
  assert.doesNotThrow(() =>
    authorizeClientEngagementAccess(clientAccount, engagement),
  )
  assert.doesNotThrow(() =>
    authorizeProfessionalEngagementAccess(professionalAccount, engagement),
  )
  assert.doesNotThrow(() =>
    authorizeProfessionalProgressUpdate(professionalAccount, engagement),
  )
  assert.doesNotThrow(() =>
    authorizeProfessionalProgressUpdate(professionalAccount, {
      ...engagement,
      status: 'in_progress',
    }),
  )
  assert.doesNotThrow(() =>
    authorizeClientCompletionDecision(clientAccount, {
      ...engagement,
      status: 'completion_proposed',
    }),
  )
  accessRejects(() =>
    authorizeClientCompletionDecision(clientAccount, engagement),
  )
  accessRejects(() =>
    authorizeProfessionalProgressUpdate(professionalAccount, {
      ...engagement,
      status: 'completed',
    }),
  )
  accessRejects(() =>
    authorizeClientEngagementAccess(clientAccount, {
      ...engagement,
      clientAccountId: 'other-client',
    }),
  )
  accessRejects(() =>
    authorizeProfessionalEngagementAccess(professionalAccount, {
      ...engagement,
      professionalAccountId: 'other-professional',
    }),
  )
  accessRejects(() =>
    authorizeClientEngagementAccess(professionalAccount, engagement),
  )
  accessRejects(() =>
    authorizeProfessionalEngagementAccess(clientAccount, engagement),
  )
})

test('administrator oversight requires a trusted active administrator result', () => {
  assert.doesNotThrow(() =>
    authorizeAdministratorOversight({ id: 'admin-1', isActive: true }),
  )
  accessRejects(() => authorizeAdministratorOversight(null))
  accessRejects(() =>
    authorizeAdministratorOversight({ id: '', isActive: true }),
  )
  accessRejects(() =>
    authorizeAdministratorOversight({ id: 'admin-1', isActive: false }),
  )
  accessRejects(() =>
    authorizeClientEnquiryAccess(
      { ...clientAccount, hasAdministratorRecord: true },
      enquiry,
    ),
  )
})
