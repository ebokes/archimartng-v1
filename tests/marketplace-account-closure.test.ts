import assert from 'node:assert/strict'
import test from 'node:test'
import {
  createMarketplaceClosureApprovalBoundary,
  createMarketplaceClosureRequestBoundary,
  MarketplaceAccountClosureError,
  type ClosureAccountState,
} from '../src/lib/marketplace-account-closure-boundary'
import { mayCreateSession } from '../src/lib/client-session-admission'

const accountId = '11111111-1111-4111-8111-111111111111'
const requestId = '33333333-3333-4333-8333-333333333333'
const adminId = '22222222-2222-4222-8222-222222222222'
const baseline: ClosureAccountState = {
  authSubject: 'account-holder',
  emailVerified: true,
  role: 'client',
  status: 'active',
  hasAdministratorRecord: false,
  hasProfessionalAccount: false,
  approvalStatus: null,
}

function fixture(
  options: {
    state?: Partial<ClosureAccountState>
    sessionSubject?: string | null
    sessionVerified?: boolean
    adminAllowed?: boolean
    failAt?: 'request' | 'close' | 'decision' | 'event' | 'sessions'
  } = {},
) {
  let state = { ...baseline, ...options.state }
  let pending = false
  let decision: { reason: string; actor: string; at: Date } | null = null
  let events: Array<{ reason: string; actor: string; at: Date }> = []
  let sessions = new Set(['old-session'])
  let serial = Promise.resolve()
  async function inTransaction<T>(
    callback: (draft: {
      state: ClosureAccountState
      pending: boolean
      decision: typeof decision
      events: typeof events
      sessions: typeof sessions
    }) => Promise<T>,
  ) {
    const prior = serial
    let release!: () => void
    serial = new Promise<void>((resolve) => {
      release = resolve
    })
    await prior
    const draft = {
      state: { ...state },
      pending,
      decision,
      events: [...events],
      sessions: new Set(sessions),
    }
    try {
      const result = await callback(draft)
      state = draft.state
      pending = draft.pending
      decision = draft.decision
      events = draft.events
      sessions = draft.sessions
      return result
    } finally {
      release()
    }
  }
  const request = createMarketplaceClosureRequestBoundary({
    getIdentity: async () =>
      options.sessionSubject === null
        ? null
        : {
            id: options.sessionSubject ?? baseline.authSubject,
            emailVerified: options.sessionVerified !== false,
          },
    withLockedAccount: (subject, operation) =>
      inTransaction((draft) =>
        operation({
          findState: async () => ({ ...draft.state, id: accountId }),
          async createRequest(target) {
            assert.equal(subject, baseline.authSubject)
            assert.equal(target, accountId)
            if (options.failAt === 'request' || draft.pending)
              throw new Error('private request failure')
            draft.pending = true
          },
        }),
      ),
  })
  const approve = createMarketplaceClosureApprovalBoundary({
    requireAdministrator: async () => {
      if (options.adminAllowed === false) throw new Error('private admin')
      return { id: adminId }
    },
    withLockedAccount: (target, actor, targetRequest, operation) =>
      inTransaction((draft) => {
        assert.equal(target, accountId)
        assert.equal(actor, adminId)
        assert.equal(targetRequest, requestId)
        return operation({
          findState: async () => ({ ...draft.state }),
          pendingRequestExists: async () => draft.pending,
          async close(current) {
            if (options.failAt === 'close') throw new Error('private SQL')
            if (draft.state.status !== current) return false
            draft.state.status = 'closed'
            return true
          },
          async approveRequest(at, actorAdminId, reason) {
            if (options.failAt === 'decision') throw new Error('private SQL')
            if (!draft.pending) return false
            draft.pending = false
            draft.decision = { at, actor: actorAdminId, reason }
            return true
          },
          async recordEvent(at, actorAdminId, reason) {
            if (options.failAt === 'event') throw new Error('private SQL')
            draft.events.push({ at, actor: actorAdminId, reason })
          },
          async revokeSessions(subject) {
            assert.equal(subject, baseline.authSubject)
            if (options.failAt === 'sessions') throw new Error('private SQL')
            draft.sessions.clear()
          },
        })
      }),
  })
  const approval = () =>
    approve({
      accountId,
      requestId,
      caseReference: 'CASE_1',
      verificationAttested: true,
      reason: 'Verified request and reviewed obligations',
    })
  return {
    request,
    approve,
    approval,
    get state() {
      return state
    },
    get pending() {
      return pending
    },
    get decision() {
      return decision
    },
    get events() {
      return events
    },
    get sessions() {
      return sessions
    },
  }
}

async function denied(operation: () => Promise<unknown>) {
  await assert.rejects(
    operation(),
    (error) =>
      error instanceof MarketplaceAccountClosureError &&
      error.message === 'Account closure unavailable',
  )
}

test('verified holder request and administrator approval close either role without deleting history', async () => {
  for (const role of ['client', 'professional'] as const) {
    const f = fixture({
      state:
        role === 'client'
          ? {}
          : {
              role,
              hasProfessionalAccount: true,
              approvalStatus: 'approved',
            },
    })
    await f.request()
    assert.equal(f.pending, true)
    await f.approval()
    assert.equal(f.state.status, 'closed')
    assert.equal(f.state.role, role)
    assert.equal(f.state.approvalStatus, role === 'client' ? null : 'approved')
    assert.equal(f.events.length, 1)
    assert.equal(f.events[0].actor, adminId)
    assert.match(f.events[0].reason, /CASE_1/)
    assert.equal(f.sessions.size, 0)
    assert.equal(f.pending, false)
    assert.equal(
      mayCreateSession(
        {
          emailVerified: true,
          administratorIsActive: null,
          marketplaceRole: role,
          marketplaceStatus: f.state.status,
          professionalApproval: f.state.approvalStatus,
        },
        true,
        true,
      ),
      false,
    )
    await denied(f.approval)
  }
})

test('request rejects unverified, unrelated, missing, inactive and overlapping identities', async () => {
  for (const options of [
    { sessionSubject: null },
    { sessionSubject: 'someone-else' },
    { sessionVerified: false },
    { state: { emailVerified: false } },
    { state: { status: 'suspended' as const } },
    { state: { status: 'closed' as const } },
    { state: { hasAdministratorRecord: true } },
    { state: { hasProfessionalAccount: true } },
  ]) {
    const f = fixture(options)
    await denied(f.request)
    assert.equal(f.pending, false)
  }
})

test('approval needs pending holder request, active administrator, attestation and reason', async () => {
  const absent = fixture()
  await denied(absent.approval)
  const inactive = fixture({ adminAllowed: false })
  await inactive.request()
  await denied(inactive.approval)
  const f = fixture()
  await f.request()
  for (const input of [
    { verificationAttested: false },
    { caseReference: ' ' },
    { reason: ' ' },
    { requestId: 'invalid' },
  ])
    await denied(() =>
      f.approve({
        accountId,
        requestId,
        caseReference: 'CASE_1',
        verificationAttested: true,
        reason: 'Reviewed',
        ...input,
      }),
    )
  assert.equal(f.state.status, 'active')
  assert.equal(f.events.length, 0)
})

test('locked approval rejects changed membership or closed state', async () => {
  for (const change of [
    { hasAdministratorRecord: true },
    { emailVerified: false },
    { role: 'professional' as const },
    { status: 'closed' as const },
  ]) {
    const f = fixture()
    await f.request()
    Object.assign(f.state, change)
    await denied(f.approval)
    assert.equal(f.pending, true)
    assert.equal(f.events.length, 0)
    assert.equal(f.sessions.size, 1)
  }
})

test('suspended account with an earlier verified request may close, but repeated requests and approvals fail', async () => {
  const f = fixture()
  await f.request()
  await denied(f.request)
  f.state.status = 'suspended'
  await f.approval()
  assert.equal(f.state.status, 'closed')
  await denied(f.approval)
})

test('concurrent approvals serialize and create one event', async () => {
  const f = fixture()
  await f.request()
  const results = await Promise.allSettled([f.approval(), f.approval()])
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1)
  assert.equal(f.events.length, 1)
})

test('transaction failure rolls back closure, decision, event and session revocation', async () => {
  for (const failAt of ['close', 'decision', 'event', 'sessions'] as const) {
    const f = fixture({ failAt })
    await f.request()
    await denied(f.approval)
    assert.equal(f.state.status, 'active')
    assert.equal(f.pending, true)
    assert.equal(f.events.length, 0)
    assert.equal(f.sessions.size, 1)
  }
})

test('failed request insert is generic and leaves no pending request', async () => {
  const f = fixture({ failAt: 'request' })
  await denied(f.request)
  assert.equal(f.pending, false)
  assert.equal(f.state.status, 'active')
})
