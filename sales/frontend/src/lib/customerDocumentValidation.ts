export function requiresCustomerDocumentUpload(
  isEditing: boolean,
  existingDocumentCount: number | null,
  selectedDocumentCount: number,
): boolean {
  if (selectedDocumentCount > 0) return false
  if (!isEditing) return true
  return existingDocumentCount === null || existingDocumentCount > 0
}
