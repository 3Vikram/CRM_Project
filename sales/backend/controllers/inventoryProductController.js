const { createHmac } = require('node:crypto');

const createInventoryServiceToken = (secret) => {
  const payload = Buffer.from(JSON.stringify({
    exp: Date.now() + 60_000,
    service: 'sales-quotation-products',
    audience: 'inventory-api',
    scope: 'products:read',
  })).toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  return `${payload}.${signature}`;
};

const getInventoryProductOptions = async (_req, res) => {
  const secret = process.env.INVENTORY_PRODUCTS_SERVICE_SECRET;
  if (!secret || secret.length < 32) {
    console.error('[Sales] Inventory product service is not configured: INVENTORY_PRODUCTS_SERVICE_SECRET is missing or too short.');
    return res.status(503).json({ success: false, message: 'Inventory product service authentication is not configured.' });
  }

  const configuredBaseUrl = process.env.INVENTORY_API_URL?.trim();
  if (!configuredBaseUrl) {
    console.error('[Sales] Inventory product service is not configured: INVENTORY_API_URL is missing.');
    return res.status(503).json({ success: false, message: 'Inventory API URL is not configured.' });
  }

  let baseUrl;
  try {
    baseUrl = new URL(configuredBaseUrl);
  } catch {
    console.error('[Sales] Inventory product service is not configured: INVENTORY_API_URL is invalid.');
    return res.status(503).json({ success: false, message: 'Inventory API URL is invalid.' });
  }
  if (
    !['http:', 'https:'].includes(baseUrl.protocol)
    || baseUrl.username
    || baseUrl.password
    || baseUrl.pathname !== '/'
    || baseUrl.search
    || baseUrl.hash
  ) {
    console.error('[Sales] Inventory product service is not configured: INVENTORY_API_URL must be an HTTP(S) origin without credentials.');
    return res.status(503).json({ success: false, message: 'Inventory API URL is invalid.' });
  }

  try {
    const response = await fetch(`${baseUrl.origin}/api/products`, {
      headers: { Authorization: `Bearer ${createInventoryServiceToken(secret)}` },
      signal: AbortSignal.timeout(7000),
    });

    if (!response.ok) {
      console.error(`[Sales] Inventory product service request failed with HTTP ${response.status}.`);
      const message = response.status === 401
        ? 'Inventory rejected Sales product-service authentication. Check INVENTORY_PRODUCTS_SERVICE_SECRET in both backends.'
        : response.status === 503
          ? 'Inventory product-service authentication is not configured. Check INVENTORY_PRODUCTS_SERVICE_SECRET in the Inventory backend.'
          : response.status >= 500
            ? `Inventory product API returned HTTP ${response.status}. Check the Inventory backend and its database connection.`
            : `Unable to load Inventory products (HTTP ${response.status}).`;
      return res.status(502).json({ success: false, message });
    }

    let products;
    try {
      products = await response.json();
    } catch {
      console.error('[Sales] Inventory product service returned invalid JSON.');
      return res.status(502).json({ success: false, message: 'Inventory returned an invalid product response.' });
    }

    if (!Array.isArray(products)) {
      console.error('[Sales] Inventory product service returned an invalid product list.');
      return res.status(502).json({ success: false, message: 'Inventory returned an invalid product list.' });
    }

    const options = products
      .filter((product) => (
        product
        && product.isActive !== false
        && typeof product.productName === 'string'
        && product.productName.trim()
      ))
      .map((product) => ({
        id: String(product.id || product._id || ''),
        productName: product.productName.trim(),
        description: typeof product.description === 'string' ? product.description : '',
        productModel: typeof product.productModel === 'string' ? product.productModel : '',
        vendorName: typeof product.vendorName === 'string' ? product.vendorName : '',
        defaultPrice: Number.isFinite(Number(product.defaultPrice)) ? Number(product.defaultPrice) : 0,
        price: Number.isFinite(Number(product.price)) ? Number(product.price) : 0,
        hsnSac: typeof product.hsnSac === 'string' ? product.hsnSac : '',
        gst: typeof product.gst === 'string' ? product.gst : '',
        documents: product.documents && typeof product.documents === 'object'
          ? {
            fileName: typeof product.documents.fileName === 'string' ? product.documents.fileName : '',
            fileUrl: typeof product.documents.fileUrl === 'string' ? product.documents.fileUrl : '',
            uploadedAt: product.documents.uploadedAt || null,
          }
          : null,
        isActive: product.isActive !== false,
      }));

    return res.json(options);
  } catch (error) {
    const errorCode = error?.cause?.code;
    console.error(
      '[Sales] Inventory product request failed:',
      error?.name || 'UnknownError',
      errorCode ? `(${errorCode})` : ''
    );
    const message = error?.name === 'TimeoutError'
      ? 'Inventory product service timed out. Verify the Inventory backend is running and reachable.'
      : 'Unable to connect to Inventory. Verify INVENTORY_API_URL points to the running Inventory backend and that the Inventory API is available.';
    return res.status(502).json({ success: false, message });
  }
};

module.exports = { getInventoryProductOptions };
