import assert from 'node:assert/strict'
import test from 'node:test'
import { isMarketplaceAccountId } from '../src/lib/marketplace-account-management-gates'
import {
  createProfessionalProfileDisputeBoundary,
  ProfessionalProfileDisputeError,
} from '../src/lib/professional-profile-dispute-boundary'

const accountId = '11111111-1111-4111-8111-111111111111'
const adminId = '22222222-2222-4222-8222-222222222222'
const profileId = '33333333-3333-4333-8333-333333333333'
test('administrator detail views accept a full account UUID and reject malformed IDs', () => {
  assert.equal(isMarketplaceAccountId(accountId), true)
  assert.equal(isMarketplaceAccountId('11111111-1111-4111-111111111111'), false)
})
type State = {
  role: 'client' | 'professional'
  status: 'active' | 'suspended' | 'closed'
  approvalStatus: 'pending' | 'approved' | 'rejected'
  profileId: string | null
  ownerAccountId: string | null
  hasAdministratorRecord: boolean
  holdOpenedAt: Date | null
}

function fixture(
  options: {
    state?: Partial<State>
    adminAllowed?: boolean
    failAt?: 'update' | 'event'
  } = {},
) {
  let state: State = {
    role: 'professional',
    status: 'active',
    approvalStatus: 'approved',
    profileId,
    ownerAccountId: accountId,
    hasAdministratorRecord: false,
    holdOpenedAt: null,
    ...options.state,
  }
  let events: Array<{
    action: string
    profileId: string
    reason: string
    adminId: string
  }> = []
  let serial = Promise.resolve()
  const change = createProfessionalProfileDisputeBoundary({
    requireAdministrator: async () => {
      if (options.adminAllowed === false) throw new Error('private admin')
      return { id: adminId }
    },
    async withLockedOwnership(target, actor, operation) {
      assert.equal(target, accountId)
      assert.equal(actor, adminId)
      const prior = serial
      let release!: () => void
      serial = new Promise<void>((resolve) => {
        release = resolve
      })
      await prior
      const draft = { ...state }
      const staged = [...events]
      try {
        const result = await operation({
          findState: async () => ({ ...draft }),
          async changeHold(action, at) {
            if (options.failAt === 'update') throw new Error('private SQL')
            if (action === 'hold_opened' && draft.holdOpenedAt !== null)
              return false
            if (action === 'hold_released' && draft.holdOpenedAt === null)
              return false
            draft.holdOpenedAt = action === 'hold_opened' ? at : null
            return true
          },
          async recordEvent(action, targetProfile, reason, _at, actorAdmin) {
            if (options.failAt === 'event') throw new Error('private SQL')
            staged.push({
              action,
              profileId: targetProfile,
              reason,
              adminId: actorAdmin,
            })
          },
        })
        state = draft
        events = staged
        return result
      } finally {
        release()
      }
    },
  })
  return {
    change,
    get state() {
      return state
    },
    get events() {
      return events
    },
  }
}

async function denied(operation: () => Promise<unknown>) {
  await assert.rejects(
    operation(),
    (error) =>
      error instanceof ProfessionalProfileDisputeError &&
      error.message === 'Profile dispute change unavailable',
  )
}

test('active administrator opens and releases a hold with private attributed history', async () => {
  const f = fixture()
  await f.change({
    accountId,
    action: 'open',
    reason: '  Evidence review opened  ',
  })
  assert.ok(f.state.holdOpenedAt instanceof Date)
  assert.deepEqual(f.events[0], {
    action: 'hold_opened',
    profileId,
    reason: 'Evidence review opened',
    adminId,
  })
  await f.change({ accountId, action: 'release', reason: 'Review resolved' })
  assert.equal(f.state.holdOpenedAt, null)
  assert.equal(f.events[1].action, 'hold_released')
  assert.equal(f.state.approvalStatus, 'approved')
  assert.equal(f.state.profileId, profileId)
})

test('missing or inactive administrator and blank reason deny changes', async () => {
  const inactive = fixture({ adminAllowed: false })
  await denied(() =>
    inactive.change({ accountId, action: 'open', reason: 'Review' }),
  )
  const f = fixture()
  await denied(() => f.change({ accountId, action: 'open', reason: ' ' }))
  await denied(() =>
    f.change({ accountId: 'invalid', action: 'open', reason: 'Review' }),
  )
  assert.equal(f.events.length, 0)
})

test('pending, rejected, unowned, mismatched and overlapping profiles cannot change hold', async () => {
  for (const state of [
    { role: 'client' as const },
    { approvalStatus: 'pending' as const },
    { approvalStatus: 'rejected' as const },
    { profileId: null },
    { ownerAccountId: 'another-account' },
    { hasAdministratorRecord: true },
  ]) {
    const f = fixture({ state })
    await denied(() =>
      f.change({ accountId, action: 'open', reason: 'Review' }),
    )
    assert.equal(f.events.length, 0)
  }
})

test('repeat and conflicting concurrent hold decisions produce only one event', async () => {
  const f = fixture()
  const input = { accountId, action: 'open' as const, reason: 'Review' }
  const results = await Promise.allSettled([f.change(input), f.change(input)])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(f.events.length, 1)
  await denied(() => f.change(input))
})

test('audit or update failure rolls back the hold and hides storage detail', async () => {
  for (const failAt of ['update', 'event'] as const) {
    const f = fixture({ failAt })
    await denied(() =>
      f.change({ accountId, action: 'open', reason: 'Review' }),
    )
    assert.equal(f.state.holdOpenedAt, null)
    assert.equal(f.events.length, 0)
  }
})
