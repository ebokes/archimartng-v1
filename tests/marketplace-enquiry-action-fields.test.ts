import assert from 'node:assert/strict'
import test from 'node:test'
import { hasUnexpectedEnquiryActionFields } from '../src/lib/marketplace-enquiry-action-fields'

const allowed = ['slug', 'message', 'phone', 'consentAccepted']

test('accepts React action metadata alongside the exact enquiry fields', () => {
  const form = new FormData()
  form.set('$ACTION_REF_1', 'framework-reference')
  form.set('$ACTION_1:0', 'framework-bound-value')
  form.set('slug', 'test-professional')
  form.set('message', 'A harmless development enquiry message.')
  form.set('phone', '')
  form.set('consentAccepted', 'yes')
  assert.equal(hasUnexpectedEnquiryActionFields(form, allowed), false)
})

test('rejects unexpected and duplicate business fields', () => {
  const unexpected = new FormData()
  unexpected.set('professionalAccountId', 'attacker-chosen')
  assert.equal(hasUnexpectedEnquiryActionFields(unexpected, allowed), true)

  const duplicate = new FormData()
  duplicate.append('slug', 'one')
  duplicate.append('slug', 'two')
  assert.equal(hasUnexpectedEnquiryActionFields(duplicate, allowed), true)
})
