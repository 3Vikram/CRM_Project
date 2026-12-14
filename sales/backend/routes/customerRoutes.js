const express = require('express');
const router = express.Router();
const upload = require('../middleware/upload');
const {
  getCustomers,
  getInventoryCustomerOptions,
  getCustomerSummary,
  getCustomerAnalytics,
  getCustomerById,
  updateCustomerNotes,
  uploadCustomerDocuments,
  checkCustomerDuplicate,
  createCustomer,
  importCustomers,
  customerImportUpload,
  updateCustomer,
  deleteCustomer,
} = require('../controllers/customerController');
const { getCustomerDetails } = require('../controllers/customerDetailsController');

router.get('/inventory-options', getInventoryCustomerOptions);
router.get('/', getCustomers);
router.get('/analytics', getCustomerAnalytics);
router.get('/summary', getCustomerSummary);
router.post('/check-duplicate', checkCustomerDuplicate);
router.post('/import', customerImportUpload, importCustomers);
router.get('/:id/details', getCustomerDetails);
router.put('/:id/documents', upload.array('documents', 10), uploadCustomerDocuments);
router.get('/:id', getCustomerById);
router.post('/', upload.array('documents', 10), createCustomer);
router.put('/:id', upload.array('documents', 10), updateCustomer);
router.patch('/:id/notes', updateCustomerNotes);
router.delete('/:id', deleteCustomer);

module.exports = router;
