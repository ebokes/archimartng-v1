'use server'

import { revalidatePath } from 'next/cache'
import { approveAdminMarketplaceAccountClosure } from '@/lib/marketplace-account-closure-server'
import { isLocalClosureManagementEnabled } from '@/lib/marketplace-account-management-gates'
import { parseClosureApprovalForm } from '@/lib/account-management-form-input'

export type ClosureApprovalState = { saved: boolean; error: string | null }

export async function approveClosureAction(
  accountId: string,
  requestId: string,
  _previous: ClosureApprovalState,
  formData: FormData,
): Promise<ClosureApprovalState> {
  try {
    if (!isLocalClosureManagementEnabled()) throw new Error()
    await approveAdminMarketplaceAccountClosure({
      accountId,
      requestId,
      ...parseClosureApprovalForm(formData),
    })
    revalidatePath(`/admin/marketplace-accounts/${accountId}`)
    return { saved: true, error: null }
  } catch {
    return {
      saved: false,
      error:
        'Closure could not be approved. Verify the request, case reference, and current account state.',
    }
  }
}
