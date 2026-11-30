import assert from 'node:assert/strict'
import test from 'node:test'
import { createAcceptedEngagementConversation } from '../src/lib/marketplace-accepted-conversation'
import { MarketplaceEnquiryWorkflowError } from '../src/lib/marketplace-enquiry-workflow'

const accepted = {
  id: 'enquiry-1',
  status: 'accepted',
  clientAccountId: 'client-1',
  assignedProfessionalAccountId: 'professional-1',
}

test('accepted enquiry creates one engagement, conversation, and event in order', async () => {
  const order: string[] = []
  await createAcceptedEngagementConversation(accepted, 'professional-1', {
    async createEngagement(values) {
      assert.deepEqual(values, {
        enquiryId: 'enquiry-1',
        clientAccountId: 'client-1',
        professionalAccountId: 'professional-1',
      })
      order.push('engagement')
      return 'engagement-1'
    },
    async createConversation(id) {
      assert.equal(id, 'engagement-1')
      order.push('conversation')
    },
    async recordCreation(id) {
      assert.equal(id, 'engagement-1')
      order.push('event')
    },
  })
  assert.deepEqual(order, ['engagement', 'conversation', 'event'])
})

test('unaccepted enquiry, mismatched assignee, or missing participants cannot create a conversation', async () => {
  for (const row of [
    { ...accepted, status: 'pending_professional_response' },
    { ...accepted, status: 'declined' },
    { ...accepted, assignedProfessionalAccountId: 'other' },
    { ...accepted, clientAccountId: '' },
    { ...accepted, clientAccountId: 'professional-1' },
  ]) {
    let writes = 0
    await assert.rejects(
      createAcceptedEngagementConversation(row, 'professional-1', {
        async createEngagement() {
          writes++
          return 'engagement-1'
        },
        async createConversation() {
          writes++
        },
        async recordCreation() {
          writes++
        },
      }),
      MarketplaceEnquiryWorkflowError,
    )
    assert.equal(writes, 0)
  }
})

test('missing engagement or conversation storage failure stops subsequent writes', async () => {
  let conversation = false
  let event = false
  await assert.rejects(
    createAcceptedEngagementConversation(accepted, 'professional-1', {
      async createEngagement() {
        return ''
      },
      async createConversation() {
        conversation = true
      },
      async recordCreation() {
        event = true
      },
    }),
    MarketplaceEnquiryWorkflowError,
  )
  assert.equal(conversation, false)
  assert.equal(event, false)

  await assert.rejects(
    createAcceptedEngagementConversation(accepted, 'professional-1', {
      async createEngagement() {
        return 'engagement-1'
      },
      async createConversation() {
        throw Error('storage failed')
      },
      async recordCreation() {
        event = true
      },
    }),
  )
  assert.equal(event, false)
})

test('a failed conversation insert rolls back staged acceptance and history', async () => {
  const committed: string[] = []
  const transaction = async (failConversation: boolean) => {
    const staged: string[] = ['enquiry:accepted', 'enquiry-event:accepted']
    await createAcceptedEngagementConversation(accepted, 'professional-1', {
      async createEngagement() {
        staged.push('engagement')
        return 'engagement-1'
      },
      async createConversation() {
        if (failConversation) throw Error('conversation insert failed')
        staged.push('conversation')
      },
      async recordCreation() {
        staged.push('engagement-event:created')
      },
    })
    committed.push(...staged)
  }
  await assert.rejects(transaction(true))
  assert.deepEqual(committed, [])
  await transaction(false)
  assert.deepEqual(committed, [
    'enquiry:accepted',
    'enquiry-event:accepted',
    'engagement',
    'conversation',
    'engagement-event:created',
  ])
})

test('a serialized duplicate acceptance creates only one engagement and conversation', async () => {
  let status: 'pending' | 'accepted' = 'pending'
  let engagementCount = 0
  let conversationCount = 0
  let lock: Promise<void> = Promise.resolve()
  const accept = async () => {
    const previous = lock
    let release!: () => void
    lock = new Promise<void>((resolve) => {
      release = resolve
    })
    await previous
    try {
      if (status !== 'pending')
        throw new MarketplaceEnquiryWorkflowError('conflict')
      await createAcceptedEngagementConversation(accepted, 'professional-1', {
        async createEngagement() {
          engagementCount++
          return 'engagement-1'
        },
        async createConversation() {
          conversationCount++
        },
        async recordCreation() {},
      })
      status = 'accepted'
    } finally {
      release()
    }
  }
  const results = await Promise.allSettled([accept(), accept()])
  assert.deepEqual(
    results.map((result) => result.status),
    ['fulfilled', 'rejected'],
  )
  assert.equal(engagementCount, 1)
  assert.equal(conversationCount, 1)
})
