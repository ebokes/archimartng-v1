import 'server-only'

import { sql } from 'drizzle-orm'
import { enquiries, marketplaceEnquiries } from '@/db/schema'
import { isLocalMarketplaceOversightEnabled } from './admin-marketplace-oversight-boundary'

export function v2EnquiryLink(
  env: Record<string, string | undefined> = process.env,
) {
  // Production and Preview may not have the V2 tables yet.
  return isLocalMarketplaceOversightEnabled(env)
    ? sql<
        string | null
      >`(SELECT ${marketplaceEnquiries.enquiryId} FROM ${marketplaceEnquiries} WHERE ${marketplaceEnquiries.enquiryId} = ${enquiries.id})`
    : sql<string | null>`NULL`
}
