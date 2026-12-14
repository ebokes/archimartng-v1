import assert from 'node:assert/strict'
import test from 'node:test'
import { createMarketplaceInterventions } from '../src/lib/marketplace-interventions'
import type { MarketplaceAccountRecord } from '../src/lib/marketplace-account-authorization'
import { createInterventionAction } from '../src/lib/marketplace-intervention-action'
import { isLocalMarketplaceInterventionEnabled } from '../src/lib/marketplace-intervention-gate'
import {
  planAdministrativeClosure,
  planCancellationDecision,
  planClientEnquiryCancellation,
  planDisputeInitiation,
  planDisputeResolution,
  planEngagementCancellationRequest,
  planEnquiryReassignment,
} from '../src/lib/marketplace-intervention-policy'

const enquiryId = '11111111-1111-4111-8111-111111111111'
const engagementId = '22222222-2222-4222-8222-222222222222'
const replacementId = '33333333-3333-4333-8333-333333333333'
const requestId = '44444444-4444-4444-8444-444444444444'
const client = {
  id: 'client',
  authSubject: 'client-user',
  role: 'client' as const,
  status: 'active' as const,
  approvalStatus: null,
}
const professional = {
  id: 'professional',
  authSubject: 'professional-user',
  role: 'professional' as const,
  status: 'active' as const,
  approvalStatus: 'approved' as const,
}
const replacement = {
  ...professional,
  id: replacementId,
  authSubject: 'replacement-user',
}
const admin = { id: 'admin', authSubject: 'admin-user', isActive: true }
const participant = (account: MarketplaceAccountRecord & { id: string }) => ({
  identity: { id: account.authSubject, emailVerified: true },
  account,
  hasAdministratorRecord: false,
})
const enquiry = {
  id: enquiryId,
  clientAccountId: client.id,
  assignedProfessionalAccountId: professional.id,
  status: 'declined' as const,
}
const acceptedEnquiry = { ...enquiry, status: 'accepted' as const }
const engagement = {
  id: engagementId,
  enquiryId,
  clientAccountId: client.id,
  professionalAccountId: professional.id,
  status: 'in_progress' as const,
}
const target = {
  id: 'profile',
  publicationStatus: 'published',
  ownerAccountId: replacementId,
  ownershipDisputeOpen: false,
}

test('only a reasoned administrator can reassign a declined enquiry to an eligible current owner', () => {
  const plan = planEnquiryReassignment({
    adminId: admin.id,
    enquiry,
    replacement: participant(replacement),
    target,
    reason: ' Manual review ',
  })
  assert.deepEqual(plan, {
    previousProfessionalAccountId: professional.id,
    nextProfessionalAccountId: replacementId,
    reason: 'Manual review',
  })
  for (const changed of [
    { adminId: '' },
    { enquiry: { ...enquiry, status: 'accepted' as const } },
    { target: { ...target, publicationStatus: 'draft' } },
    { target: { ...target, ownershipDisputeOpen: true } },
    {
      replacement: participant({
        ...replacement,
        status: 'suspended' as const,
      }),
    },
    {
      replacement: participant({
        ...replacement,
        approvalStatus: 'pending' as const,
      }),
    },
    {
      replacement: {
        ...participant(replacement),
        identity: { id: replacement.authSubject, emailVerified: false },
      },
    },
    {
      replacement: {
        ...participant(replacement),
        hasAdministratorRecord: true,
      },
    },
    { replacement: participant(professional) },
    { reason: ' ' },
  ])
    assert.throws(() =>
      planEnquiryReassignment({
        adminId: admin.id,
        enquiry,
        replacement: participant(replacement),
        target,
        reason: 'review',
        ...changed,
      }),
    )
})

test('linked Client cancellation requires reason, pre-acceptance state and no engagement', () => {
  const pending = {
    ...enquiry,
    status: 'pending_professional_response' as const,
  }
  assert.equal(
    planClientEnquiryCancellation({
      client: participant(client),
      enquiry: pending,
      hasEngagement: false,
      reason: 'Changed plans',
    }).nextStatus,
    'cancelled',
  )
  for (const changed of [
    { client: participant({ ...client, id: 'other' }) },
    { enquiry: acceptedEnquiry },
    { hasEngagement: true },
    { reason: '' },
    { client: participant({ ...client, status: 'closed' as const }) },
  ])
    assert.throws(() =>
      planClientEnquiryCancellation({
        client: participant(client),
        enquiry: pending,
        hasEngagement: false,
        reason: 'Changed plans',
        ...changed,
      }),
    )
})

test('participants request cancellation without changing engagement state; duplicate and ineligible requests fail', () => {
  assert.equal(
    planEngagementCancellationRequest({
      requester: participant(client),
      engagement,
      pendingRequest: false,
      reason: 'Please review',
    }).status,
    'in_progress',
  )
  assert.equal(
    planEngagementCancellationRequest({
      requester: participant(professional),
      engagement,
      pendingRequest: false,
      reason: 'Please review',
    }).requesterKind,
    'professional',
  )
  for (const changed of [
    { pendingRequest: true },
    { engagement: { ...engagement, status: 'completed' as const } },
    { requester: participant({ ...client, id: 'other' }) },
    {
      requester: participant({ ...professional, status: 'suspended' as const }),
    },
    { reason: ' ' },
  ])
    assert.throws(() =>
      planEngagementCancellationRequest({
        requester: participant(client),
        engagement,
        pendingRequest: false,
        reason: 'Review',
        ...changed,
      }),
    )
})

test('reasoned participant dispute freezes ordinary state; only admin can resolve or close', () => {
  assert.equal(
    planDisputeInitiation({
      requester: participant(client),
      engagement,
      reason: 'Concern',
    }).nextStatus,
    'disputed',
  )
  assert.equal(
    planDisputeInitiation({
      requester: participant(professional),
      engagement,
      reason: 'Concern',
    }).requesterKind,
    'professional',
  )
  assert.equal(
    planDisputeInitiation({
      requester: participant(client),
      engagement: { ...engagement, status: 'completed' },
      reason: 'Later concern',
    }).nextStatus,
    'disputed',
  )
  assert.throws(() =>
    planDisputeInitiation({
      requester: participant(client),
      engagement: { ...engagement, status: 'disputed' },
      reason: 'Again',
    }),
  )
  assert.throws(() =>
    planDisputeInitiation({
      requester: participant(client),
      engagement,
      reason: ' ',
    }),
  )
  const disputed = { ...engagement, status: 'disputed' as const }
  assert.equal(
    planDisputeResolution({
      adminId: admin.id,
      engagement: disputed,
      disputedFrom: 'in_progress',
      outcome: 'resume',
      reason: 'Resolved',
    }).nextStatus,
    'in_progress',
  )
  assert.equal(
    planDisputeResolution({
      adminId: admin.id,
      engagement: disputed,
      disputedFrom: 'in_progress',
      outcome: 'close',
      reason: 'Unresolved',
    }).nextStatus,
    'administratively_closed',
  )
  assert.equal(
    planDisputeResolution({
      adminId: admin.id,
      engagement: disputed,
      disputedFrom: 'completed',
      outcome: 'resume',
      reason: 'Review complete',
    }).nextStatus,
    'completed',
  )
  assert.throws(() =>
    planDisputeResolution({
      adminId: '',
      engagement: disputed,
      disputedFrom: 'in_progress',
      outcome: 'resume',
      reason: 'Resolved',
    }),
  )
  assert.throws(() =>
    planDisputeResolution({
      adminId: admin.id,
      engagement: disputed,
      disputedFrom: null,
      outcome: 'resume',
      reason: 'Resolved',
    }),
  )
  assert.throws(() =>
    planDisputeResolution({
      adminId: admin.id,
      engagement: disputed,
      disputedFrom: 'administratively_closed',
      outcome: 'resume',
      reason: 'Invalid source state',
    }),
  )
  assert.equal(
    planAdministrativeClosure({
      adminId: admin.id,
      engagement,
      pendingCancellation: false,
      reason: 'Case reviewed',
    }).nextStatus,
    'administratively_closed',
  )
  assert.throws(() =>
    planAdministrativeClosure({
      adminId: admin.id,
      engagement,
      pendingCancellation: true,
      reason: 'Case reviewed',
    }),
  )
})

test('administrator cancellation decision preserves or closes with reason and pending request', () => {
  assert.equal(
    planCancellationDecision({
      adminId: admin.id,
      engagement,
      requestStatus: 'pending',
      outcome: 'decline_keep_open',
      reason: 'Continue',
    }).nextStatus,
    'in_progress',
  )
  assert.equal(
    planCancellationDecision({
      adminId: admin.id,
      engagement,
      requestStatus: 'pending',
      outcome: 'approve_close',
      reason: 'Approved',
    }).nextStatus,
    'administratively_closed',
  )
  assert.throws(() =>
    planCancellationDecision({
      adminId: admin.id,
      engagement,
      requestStatus: 'approved',
      outcome: 'approve_close',
      reason: 'Again',
    }),
  )
})

type Deps = Parameters<typeof createMarketplaceInterventions>[0]
const context = (save: (command: unknown) => Promise<void>) => ({
  client: participant(client),
  professional: participant(professional),
  enquiry: acceptedEnquiry,
  engagement,
  admin,
  pendingCancellation: null,
  disputedFrom: null,
  save,
})
function deps(overrides: Partial<Deps> = {}): Deps {
  return {
    enabled: () => true,
    requireClient: async () => client,
    requireProfessional: async () => professional,
    requireAdministrator: async () => admin,
    withLockedReassignment: async (_admin, _enquiryId, _replacementId, run) =>
      run({
        enquiry,
        replacement: participant(replacement),
        target,
        hasEngagement: false,
        save: async () => {},
      }),
    withLockedClientEnquiry: async (_client, _enquiryId, run) =>
      run({
        client: participant(client),
        enquiry: { ...enquiry, status: 'pending_professional_response' },
        hasEngagement: false,
        save: async () => {},
      }),
    withLockedEngagement: async (_actor, _engagementId, run) =>
      run(context(async () => {})),
    ...overrides,
  }
}

test('trusted boundary delegates all permitted operations with persisted attribution', async () => {
  const commands: unknown[] = []
  const service = createMarketplaceInterventions(
    deps({
      withLockedEngagement: async (_actor, _id, run) =>
        run(
          context(async (command) => {
            commands.push(command)
          }),
        ),
    }),
  )
  await service.reassignEnquiry({
    enquiryId,
    replacementProfessionalAccountId: replacementId,
    reason: 'review',
  })
  await service.cancelClientEnquiry({ enquiryId, reason: 'cancel' })
  await service.requestCancellation({
    engagementId,
    role: 'client',
    reason: 'review',
  })
  await service.initiateDispute({
    engagementId,
    role: 'professional',
    reason: 'dispute',
  })
  await service.closeEngagement({ engagementId, reason: 'close' })
  assert.deepEqual(
    commands.map((item) => (item as { kind: string }).kind),
    ['request_cancellation', 'dispute', 'close'],
  )
  assert.equal(
    (commands[0] as { actorAccountId: string }).actorAccountId,
    client.id,
  )
  assert.equal((commands[2] as { adminId: string }).adminId, admin.id)
})

test('disabled gate, cross-account, stale state and storage failure never save', async () => {
  let saved = 0
  const run = async () => {
    saved++
  }
  await assert.rejects(
    createMarketplaceInterventions(
      deps({ enabled: () => false }),
    ).closeEngagement({ engagementId, reason: 'review' }),
  )
  await assert.rejects(
    createMarketplaceInterventions(
      deps({
        withLockedEngagement: async (_actor, _id, runContext) =>
          runContext({
            ...context(run),
            engagement: { ...engagement, clientAccountId: 'other' },
          }),
      }),
    ).requestCancellation({ engagementId, role: 'client', reason: 'review' }),
  )
  await assert.rejects(
    createMarketplaceInterventions(
      deps({
        withLockedEngagement: async () => {
          throw new Error('database failure')
        },
      }),
    ).closeEngagement({ engagementId, reason: 'review' }),
    /database failure/,
  )
  assert.equal(saved, 0)
})

test('admin decisions require the persisted pending request and dispute source', async () => {
  const commands: unknown[] = []
  const service = createMarketplaceInterventions(
    deps({
      withLockedEngagement: async (_actor, _id, run) =>
        run({
          ...context(async (command) => {
            commands.push(command)
          }),
          pendingCancellation: { id: requestId, status: 'pending' },
        }),
    }),
  )
  await service.decideCancellation({
    engagementId,
    requestId,
    outcome: 'approve_close',
    reason: 'approve',
  })
  assert.equal((commands[0] as { kind: string }).kind, 'decide_cancellation')
  await assert.rejects(
    service.decideCancellation({
      engagementId,
      requestId: replacementId,
      outcome: 'approve_close',
      reason: 'approve',
    }),
  )
  const dispute = createMarketplaceInterventions(
    deps({
      withLockedEngagement: async (_actor, _id, run) =>
        run({
          ...context(async (command) => {
            commands.push(command)
          }),
          engagement: { ...engagement, status: 'disputed' },
          disputedFrom: 'in_progress',
        }),
    }),
  )
  await dispute.resolveDispute({
    engagementId,
    outcome: 'resume',
    reason: 'resolved',
  })
  assert.equal((commands[1] as { kind: string }).kind, 'resolve_dispute')
})

test('concurrent cancellation attempts serialize and a failed save rolls back', async () => {
  let pending = false
  let committed = 0
  let chain = Promise.resolve()
  const service = createMarketplaceInterventions(
    deps({
      withLockedEngagement: (_actor, _id, run) => {
        const next = chain.then(async () => {
          let staged = false
          await run({
            ...context(async () => {
              staged = true
            }),
            pendingCancellation: pending
              ? { id: requestId, status: 'pending' }
              : null,
          })
          if (staged) {
            pending = true
            committed++
          }
        })
        chain = next.catch(() => {})
        return next
      },
    }),
  )
  const results = await Promise.allSettled([
    service.requestCancellation({
      engagementId,
      role: 'client',
      reason: 'First',
    }),
    service.requestCancellation({
      engagementId,
      role: 'professional',
      reason: 'Second',
    }),
  ])
  assert.deepEqual(
    results.map((result) => result.status),
    ['fulfilled', 'rejected'],
  )
  assert.equal(committed, 1)

  let persisted = false
  const failing = createMarketplaceInterventions(
    deps({
      withLockedEngagement: async (_actor, _id, run) => {
        let staged = false
        await assert.rejects(
          run(
            context(async () => {
              staged = true
              throw new Error('event insert failed')
            }),
          ),
          /event insert failed/,
        )
        if (staged) persisted = false // simulated transaction rollback
        throw new Error('transaction rolled back')
      },
    }),
  )
  await assert.rejects(
    failing.initiateDispute({ engagementId, role: 'client', reason: 'Review' }),
    /transaction rolled back/,
  )
  assert.equal(persisted, false)
})

test('inactive administrator and tampered participant relationships cannot intervene', async () => {
  const inactive = createMarketplaceInterventions(
    deps({
      requireAdministrator: async () => ({ ...admin, isActive: false }),
      withLockedEngagement: async (_actor, _id, run) =>
        run({
          ...context(async () => assert.fail('must not save')),
          admin: { id: admin.id, isActive: false },
        }),
    }),
  )
  await assert.rejects(
    inactive.closeEngagement({ engagementId, reason: 'review' }),
  )
  const tampered = createMarketplaceInterventions(
    deps({
      withLockedEngagement: async (_actor, _id, run) =>
        run({
          ...context(async () => assert.fail('must not save')),
          enquiry: {
            ...acceptedEnquiry,
            assignedProfessionalAccountId: replacementId,
          },
        }),
    }),
  )
  await assert.rejects(
    tampered.initiateDispute({
      engagementId,
      role: 'professional',
      reason: 'review',
    }),
  )
})

test('strict actions reject unknown fields and false success, preserve reason and gate off', async () => {
  const calls: string[] = []
  const action = createInterventionAction(
    {
      enabled: () => true,
      run: async (operation) => {
        calls.push(operation)
      },
      revalidate: (_operation, id) => {
        calls.push(`refresh:${id}`)
      },
    },
    'client',
  )
  const state = { status: 'idle' as const, message: '', reason: '', attempt: 0 }
  const data = new FormData()
  data.set('operation', 'cancel_enquiry')
  data.set('id', enquiryId)
  data.set('reason', 'cancel')
  data.set('$ACTION_ID', 'framework')
  assert.equal((await action(state, data)).status, 'saved')
  assert.deepEqual(calls, ['cancel_enquiry', `refresh:${enquiryId}`])
  data.set('role', 'administrator')
  assert.equal((await action(state, data)).status, 'error')
  data.set('operation', 'toString')
  assert.equal((await action(state, data)).status, 'error')
  data.set('operation', 'cancel_enquiry')
  data.delete('role')
  data.set('reason', ' ')
  assert.equal((await action(state, data)).status, 'error')
  data.set('reason', 'Private reason')
  const failed = createInterventionAction(
    {
      enabled: () => true,
      run: async () => {
        throw new Error('secret database detail')
      },
      revalidate: () => assert.fail(),
    },
    'client',
  )
  const result = await failed(state, data)
  assert.equal(result.status, 'error')
  assert.equal(result.reason, 'Private reason')
  assert.equal(result.message.includes('secret'), false)
  const off = createInterventionAction(
    {
      enabled: () => false,
      run: async () => assert.fail(),
      revalidate: () => assert.fail(),
    },
    'client',
  )
  assert.equal((await off(state, data)).status, 'error')
})

test('local-only intervention gate requires all existing protections and never Vercel', () => {
  const env = {
    NODE_ENV: 'development',
    VERCEL_ENV: undefined,
    MARKETPLACE_CLIENT_SESSION_ENABLED: 'true',
    MARKETPLACE_PROFESSIONAL_SESSION_ENABLED: 'true',
    ACCOUNT_RATE_LIMIT_ENABLED: 'true',
    MARKETPLACE_PHASE2_ENQUIRIES_ENABLED: 'true',
    MARKETPLACE_PHASE2_INTERVENTIONS_ENABLED: 'true',
  }
  assert.equal(isLocalMarketplaceInterventionEnabled(env), true)
  assert.equal(
    isLocalMarketplaceInterventionEnabled({ ...env, VERCEL_ENV: 'preview' }),
    false,
  )
  assert.equal(
    isLocalMarketplaceInterventionEnabled({
      ...env,
      MARKETPLACE_PHASE2_INTERVENTIONS_ENABLED: 'false',
    }),
    false,
  )
})
