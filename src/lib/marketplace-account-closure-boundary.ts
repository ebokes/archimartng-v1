import 'server-only'

import {
  transitionMarketplaceAccountStatus,
  type MarketplaceAccountRole,
  type MarketplaceAccountStatus,
  type ProfessionalApprovalStatus,
} from './marketplace-account-lifecycle'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export class MarketplaceAccountClosureError extends Error {
  constructor() {
    super('Account closure unavailable')
    this.name = 'MarketplaceAccountClosureError'
  }
}

export type ClosureAccountState = {
  authSubject: string
  emailVerified: boolean
  role: MarketplaceAccountRole
  status: MarketplaceAccountStatus
  hasAdministratorRecord: boolean
  hasProfessionalAccount: boolean
  approvalStatus: ProfessionalApprovalStatus | null
}

function validState(
  state: ClosureAccountState | null,
): state is ClosureAccountState {
  return Boolean(
    state?.authSubject &&
    !state.hasAdministratorRecord &&
    ((state.role === 'client' &&
      !state.hasProfessionalAccount &&
      state.approvalStatus === null) ||
      (state.role === 'professional' &&
        state.hasProfessionalAccount &&
        ['pending', 'approved', 'rejected'].includes(
          state.approvalStatus ?? '',
        ))),
  )
}

export function createMarketplaceClosureRequestBoundary(deps: {
  // The adapter must obtain this from a validated Better Auth session.
  getIdentity: () => Promise<{ id: string; emailVerified: boolean } | null>
  withLockedAccount: <T>(
    subject: string,
    operation: (
      account: {
        findState: () => Promise<(ClosureAccountState & { id: string }) | null>
        createRequest: (accountId: string, at: Date) => Promise<void>
      } | null,
    ) => Promise<T>,
  ) => Promise<T>
}) {
  return async function requestAccountClosure(): Promise<void> {
    try {
      const identity = await deps.getIdentity()
      if (!identity?.id || !identity.emailVerified)
        throw new MarketplaceAccountClosureError()
      await deps.withLockedAccount(identity.id, async (account) => {
        if (!account) throw new MarketplaceAccountClosureError()
        const state = await account.findState()
        if (
          !validState(state) ||
          state.authSubject !== identity.id ||
          !state.emailVerified ||
          state.status !== 'active'
        )
          throw new MarketplaceAccountClosureError()
        await account.createRequest(state.id, new Date())
      })
    } catch {
      throw new MarketplaceAccountClosureError()
    }
  }
}

export function createMarketplaceClosureApprovalBoundary(deps: {
  // The adapter must call requireAdmin(), including for every protected read.
  requireAdministrator: () => Promise<{ id: string }>
  withLockedAccount: <T>(
    accountId: string,
    adminId: string,
    requestId: string,
    operation: (
      account: {
        findState: () => Promise<ClosureAccountState | null>
        pendingRequestExists: () => Promise<boolean>
        close: (current: 'active' | 'suspended', at: Date) => Promise<boolean>
        approveRequest: (
          at: Date,
          adminId: string,
          reason: string,
        ) => Promise<boolean>
        recordEvent: (
          at: Date,
          adminId: string,
          reason: string,
        ) => Promise<void>
        revokeSessions: (subject: string) => Promise<void>
      } | null,
    ) => Promise<T>,
  ) => Promise<T>
}) {
  return async function approveAccountClosure(input: {
    accountId: string
    requestId: string
    caseReference: string
    verificationAttested: boolean
    reason: string
  }): Promise<void> {
    try {
      const admin = await deps.requireAdministrator()
      const reason = input.reason?.trim()
      const reference = input.caseReference?.trim()
      if (
        !admin?.id ||
        !uuid.test(input.accountId) ||
        !uuid.test(input.requestId) ||
        !input.verificationAttested ||
        !reason ||
        reason.length > 900 ||
        !reference ||
        reference.length > 80 ||
        !/^[A-Za-z0-9_-]+$/.test(reference)
      )
        throw new MarketplaceAccountClosureError()
      await deps.withLockedAccount(
        input.accountId,
        admin.id,
        input.requestId,
        async (account) => {
          if (!account) throw new MarketplaceAccountClosureError()
          const state = await account.findState()
          if (
            !validState(state) ||
            !state.emailVerified ||
            !['active', 'suspended'].includes(state.status) ||
            !(await account.pendingRequestExists())
          )
            throw new MarketplaceAccountClosureError()
          transitionMarketplaceAccountStatus({
            actor: { kind: 'administrator', adminId: admin.id },
            current: state.status,
            next: 'closed',
            reason,
          })
          const at = new Date()
          if (
            !(await account.close(state.status as 'active' | 'suspended', at))
          )
            throw new MarketplaceAccountClosureError()
          const auditReason = `Case ${reference}: ${reason}`
          if (!(await account.approveRequest(at, admin.id, auditReason)))
            throw new MarketplaceAccountClosureError()
          await account.recordEvent(at, admin.id, auditReason)
          await account.revokeSessions(state.authSubject)
        },
      )
    } catch {
      throw new MarketplaceAccountClosureError()
    }
  }
}
