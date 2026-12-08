import assert from 'node:assert/strict'
import test from 'node:test'
import { PgDialect } from 'drizzle-orm/pg-core'
import { AdminAccessError } from '../src/lib/admin-authorization'
import { v2EnquiryLink } from '../src/lib/admin-enquiry-source'
import {
  adminEnquirySourceLabel,
  adminMarketplaceOversightNavigation,
  authorizeAdminMarketplaceOversightIndex,
  createAdminMarketplaceOversight,
  isLocalMarketplaceOversightEnabled,
} from '../src/lib/admin-marketplace-oversight-boundary'
import { MarketplaceAccountServiceError } from '../src/lib/marketplace-account-resolver'
import { protectedSignInHref } from '../src/lib/protected-return-path'

type Dependencies = Parameters<typeof createAdminMarketplaceOversight>[0]
const id = '11111111-1111-4111-8111-111111111111'
const createdAt = new Date('2026-12-08T10:00:00Z')
const enquiry = {
  id,
  clientAccountId: 'client-1',
  clientName: 'Test Client',
  assignedProfessionalAccountId: 'professional-1',
  professionalName: 'Test Professional',
  status: 'accepted',
  createdAt,
}
const engagement = {
  id,
  enquiryId: id,
  clientAccountId: 'client-1',
  clientName: 'Test Client',
  professionalAccountId: 'professional-1',
  professionalName: 'Test Professional',
  status: 'completed',
  createdAt,
  updatedAt: createdAt,
  conversationId: 'conversation-1',
  conversationCreatedAt: createdAt,
}
const event = {
  id,
  action: 'completed',
  actorKind: 'client',
  actorAccountId: 'client-1',
  actorAdminName: null,
  previousStatus: 'completion_proposed',
  nextStatus: 'completed',
  reason: null,
  createdAt,
}

function dependencies(overrides: Partial<Dependencies> = {}): Dependencies {
  return {
    requireAdministrator: async () => ({ id: 'admin-1' }),
    enabled: () => true,
    listEnquiries: async () => [enquiry],
    getEnquiry: async () => enquiry,
    listEnquiryEvents: async () => [event],
    listEngagements: async () => [engagement],
    getEngagement: async () => engagement,
    listEngagementEvents: async () => [event],
    ...overrides,
  }
}

test('authorized administrator can read V2 lists and restricted detail histories', async () => {
  const calls: string[] = []
  const readers = createAdminMarketplaceOversight(
    dependencies({
      requireAdministrator: async () => {
        calls.push('authorized')
      },
      listEnquiries: async () => {
        calls.push('v2-enquiries')
        return [enquiry]
      },
      getEnquiry: async (key) => {
        calls.push(`enquiry:${key}`)
        return enquiry
      },
      listEnquiryEvents: async (key) => {
        calls.push(`enquiry-events:${key}`)
        return [event]
      },
      listEngagements: async () => {
        calls.push('engagements')
        return [engagement]
      },
      getEngagement: async (key) => {
        calls.push(`engagement:${key}`)
        return engagement
      },
      listEngagementEvents: async (key) => {
        calls.push(`engagement-events:${key}`)
        return [event]
      },
    }),
  )
  assert.deepEqual(await readers.listEnquiries(), [enquiry])
  assert.deepEqual(await readers.getEnquiry(id), { enquiry, events: [event] })
  assert.deepEqual(await readers.listEngagements(), [engagement])
  assert.deepEqual(await readers.getEngagement(id), {
    engagement,
    events: [event],
  })
  assert.deepEqual(calls, [
    'authorized',
    'v2-enquiries',
    'authorized',
    `enquiry:${id}`,
    `enquiry-events:${id}`,
    'authorized',
    'engagements',
    'authorized',
    `engagement:${id}`,
    `engagement-events:${id}`,
  ])
})

test('missing or inactive administrator, including marketplace users, cannot trigger reads', async () => {
  for (const status of [401, 403] as const) {
    let queried = false
    const readers = createAdminMarketplaceOversight(
      dependencies({
        requireAdministrator: async () => {
          throw new AdminAccessError(status)
        },
        listEnquiries: async () => {
          queried = true
          return []
        },
        getEngagement: async () => {
          queried = true
          return engagement
        },
      }),
    )
    await assert.rejects(readers.listEnquiries(), AdminAccessError)
    await assert.rejects(readers.getEngagement(id), AdminAccessError)
    assert.equal(queried, false)
  }
})

test('disabled local gate denies reads even with an authorized administrator', async () => {
  let queried = false
  const readers = createAdminMarketplaceOversight(
    dependencies({
      enabled: () => false,
      listEnquiries: async () => {
        queried = true
        return []
      },
    }),
  )
  assert.equal(await readers.listEnquiries(), null)
  assert.equal(await readers.getEngagement(id), null)
  assert.equal(queried, false)
  const enabled = {
    NODE_ENV: 'development',
    MARKETPLACE_PHASE2_ENQUIRIES_ENABLED: 'true',
    MARKETPLACE_CLIENT_SESSION_ENABLED: 'true',
    MARKETPLACE_PROFESSIONAL_SESSION_ENABLED: 'true',
    ACCOUNT_RATE_LIMIT_ENABLED: 'true',
  }
  assert.equal(isLocalMarketplaceOversightEnabled(enabled), true)
  assert.equal(
    isLocalMarketplaceOversightEnabled({ ...enabled, NODE_ENV: 'production' }),
    false,
  )
  assert.equal(
    isLocalMarketplaceOversightEnabled({ ...enabled, VERCEL_ENV: 'preview' }),
    false,
  )
  assert.equal(
    isLocalMarketplaceOversightEnabled({
      ...enabled,
      ACCOUNT_RATE_LIMIT_ENABLED: 'false',
    }),
    false,
  )
})

test('index navigation exposes only the two existing read-only destinations', () => {
  assert.deepEqual(
    adminMarketplaceOversightNavigation.map(({ href }) => href),
    [
      '/admin/marketplace-oversight/enquiries',
      '/admin/marketplace-oversight/engagements',
    ],
  )
})

test('index requires the local gate and an active administrator', async () => {
  let checks = 0
  const requireAdministrator = async () => {
    checks++
    return { id: 'active-admin' }
  }
  assert.equal(
    await authorizeAdminMarketplaceOversightIndex({
      enabled: () => false,
      requireAdministrator,
    }),
    false,
  )
  assert.equal(checks, 0)
  assert.equal(
    await authorizeAdminMarketplaceOversightIndex({
      enabled: () => true,
      requireAdministrator,
    }),
    true,
  )
  assert.equal(checks, 1)
  for (const status of [401, 403] as const) {
    await assert.rejects(
      authorizeAdminMarketplaceOversightIndex({
        enabled: () => true,
        requireAdministrator: async () => {
          throw new AdminAccessError(status)
        },
      }),
      (error) => error instanceof AdminAccessError && error.status === status,
    )
  }
})

test('anonymous index return stays on the admin sign-in path', () => {
  assert.equal(
    protectedSignInHref('admin', '/admin/marketplace-oversight'),
    '/admin/sign-in?returnTo=%2Fadmin%2Fmarketplace-oversight',
  )
})

test('invalid and missing IDs return no detail or history', async () => {
  let events = 0
  const readers = createAdminMarketplaceOversight(
    dependencies({
      getEnquiry: async () => null,
      getEngagement: async () => null,
      listEnquiryEvents: async () => {
        events++
        return [event]
      },
      listEngagementEvents: async () => {
        events++
        return [event]
      },
    }),
  )
  assert.equal(await readers.getEnquiry('invalid'), null)
  assert.equal(await readers.getEngagement('invalid'), null)
  assert.equal(await readers.getEnquiry(id), null)
  assert.equal(await readers.getEngagement(id), null)
  assert.equal(events, 0)
})

test('bounded newest-first database events are presented chronologically', async () => {
  const later = {
    ...event,
    id: 'later',
    createdAt: new Date('2026-12-08T11:00:00Z'),
  }
  const readers = createAdminMarketplaceOversight(
    dependencies({
      listEngagementEvents: async () => [later, event],
    }),
  )
  const detail = await readers.getEngagement(id)
  assert.deepEqual(
    detail?.events.map((item) => item.id),
    [event.id, later.id],
  )
})

test('V1 rows without an authenticated link remain distinct from V2 rows', () => {
  assert.equal(adminEnquirySourceLabel(null), 'Anonymous V1 enquiry')
  assert.equal(adminEnquirySourceLabel(id), 'Authenticated V2 link')
  const dialect = new PgDialect()
  const enabled = {
    NODE_ENV: 'development',
    MARKETPLACE_PHASE2_ENQUIRIES_ENABLED: 'true',
    MARKETPLACE_CLIENT_SESSION_ENABLED: 'true',
    MARKETPLACE_PROFESSIONAL_SESSION_ENABLED: 'true',
    ACCOUNT_RATE_LIMIT_ENABLED: 'true',
  }
  assert.match(
    dialect.sqlToQuery(v2EnquiryLink(enabled)).sql,
    /marketplace_enquiries/,
  )
  assert.doesNotMatch(
    dialect.sqlToQuery(v2EnquiryLink({ ...enabled, VERCEL_ENV: 'production' }))
      .sql,
    /marketplace_enquiries/,
  )
})

test('database failures remain generic and do not disclose private details', async () => {
  const readers = createAdminMarketplaceOversight(
    dependencies({
      listEngagements: async () => {
        throw new Error('private connection string')
      },
      listEnquiryEvents: async () => {
        throw new Error('private event reason')
      },
    }),
  )
  for (const call of [
    () => readers.listEngagements(),
    () => readers.getEnquiry(id),
  ]) {
    await assert.rejects(
      call,
      (error) =>
        error instanceof MarketplaceAccountServiceError &&
        !error.message.includes('private'),
    )
  }
})
