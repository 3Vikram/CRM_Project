const DEFAULT_SALES_API_URL = 'http://127.0.0.1:5001/api';
const PRODUCT_NOT_IN_OPF_MESSAGE = 'The selected product is not available in this OPF.';

const normalizeProductName = (value) => String(value || '').trim().toLowerCase();

export const validateDeliveryChallanOpfProducts = async ({ fields, items, authorization }) => {
  if (!fields.opfId && !fields.opfNo) return;

  const salesApiUrl = (process.env.SALES_API_URL || DEFAULT_SALES_API_URL).replace(/\/+$/, '');
  const url = fields.opfId
    ? `${salesApiUrl}/opf/inventory-options/${encodeURIComponent(fields.opfId)}`
    : `${salesApiUrl}/opf/inventory-options?opfNo=${encodeURIComponent(fields.opfNo)}&limit=1`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);

  let result;
  try {
    const response = await fetch(url, {
      headers: authorization ? { Authorization: authorization } : {},
      signal: controller.signal,
    });
    if (!response.ok) {
      const isMissingOpf = response.status === 404;
      const validationError = new Error(isMissingOpf
        ? PRODUCT_NOT_IN_OPF_MESSAGE
        : 'Unable to verify the selected OPF products with Sales.');
      validationError.statusCode = isMissingOpf ? 400 : response.status === 401 || response.status === 403 ? response.status : 503;
      throw validationError;
    }
    result = await response.json();
  } catch (error) {
    if (error.statusCode) throw error;
    const validationError = new Error('Unable to verify the selected OPF products with Sales.');
    validationError.statusCode = 503;
    validationError.cause = error;
    throw validationError;
  } finally {
    clearTimeout(timeout);
  }

  const opf = fields.opfId
    ? result?.success === true ? result.data : null
    : result?.success === true && Array.isArray(result.data)
      ? result.data.find((record) => normalizeProductName(record.opfNo) === normalizeProductName(fields.opfNo))
      : null;

  if (!opf || (fields.opfNo && normalizeProductName(opf.opfNo) !== normalizeProductName(fields.opfNo))) {
    throw new Error(PRODUCT_NOT_IN_OPF_MESSAGE);
  }

  if (opf.customerName && normalizeProductName(fields.customerName) !== normalizeProductName(opf.customerName)) {
    throw new Error('The selected customer does not match the selected OPF.');
  }
  if (opf.customerId && fields.customerId && String(fields.customerId) !== String(opf.customerId)) {
    throw new Error('The selected customer does not match the selected OPF.');
  }
  if (opf.transactionType && fields.transactionType
    && normalizeProductName(fields.transactionType) !== normalizeProductName(opf.transactionType)) {
    throw new Error('The transaction type does not match the selected OPF.');
  }
  const opfContactPerson = String(opf.contactPerson || '').trim();
  if (opfContactPerson && normalizeProductName(fields.contactPerson) !== normalizeProductName(opfContactPerson)) {
    throw new Error('The contact person does not match the selected OPF.');
  }
  const opfPoNo = String(opf.customerPONo || opf.customerPONumber || '').trim();
  if (normalizeProductName(fields.poNo) !== normalizeProductName(opfPoNo)) {
    throw new Error('The PO number does not match the selected OPF.');
  }

  const opfProducts = Array.isArray(opf.products) && opf.products.length > 0
    ? opf.products
    : [opf];
  const allowedProductNames = new Set(
    opfProducts
      .map((product) => normalizeProductName(product.productName || product.product))
      .filter(Boolean)
  );

  if (items.some((item) => !allowedProductNames.has(normalizeProductName(item.productName)))) {
    throw new Error(PRODUCT_NOT_IN_OPF_MESSAGE);
  }
};
