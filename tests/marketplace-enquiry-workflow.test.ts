import assert from 'node:assert/strict'
import test from 'node:test'
import { MarketplaceAccountAccessError } from '../src/lib/marketplace-account-authorization'
import type { MarketplaceParticipant } from '../src/lib/marketplace-enquiry-engagement-authorization'
import {
  createMarketplaceEnquiryWorkflow,
  MarketplaceEnquiryWorkflowError,
} from '../src/lib/marketplace-enquiry-workflow'
import {
  isLocalEnquiryAcceptanceEnabled,
  isLocalEnquiryWorkflowEnabled,
} from '../src/lib/phase2-enquiry-gate'

type Dependencies = Parameters<typeof createMarketplaceEnquiryWorkflow>[0]
const client = {
  id: 'client-1',
  authSubject: 'client-subject',
  role: 'client' as const,
  status: 'active' as const,
  approvalStatus: null,
}
const professional = {
  id: 'professional-1',
  authSubject: 'professional-subject',
  role: 'professional' as const,
  status: 'active' as const,
  approvalStatus: 'approved' as const,
}
const participant = (
  account: NonNullable<MarketplaceParticipant['account']>,
) => ({
  identity: { id: account.authSubject, emailVerified: true },
  account,
  hasAdministratorRecord: false,
})
const input = {
  slug: 'published-professional',
  message: 'Please discuss this development project.',
  phone: '',
  consentAccepted: 'yes',
}

function deps(overrides: Partial<Dependencies> = {}): Dependencies {
  return {
    enabled: () => true,
    acceptanceEnabled: () => false,
    requireClient: async () => client,
    requireProfessional: async () => professional,
    consumeLimit: async () => true,
    withLockedSubmission: async (_account, _slug, run) =>
      run({
        client: participant(client),
        professional: participant(professional),
        target: {
          id: 'listing-1',
          publicationStatus: 'published',
          ownerAccountId: professional.id,
          ownershipDisputeOpen: false,
        },
        name: 'Development Client',
        email: 'verified@example.test',
        save: async () => 'enquiry-1',
      }),
    withLockedResponse: async (_account, _id, run) =>
      run({
        professional: participant(professional),
        target: {
          profileId: 'listing-1',
          ownedProfileId: 'listing-1',
          ownershipDisputeOpen: false,
        },
        enquiry: {
          id: '11111111-1111-4111-8111-111111111111',
          clientAccountId: client.id,
          assignedProfessionalAccountId: professional.id,
          status: 'pending_professional_response',
        },
        save: async () => {},
      }),
    ...overrides,
  }
}

test('submission uses trusted client and owner, preserving consent and identity', async () => {
  let limited = ''
  let saved: unknown
  const workflow = createMarketplaceEnquiryWorkflow(
    deps({
      consumeLimit: async (id) => {
        limited = id
        return true
      },
      withLockedSubmission: async (account, slug, run) => {
        assert.equal(account.id, client.id)
        assert.equal(slug, input.slug)
        return run({
          client: participant(client),
          professional: participant(professional),
          target: {
            id: 'listing-1',
            publicationStatus: 'published',
            ownerAccountId: professional.id,
            ownershipDisputeOpen: false,
          },
          name: 'Development Client',
          email: 'verified@example.test',
          save: async (values) => {
            saved = values
            return 'enquiry-1'
          },
        })
      },
    }),
  )
  assert.equal(await workflow.submit(input), 'enquiry-1')
  assert.equal(limited, client.id)
  assert.deepEqual(saved, {
    name: 'Development Client',
    email: 'verified@example.test',
    phone: null,
    message: input.message,
    consentAccepted: true,
    consentVersion: 'enquiry-v2-authenticated-1',
    professionalId: 'listing-1',
    clientAccountId: client.id,
    assignedProfessionalAccountId: professional.id,
  })
})

test('submission rejects missing consent, supplied role and client-selected assignee', async () => {
  const workflow = createMarketplaceEnquiryWorkflow(deps())
  for (const value of [
    { ...input, consentAccepted: undefined },
    { ...input, role: 'administrator' },
    { ...input, assignedProfessionalAccountId: 'other' },
  ])
    await assert.rejects(
      workflow.submit(value),
      MarketplaceEnquiryWorkflowError,
    )
})

test('unpublished, unowned, disputed or ineligible professionals cannot receive submissions', async () => {
  for (const change of [
    {
      target: {
        id: 'listing-1',
        publicationStatus: 'draft',
        ownerAccountId: professional.id,
        ownershipDisputeOpen: false,
      },
    },
    {
      target: {
        id: 'listing-1',
        publicationStatus: 'published',
        ownerAccountId: null,
        ownershipDisputeOpen: false,
      },
    },
    {
      target: {
        id: 'listing-1',
        publicationStatus: 'published',
        ownerAccountId: professional.id,
        ownershipDisputeOpen: true,
      },
    },
    {
      professional: participant({
        ...professional,
        approvalStatus: 'pending' as const,
      }),
    },
  ]) {
    let saved = false
    const workflow = createMarketplaceEnquiryWorkflow(
      deps({
        withLockedSubmission: async (_account, _slug, run) =>
          run({
            client: participant(client),
            professional: change.professional ?? participant(professional),
            target: change.target ?? {
              id: 'listing-1',
              publicationStatus: 'published',
              ownerAccountId: professional.id,
              ownershipDisputeOpen: false,
            },
            name: 'Client',
            email: 'verified@example.test',
            save: async () => {
              saved = true
              return 'enquiry-1'
            },
          }),
      }),
    )
    await assert.rejects(
      workflow.submit(input),
      MarketplaceEnquiryWorkflowError,
    )
    assert.equal(saved, false)
  }
})

test('disabled gate, denied session and exhausted shared limit stop before storage', async () => {
  let touched = false
  for (const overrides of [
    { enabled: () => false },
    {
      requireClient: async () => {
        throw new MarketplaceAccountAccessError(403)
      },
    },
    { consumeLimit: async () => false },
  ]) {
    const workflow = createMarketplaceEnquiryWorkflow(
      deps({
        withLockedSubmission: async () => {
          touched = true
          throw Error()
        },
        ...overrides,
      }),
    )
    await assert.rejects(workflow.submit(input))
  }
  assert.equal(touched, false)
})

test('duplicate and storage failures produce generic errors with transaction rollback', async () => {
  let committed = false
  const workflow = createMarketplaceEnquiryWorkflow(
    deps({
      withLockedSubmission: async (_account, _slug, run) => {
        const result = await run({
          client: participant(client),
          professional: participant(professional),
          target: {
            id: 'listing-1',
            publicationStatus: 'published',
            ownerAccountId: professional.id,
            ownershipDisputeOpen: false,
          },
          name: 'Client',
          email: 'verified@example.test',
          save: async () => {
            throw new Error('private database detail')
          },
        })
        committed = true
        return result
      },
    }),
  )
  await assert.rejects(
    workflow.submit(input),
    (error) =>
      error instanceof MarketplaceEnquiryWorkflowError &&
      !error.message.includes('private'),
  )
  assert.equal(committed, false)
})

test('assigned approved professional can decline; duplicate and cross-account responses fail', async () => {
  const id = '11111111-1111-4111-8111-111111111111'
  let saved: unknown
  const workflow = createMarketplaceEnquiryWorkflow(
    deps({
      withLockedResponse: async (_account, requested, run) => {
        assert.equal(requested, id)
        return run({
          professional: participant(professional),
          target: {
            profileId: 'listing-1',
            ownedProfileId: 'listing-1',
            ownershipDisputeOpen: false,
          },
          enquiry: {
            id,
            clientAccountId: client.id,
            assignedProfessionalAccountId: professional.id,
            status: 'pending_professional_response',
          },
          save: async (decision, reason) => {
            saved = { decision, reason }
          },
        })
      },
    }),
  )
  await workflow.respond(id, 'declined', 'Not available')
  assert.deepEqual(saved, { decision: 'declined', reason: 'Not available' })
  for (const row of [
    {
      id,
      clientAccountId: client.id,
      assignedProfessionalAccountId: 'other',
      status: 'pending_professional_response' as const,
    },
    {
      id,
      clientAccountId: client.id,
      assignedProfessionalAccountId: professional.id,
      status: 'declined' as const,
    },
  ]) {
    const denied = createMarketplaceEnquiryWorkflow(
      deps({
        withLockedResponse: async (_account, _id, run) =>
          run({
            professional: participant(professional),
            target: {
              profileId: 'listing-1',
              ownedProfileId: 'listing-1',
              ownershipDisputeOpen: false,
            },
            enquiry: row,
            save: async () => {
              throw Error('must not write')
            },
          }),
      }),
    )
    await assert.rejects(
      denied.respond(id, 'declined'),
      MarketplaceEnquiryWorkflowError,
    )
  }
})

test('acceptance requires separate gate and delegates exactly one decision', async () => {
  const id = '11111111-1111-4111-8111-111111111111'
  let calls = 0
  const closed = createMarketplaceEnquiryWorkflow(
    deps({
      withLockedResponse: async () => {
        calls++
        throw Error('must not reach')
      },
    }),
  )
  await assert.rejects(
    closed.respond(id, 'accepted'),
    MarketplaceEnquiryWorkflowError,
  )
  assert.equal(calls, 0)
  const enabled = createMarketplaceEnquiryWorkflow(
    deps({
      acceptanceEnabled: (subject) => {
        assert.equal(subject, professional.authSubject)
        return true
      },
      withLockedResponse: async (_account, _id, run) =>
        run({
          professional: participant(professional),
          target: {
            profileId: 'listing-1',
            ownedProfileId: 'listing-1',
            ownershipDisputeOpen: false,
          },
          enquiry: {
            id,
            clientAccountId: client.id,
            assignedProfessionalAccountId: professional.id,
            status: 'pending_professional_response',
          },
          save: async (decision) => {
            assert.equal(decision, 'accepted')
            calls++
          },
        }),
    }),
  )
  await enabled.respond(id, 'accepted')
  assert.equal(calls, 1)
})

test('acceptance denies stale ownership, disputes, invalid states and ineligible identities', async () => {
  const id = '11111111-1111-4111-8111-111111111111'
  const validTarget = {
    profileId: 'listing-1',
    ownedProfileId: 'listing-1',
    ownershipDisputeOpen: false,
  }
  const validEnquiry = {
    id,
    clientAccountId: client.id,
    assignedProfessionalAccountId: professional.id,
    status: 'pending_professional_response' as const,
  }
  for (const change of [
    { target: { ...validTarget, ownedProfileId: 'another-listing' } },
    { target: { ...validTarget, profileId: null } },
    { target: { ...validTarget, ownershipDisputeOpen: true } },
    {
      enquiry: {
        ...validEnquiry,
        assignedProfessionalAccountId: 'another-professional',
      },
    },
    { enquiry: { ...validEnquiry, status: 'declined' as const } },
    { enquiry: { ...validEnquiry, status: 'accepted' as const } },
    {
      professional: participant({
        ...professional,
        status: 'suspended' as const,
      }),
    },
    {
      professional: participant({ ...professional, status: 'closed' as const }),
    },
    {
      professional: participant({
        ...professional,
        approvalStatus: 'pending' as const,
      }),
    },
    {
      professional: participant({
        ...professional,
        approvalStatus: 'rejected' as const,
      }),
    },
    {
      professional: {
        ...participant(professional),
        identity: { id: professional.authSubject, emailVerified: false },
      },
    },
    {
      professional: {
        ...participant(professional),
        hasAdministratorRecord: true,
      },
    },
  ]) {
    let saved = false
    const workflow = createMarketplaceEnquiryWorkflow(
      deps({
        acceptanceEnabled: () => true,
        withLockedResponse: async (_account, _id, run) =>
          run({
            professional: change.professional ?? participant(professional),
            target: change.target ?? validTarget,
            enquiry: change.enquiry ?? validEnquiry,
            save: async () => {
              saved = true
            },
          }),
      }),
    )
    await assert.rejects(
      workflow.respond(id, 'accepted'),
      MarketplaceEnquiryWorkflowError,
    )
    assert.equal(saved, false)
  }
})

test('acceptance rejects a different authenticated subject before storage', async () => {
  let touched = false
  const workflow = createMarketplaceEnquiryWorkflow(
    deps({
      acceptanceEnabled: (subject) => subject === 'allowlisted-other-subject',
      withLockedResponse: async () => {
        touched = true
        throw Error('must not reach storage')
      },
    }),
  )
  await assert.rejects(
    workflow.respond('11111111-1111-4111-8111-111111111111', 'accepted'),
    MarketplaceEnquiryWorkflowError,
  )
  assert.equal(touched, false)
})

test('serialized competing acceptance attempts permit one response only', async () => {
  const id = '11111111-1111-4111-8111-111111111111'
  let currentStatus: 'pending_professional_response' | 'accepted' =
    'pending_professional_response'
  let saves = 0
  let lock: Promise<void> = Promise.resolve()
  const workflow = createMarketplaceEnquiryWorkflow(
    deps({
      acceptanceEnabled: () => true,
      withLockedResponse: async (_account, _id, run) => {
        const previous = lock
        let release!: () => void
        lock = new Promise<void>((resolve) => {
          release = resolve
        })
        await previous
        try {
          return await run({
            professional: participant(professional),
            target: {
              profileId: 'listing-1',
              ownedProfileId: 'listing-1',
              ownershipDisputeOpen: false,
            },
            enquiry: {
              id,
              clientAccountId: client.id,
              assignedProfessionalAccountId: professional.id,
              status: currentStatus,
            },
            save: async () => {
              saves++
              currentStatus = 'accepted'
            },
          })
        } finally {
          release()
        }
      },
    }),
  )
  const results = await Promise.allSettled([
    workflow.respond(id, 'accepted'),
    workflow.respond(id, 'accepted'),
  ])
  assert.deepEqual(
    results.map((result) => result.status),
    ['fulfilled', 'rejected'],
  )
  assert.equal(saves, 1)
})

test('feature gate defaults off and cannot operate in Vercel or production', () => {
  assert.equal(isLocalEnquiryWorkflowEnabled({}), false)
  const local = {
    NODE_ENV: 'development',
    ACCOUNT_RATE_LIMIT_ENABLED: 'true',
    MARKETPLACE_CLIENT_SESSION_ENABLED: 'true',
    MARKETPLACE_PROFESSIONAL_SESSION_ENABLED: 'true',
    MARKETPLACE_PHASE2_ENQUIRIES_ENABLED: 'true',
  }
  assert.equal(isLocalEnquiryWorkflowEnabled(local), true)
  assert.equal(
    isLocalEnquiryAcceptanceEnabled(professional.authSubject, local),
    false,
  )
  const acceptanceLocal = {
    ...local,
    MARKETPLACE_PHASE2_ACCEPTANCE_ENABLED: 'true',
    MARKETPLACE_PROFESSIONAL_TEST_SUBJECT: professional.authSubject,
  }
  assert.equal(
    isLocalEnquiryAcceptanceEnabled(professional.authSubject, acceptanceLocal),
    true,
  )
  assert.equal(
    isLocalEnquiryAcceptanceEnabled('another-subject', acceptanceLocal),
    false,
  )
  assert.equal(
    isLocalEnquiryAcceptanceEnabled(professional.authSubject, {
      ...acceptanceLocal,
      VERCEL_ENV: 'preview',
    }),
    false,
  )
  assert.equal(
    isLocalEnquiryAcceptanceEnabled(professional.authSubject, {
      ...acceptanceLocal,
      VERCEL_ENV: 'production',
    }),
    false,
  )
  assert.equal(
    isLocalEnquiryAcceptanceEnabled(professional.authSubject, {
      ...acceptanceLocal,
      ACCOUNT_RATE_LIMIT_ENABLED: 'false',
    }),
    false,
  )
  assert.equal(
    isLocalEnquiryWorkflowEnabled({
      NODE_ENV: 'development',
      ACCOUNT_RATE_LIMIT_ENABLED: 'true',
      MARKETPLACE_PHASE2_ENQUIRIES_ENABLED: 'true',
      VERCEL_ENV: 'preview',
    }),
    false,
  )
  assert.equal(
    isLocalEnquiryWorkflowEnabled({
      NODE_ENV: 'production',
      ACCOUNT_RATE_LIMIT_ENABLED: 'true',
      MARKETPLACE_PHASE2_ENQUIRIES_ENABLED: 'true',
    }),
    false,
  )
  assert.equal(
    isLocalEnquiryAcceptanceEnabled(undefined, acceptanceLocal),
    false,
  )
})
