import assert from 'node:assert/strict'
import test from 'node:test'
import { MarketplaceAccountAccessError } from '../src/lib/marketplace-account-authorization'
import { createClientCompletionAction } from '../src/lib/marketplace-client-completion-action'

const id = '11111111-1111-4111-8111-111111111111'
const initial = { status: 'idle' as const, message: '', attempt: 0 }
const committed = {
  engagement: { status: 'completed' },
  events: [
    { action: 'completed', actorKind: 'client', nextStatus: 'completed' },
  ],
}

function form() {
  const data = new FormData()
  data.set('engagementId', id)
  return data
}

test('success delegates once, verifies committed Client event, then revalidates', async () => {
  const calls: string[] = []
  const action = createClientCompletionAction({
    enabled: () => true,
    confirm: async (engagementId) => {
      calls.push(`confirm:${engagementId}`)
    },
    readCommitted: async (engagementId) => {
      calls.push(`read:${engagementId}`)
      return committed
    },
    revalidate: (engagementId) => {
      calls.push(`revalidate:${engagementId}`)
    },
    refresh: () => {
      calls.push('refresh')
    },
  })
  const data = form()
  data.set('$ACTION_ID_framework', 'opaque')
  const result = await action(initial, data)
  assert.deepEqual(result, {
    status: 'saved',
    message: 'Completion confirmed.',
    attempt: 1,
  })
  assert.deepEqual(calls, [
    `confirm:${id}`,
    `read:${id}`,
    `revalidate:${id}`,
    'refresh',
  ])
  assert.deepEqual(await action(result, data), result)
  assert.equal(calls.length, 4)
})

test('invalid or unexpected form fields stop before any mutation', async () => {
  let confirmed = false
  const action = createClientCompletionAction({
    enabled: () => true,
    confirm: async () => {
      confirmed = true
    },
    readCommitted: async () => committed,
    revalidate: () => {},
    refresh: () => {},
  })
  for (const data of [
    new FormData(),
    (() => {
      const value = form()
      value.set('engagementId', 'bad')
      return value
    })(),
    (() => {
      const value = form()
      value.set('role', 'client')
      return value
    })(),
    (() => {
      const value = form()
      value.append('engagementId', id)
      return value
    })(),
  ]) {
    const result = await action(initial, data)
    assert.equal(result.status, 'error')
    assert.equal(result.message, 'Invalid confirmation. Refresh and try again.')
  }
  assert.equal(confirmed, false)
})

test('disabled gate and authorization denial never report success', async () => {
  let confirmed = false
  const off = createClientCompletionAction({
    enabled: () => false,
    confirm: async () => {
      confirmed = true
    },
    readCommitted: async () => committed,
    revalidate: () => {},
    refresh: () => {},
  })
  assert.equal((await off(initial, form())).status, 'error')
  assert.equal(confirmed, false)
  for (const status of [401, 403] as const) {
    const action = createClientCompletionAction({
      enabled: () => true,
      confirm: async () => {
        throw new MarketplaceAccountAccessError(status)
      },
      readCommitted: async () => committed,
      revalidate: () => {
        throw new Error('must not revalidate')
      },
      refresh: () => {
        throw new Error('must not refresh')
      },
    })
    const result = await action(initial, form())
    assert.equal(result.status, 'error')
    assert.equal(
      result.message,
      status === 401
        ? 'Please sign in and review this engagement again.'
        : 'Could not confirm completion. Refresh and review the current status.',
    )
  }
})

test('failed persistence, stale readback and missing event cannot create false success', async () => {
  for (const readback of [
    null,
    { engagement: { status: 'completion_proposed' }, events: committed.events },
    { engagement: { status: 'completed' }, events: [] },
    {
      engagement: { status: 'completed' },
      events: [
        {
          action: 'completed',
          actorKind: 'professional',
          nextStatus: 'completed',
        },
      ],
    },
  ]) {
    let revalidated = false
    const action = createClientCompletionAction({
      enabled: () => true,
      confirm: async () => {
        if (readback === null) throw new Error('database failure')
      },
      readCommitted: async () => readback ?? committed,
      revalidate: () => {
        revalidated = true
      },
      refresh: () => {
        throw new Error('must not refresh')
      },
    })
    const result = await action(initial, form())
    assert.equal(result.status, 'error')
    assert.equal(revalidated, false)
  }
})
