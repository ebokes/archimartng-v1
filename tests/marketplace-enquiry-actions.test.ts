import assert from 'node:assert/strict'
import test from 'node:test'

// Only construct local clients; disabled actions return before any query.
process.env.NEON_DEVELOPMENT_ENDPOINT_ID = 'ep-action-test'
process.env.DATABASE_URL =
  'postgresql://test:test@ep-action-test-pooler.example.neon.tech/test'
process.env.DATABASE_URL_DIRECT =
  'postgresql://test:test@ep-action-test.example.neon.tech/test'
process.env.BETTER_AUTH_URL = 'http://localhost:3001'
process.env.BETTER_AUTH_SECRET = 'development-test-secret-not-used-000000000000'

test('direct Server Action calls are denied while Phase 2 gates are disabled', async () => {
  const { submitAuthenticatedEnquiryAction } =
    await import('../src/app/account/enquiries/new/actions')
  const { respondToEnquiryAction } =
    await import('../src/app/account/professional/enquiries/actions')
  const submission = new FormData()
  submission.set('slug', 'some-professional')
  submission.set('message', 'A development enquiry that must not be saved.')
  submission.set('consentAccepted', 'yes')
  const submitted = await submitAuthenticatedEnquiryAction(
    { message: '', submitted: false },
    submission,
  )
  assert.equal(submitted.submitted, false)

  const response = new FormData()
  response.set('enquiryId', '11111111-1111-4111-8111-111111111111')
  response.set('decision', 'accepted')
  const result = await respondToEnquiryAction(
    { message: '', completed: false },
    response,
  )
  assert.equal(result.completed, false)
})

test('direct acceptance stays denied without an exact disposable subject even when local switch is set', async () => {
  const keys = [
    'NODE_ENV',
    'VERCEL_ENV',
    'ACCOUNT_RATE_LIMIT_ENABLED',
    'MARKETPLACE_CLIENT_SESSION_ENABLED',
    'MARKETPLACE_PROFESSIONAL_SESSION_ENABLED',
    'MARKETPLACE_PHASE2_ENQUIRIES_ENABLED',
    'MARKETPLACE_PHASE2_ACCEPTANCE_ENABLED',
  ] as const
  const previous = Object.fromEntries(
    keys.map((key) => [key, process.env[key]]),
  )
  try {
    Reflect.set(process.env, 'NODE_ENV', 'development')
    delete process.env.VERCEL_ENV
    process.env.ACCOUNT_RATE_LIMIT_ENABLED = 'true'
    process.env.MARKETPLACE_CLIENT_SESSION_ENABLED = 'true'
    process.env.MARKETPLACE_PROFESSIONAL_SESSION_ENABLED = 'true'
    process.env.MARKETPLACE_PHASE2_ENQUIRIES_ENABLED = 'true'
    process.env.MARKETPLACE_PHASE2_ACCEPTANCE_ENABLED = 'true'
    const { respondToEnquiryAction } =
      await import('../src/app/account/professional/enquiries/actions')
    const response = new FormData()
    response.set('enquiryId', '11111111-1111-4111-8111-111111111111')
    response.set('decision', 'accepted')
    const result = await respondToEnquiryAction(
      { message: '', completed: false },
      response,
    )
    assert.deepEqual(result, {
      message: 'Acceptance is not available yet.',
      completed: false,
    })
  } finally {
    for (const key of keys) {
      const value = previous[key]
      if (value === undefined) delete process.env[key]
      else Reflect.set(process.env, key, value)
    }
  }
})

test('engagement activity action rejects disabled and unexpected direct requests', async () => {
  const { recordEngagementActivityAction } =
    await import('../src/app/account/professional/engagements/[id]/actions')
  const form = new FormData()
  form.set('engagementId', '11111111-1111-4111-8111-111111111111')
  form.set('expectedStatus', 'accepted')
  form.set('action', 'progress_updated')
  form.set('detail', 'A development progress update')
  const disabled = await recordEngagementActivityAction(
    { message: '', completed: false },
    form,
  )
  assert.deepEqual(disabled, {
    message: 'This page is unavailable.',
    completed: false,
  })

  const keys = [
    'NODE_ENV',
    'VERCEL_ENV',
    'ACCOUNT_RATE_LIMIT_ENABLED',
    'MARKETPLACE_CLIENT_SESSION_ENABLED',
    'MARKETPLACE_PROFESSIONAL_SESSION_ENABLED',
    'MARKETPLACE_PHASE2_ENQUIRIES_ENABLED',
  ] as const
  const previous = Object.fromEntries(
    keys.map((key) => [key, process.env[key]]),
  )
  try {
    Reflect.set(process.env, 'NODE_ENV', 'development')
    delete process.env.VERCEL_ENV
    process.env.ACCOUNT_RATE_LIMIT_ENABLED = 'true'
    process.env.MARKETPLACE_CLIENT_SESSION_ENABLED = 'true'
    process.env.MARKETPLACE_PROFESSIONAL_SESSION_ENABLED = 'true'
    process.env.MARKETPLACE_PHASE2_ENQUIRIES_ENABLED = 'true'
    form.set('professionalAccountId', 'attacker-supplied')
    const forbidden = await recordEngagementActivityAction(
      { message: '', completed: false },
      form,
    )
    assert.deepEqual(forbidden, {
      message: 'Invalid update.',
      completed: false,
    })
  } finally {
    for (const key of keys) {
      const value = previous[key]
      if (value === undefined) delete process.env[key]
      else Reflect.set(process.env, key, value)
    }
  }
})

test('Client completion action denies disabled and unexpected direct requests', async () => {
  const { confirmEngagementCompletionAction } =
    await import('../src/app/account/engagements/[id]/actions')
  const initial = { status: 'idle' as const, message: '', attempt: 0 }
  const form = new FormData()
  form.set('engagementId', '11111111-1111-4111-8111-111111111111')
  const disabled = await confirmEngagementCompletionAction(initial, form)
  assert.equal(disabled.status, 'error')
  assert.equal(disabled.message, 'This page is unavailable.')
  const keys = [
    'NODE_ENV',
    'VERCEL_ENV',
    'ACCOUNT_RATE_LIMIT_ENABLED',
    'MARKETPLACE_CLIENT_SESSION_ENABLED',
    'MARKETPLACE_PROFESSIONAL_SESSION_ENABLED',
    'MARKETPLACE_PHASE2_ENQUIRIES_ENABLED',
  ] as const
  const previous = Object.fromEntries(
    keys.map((key) => [key, process.env[key]]),
  )
  try {
    Reflect.set(process.env, 'NODE_ENV', 'development')
    delete process.env.VERCEL_ENV
    process.env.ACCOUNT_RATE_LIMIT_ENABLED = 'true'
    process.env.MARKETPLACE_CLIENT_SESSION_ENABLED = 'true'
    process.env.MARKETPLACE_PROFESSIONAL_SESSION_ENABLED = 'true'
    process.env.MARKETPLACE_PHASE2_ENQUIRIES_ENABLED = 'true'
    form.set('role', 'client')
    const forbidden = await confirmEngagementCompletionAction(initial, form)
    assert.deepEqual(forbidden, {
      status: 'error',
      message: 'Invalid confirmation. Refresh and try again.',
      attempt: 1,
    })
    form.delete('role')
    form.append('engagementId', '22222222-2222-4222-8222-222222222222')
    const duplicate = await confirmEngagementCompletionAction(initial, form)
    assert.deepEqual(duplicate, {
      status: 'error',
      message: 'Invalid confirmation. Refresh and try again.',
      attempt: 1,
    })
  } finally {
    for (const key of keys) {
      if (previous[key] === undefined) delete process.env[key]
      else Reflect.set(process.env, key, previous[key])
    }
  }
})
