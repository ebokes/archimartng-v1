import assert from 'node:assert/strict'
import test from 'node:test'
import {
  parseClosureApprovalForm,
  parseDisputeForm,
} from '../src/lib/account-management-form-input'
import {
  isLocalClosureManagementEnabled,
  isLocalDisputeManagementEnabled,
} from '../src/lib/marketplace-account-management-gates'
import { isProfessionalDisputeSchemaReady } from '../src/lib/professional-dispute-schema-gate'

test('closure and dispute controls require explicit local gates', () => {
  for (const enabled of [
    isLocalClosureManagementEnabled,
    isLocalDisputeManagementEnabled,
  ]) {
    assert.equal(enabled({ NODE_ENV: 'development' }), false)
    assert.equal(
      enabled({
        NODE_ENV: 'production',
        MARKETPLACE_ACCOUNT_CLOSURE_ENABLED: 'true',
        MARKETPLACE_PROFILE_DISPUTE_ENABLED: 'true',
      }),
      false,
    )
    assert.equal(
      enabled({
        NODE_ENV: 'development',
        VERCEL_ENV: 'preview',
        MARKETPLACE_ACCOUNT_CLOSURE_ENABLED: 'true',
        MARKETPLACE_PROFILE_DISPUTE_ENABLED: 'true',
      }),
      false,
    )
    assert.equal(
      enabled({
        NODE_ENV: 'development',
        MARKETPLACE_ACCOUNT_CLOSURE_ENABLED: 'true',
        MARKETPLACE_PROFILE_DISPUTE_ENABLED: 'true',
      }),
      true,
    )
  }
  assert.equal(
    isProfessionalDisputeSchemaReady({ NODE_ENV: 'development' }),
    true,
  )
  assert.equal(
    isProfessionalDisputeSchemaReady({ NODE_ENV: 'production' }),
    false,
  )
  assert.equal(
    isProfessionalDisputeSchemaReady({
      NODE_ENV: 'development',
      VERCEL_ENV: 'preview',
    }),
    false,
  )
})

test('closure form rejects unexpected fields and missing attestation', () => {
  const form = new FormData()
  form.set('caseReference', 'CASE_1')
  form.set('verificationAttested', 'on')
  form.set('reason', 'Verified request')
  assert.deepEqual(parseClosureApprovalForm(form), {
    caseReference: 'CASE_1',
    verificationAttested: true,
    reason: 'Verified request',
  })
  form.set('status', 'closed')
  assert.throws(() => parseClosureApprovalForm(form))
  form.delete('status')
  form.delete('verificationAttested')
  assert.throws(() => parseClosureApprovalForm(form))
})

test('dispute form rejects other actions and profile IDs', () => {
  const form = new FormData()
  form.set('action', 'open')
  form.set('reason', 'Evidence review pending')
  assert.deepEqual(parseDisputeForm(form), {
    action: 'open',
    reason: 'Evidence review pending',
  })
  form.set('action', 'release')
  assert.equal(parseDisputeForm(form).action, 'release')
  form.set('action', 'claim')
  assert.throws(() => parseDisputeForm(form))
  form.set('action', 'open')
  form.set('profileId', 'another-profile')
  assert.throws(() => parseDisputeForm(form))
})
