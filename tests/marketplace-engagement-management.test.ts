import assert from 'node:assert/strict'
import test from 'node:test'
import { MarketplaceAccountAccessError } from '../src/lib/marketplace-account-authorization'
import { MarketplaceAccountServiceError } from '../src/lib/marketplace-account-resolver'
import { MarketplaceFlowAccessError } from '../src/lib/marketplace-enquiry-engagement-authorization'
import { createMarketplaceEngagementReaders } from '../src/lib/marketplace-engagement-reader-boundary'
import {
  createMarketplaceEngagementWorkflow,
  MarketplaceEngagementWorkflowError,
} from '../src/lib/marketplace-engagement-workflow'

const id = '11111111-1111-4111-8111-111111111111'
const enquiryId = '22222222-2222-4222-8222-222222222222'
const client = {
  id: 'client',
  authSubject: 'client-subject',
  role: 'client' as const,
  status: 'active' as const,
  approvalStatus: null,
}
const professional = {
  id: 'professional',
  authSubject: 'professional-subject',
  role: 'professional' as const,
  status: 'active' as const,
  approvalStatus: 'approved' as const,
}
const engagement = {
  id,
  enquiryId,
  clientAccountId: client.id,
  professionalAccountId: professional.id,
  status: 'accepted' as const,
  createdAt: new Date('2026-12-08T00:00:00Z'),
}
const event = {
  engagementId: id,
  action: 'progress_updated',
  actorKind: 'professional',
  nextStatus: 'in_progress',
  detail: 'Work started',
  createdAt: engagement.createdAt,
}

type ReaderDeps = Parameters<typeof createMarketplaceEngagementReaders>[0]
function readerDeps(overrides: Partial<ReaderDeps> = {}): ReaderDeps {
  return {
    requireClient: async () => client,
    requireProfessional: async () => professional,
    listClient: async () => [engagement],
    listProfessional: async () => [engagement],
    getClient: async () => engagement,
    getProfessional: async () => engagement,
    listEvents: async () => [event],
    ...overrides,
  }
}

test('participant lists and details use trusted account IDs and omit administrator notes', async () => {
  const calls: string[] = []
  const readers = createMarketplaceEngagementReaders(
    readerDeps({
      listClient: async (accountId) => {
        calls.push(`client:${accountId}`)
        return [engagement]
      },
      listProfessional: async (accountId) => {
        calls.push(`professional:${accountId}`)
        return [engagement]
      },
      getClient: async (accountId, requested) => {
        calls.push(`client-detail:${accountId}:${requested}`)
        return engagement
      },
      getProfessional: async (accountId, requested) => {
        calls.push(`professional-detail:${accountId}:${requested}`)
        return engagement
      },
      listEvents: async (requested) => {
        calls.push(`events:${requested}`)
        return [
          event,
          { ...event, actorKind: 'administrator', detail: 'Private case note' },
        ]
      },
    }),
  )
  assert.equal((await readers.listClient()).length, 1)
  assert.equal((await readers.listProfessional()).length, 1)
  const clientDetail = await readers.getClient(id)
  const professionalDetail = await readers.getProfessional(id)
  assert.equal(clientDetail.events[0].detail, 'Work started')
  assert.equal(clientDetail.events[1].detail, null)
  assert.equal('actorAdminId' in clientDetail.events[1], false)
  assert.equal(professionalDetail.events[1].detail, null)
  assert.deepEqual(calls, [
    'client:client',
    'professional:professional',
    `client-detail:client:${id}`,
    `events:${id}`,
    `professional-detail:professional:${id}`,
    `events:${id}`,
  ])
})

test('missing, malformed, cross-account and inconsistent history requests fail closed', async () => {
  let historyRead = false
  const missing = createMarketplaceEngagementReaders(
    readerDeps({
      getClient: async () => null,
      listEvents: async () => {
        historyRead = true
        return [event]
      },
    }),
  )
  await assert.rejects(missing.getClient(id), MarketplaceFlowAccessError)
  await assert.rejects(
    missing.getClient('not-an-id'),
    MarketplaceFlowAccessError,
  )
  assert.equal(historyRead, false)
  const crossAccount = createMarketplaceEngagementReaders(
    readerDeps({
      getClient: async () => ({
        ...engagement,
        clientAccountId: 'other-client',
      }),
      listProfessional: async () => [
        { ...engagement, professionalAccountId: 'other' },
      ],
      getProfessional: async () => ({
        ...engagement,
        professionalAccountId: 'other',
      }),
    }),
  )
  await assert.rejects(crossAccount.getClient(id), MarketplaceFlowAccessError)
  await assert.rejects(
    crossAccount.listProfessional(),
    MarketplaceFlowAccessError,
  )
  await assert.rejects(
    crossAccount.getProfessional(id),
    MarketplaceFlowAccessError,
  )
  const inconsistent = createMarketplaceEngagementReaders(
    readerDeps({
      listEvents: async () => [{ ...event, engagementId: 'other' }],
    }),
  )
  await assert.rejects(
    inconsistent.getClient(id),
    MarketplaceAccountServiceError,
  )
})

test('ineligible sessions and storage failures never expose engagement data', async () => {
  let queried = false
  const denied = createMarketplaceEngagementReaders(
    readerDeps({
      requireClient: async () => {
        throw new MarketplaceAccountAccessError(401)
      },
      requireProfessional: async () => {
        throw new MarketplaceAccountAccessError(403)
      },
      getClient: async () => {
        queried = true
        return engagement
      },
      getProfessional: async () => {
        queried = true
        return engagement
      },
    }),
  )
  await assert.rejects(denied.getClient(id), MarketplaceAccountAccessError)
  await assert.rejects(
    denied.getProfessional(id),
    MarketplaceAccountAccessError,
  )
  assert.equal(queried, false)
  const failed = createMarketplaceEngagementReaders(
    readerDeps({
      getClient: async () => {
        throw new Error('private storage detail')
      },
    }),
  )
  await assert.rejects(failed.getClient(id), MarketplaceAccountServiceError)
})

type WorkflowDeps = Parameters<typeof createMarketplaceEngagementWorkflow>[0]
function workflowContext(
  overrides: Partial<
    Parameters<Parameters<WorkflowDeps['withLockedEngagement']>[2]>[0]
  > = {},
) {
  return {
    professional: {
      identity: { id: professional.authSubject, emailVerified: true },
      account: professional,
      hasAdministratorRecord: false,
    },
    client: {
      identity: { id: client.authSubject, emailVerified: true },
      account: client,
      hasAdministratorRecord: false,
    },
    engagement,
    enquiry: {
      id: enquiryId,
      clientAccountId: client.id,
      assignedProfessionalAccountId: professional.id,
      status: 'accepted' as const,
    },
    latestProgressDetail: null,
    save: async () => {},
    ...overrides,
  }
}

test('professional progress and completion proposal record attributed sequential events', async () => {
  let state: 'accepted' | 'in_progress' | 'completion_proposed' = 'accepted'
  let latest: string | null = null
  const events: Array<{
    action: string
    previousStatus: string
    nextStatus: string
    detail: string
  }> = []
  const update = createMarketplaceEngagementWorkflow({
    enabled: () => true,
    requireProfessional: async () => professional,
    withLockedEngagement: async (_account, _id, run) =>
      run(
        workflowContext({
          engagement: { ...engagement, status: state },
          latestProgressDetail: latest,
          save: async (values) => {
            state = values.nextStatus as typeof state
            if (values.action === 'progress_updated') latest = values.detail
            events.push(values)
          },
        }),
      ),
  })
  await update({
    engagementId: id,
    expectedStatus: 'accepted',
    action: 'progress_updated',
    detail: '  First milestone  ',
  })
  await update({
    engagementId: id,
    expectedStatus: 'in_progress',
    action: 'progress_updated',
    detail: 'Second milestone',
  })
  await update({
    engagementId: id,
    expectedStatus: 'in_progress',
    action: 'completion_proposed',
    detail: 'Ready for client review',
  })
  assert.equal(state, 'completion_proposed')
  assert.deepEqual(
    events.map(({ action, previousStatus, nextStatus }) => ({
      action,
      previousStatus,
      nextStatus,
    })),
    [
      {
        action: 'progress_updated',
        previousStatus: 'accepted',
        nextStatus: 'in_progress',
      },
      {
        action: 'progress_updated',
        previousStatus: 'in_progress',
        nextStatus: 'in_progress',
      },
      {
        action: 'completion_proposed',
        previousStatus: 'in_progress',
        nextStatus: 'completion_proposed',
      },
    ],
  )
  assert.equal(events[0].detail, 'First milestone')
  assert.equal(events.length, 3)
})

test('stale, repeated and terminal actions cannot add events', async () => {
  let state: 'accepted' | 'in_progress' | 'completion_proposed' = 'in_progress'
  let writes = 0
  const update = createMarketplaceEngagementWorkflow({
    enabled: () => true,
    requireProfessional: async () => professional,
    withLockedEngagement: async (_account, _id, run) =>
      run(
        workflowContext({
          engagement: { ...engagement, status: state },
          latestProgressDetail: 'Same detail',
          save: async (values) => {
            writes++
            state = values.nextStatus as typeof state
          },
        }),
      ),
  })
  await assert.rejects(
    update({
      engagementId: id,
      expectedStatus: 'accepted',
      action: 'progress_updated',
      detail: 'Fresh',
    }),
    MarketplaceEngagementWorkflowError,
  )
  await assert.rejects(
    update({
      engagementId: id,
      expectedStatus: 'in_progress',
      action: 'progress_updated',
      detail: 'Same detail',
    }),
    MarketplaceEngagementWorkflowError,
  )
  await update({
    engagementId: id,
    expectedStatus: 'in_progress',
    action: 'completion_proposed',
    detail: 'Finished',
  })
  await assert.rejects(
    update({
      engagementId: id,
      expectedStatus: 'in_progress',
      action: 'completion_proposed',
      detail: 'Finished',
    }),
    MarketplaceEngagementWorkflowError,
  )
  assert.equal(writes, 1)
  for (const terminal of [
    'completed',
    'disputed',
    'administratively_closed',
    'cancelled',
  ] as const) {
    state = terminal as typeof state
    await assert.rejects(
      update({
        engagementId: id,
        expectedStatus: 'in_progress',
        action: 'progress_updated',
        detail: 'No',
      }),
      MarketplaceEngagementWorkflowError,
    )
  }
  assert.equal(writes, 1)
})

test('serialized concurrent updates permit one accepted-to-progress transition', async () => {
  let state: 'accepted' | 'in_progress' = 'accepted'
  let eventCount = 0
  let tail = Promise.resolve()
  const update = createMarketplaceEngagementWorkflow({
    enabled: () => true,
    requireProfessional: async () => professional,
    withLockedEngagement: async (_account, _id, run) => {
      const previous = tail
      let release!: () => void
      tail = new Promise<void>((resolve) => {
        release = resolve
      })
      await previous
      try {
        await run(
          workflowContext({
            engagement: { ...engagement, status: state },
            save: async (values) => {
              state = values.nextStatus as typeof state
              eventCount++
            },
          }),
        )
      } finally {
        release()
      }
    },
  })
  const outcomes = await Promise.allSettled([
    update({
      engagementId: id,
      expectedStatus: 'accepted',
      action: 'progress_updated',
      detail: 'First',
    }),
    update({
      engagementId: id,
      expectedStatus: 'accepted',
      action: 'progress_updated',
      detail: 'Second',
    }),
  ])
  assert.deepEqual(
    outcomes.map((outcome) => outcome.status),
    ['fulfilled', 'rejected'],
  )
  assert.equal(state, 'in_progress')
  assert.equal(eventCount, 1)
})

test('assignment, role, approval, status and identity changes deny updates', async () => {
  const cases = [
    {
      enquiry: {
        id: enquiryId,
        clientAccountId: client.id,
        assignedProfessionalAccountId: 'other',
        status: 'accepted' as const,
      },
    },
    {
      professional: {
        identity: { id: professional.authSubject, emailVerified: false },
        account: professional,
        hasAdministratorRecord: false,
      },
    },
    {
      professional: {
        identity: { id: professional.authSubject, emailVerified: true },
        account: { ...professional, approvalStatus: 'pending' as const },
        hasAdministratorRecord: false,
      },
    },
    {
      professional: {
        identity: { id: professional.authSubject, emailVerified: true },
        account: { ...professional, approvalStatus: 'rejected' as const },
        hasAdministratorRecord: false,
      },
    },
    {
      professional: {
        identity: { id: professional.authSubject, emailVerified: true },
        account: { ...professional, status: 'suspended' as const },
        hasAdministratorRecord: false,
      },
    },
    {
      professional: {
        identity: { id: professional.authSubject, emailVerified: true },
        account: { ...professional, status: 'closed' as const },
        hasAdministratorRecord: false,
      },
    },
    {
      professional: {
        identity: { id: professional.authSubject, emailVerified: true },
        account: professional,
        hasAdministratorRecord: true,
      },
    },
    {
      client: {
        identity: { id: client.authSubject, emailVerified: true },
        account: { ...client, status: 'closed' as const },
        hasAdministratorRecord: false,
      },
    },
  ]
  for (const change of cases) {
    let saved = false
    const update = createMarketplaceEngagementWorkflow({
      enabled: () => true,
      requireProfessional: async () => professional,
      withLockedEngagement: async (_account, _id, run) =>
        run(
          workflowContext({
            ...change,
            save: async () => {
              saved = true
            },
          }),
        ),
    })
    await assert.rejects(
      update({
        engagementId: id,
        expectedStatus: 'accepted',
        action: 'progress_updated',
        detail: 'Work',
      }),
    )
    assert.equal(saved, false)
  }
})

test('gate, validation and failed transaction do not commit a partial status or event', async () => {
  let entered = false
  const off = createMarketplaceEngagementWorkflow({
    enabled: () => false,
    requireProfessional: async () => {
      entered = true
      return professional
    },
    withLockedEngagement: async () => {
      entered = true
    },
  })
  await assert.rejects(
    off({
      engagementId: id,
      expectedStatus: 'accepted',
      action: 'progress_updated',
      detail: 'Work',
    }),
  )
  assert.equal(entered, false)
  let committed = false
  const failing = createMarketplaceEngagementWorkflow({
    enabled: () => true,
    requireProfessional: async () => professional,
    withLockedEngagement: async (_account, _id, run) => {
      const staged: string[] = []
      await run(
        workflowContext({
          save: async () => {
            staged.push('status')
            throw new Error('event insert failed')
          },
        }),
      )
      committed = staged.length > 0
    },
  })
  await assert.rejects(
    failing({
      engagementId: id,
      expectedStatus: 'accepted',
      action: 'progress_updated',
      detail: 'Work',
    }),
  )
  assert.equal(committed, false)
  await assert.rejects(
    failing({
      engagementId: 'bad',
      expectedStatus: 'accepted',
      action: 'progress_updated',
      detail: 'Work',
    }),
    MarketplaceEngagementWorkflowError,
  )
  await assert.rejects(
    failing({
      engagementId: id,
      expectedStatus: 'accepted',
      action: 'progress_updated',
      detail: '  ',
    }),
    MarketplaceEngagementWorkflowError,
  )
  await assert.rejects(
    failing({
      engagementId: id,
      expectedStatus: 'accepted',
      action: 'progress_updated',
      detail: 'x'.repeat(2001),
    }),
    MarketplaceEngagementWorkflowError,
  )
})
