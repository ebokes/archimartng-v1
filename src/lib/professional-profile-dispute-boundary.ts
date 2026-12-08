import 'server-only'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export class ProfessionalProfileDisputeError extends Error {
  constructor() {
    super('Profile dispute change unavailable')
    this.name = 'ProfessionalProfileDisputeError'
  }
}

type LockedState = {
  role: 'client' | 'professional'
  status: 'active' | 'suspended' | 'closed'
  approvalStatus: 'pending' | 'approved' | 'rejected'
  profileId: string | null
  ownerAccountId: string | null
  hasAdministratorRecord: boolean
  holdOpenedAt: Date | null
}

export function createProfessionalProfileDisputeBoundary(deps: {
  requireAdministrator: () => Promise<{ id: string }>
  withLockedOwnership: <T>(
    accountId: string,
    adminId: string,
    operation: (
      ownership: {
        findState: () => Promise<LockedState | null>
        changeHold: (
          action: 'hold_opened' | 'hold_released',
          at: Date,
          adminId: string,
        ) => Promise<boolean>
        recordEvent: (
          action: 'hold_opened' | 'hold_released',
          profileId: string,
          reason: string,
          at: Date,
          adminId: string,
        ) => Promise<void>
      } | null,
    ) => Promise<T>,
  ) => Promise<T>
}) {
  return async function changeProfessionalProfileDispute(input: {
    accountId: string
    action: 'open' | 'release'
    reason: string
  }): Promise<void> {
    try {
      const admin = await deps.requireAdministrator()
      const reason = input.reason?.trim()
      if (
        !admin?.id ||
        !uuid.test(input.accountId) ||
        !['open', 'release'].includes(input.action) ||
        !reason ||
        reason.length > 900
      )
        throw new ProfessionalProfileDisputeError()
      await deps.withLockedOwnership(
        input.accountId,
        admin.id,
        async (locked) => {
          if (!locked) throw new ProfessionalProfileDisputeError()
          const state = await locked.findState()
          if (
            !state ||
            state.hasAdministratorRecord ||
            state.role !== 'professional' ||
            state.approvalStatus !== 'approved' ||
            !state.profileId ||
            state.ownerAccountId !== input.accountId ||
            (input.action === 'open' && state.holdOpenedAt !== null) ||
            (input.action === 'release' && state.holdOpenedAt === null)
          )
            throw new ProfessionalProfileDisputeError()
          const action =
            input.action === 'open' ? 'hold_opened' : 'hold_released'
          const at = new Date()
          if (!(await locked.changeHold(action, at, admin.id)))
            throw new ProfessionalProfileDisputeError()
          await locked.recordEvent(
            action,
            state.profileId,
            reason,
            at,
            admin.id,
          )
        },
      )
    } catch {
      throw new ProfessionalProfileDisputeError()
    }
  }
}
