import assert from 'node:assert/strict'
import test from 'node:test'
import { MarketplaceAccountAccessError } from '../src/lib/marketplace-account-authorization'
import { MarketplaceAccountServiceError } from '../src/lib/marketplace-account-resolver'
import { MarketplaceFlowAccessError } from '../src/lib/marketplace-enquiry-engagement-authorization'
import { createMarketplaceFlowReaders } from '../src/lib/marketplace-flow-reader-boundary'

type Dependencies = Parameters<typeof createMarketplaceFlowReaders>[0]
const createdAt = new Date('2026-11-30T00:00:00Z')
const client = {
  id: 'client-account',
  authSubject: 'client-subject',
  role: 'client' as const,
  status: 'active' as const,
  approvalStatus: null,
}
const professional = {
  id: 'professional-account',
  authSubject: 'professional-subject',
  role: 'professional' as const,
  status: 'active' as const,
  approvalStatus: 'approved' as const,
}
const enquiry = {
  id: 'enquiry-1',
  clientAccountId: client.id,
  assignedProfessionalAccountId: professional.id,
  status: 'pending_professional_response' as const,
  createdAt,
}
const engagement = {
  id: 'engagement-1',
  enquiryId: enquiry.id,
  clientAccountId: client.id,
  professionalAccountId: professional.id,
  status: 'accepted' as const,
  createdAt,
}
const event = {
  id: 'event-1',
  action: 'assigned',
  actorKind: 'administrator',
  actorAccountId: null,
  actorAdminId: 'admin-1',
  previousStatus: 'new',
  nextStatus: 'pending_professional_response',
  reason: 'Reviewed assignment',
  createdAt,
}

function dependencies(overrides: Partial<Dependencies> = {}): Dependencies {
  return {
    requireClient: async () => client,
    requireProfessional: async () => professional,
    requireAdministrator: async () => ({ id: 'admin-1' }),
    listClientEnquiries: async () => [enquiry],
    listProfessionalEnquiries: async () => [enquiry],
    listAdministratorEnquiries: async () => [enquiry],
    listClientEngagements: async () => [engagement],
    listProfessionalEngagements: async () => [engagement],
    listAdministratorEngagements: async () => [engagement],
    listAdministratorEnquiryEvents: async () => [event],
    listAdministratorEngagementEvents: async () => [event],
    ...overrides,
  }
}

test('client and professional queries receive only their trusted account ID', async () => {
  const called: string[] = []
  const readers = createMarketplaceFlowReaders(
    dependencies({
      listClientEnquiries: async (id) => {
        called.push(`client-enquiry:${id}`)
        return [enquiry]
      },
      listClientEngagements: async (id) => {
        called.push(`client-engagement:${id}`)
        return [engagement]
      },
      listProfessionalEnquiries: async (id) => {
        called.push(`professional-enquiry:${id}`)
        return [enquiry]
      },
      listProfessionalEngagements: async (id) => {
        called.push(`professional-engagement:${id}`)
        return [engagement]
      },
    }),
  )
  assert.deepEqual(await readers.listOwnClientEnquiries(), [enquiry])
  assert.deepEqual(await readers.listOwnClientEngagements(), [engagement])
  assert.deepEqual(await readers.listAssignedProfessionalEnquiries(), [enquiry])
  assert.deepEqual(await readers.listAssignedProfessionalEngagements(), [
    engagement,
  ])
  assert.deepEqual(called, [
    'client-enquiry:client-account',
    'client-engagement:client-account',
    'professional-enquiry:professional-account',
    'professional-engagement:professional-account',
  ])
})

test('client readers fail closed on cross-account or legacy unlinked rows', async () => {
  for (const clientAccountId of [null, 'other-account']) {
    const readers = createMarketplaceFlowReaders(
      dependencies({
        listClientEnquiries: async () => [{ ...enquiry, clientAccountId }],
        listClientEngagements: async () => [
          {
            ...engagement,
            clientAccountId: clientAccountId ?? 'other-account',
          },
        ],
      }),
    )
    await assert.rejects(
      readers.listOwnClientEnquiries(),
      MarketplaceFlowAccessError,
    )
    await assert.rejects(
      readers.listOwnClientEngagements(),
      MarketplaceFlowAccessError,
    )
  }
})

test('professional readers fail closed when assignment or engagement changes', async () => {
  const readers = createMarketplaceFlowReaders(
    dependencies({
      listProfessionalEnquiries: async () => [
        { ...enquiry, assignedProfessionalAccountId: 'other-professional' },
      ],
      listProfessionalEngagements: async () => [
        { ...engagement, professionalAccountId: 'other-professional' },
      ],
    }),
  )
  await assert.rejects(
    readers.listAssignedProfessionalEnquiries(),
    MarketplaceFlowAccessError,
  )
  await assert.rejects(
    readers.listAssignedProfessionalEngagements(),
    MarketplaceFlowAccessError,
  )
})

test('missing, suspended or unapproved session resolver results prevent reads', async () => {
  let queried = false
  const readers = createMarketplaceFlowReaders(
    dependencies({
      requireClient: async () => {
        throw new MarketplaceAccountAccessError(401)
      },
      requireProfessional: async () => {
        throw new MarketplaceAccountAccessError(403)
      },
      listClientEnquiries: async () => {
        queried = true
        return []
      },
      listProfessionalEnquiries: async () => {
        queried = true
        return []
      },
    }),
  )
  await assert.rejects(
    readers.listOwnClientEnquiries(),
    MarketplaceAccountAccessError,
  )
  await assert.rejects(
    readers.listAssignedProfessionalEnquiries(),
    MarketplaceAccountAccessError,
  )
  assert.equal(queried, false)
})

test('administrator oversight and histories require the protected administrator dependency', async () => {
  const called: string[] = []
  const readers = createMarketplaceFlowReaders(
    dependencies({
      requireAdministrator: async () => {
        called.push('authorized')
        return { id: 'admin-1' }
      },
      listAdministratorEnquiries: async () => {
        called.push('enquiries')
        return [enquiry]
      },
      listAdministratorEngagements: async () => {
        called.push('engagements')
        return [engagement]
      },
      listAdministratorEnquiryEvents: async (id) => {
        called.push(`enquiry-events:${id}`)
        return [event]
      },
      listAdministratorEngagementEvents: async (id) => {
        called.push(`engagement-events:${id}`)
        return [event]
      },
    }),
  )
  assert.deepEqual(await readers.listAdministratorEnquiries(), [enquiry])
  assert.deepEqual(await readers.listAdministratorEngagements(), [engagement])
  assert.deepEqual(await readers.listAdministratorEnquiryEvents(enquiry.id), [
    event,
  ])
  assert.deepEqual(
    await readers.listAdministratorEngagementEvents(engagement.id),
    [event],
  )
  assert.deepEqual(called, [
    'authorized',
    'enquiries',
    'authorized',
    'engagements',
    'authorized',
    `enquiry-events:${enquiry.id}`,
    'authorized',
    `engagement-events:${engagement.id}`,
  ])
})

test('unauthorized administrators cannot query histories or lists', async () => {
  let queried = false
  const readers = createMarketplaceFlowReaders(
    dependencies({
      requireAdministrator: async () => {
        throw new MarketplaceAccountAccessError(403)
      },
      listAdministratorEnquiries: async () => {
        queried = true
        return []
      },
      listAdministratorEnquiryEvents: async () => {
        queried = true
        return []
      },
    }),
  )
  await assert.rejects(
    readers.listAdministratorEnquiries(),
    MarketplaceAccountAccessError,
  )
  await assert.rejects(
    readers.listAdministratorEnquiryEvents(enquiry.id),
    MarketplaceAccountAccessError,
  )
  assert.equal(queried, false)
})

test('storage failures return a generic service error', async () => {
  const readers = createMarketplaceFlowReaders(
    dependencies({
      listClientEnquiries: async () => {
        throw new Error('private connection detail')
      },
      listAdministratorEngagementEvents: async () => {
        throw new Error('private connection detail')
      },
    }),
  )
  await assert.rejects(
    readers.listOwnClientEnquiries(),
    (error) =>
      error instanceof MarketplaceAccountServiceError &&
      !error.message.includes('private'),
  )
  await assert.rejects(
    readers.listAdministratorEngagementEvents(engagement.id),
    (error) =>
      error instanceof MarketplaceAccountServiceError &&
      !error.message.includes('private'),
  )
})
