'use server'

import { revalidatePath } from 'next/cache'
import { changeAdminProfessionalProfileDispute } from '@/lib/admin-professional-profile-disputes'
import { isLocalDisputeManagementEnabled } from '@/lib/marketplace-account-management-gates'
import { parseDisputeForm } from '@/lib/account-management-form-input'

export type DisputeFormState = { saved: boolean; error: string | null }

export async function saveDisputeAction(
  accountId: string,
  _previous: DisputeFormState,
  formData: FormData,
): Promise<DisputeFormState> {
  try {
    if (!isLocalDisputeManagementEnabled()) throw new Error()
    await changeAdminProfessionalProfileDispute({
      accountId,
      ...parseDisputeForm(formData),
    })
    revalidatePath(`/admin/professional-accounts/${accountId}`)
    revalidatePath('/account/professional/profile')
    return { saved: true, error: null }
  } catch {
    return {
      saved: false,
      error:
        'Dispute change unavailable. Review the current ownership and reason, then refresh.',
    }
  }
}
