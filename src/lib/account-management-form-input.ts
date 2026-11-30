export function parseClosureApprovalForm(formData: FormData) {
  const keys = [...formData.keys()].filter((key) => !key.startsWith('$ACTION_'))
  if (
    keys.length !== 3 ||
    !['caseReference', 'verificationAttested', 'reason'].every((key) =>
      keys.includes(key),
    )
  )
    throw new Error('Invalid request')
  const caseReference = formData.get('caseReference')
  const reason = formData.get('reason')
  if (typeof caseReference !== 'string' || typeof reason !== 'string')
    throw new Error('Invalid request')
  return {
    caseReference,
    reason,
    verificationAttested: formData.get('verificationAttested') === 'on',
  }
}

export function parseDisputeForm(formData: FormData) {
  const keys = [...formData.keys()].filter((key) => !key.startsWith('$ACTION_'))
  if (keys.length !== 2 || !keys.includes('action') || !keys.includes('reason'))
    throw new Error('Invalid request')
  const action = formData.get('action')
  const reason = formData.get('reason')
  if ((action !== 'open' && action !== 'release') || typeof reason !== 'string')
    throw new Error('Invalid request')
  return { action: action as 'open' | 'release', reason }
}
