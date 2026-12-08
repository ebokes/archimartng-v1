import assert from 'node:assert/strict'
import test from 'node:test'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { ProfessionalEnquiryChoices } from '../src/app/professionals/[slug]/enquiry-choices'
import {
  authenticatedProfessionalEnquiryPath,
  clientSignInDestination,
  professionalEnquirySignInPath,
  selectedProfessionalSlug,
} from '../src/lib/professional-enquiry-navigation'

const slug = 'e2e-draft-professional-1794486396687'

test('local listing presents authenticated enquiry first and anonymous V1 path second', () => {
  const markup = renderToStaticMarkup(
    <ProfessionalEnquiryChoices slug={slug} enabled />,
  )
  assert.match(markup, /Send Enquiry Through Archimart/)
  assert.match(markup, /Enquire Without an Account/)
  assert.match(markup, /assigned professional/)
  assert.match(markup, /administrator-managed/)
  assert.ok(
    markup.indexOf('Send Enquiry Through Archimart') <
      markup.indexOf('Enquire Without an Account'),
  )
  assert.ok(
    markup.includes(`href="${authenticatedProfessionalEnquiryPath(slug)}"`),
  )
  assert.ok(markup.includes('href="#anonymous-enquiry"'))
  assert.ok(markup.includes(`href="${professionalEnquirySignInPath(slug)}"`))
  assert.match(markup, /Sign in and continue/)
})

test('disabled V2 gate hides both choice prompts and retains the separate V1 form', () => {
  assert.equal(
    renderToStaticMarkup(
      <ProfessionalEnquiryChoices slug={slug} enabled={false} />,
    ),
    '',
  )
})

test('selected listing survives a safe client sign-in redirect', () => {
  assert.equal(selectedProfessionalSlug(slug), slug)
  assert.equal(
    professionalEnquirySignInPath(slug),
    `/account/sign-in?professional=${slug}`,
  )
  assert.equal(
    clientSignInDestination(slug, true),
    `/account/enquiries/new?professional=${slug}`,
  )
  assert.equal(clientSignInDestination(slug, false), '/account')
})

test('untrusted redirect and malformed listing selections fall back or fail closed', () => {
  for (const value of [
    '/admin',
    '//evil.example',
    'other?callbackUrl=https://evil.example',
    'UPPERCASE',
    'x'.repeat(161),
    ['valid-slug'],
    undefined,
  ]) {
    assert.equal(selectedProfessionalSlug(value), null)
    assert.equal(clientSignInDestination(value, true), '/account')
  }
})
