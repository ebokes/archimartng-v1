'use server'

import { revalidatePath } from 'next/cache'
import { requestOwnMarketplaceAccountClosure } from '@/lib/marketplace-account-closure-server'
import { isLocalClosureManagementEnabled } from '@/lib/marketplace-account-management-gates'

export type ClosureRequestState = { saved: boolean; error: string | null }

export async function requestAccountClosureAction(
  _previous: ClosureRequestState,
  formData: FormData,
): Promise<ClosureRequestState> {
  try {
    if (
      !isLocalClosureManagementEnabled() ||
      [...formData.keys()].some((key) => !key.startsWith('$ACTION_'))
    )
      throw new Error()
    await requestOwnMarketplaceAccountClosure()
    revalidatePath('/account/close')
    return { saved: true, error: null }
  } catch {
    return {
      saved: false,
      error: 'Request unavailable. Please contact Archimart for assistance.',
    }
  }
}
