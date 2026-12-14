import test from 'node:test'
import assert from 'node:assert/strict'
import { requiresCustomerDocumentUpload } from '../src/lib/customerDocumentValidation.ts'

test('new customers still require a document unless one has been selected', () => {
  assert.equal(requiresCustomerDocumentUpload(false, null, 0), true)
  assert.equal(requiresCustomerDocumentUpload(false, null, 1), false)
})

test('editing a customer with no saved documents does not require adding one', () => {
  assert.equal(requiresCustomerDocumentUpload(true, 0, 0), false)
})

test('editing a customer with saved documents retains the existing upload requirement', () => {
  assert.equal(requiresCustomerDocumentUpload(true, 2, 0), true)
  assert.equal(requiresCustomerDocumentUpload(true, 2, 1), false)
  assert.equal(requiresCustomerDocumentUpload(true, null, 0), true)
})
