import { sql } from 'drizzle-orm'
import {
  boolean,
  check,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from 'drizzle-orm/pg-core'
import { user as authUser } from './auth-schema'

export const publicationStatus = pgEnum('publication_status', [
  'draft',
  'published',
  'archived',
])
export const verificationStatus = pgEnum('verification_status', [
  'unverified',
  'verified',
  'rejected',
])
export const applicationStatus = pgEnum('application_status', [
  'submitted',
  'under_review',
  'approved',
  'rejected',
])
export const enquiryStatus = pgEnum('enquiry_status', [
  'new',
  'in_progress',
  'closed',
  'spam',
])
export const marketplaceEnquiryStatus = pgEnum('marketplace_enquiry_status', [
  'new',
  'pending_professional_response',
  'accepted',
  'declined',
  'cancelled',
])
export const marketplaceEngagementStatus = pgEnum(
  'marketplace_engagement_status',
  [
    'accepted',
    'in_progress',
    'completion_proposed',
    'completed',
    'disputed',
    'administratively_closed',
  ],
)
export const marketplaceRole = pgEnum('marketplace_role', [
  'client',
  'professional',
])
export const marketplaceAccountStatus = pgEnum('marketplace_account_status', [
  'active',
  'suspended',
  'closed',
])
export const professionalApprovalStatus = pgEnum(
  'professional_approval_status',
  ['pending', 'approved', 'rejected'],
)
export const professionalAccountEventType = pgEnum(
  'professional_account_event_type',
  [
    'onboarding_started',
    'approval_granted',
    'approval_rejected',
    'review_reopened',
    'account_suspended',
    'account_restored',
    'account_closed',
    'profile_claim_approved',
  ],
)

const timestamps = () => ({
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
})

export const admins = pgTable(
  'admins',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    authSubject: text('auth_subject').notNull().unique(),
    email: text('email').notNull(),
    name: text('name').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex('admins_email_lower_unique').on(sql`lower(${table.email})`),
  ],
)

export const plans = pgTable(
  'plans',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    title: text('title').notNull(),
    summary: text('summary'),
    description: text('description').notNull(),
    propertyType: text('property_type').notNull(),
    bedrooms: integer('bedrooms'),
    bathrooms: integer('bathrooms'),
    floors: integer('floors'),
    plotAreaSqm: numeric('plot_area_sqm', { precision: 12, scale: 2 }),
    floorAreaSqm: numeric('floor_area_sqm', { precision: 12, scale: 2 }),
    publicationStatus: publicationStatus('publication_status')
      .default('draft')
      .notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdByAdminId: uuid('created_by_admin_id').references(() => admins.id, {
      onDelete: 'set null',
    }),
    ...timestamps(),
  },
  (table) => [
    index('plans_publication_created_idx').on(
      table.publicationStatus,
      table.createdAt,
    ),
    index('plans_created_by_admin_idx').on(table.createdByAdminId),
    check('plans_bedrooms_nonnegative', sql`${table.bedrooms} >= 0`),
    check('plans_bathrooms_nonnegative', sql`${table.bathrooms} >= 0`),
    check('plans_floors_positive', sql`${table.floors} > 0`),
    check('plans_plot_area_positive', sql`${table.plotAreaSqm} > 0`),
    check('plans_floor_area_positive', sql`${table.floorAreaSqm} > 0`),
    check(
      'plans_published_at_required',
      sql`${table.publicationStatus} <> 'published' OR ${table.publishedAt} IS NOT NULL`,
    ),
  ],
)

export const planImages = pgTable(
  'plan_images',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    planId: uuid('plan_id')
      .notNull()
      .references(() => plans.id, { onDelete: 'cascade' }),
    imageUrl: text('image_url').notNull(),
    altText: text('alt_text').notNull(),
    sortOrder: integer('sort_order').default(0).notNull(),
    isCover: boolean('is_cover').default(false).notNull(),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex('plan_images_plan_sort_unique').on(
      table.planId,
      table.sortOrder,
    ),
    uniqueIndex('plan_images_one_cover_per_plan')
      .on(table.planId)
      .where(sql`${table.isCover} = true`),
    check('plan_images_sort_nonnegative', sql`${table.sortOrder} >= 0`),
  ],
)

export const professionals = pgTable(
  'professionals',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    slug: text('slug').notNull().unique(),
    displayName: text('display_name').notNull(),
    headline: text('headline'),
    bio: text('bio').notNull(),
    specialty: text('specialty').notNull(),
    city: text('city'),
    state: text('state'),
    country: text('country'),
    contactEmail: text('contact_email'),
    contactPhone: text('contact_phone'),
    websiteUrl: text('website_url'),
    verificationStatus: verificationStatus('verification_status')
      .default('unverified')
      .notNull(),
    verifiedAt: timestamp('verified_at', { withTimezone: true }),
    verifiedByAdminId: uuid('verified_by_admin_id').references(
      () => admins.id,
      { onDelete: 'set null' },
    ),
    publicationStatus: publicationStatus('publication_status')
      .default('draft')
      .notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true }),
    createdByAdminId: uuid('created_by_admin_id').references(() => admins.id, {
      onDelete: 'set null',
    }),
    ...timestamps(),
  },
  (table) => [
    index('professionals_publication_created_idx').on(
      table.publicationStatus,
      table.createdAt,
    ),
    index('professionals_verification_idx').on(table.verificationStatus),
    index('professionals_verified_by_admin_idx').on(table.verifiedByAdminId),
    index('professionals_created_by_admin_idx').on(table.createdByAdminId),
    check(
      'professionals_published_at_required',
      sql`${table.publicationStatus} <> 'published' OR ${table.publishedAt} IS NOT NULL`,
    ),
    check(
      'professionals_verified_at_required',
      sql`${table.verificationStatus} <> 'verified' OR ${table.verifiedAt} IS NOT NULL`,
    ),
  ],
)

export const professionalApplications = pgTable(
  'professional_applications',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    applicantName: text('applicant_name').notNull(),
    email: text('email').notNull(),
    phone: text('phone'),
    businessName: text('business_name'),
    specialty: text('specialty').notNull(),
    city: text('city'),
    state: text('state'),
    portfolioUrl: text('portfolio_url'),
    message: text('message').notNull(),
    proposedBio: text('proposed_bio'),
    status: applicationStatus('status').default('submitted').notNull(),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewedByAdminId: uuid('reviewed_by_admin_id').references(
      () => admins.id,
      { onDelete: 'set null' },
    ),
    reviewNotes: text('review_notes'),
    professionalId: uuid('professional_id').references(() => professionals.id, {
      onDelete: 'set null',
    }),
    ...timestamps(),
  },
  (table) => [
    index('professional_applications_status_created_idx').on(
      table.status,
      table.createdAt,
    ),
    index('professional_applications_reviewed_by_idx').on(
      table.reviewedByAdminId,
    ),
    uniqueIndex('professional_applications_professional_unique').on(
      table.professionalId,
    ),
  ],
)

export const enquiries = pgTable(
  'enquiries',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    planId: uuid('plan_id').references(() => plans.id, {
      onDelete: 'restrict',
    }),
    professionalId: uuid('professional_id').references(() => professionals.id, {
      onDelete: 'restrict',
    }),
    name: text('name').notNull(),
    email: text('email').notNull(),
    phone: text('phone'),
    message: text('message').notNull(),
    consentAccepted: boolean('consent_accepted').notNull(),
    consentVersion: text('consent_version').notNull(),
    consentedAt: timestamp('consented_at', { withTimezone: true }).notNull(),
    status: enquiryStatus('status').default('new').notNull(),
    assignedToAdminId: uuid('assigned_to_admin_id').references(
      () => admins.id,
      { onDelete: 'set null' },
    ),
    ...timestamps(),
  },
  (table) => [
    index('enquiries_status_created_idx').on(table.status, table.createdAt),
    index('enquiries_plan_idx').on(table.planId),
    index('enquiries_professional_idx').on(table.professionalId),
    index('enquiries_assigned_admin_idx').on(table.assignedToAdminId),
    check(
      'enquiries_exactly_one_target',
      sql`(${table.planId} IS NOT NULL) <> (${table.professionalId} IS NOT NULL)`,
    ),
    check('enquiries_consent_required', sql`${table.consentAccepted} = true`),
  ],
)

export const enquiryNotes = pgTable(
  'enquiry_notes',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    enquiryId: uuid('enquiry_id')
      .notNull()
      .references(() => enquiries.id, { onDelete: 'cascade' }),
    adminId: uuid('admin_id')
      .notNull()
      .references(() => admins.id, { onDelete: 'restrict' }),
    body: text('body').notNull(),
    ...timestamps(),
  },
  (table) => [
    index('enquiry_notes_enquiry_created_idx').on(
      table.enquiryId,
      table.createdAt,
    ),
    index('enquiry_notes_admin_idx').on(table.adminId),
  ],
)

export const marketplaceAccounts = pgTable(
  'marketplace_accounts',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    authSubject: text('auth_subject')
      .notNull()
      .unique()
      .references(() => authUser.id, { onDelete: 'restrict' }),
    role: marketplaceRole('role').notNull(),
    status: marketplaceAccountStatus('status').default('active').notNull(),
    suspendedAt: timestamp('suspended_at', { withTimezone: true }),
    closedAt: timestamp('closed_at', { withTimezone: true }),
    ...timestamps(),
  },
  (table) => [
    index('marketplace_accounts_role_status_idx').on(table.role, table.status),
    check(
      'marketplace_accounts_suspended_at_required',
      sql`${table.status} <> 'suspended' OR ${table.suspendedAt} IS NOT NULL`,
    ),
    check(
      'marketplace_accounts_closed_at_required',
      sql`${table.status} <> 'closed' OR ${table.closedAt} IS NOT NULL`,
    ),
  ],
)

export const professionalAccounts = pgTable(
  'professional_accounts',
  {
    accountId: uuid('account_id')
      .primaryKey()
      .references(() => marketplaceAccounts.id, { onDelete: 'restrict' }),
    approvalStatus: professionalApprovalStatus('approval_status')
      .default('pending')
      .notNull(),
    profileId: uuid('profile_id').references(() => professionals.id, {
      onDelete: 'restrict',
    }),
    applicationId: uuid('application_id').references(
      () => professionalApplications.id,
      { onDelete: 'set null' },
    ),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
    reviewedByAdminId: uuid('reviewed_by_admin_id').references(
      () => admins.id,
      { onDelete: 'restrict' },
    ),
    profileClaimedAt: timestamp('profile_claimed_at', { withTimezone: true }),
    profileClaimApprovedByAdminId: uuid(
      'profile_claim_approved_by_admin_id',
    ).references(() => admins.id, { onDelete: 'restrict' }),
    ownershipDisputeOpenedAt: timestamp('ownership_dispute_opened_at', {
      withTimezone: true,
    }),
    ownershipDisputeOpenedByAdminId: uuid(
      'ownership_dispute_opened_by_admin_id',
    ).references(() => admins.id, { onDelete: 'restrict' }),
    ...timestamps(),
  },
  (table) => [
    uniqueIndex('professional_accounts_profile_unique').on(table.profileId),
    uniqueIndex('professional_accounts_application_unique').on(
      table.applicationId,
    ),
    index('professional_accounts_approval_created_idx').on(
      table.approvalStatus,
      table.createdAt,
    ),
    index('professional_accounts_reviewed_by_idx').on(table.reviewedByAdminId),
    index('professional_accounts_claim_admin_idx').on(
      table.profileClaimApprovedByAdminId,
    ),
    check(
      'professional_accounts_review_attribution_required',
      sql`${table.approvalStatus} = 'pending' OR (${table.reviewedAt} IS NOT NULL AND ${table.reviewedByAdminId} IS NOT NULL)`,
    ),
    check(
      'professional_accounts_claim_requires_approval',
      sql`${table.profileId} IS NULL OR ${table.approvalStatus} = 'approved'`,
    ),
    check(
      'professional_accounts_claim_attribution_required',
      sql`(${table.profileId} IS NULL AND ${table.profileClaimedAt} IS NULL AND ${table.profileClaimApprovedByAdminId} IS NULL) OR (${table.profileId} IS NOT NULL AND ${table.profileClaimedAt} IS NOT NULL AND ${table.profileClaimApprovedByAdminId} IS NOT NULL)`,
    ),
    check(
      'professional_accounts_dispute_attribution_required',
      sql`(${table.ownershipDisputeOpenedAt} IS NULL AND ${table.ownershipDisputeOpenedByAdminId} IS NULL) OR (${table.ownershipDisputeOpenedAt} IS NOT NULL AND ${table.ownershipDisputeOpenedByAdminId} IS NOT NULL AND ${table.profileId} IS NOT NULL)`,
    ),
  ],
)

export const professionalAccountEvents = pgTable(
  'professional_account_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => professionalAccounts.accountId, {
        onDelete: 'restrict',
      }),
    actorAdminId: uuid('actor_admin_id').references(() => admins.id, {
      onDelete: 'restrict',
    }),
    eventType: professionalAccountEventType('event_type').notNull(),
    reason: text('reason'),
    profileId: uuid('profile_id').references(() => professionals.id, {
      onDelete: 'restrict',
    }),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('professional_account_events_account_created_idx').on(
      table.accountId,
      table.createdAt,
    ),
    index('professional_account_events_admin_created_idx').on(
      table.actorAdminId,
      table.createdAt,
    ),
    index('professional_account_events_profile_idx').on(table.profileId),
    check(
      'professional_account_events_admin_reason_required',
      sql`${table.eventType} = 'onboarding_started' OR (${table.actorAdminId} IS NOT NULL AND ${table.reason} IS NOT NULL AND length(btrim(${table.reason})) > 0)`,
    ),
    check(
      'professional_account_events_claim_profile_required',
      sql`(${table.eventType} = 'profile_claim_approved' AND ${table.profileId} IS NOT NULL) OR (${table.eventType} <> 'profile_claim_approved' AND ${table.profileId} IS NULL)`,
    ),
  ],
)

// Status history is account-wide: clients must not depend on the
// professional-only event table for suspension and restoration evidence.
export const marketplaceAccountEvents = pgTable(
  'marketplace_account_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => marketplaceAccounts.id, { onDelete: 'restrict' }),
    actorAdminId: uuid('actor_admin_id')
      .notNull()
      .references(() => admins.id, { onDelete: 'restrict' }),
    action: text('action').notNull(),
    reason: text('reason').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('marketplace_account_events_account_created_idx').on(
      table.accountId,
      table.createdAt,
    ),
    index('marketplace_account_events_admin_created_idx').on(
      table.actorAdminId,
      table.createdAt,
    ),
    check(
      'marketplace_account_events_action_valid',
      sql`${table.action} IN ('account_suspended', 'account_restored', 'account_closed')`,
    ),
    check(
      'marketplace_account_events_reason_nonblank',
      sql`length(btrim(${table.reason})) > 0`,
    ),
  ],
)

export const marketplaceAccountClosureRequests = pgTable(
  'marketplace_account_closure_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => marketplaceAccounts.id, { onDelete: 'restrict' }),
    status: text('status').default('pending').notNull(),
    requestedAt: timestamp('requested_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
    decidedByAdminId: uuid('decided_by_admin_id').references(() => admins.id, {
      onDelete: 'restrict',
    }),
    decisionReason: text('decision_reason'),
  },
  (table) => [
    uniqueIndex('marketplace_closure_request_pending_unique')
      .on(table.accountId)
      .where(sql`${table.status} = 'pending'`),
    index('marketplace_closure_request_account_created_idx').on(
      table.accountId,
      table.requestedAt,
    ),
    index('marketplace_closure_request_admin_idx').on(table.decidedByAdminId),
    check(
      'marketplace_closure_request_status_valid',
      sql`${table.status} IN ('pending', 'approved', 'declined')`,
    ),
    check(
      'marketplace_closure_request_decision_attribution',
      sql`(${table.status} = 'pending' AND ${table.decidedAt} IS NULL AND ${table.decidedByAdminId} IS NULL AND ${table.decisionReason} IS NULL) OR (${table.status} <> 'pending' AND ${table.decidedAt} IS NOT NULL AND ${table.decidedByAdminId} IS NOT NULL AND ${table.decisionReason} IS NOT NULL AND length(btrim(${table.decisionReason})) > 0)`,
    ),
  ],
)

export const professionalProfileDisputeEvents = pgTable(
  'professional_profile_dispute_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    accountId: uuid('account_id')
      .notNull()
      .references(() => professionalAccounts.accountId, {
        onDelete: 'restrict',
      }),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => professionals.id, { onDelete: 'restrict' }),
    actorAdminId: uuid('actor_admin_id')
      .notNull()
      .references(() => admins.id, { onDelete: 'restrict' }),
    action: text('action').notNull(),
    reason: text('reason').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('professional_dispute_event_account_created_idx').on(
      table.accountId,
      table.createdAt,
    ),
    index('professional_dispute_event_profile_idx').on(table.profileId),
    index('professional_dispute_event_admin_idx').on(table.actorAdminId),
    check(
      'professional_dispute_event_action_valid',
      sql`${table.action} IN ('hold_opened', 'hold_released')`,
    ),
    check(
      'professional_dispute_event_reason_nonblank',
      sql`length(btrim(${table.reason})) > 0`,
    ),
  ],
)

// V1 enquiries stay intact. Only a new authenticated submission receives this
// one-to-one account link; matching legacy contact details never create one.
export const marketplaceEnquiries = pgTable(
  'marketplace_enquiries',
  {
    enquiryId: uuid('enquiry_id')
      .primaryKey()
      .references(() => enquiries.id, { onDelete: 'restrict' }),
    clientAccountId: uuid('client_account_id')
      .notNull()
      .references(() => marketplaceAccounts.id, { onDelete: 'restrict' }),
    assignedProfessionalAccountId: uuid(
      'assigned_professional_account_id',
    ).references(() => professionalAccounts.accountId, {
      onDelete: 'restrict',
    }),
    status: marketplaceEnquiryStatus('status').default('new').notNull(),
    ...timestamps(),
  },
  (table) => [
    index('marketplace_enquiries_client_created_idx').on(
      table.clientAccountId,
      table.createdAt,
    ),
    index('marketplace_enquiries_assignee_status_created_idx').on(
      table.assignedProfessionalAccountId,
      table.status,
      table.createdAt,
    ),
    index('marketplace_enquiries_status_created_idx').on(
      table.status,
      table.createdAt,
    ),
    check(
      'marketplace_enquiries_response_requires_assignee',
      sql`${table.status} NOT IN ('pending_professional_response', 'accepted', 'declined') OR ${table.assignedProfessionalAccountId} IS NOT NULL`,
    ),
  ],
)

export const marketplaceEnquiryEvents = pgTable(
  'marketplace_enquiry_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    enquiryId: uuid('enquiry_id')
      .notNull()
      .references(() => marketplaceEnquiries.enquiryId, {
        onDelete: 'restrict',
      }),
    action: text('action').notNull(),
    actorKind: text('actor_kind').notNull(),
    actorAccountId: uuid('actor_account_id').references(
      () => marketplaceAccounts.id,
      { onDelete: 'restrict' },
    ),
    actorAdminId: uuid('actor_admin_id').references(() => admins.id, {
      onDelete: 'restrict',
    }),
    previousStatus: marketplaceEnquiryStatus('previous_status'),
    nextStatus: marketplaceEnquiryStatus('next_status').notNull(),
    previousProfessionalAccountId: uuid(
      'previous_professional_account_id',
    ).references(() => professionalAccounts.accountId, {
      onDelete: 'restrict',
    }),
    assignedProfessionalAccountId: uuid(
      'assigned_professional_account_id',
    ).references(() => professionalAccounts.accountId, {
      onDelete: 'restrict',
    }),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('marketplace_enquiry_events_enquiry_created_idx').on(
      table.enquiryId,
      table.createdAt,
    ),
    index('marketplace_enquiry_events_admin_created_idx').on(
      table.actorAdminId,
      table.createdAt,
    ),
    check(
      'marketplace_enquiry_events_action_valid',
      sql`${table.action} IN ('submitted', 'assigned', 'accepted', 'declined', 'cancelled', 'reassigned')`,
    ),
    check(
      'marketplace_enquiry_events_actor_valid',
      sql`(${table.actorKind} IN ('client', 'professional') AND ${table.actorAccountId} IS NOT NULL AND ${table.actorAdminId} IS NULL) OR (${table.actorKind} = 'administrator' AND ${table.actorAccountId} IS NULL AND ${table.actorAdminId} IS NOT NULL) OR (${table.actorKind} = 'system' AND ${table.actorAccountId} IS NULL AND ${table.actorAdminId} IS NULL)`,
    ),
    check(
      'marketplace_enquiry_events_admin_reason_required',
      sql`${table.actorKind} <> 'administrator' OR (${table.reason} IS NOT NULL AND length(btrim(${table.reason})) > 0)`,
    ),
  ],
)

export const marketplaceEngagements = pgTable(
  'marketplace_engagements',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    enquiryId: uuid('enquiry_id')
      .notNull()
      .unique()
      .references(() => marketplaceEnquiries.enquiryId, {
        onDelete: 'restrict',
      }),
    clientAccountId: uuid('client_account_id')
      .notNull()
      .references(() => marketplaceAccounts.id, { onDelete: 'restrict' }),
    professionalAccountId: uuid('professional_account_id')
      .notNull()
      .references(() => professionalAccounts.accountId, {
        onDelete: 'restrict',
      }),
    status: marketplaceEngagementStatus('status').default('accepted').notNull(),
    ...timestamps(),
  },
  (table) => [
    index('marketplace_engagements_client_created_idx').on(
      table.clientAccountId,
      table.createdAt,
    ),
    index('marketplace_engagements_professional_status_idx').on(
      table.professionalAccountId,
      table.status,
    ),
    index('marketplace_engagements_status_created_idx').on(
      table.status,
      table.createdAt,
    ),
    check(
      'marketplace_engagements_distinct_participants',
      sql`${table.clientAccountId} <> ${table.professionalAccountId}`,
    ),
  ],
)

// A conversation is created in the same transaction as professional acceptance.
// Its participants are the engagement's persisted client and professional;
// no request-supplied participant IDs or messages are stored here.
export const marketplaceConversations = pgTable('marketplace_conversations', {
  id: uuid('id').defaultRandom().primaryKey(),
  engagementId: uuid('engagement_id')
    .notNull()
    .unique()
    .references(() => marketplaceEngagements.id, { onDelete: 'restrict' }),
  createdAt: timestamp('created_at', { withTimezone: true })
    .defaultNow()
    .notNull(),
})

export const marketplaceEngagementEvents = pgTable(
  'marketplace_engagement_events',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    engagementId: uuid('engagement_id')
      .notNull()
      .references(() => marketplaceEngagements.id, { onDelete: 'restrict' }),
    action: text('action').notNull(),
    actorKind: text('actor_kind').notNull(),
    actorAccountId: uuid('actor_account_id').references(
      () => marketplaceAccounts.id,
      { onDelete: 'restrict' },
    ),
    actorAdminId: uuid('actor_admin_id').references(() => admins.id, {
      onDelete: 'restrict',
    }),
    previousStatus: marketplaceEngagementStatus('previous_status'),
    nextStatus: marketplaceEngagementStatus('next_status').notNull(),
    detail: text('detail'),
    reason: text('reason'),
    createdAt: timestamp('created_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (table) => [
    index('marketplace_engagement_events_engagement_created_idx').on(
      table.engagementId,
      table.createdAt,
    ),
    index('marketplace_engagement_events_admin_created_idx').on(
      table.actorAdminId,
      table.createdAt,
    ),
    check(
      'marketplace_engagement_events_action_valid',
      sql`${table.action} IN ('created', 'progress_updated', 'completion_proposed', 'completed', 'disputed', 'dispute_resolved', 'cancellation_requested', 'cancellation_approved', 'cancellation_declined', 'administratively_closed')`,
    ),
    check(
      'marketplace_engagement_events_actor_valid',
      sql`(${table.actorKind} IN ('client', 'professional') AND ${table.actorAccountId} IS NOT NULL AND ${table.actorAdminId} IS NULL) OR (${table.actorKind} = 'administrator' AND ${table.actorAccountId} IS NULL AND ${table.actorAdminId} IS NOT NULL) OR (${table.actorKind} = 'system' AND ${table.actorAccountId} IS NULL AND ${table.actorAdminId} IS NULL)`,
    ),
    check(
      'marketplace_engagement_events_admin_reason_required',
      sql`${table.actorKind} <> 'administrator' OR (${table.reason} IS NOT NULL AND length(btrim(${table.reason})) > 0)`,
    ),
    check(
      'marketplace_engagement_events_request_reason_required',
      sql`${table.action} NOT IN ('disputed', 'cancellation_requested') OR (${table.reason} IS NOT NULL AND length(btrim(${table.reason})) > 0)`,
    ),
  ],
)

export const marketplaceEngagementCancellationRequests = pgTable(
  'marketplace_engagement_cancellation_requests',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    engagementId: uuid('engagement_id')
      .notNull()
      .references(() => marketplaceEngagements.id, { onDelete: 'restrict' }),
    requesterAccountId: uuid('requester_account_id')
      .notNull()
      .references(() => marketplaceAccounts.id, { onDelete: 'restrict' }),
    requesterKind: text('requester_kind').notNull(),
    reason: text('reason').notNull(),
    status: text('status').default('pending').notNull(),
    requestedAt: timestamp('requested_at', { withTimezone: true })
      .defaultNow()
      .notNull(),
    decidedByAdminId: uuid('decided_by_admin_id').references(() => admins.id, {
      onDelete: 'restrict',
    }),
    decisionReason: text('decision_reason'),
    decidedAt: timestamp('decided_at', { withTimezone: true }),
  },
  (table) => [
    index('engagement_cancellation_requests_engagement_created_idx').on(
      table.engagementId,
      table.requestedAt,
    ),
    index('engagement_cancellation_requests_status_created_idx').on(
      table.status,
      table.requestedAt,
    ),
    uniqueIndex('engagement_cancellation_requests_one_pending_idx')
      .on(table.engagementId)
      .where(sql`${table.status} = 'pending'`),
    check(
      'engagement_cancellation_requests_kind_valid',
      sql`${table.requesterKind} IN ('client', 'professional')`,
    ),
    check(
      'engagement_cancellation_requests_status_valid',
      sql`${table.status} IN ('pending', 'approved', 'declined')`,
    ),
    check(
      'engagement_cancellation_requests_reason_nonblank',
      sql`length(btrim(${table.reason})) > 0`,
    ),
    check(
      'engagement_cancellation_requests_decision_valid',
      sql`(${table.status} = 'pending' AND ${table.decidedByAdminId} IS NULL AND ${table.decisionReason} IS NULL AND ${table.decidedAt} IS NULL) OR (${table.status} <> 'pending' AND ${table.decidedByAdminId} IS NOT NULL AND ${table.decisionReason} IS NOT NULL AND length(btrim(${table.decisionReason})) > 0 AND ${table.decidedAt} IS NOT NULL)`,
    ),
  ],
)

export const accountRateLimits = pgTable(
  'account_rate_limits',
  {
    keyHash: text('key_hash').primaryKey(),
    attempts: integer('attempts').notNull(),
    windowStartedAt: timestamp('window_started_at', {
      withTimezone: true,
    }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    index('account_rate_limits_expires_at_idx').on(table.expiresAt),
    check('account_rate_limits_attempts_positive', sql`${table.attempts} > 0`),
  ],
)
