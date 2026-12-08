import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import test from 'node:test'
import { memoryAdapter } from 'better-auth/adapters/memory'
import { betterAuth } from 'better-auth/minimal'

// Import the application configuration without opening a database connection.
Object.assign(process.env, {
  DATABASE_URL: 'postgresql://localhost/unused',
  DATABASE_URL_DIRECT: 'postgresql://localhost/unused',
  NODE_ENV: 'production',
  BETTER_AUTH_URL: 'http://localhost:3000',
  BETTER_AUTH_SECRET: randomBytes(32).toString('hex'),
})
const { auth: configuredAuth } = await import('../src/lib/auth')

test('application reset setting preserves administrator registration restrictions', () => {
  assert.equal(
    configuredAuth.options.emailAndPassword?.revokeSessionsOnPasswordReset,
    true,
  )
  assert.equal(configuredAuth.options.emailAndPassword?.disableSignUp, true)
  assert.equal(configuredAuth.options.emailAndPassword?.autoSignIn, false)
  assert.equal(configuredAuth.options.session?.cookieCache?.enabled, false)
  const database = configuredAuth.options.database
  assert.equal(typeof database, 'function')
  if (typeof database !== 'function') return
  const adapter = database(configuredAuth.options)
  assert.notEqual(adapter.options?.adapterConfig.transaction, false)
})

function createHarness(options?: {
  failHashFor?: string
  failCredentialUpdate?: boolean
}) {
  const rows: Record<string, Record<string, unknown>[]> = {
    user: [],
    account: [],
    session: [],
    verification: [],
  }
  let resetToken: string | undefined
  const baseDatabase = memoryAdapter(rows)
  type Adapter = ReturnType<typeof baseDatabase>
  const interceptUpdate = <T extends Pick<Adapter, 'update' | 'updateMany'>>(
    adapter: T,
  ): T => ({
    ...adapter,
    update: async <R>(data: Parameters<Adapter['update']>[0]) => {
      if (
        options?.failCredentialUpdate &&
        data.model === 'account' &&
        'password' in data.update
      ) {
        throw new Error('Credential update unavailable')
      }
      return adapter.update<R>(data)
    },
    updateMany: async (data: Parameters<Adapter['updateMany']>[0]) => {
      if (
        options?.failCredentialUpdate &&
        data.model === 'account' &&
        'password' in data.update
      ) {
        throw new Error('Credential update unavailable')
      }
      return adapter.updateMany(data)
    },
  })
  const auth = betterAuth({
    secret: randomBytes(32).toString('hex'),
    baseURL: 'http://localhost:3000',
    database: (settings: Parameters<typeof baseDatabase>[0]) => {
      const adapter = baseDatabase(settings)
      return {
        ...interceptUpdate(adapter),
        transaction: <R>(callback: Parameters<Adapter['transaction']>[0]) =>
          adapter.transaction((transaction) =>
            callback(interceptUpdate(transaction)),
          ) as Promise<R>,
      }
    },
    emailAndPassword: {
      enabled: true,
      autoSignIn: false,
      revokeSessionsOnPasswordReset:
        configuredAuth.options.emailAndPassword?.revokeSessionsOnPasswordReset,
      password: {
        hash: async (password: string) => {
          if (password === options?.failHashFor)
            throw new Error('Hash unavailable')
          return `test-hash:${password}`
        },
        verify: async ({ hash, password }) => hash === `test-hash:${password}`,
      },
      sendResetPassword: async ({ token }) => {
        resetToken = token
      },
    },
    session: { cookieCache: { enabled: false } },
    rateLimit: { enabled: false },
  })
  return { auth, rows, getResetToken: () => resetToken }
}

test('successful reset removes only the affected user sessions and permits new sign-in', async () => {
  const { auth, rows, getResetToken } = createHarness()
  const primary = 'primary@example.test'
  const other = 'other@example.test'
  const oldPassword = 'previous-password-123'
  const newPassword = 'replacement-password-456'
  let originalCookie = ''
  for (const email of [primary, other]) {
    await auth.api.signUpEmail({
      body: { email, name: 'Test user', password: oldPassword },
    })
    const response = await auth.api.signInEmail({
      body: { email, password: oldPassword },
      asResponse: true,
    })
    assert.ok(response instanceof Response)
    if (email === primary) {
      originalCookie = (response.headers.get('set-cookie') ?? '').split(
        ';',
        1,
      )[0]
      assert.ok(originalCookie)
    }
  }
  assert.equal(rows.session?.length, 2)
  const users = rows.user ?? []
  const primaryId = users.find((row) => row.email === primary)?.id
  const otherId = users.find((row) => row.email === other)?.id
  assert.ok(primaryId)
  assert.ok(otherId)
  const originalSession = await auth.api.getSession({
    headers: new Headers({ cookie: originalCookie }),
  })
  assert.equal(originalSession?.user.id, primaryId)

  await auth.api.requestPasswordReset({ body: { email: primary } })
  const token = getResetToken()
  assert.ok(token)
  await auth.api.resetPassword({ body: { token, newPassword } })

  assert.equal(
    rows.session?.some((row) => row.userId === primaryId),
    false,
  )
  assert.equal(
    rows.session?.some((row) => row.userId === otherId),
    true,
  )
  assert.equal(
    await auth.api.getSession({
      headers: new Headers({ cookie: originalCookie }),
    }),
    null,
  )
  await assert.rejects(
    auth.api.signInEmail({ body: { email: primary, password: oldPassword } }),
  )
  await auth.api.signInEmail({
    body: { email: primary, password: newPassword },
  })
  assert.equal(
    rows.session?.some((row) => row.userId === primaryId),
    true,
  )
})

test('invalid or expired reset tokens leave password and sessions unchanged', async () => {
  const { auth, rows, getResetToken } = createHarness()
  const email = 'primary@example.test'
  const oldPassword = 'previous-password-123'
  await auth.api.signUpEmail({
    body: { email, name: 'Test user', password: oldPassword },
  })
  await auth.api.signInEmail({ body: { email, password: oldPassword } })
  const originalSessionIds = rows.session?.map((row) => row.id)
  await assert.rejects(
    auth.api.resetPassword({
      body: { token: 'invalid-token', newPassword: 'replacement-password-456' },
    }),
  )
  await auth.api.requestPasswordReset({ body: { email } })
  const token = getResetToken()
  assert.ok(token)
  const verification = rows.verification?.find(
    (row) => row.identifier === `reset-password:${token}`,
  )
  assert.ok(verification)
  verification.expiresAt = new Date(Date.now() - 1000)
  await assert.rejects(
    auth.api.resetPassword({
      body: { token, newPassword: 'replacement-password-456' },
    }),
  )
  assert.deepEqual(
    rows.session?.map((row) => row.id),
    originalSessionIds,
  )
  await auth.api.signInEmail({ body: { email, password: oldPassword } })
})

test('failed password write leaves existing session and credential usable', async () => {
  const newPassword = 'replacement-password-456'
  const { auth, rows, getResetToken } = createHarness({
    failHashFor: newPassword,
  })
  const email = 'primary@example.test'
  const oldPassword = 'previous-password-123'
  await auth.api.signUpEmail({
    body: { email, name: 'Test user', password: oldPassword },
  })
  await auth.api.signInEmail({ body: { email, password: oldPassword } })
  const originalSessionIds = rows.session?.map((row) => row.id)
  await auth.api.requestPasswordReset({ body: { email } })
  const token = getResetToken()
  assert.ok(token)
  await assert.rejects(auth.api.resetPassword({ body: { token, newPassword } }))
  assert.deepEqual(
    rows.session?.map((row) => row.id),
    originalSessionIds,
  )
  await auth.api.signInEmail({ body: { email, password: oldPassword } })
})

test('credential update failure rolls back token use and session revocation', async () => {
  const { auth, rows, getResetToken } = createHarness({
    failCredentialUpdate: true,
  })
  const email = 'primary@example.test'
  const oldPassword = 'previous-password-123'
  const newPassword = 'replacement-password-456'
  await auth.api.signUpEmail({
    body: { email, name: 'Test user', password: oldPassword },
  })
  await auth.api.signInEmail({ body: { email, password: oldPassword } })
  const originalSessionIds = rows.session?.map((row) => row.id)
  await auth.api.requestPasswordReset({ body: { email } })
  const token = getResetToken()
  assert.ok(token)
  await assert.rejects(auth.api.resetPassword({ body: { token, newPassword } }))
  assert.deepEqual(
    rows.session?.map((row) => row.id),
    originalSessionIds,
  )
  assert.equal(
    rows.verification?.some(
      (row) => row.identifier === `reset-password:${token}`,
    ),
    true,
  )
  await auth.api.signInEmail({ body: { email, password: oldPassword } })
})
