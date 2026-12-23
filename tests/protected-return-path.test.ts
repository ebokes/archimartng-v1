import assert from 'node:assert/strict'
import test from 'node:test'
import {
  protectedSignInHref,
  safeReturnDestination,
} from '../src/lib/protected-return-path'

test('each protected area returns to its own permitted page after sign-in', () => {
  const cases = [
    ['client', '/account/enquiries'],
    ['client', '/account/engagements'],
    ['client', '/account/engagements/11111111-1111-4111-8111-111111111111'],
    [
      'client',
      '/account/enquiries/new?professional=e2e-draft-professional-1794486396687',
    ],
    ['professional', '/account/professional/profile'],
    ['professional', '/account/professional/enquiries'],
    ['professional', '/account/professional/engagements'],
    [
      'professional',
      '/account/professional/engagements/11111111-1111-4111-8111-111111111111',
    ],
    ['professional', '/account/close?from=professional'],
    [
      'admin',
      '/admin/professional-accounts/418aef9b-b8b2-416b-bfeb-68a2e57a9e14',
    ],
    ['admin', '/admin/marketplace-oversight'],
    ['admin', '/admin/marketplace-oversight/enquiries'],
    ['admin', '/admin/marketplace-oversight/engagements'],
    [
      'admin',
      '/admin/marketplace-oversight/enquiries/11111111-1111-4111-8111-111111111111',
    ],
    [
      'admin',
      '/admin/marketplace-oversight/engagements/11111111-1111-4111-8111-111111111111',
    ],
  ] as const
  for (const [area, requested] of cases) {
    const signIn = protectedSignInHref(area, requested)
    const parsed = new URL(signIn, 'http://localhost:3001')
    assert.equal(parsed.searchParams.get('returnTo'), requested)
    assert.equal(
      safeReturnDestination(area, parsed.searchParams.get('returnTo')),
      requested,
    )
  }
})

test('external, malformed, cross-role and sign-in loops fall back safely', () => {
  const invalid = [
    'https://other.example/account',
    '//other.example/account',
    '/\\other.example/account',
    '/account/sign-in',
    '/account/enquiries/new?professional=bad&returnTo=/admin',
    '/account/enquiries/new?professional=../../admin',
    '/account/%2e%2e/admin',
    '/account#fragment',
  ]
  for (const value of invalid)
    assert.equal(safeReturnDestination('client', value), '/account')
  assert.equal(
    safeReturnDestination('professional', '/account'),
    '/account/professional/status',
  )
  assert.equal(safeReturnDestination('admin', '/admin/sign-in'), '/admin')
  assert.equal(safeReturnDestination('admin', '/account'), '/admin')
  assert.equal(
    safeReturnDestination('professional', '/admin/enquiries'),
    '/account/professional/status',
  )
})

test('unknown resource paths cannot become return destinations', () => {
  assert.equal(
    safeReturnDestination('admin', '/admin/professionals/not-a-uuid/edit'),
    '/admin',
  )
  assert.equal(
    safeReturnDestination(
      'admin',
      '/admin/marketplace-oversight/enquiries/not-an-id',
    ),
    '/admin',
  )
  assert.equal(
    safeReturnDestination('client', '/account/enquiries/private-id'),
    '/account',
  )
  assert.equal(
    safeReturnDestination('client', '/account/engagements/not-an-id'),
    '/account',
  )
  assert.equal(
    safeReturnDestination(
      'professional',
      '/account/professional/engagements/not-an-id',
    ),
    '/account/professional/status',
  )
})
