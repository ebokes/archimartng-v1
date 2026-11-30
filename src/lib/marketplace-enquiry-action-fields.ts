import 'server-only'

// React adds $ACTION_* fields when it submits a Server Action form.
// They are framework metadata, never business input.
export function hasUnexpectedEnquiryActionFields(
  formData: FormData,
  allowed: readonly string[],
) {
  return (
    [...formData.keys()].some(
      (key) => !key.startsWith('$ACTION_') && !allowed.includes(key),
    ) || allowed.some((key) => formData.getAll(key).length > 1)
  )
}
