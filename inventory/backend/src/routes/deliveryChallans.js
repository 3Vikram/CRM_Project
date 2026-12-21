import express from 'express';
import mongoose from 'mongoose';
import multer from 'multer';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { Asset } from '../models/Asset.js';
import { AssetMovement } from '../models/AssetMovement.js';
import { DeliveryChallan } from '../models/DeliveryChallan.js';
import { DeliveryChallanSequence } from '../models/DeliveryChallanSequence.js';
import { inventoryCreatorFields, resolveInventoryCreatorNames } from './inventoryAuth.js';
import { validateDeliveryChallanOpfProducts } from '../services/opfProductValidation.js';

const router = express.Router();

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pdfDirectory = path.resolve(__dirname, '../../uploads/documents/delivery-challans');
fs.mkdirSync(pdfDirectory, { recursive: true });

const pdfUpload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, callback) => callback(null, pdfDirectory),
    filename: (_req, file, callback) => {
      const safeName = file.originalname.replace(/[^a-zA-Z0-9._-]/g, '_');
      callback(null, `${Date.now()}-${safeName}`);
    },
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (_req, file, callback) => {
    if (file.mimetype !== 'application/pdf') {
      callback(new Error('Only PDF files are allowed'));
      return;
    }
    callback(null, true);
  },
});

const escapeRegex = (value) => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const availableAssetStatuses = ['available', 'IN_STOCK', 'in_stock', 'outwarding', 'OUTWARDING'];
const normalizeAssetStatus = (status) => {
  const value = String(status || '').trim().toLowerCase();
  if (!value || ['in_stock', 'in stock', 'outwarding'].includes(value)) return 'available';
  if (['rent_out', 'rentout', 'rented'].includes(value)) return 'rented';
  if (['sold_out', 'soldout', 'sold'].includes(value)) return 'sold';
  return value;
};

const getNextChallanNumber = async () => {
  const year = new Date().getFullYear();
  const prefix = `DC-${year}-`;
  const lastChallan = await DeliveryChallan.findOne({
    challanNumber: { $regex: `^DC-${year}-\\d+$` },
  }).sort({ challanNumber: -1 }).select('challanNumber').lean();
  const lastNumber = Number(lastChallan?.challanNumber?.match(/^DC-\d+-(\d+)$/)?.[1]) || 0;
  const sequenceId = `delivery-challan-${year}`;
  await DeliveryChallanSequence.updateOne(
    { _id: sequenceId },
    { $max: { value: lastNumber } },
    { upsert: true }
  );
  const sequence = await DeliveryChallanSequence.findByIdAndUpdate(
    sequenceId,
    { $inc: { value: 1 } },
    { new: true }
  ).lean();
  if (!sequence) throw new Error('Unable to allocate a unique Delivery Challan number');
  return `${prefix}${String(sequence.value).padStart(4, '0')}`;
};

const normalizeItems = (items) => {
  const normalizedItems = Array.isArray(items) ? items : [];
  if (!normalizedItems.length) {
    throw new Error('At least one product is required');
  }

  return normalizedItems.map((item) => {
    const productName = String(item.productName || '').trim();
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unitPrice || 0);
    const tax = Number(item.tax || 0);

    if (!productName) throw new Error('Each row must include a product');
    if (item.assetId && !mongoose.isValidObjectId(String(item.assetId))) {
      throw new Error('Each linked asset must have a valid asset ID');
    }
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error('Each product quantity must be greater than 0');
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new Error('Product unit price must be a valid non-negative number');
    }
    if (!Number.isFinite(tax) || tax < 0) {
      throw new Error('Product tax must be a valid non-negative number');
    }

    return {
      productId: String(item.productId || ''),
      productName,
      productModel: String(item.productModel || '').trim(),
      assetId: item.assetId ? String(item.assetId) : null,
      serialNumber: String(item.serialNumber || '').trim(),
      description: String(item.description || '').trim(),
      hsnSac: String(item.hsnSac || '').trim(),
      quantity,
      uom: String(item.uom || '').trim(),
      unitPrice,
      tax,
      lineTotal: Number((quantity * unitPrice * (1 + tax / 100)).toFixed(2)),
    };
  });
};

const normalizeChallanFields = (body) => ({
  dcDate: body.dcDate || new Date(),
  customerName: String(body.customerName || '').trim(),
  customerId: String(body.customerId || '').trim(),
  customer: {
    name: String(body.customer?.name || '').trim(),
    addressLine1: String(body.customer?.addressLine1 || '').trim(),
    area: String(body.customer?.area || '').trim(),
    city: String(body.customer?.city || '').trim(),
    state: String(body.customer?.state || '').trim(),
    pincode: String(body.customer?.pincode || '').trim(),
    country: String(body.customer?.country || '').trim(),
    gstNumber: String(body.customer?.gstNumber || '').trim(),
    email: String(body.customer?.email || '').trim(),
    shipToSameAsBilling: body.customer?.shipToSameAsBilling !== false,
    shipToAddress: {
      addressLine1: String(body.customer?.shipToAddress?.addressLine1 || '').trim(),
      area: String(body.customer?.shipToAddress?.area || '').trim(),
      city: String(body.customer?.shipToAddress?.city || '').trim(),
      state: String(body.customer?.shipToAddress?.state || '').trim(),
      pincode: String(body.customer?.shipToAddress?.pincode || '').trim(),
      country: String(body.customer?.shipToAddress?.country || '').trim(),
    },
  },
  contactPerson: String(body.contactPerson || '').trim(),
  opfNo: String(body.opfNo || '').trim(),
  opfId: String(body.opfId || '').trim(),
  transactionType: String(body.transactionType || '').trim(),
  accountManager: String(body.accountManager || '').trim(),
  poNo: String(body.poNo || '').trim(),
  poDate: body.poDate || null,
  despatchDocumentNo: String(body.despatchDocumentNo || '').trim(),
  dcType: String(body.dcType || '').trim(),
  validityInDays: body.validityInDays === '' || body.validityInDays == null
    ? null
    : Number(body.validityInDays),
  deliveryInDays: body.deliveryInDays === '' || body.deliveryInDays == null
    ? null
    : Number(body.deliveryInDays),
  expectedClosure: body.expectedClosure || null,
  currency: String(body.currency || '').trim(),
  dispatchedThrough: String(body.dispatchedThrough || '').trim(),
  dispatchName: String(body.dispatchName || '').trim(),
  destination: String(body.destination || '').trim(),
  returnDate: body.returnDate || null,
  deliveryNote: String(body.deliveryNote || ''),
  status: String(body.status || 'Open').trim() || 'Open',
});

const validateChallanFields = (fields) => {
  if (!fields.customerName) throw new Error('Customer name is required');
  if (Number.isNaN(new Date(fields.dcDate).getTime())) throw new Error('DC Date must be a valid date');
  if (fields.transactionType && !['Rent', 'Sold'].includes(fields.transactionType)) {
    throw new Error('Transaction Type must be Rent or Sold');
  }
  if (fields.dispatchedThrough === 'Person' && !fields.dispatchName) {
    throw new Error('Person Name is required when Despatched Through is Person');
  }
  for (const field of ['validityInDays', 'deliveryInDays']) {
    if (fields[field] !== null && (!Number.isFinite(fields[field]) || fields[field] < 0)) {
      throw new Error(`${field === 'validityInDays' ? 'Validity' : 'Delivery'} must be a non-negative number`);
    }
  }
  for (const field of ['poDate', 'expectedClosure', 'returnDate']) {
    if (fields[field] && Number.isNaN(new Date(fields[field]).getTime())) {
      throw new Error(`${field} must be a valid date`);
    }
  }
};

const normalizeIdentity = (value) => String(value || '').trim().toLowerCase();

const restoreAssetSnapshots = async (snapshots, assetIds, challanId) => {
  for (const assetId of assetIds) {
    const snapshot = snapshots.get(String(assetId));
    if (!snapshot) continue;
    const { _id, __v, ...assetFields } = snapshot;
    const result = await Asset.updateOne(
      { _id, currentDCId: challanId },
      { $set: assetFields }
    );
    if (result.matchedCount !== 1) {
      throw new Error(`Unable to restore asset ${assetId} after Delivery Challan dispatch failed.`);
    }
  }
};

const dispatchChallan = async (challan) => {
  const linkedItems = challan.items.filter((item) => item.assetId);
  if (!linkedItems.length) return challan;
  if (linkedItems.length !== challan.items.length) {
    throw new Error('Every product row must be linked to an asset before dispatch.');
  }
  if (!challan.opfNo || !['Rent', 'Sold'].includes(challan.transactionType)) {
    throw new Error('A valid Rent or Sold OPF is required to dispatch an asset.');
  }

  const assetIds = linkedItems.map((item) => String(item.assetId));
  if (new Set(assetIds).size !== assetIds.length) {
    throw new Error('An asset can only appear once on a Delivery Challan.');
  }

  const assetSnapshots = new Map();
  const newlyClaimed = [];
  try {
    for (const item of linkedItems) {
      const currentAsset = await Asset.findById(item.assetId).lean();
      if (!currentAsset) throw new Error('A linked asset no longer exists.');
      assetSnapshots.set(String(item.assetId), currentAsset);
      const assetProductName = currentAsset.productName || currentAsset.name || '';
      const assetSerialNumber = currentAsset.productSerialNumber || currentAsset.serialNumber || '';
      if (normalizeIdentity(item.productName) !== normalizeIdentity(assetProductName)
        || normalizeIdentity(item.productModel) !== normalizeIdentity(currentAsset.productModel)
        || normalizeIdentity(item.serialNumber) !== normalizeIdentity(assetSerialNumber)) {
        throw new Error('A selected asset does not match its Delivery Challan product, model, or serial number.');
      }
      if (currentAsset.currentOPFNo
        && normalizeIdentity(currentAsset.currentOPFNo) !== normalizeIdentity(challan.opfNo)) {
        const conflict = new Error('A selected asset is associated with a different OPF.');
        conflict.statusCode = 409;
        throw conflict;
      }
      const currentDCId = String(currentAsset.currentDCId || '');
      const currentStatus = normalizeAssetStatus(currentAsset.status);
      const isRetryForThisChallan = currentDCId === String(challan._id)
        && ['dispatching', 'rented', 'sold'].includes(currentStatus);
      if (isRetryForThisChallan) continue;

      const availableQuantity = Number(currentAsset.availableQuantity ?? currentAsset.quantity ?? 0);
      if (currentStatus !== 'available' || availableQuantity < item.quantity) {
        const conflict = new Error('A linked asset is no longer available in stock.');
        conflict.statusCode = 409;
        throw conflict;
      }

      const claimQuery = {
        _id: item.assetId,
        $or: [
          { status: { $in: availableAssetStatuses } },
          { status: { $exists: false } },
          { status: '' },
        ],
        ...(currentAsset.availableQuantity == null
          ? { quantity: { $gte: item.quantity } }
          : { availableQuantity: { $gte: item.quantity } }),
      };
      const claimedAsset = await Asset.findOneAndUpdate(
        claimQuery,
        {
          $set: {
            status: 'dispatching',
            currentDCId: challan._id,
            currentDCNumber: challan.challanNumber,
            currentOPFNo: challan.opfNo,
          },
        },
        { new: true }
      );
      if (!claimedAsset) {
        const conflict = new Error('A linked asset was dispatched by another request. Refresh stock and retry.');
        conflict.statusCode = 409;
        throw conflict;
      }
      newlyClaimed.push(claimedAsset._id);
    }
  } catch (error) {
    await restoreAssetSnapshots(assetSnapshots, newlyClaimed, challan._id);
    throw error;
  }

  const customerSnapshot = {
    name: challan.customerName,
    contactPerson: challan.contactPerson,
    ...(challan.customer?.toObject ? challan.customer.toObject() : challan.customer || {}),
  };
  const movementType = challan.transactionType === 'Rent' ? 'RENT_OUT' : 'SOLD_OUT';
  const targetStatus = challan.transactionType === 'Rent' ? 'rented' : 'sold';
  const createdMovementIds = [];

  try {
    for (const item of linkedItems) {
      const existingMovement = await AssetMovement.findOne({
        deliveryChallanId: challan._id,
        assetId: item.assetId,
        type: { $in: ['RENT_OUT', 'SOLD_OUT'] },
      }).select('_id').lean();
      if (!existingMovement) {
        try {
          const movement = await AssetMovement.create({
            assetId: item.assetId,
            assetName: item.productName,
            type: movementType,
            outwardType: challan.transactionType === 'Rent' ? 'Rent' : 'Sell',
            quantity: item.quantity,
            serialNumber: item.serialNumber,
            productSerialNumber: item.serialNumber,
            productModel: item.productModel,
            productName: item.productName,
            productDescription: item.description,
            price: item.unitPrice,
            customerName: challan.customerName,
            customerId: challan.customerId,
            documentNumber: challan.challanNumber,
            dcNumber: challan.challanNumber,
            deliveryChallanId: challan._id,
            opfNo: challan.opfNo,
            transactionType: challan.transactionType,
            fromStatus: 'available',
            toStatus: targetStatus,
            movementDate: challan.dcDate,
            rentStartDate: challan.transactionType === 'Rent' ? challan.dcDate.toISOString().slice(0, 10) : '',
            customerSnapshot,
            performedBy: challan.createdBy || 'System',
            performedById: challan.createdById || '',
            reference: challan.opfNo,
            remarks: challan.deliveryNote || '',
          });
          createdMovementIds.push(movement._id);
        } catch (error) {
          if (error?.code !== 11000) throw error;
        }
      }

      const asset = await Asset.findById(item.assetId);
      if (!asset || String(asset.currentDCId || '') !== String(challan._id)) {
        throw new Error('The claimed asset could not be reconciled with its Delivery Challan.');
      }
      if (String(asset.status).toLowerCase() === 'dispatching') {
        const currentQuantity = Number(asset.quantity || 0);
        const currentAvailableQuantity = Number(asset.availableQuantity ?? currentQuantity);
        asset.status = targetStatus;
        asset.customerName = challan.customerName;
        asset.customerId = challan.customerId;
        asset.documentNumber = challan.challanNumber;
        asset.currentOPFNo = challan.opfNo;
        asset.currentDCNumber = challan.challanNumber;
        if (challan.transactionType === 'Rent') {
          asset.availableQuantity = Math.max(0, currentAvailableQuantity - item.quantity);
          asset.rentStartDate = challan.dcDate.toISOString().slice(0, 10);
          asset.rentEndDate = '';
        } else {
          asset.quantity = Math.max(0, currentQuantity - item.quantity);
          asset.availableQuantity = Math.max(0, currentAvailableQuantity - item.quantity);
        }
        await asset.save();
      } else if (String(asset.status).toLowerCase() !== targetStatus) {
        throw new Error('The linked asset is in an unexpected state and was not finalized.');
      }
    }

    challan.deliveryStatus = 'Dispatched';
    challan.status = 'Close';
    challan.dispatchError = '';
    await challan.save();
    return challan;
  } catch (error) {
    try {
      if (createdMovementIds.length) {
        await AssetMovement.deleteMany({ _id: { $in: createdMovementIds } });
      }
      await restoreAssetSnapshots(assetSnapshots, assetIds, challan._id);
    } catch (rollbackError) {
      console.error('Unable to fully roll back Delivery Challan dispatch:', rollbackError);
      error.statusCode = 500;
      error.message = `${error.message || 'Dispatch failed.'} Asset rollback also failed: ${rollbackError.message}`;
    }
    throw error;
  }
};

router.get('/customers', async (req, res) => {
  try {
    const [assetCustomers, movementCustomers] = await Promise.all([
      Asset.distinct('customerName', { customerName: { $exists: true, $ne: '' } }),
      AssetMovement.distinct('customerName', { customerName: { $exists: true, $ne: '' } }),
    ]);

    const customerNames = [...new Set([...assetCustomers, ...movementCustomers].filter(Boolean))].sort((a, b) =>
      a.localeCompare(b)
    );

    const search = String(req.query.search || '').trim().toLowerCase();
    const filteredNames = search
      ? customerNames.filter((name) => name.toLowerCase().includes(search))
      : customerNames;
    const page = Math.max(0, Number.parseInt(req.query.page, 10) || 0);
    const pageSize = Math.min(100, Math.max(1, Number.parseInt(req.query.pageSize, 10) || 50));
    res.json({
      options: filteredNames.slice(page * pageSize, (page + 1) * pageSize),
      total: filteredNames.length,
    });
  } catch (error) {
    console.error('Error fetching delivery challan customers:', error);
    res.status(500).json({ error: 'Failed to fetch customers' });
  }
});

router.get('/', async (req, res) => {
  try {
    const query = {};
    for (const field of ['customerName', 'opfNo']) {
      if (String(req.query[field] || '').trim()) {
        query[field] = new RegExp(escapeRegex(req.query[field]), 'i');
      }
    }
    if (String(req.query.transactionType || '').trim()) {
      query.transactionType = String(req.query.transactionType).trim();
    }
    if (String(req.query.dcNumber || '').trim()) {
      query.challanNumber = new RegExp(escapeRegex(req.query.dcNumber), 'i');
    }
    if (req.query.status) {
      const status = String(req.query.status).trim();
      query.$or = [{ deliveryStatus: status }, { status }];
    }
    if (req.query.serialNumber) {
      query['items.serialNumber'] = new RegExp(escapeRegex(req.query.serialNumber), 'i');
    }
    if (req.query.search) {
      const search = new RegExp(escapeRegex(req.query.search), 'i');
      query.$and = [
        ...(query.$or ? [{ $or: query.$or }] : []),
        { $or: [
          { challanNumber: search },
          { customerName: search },
          { opfNo: search },
          { 'items.serialNumber': search },
          { 'items.productName': search },
        ] },
      ];
      delete query.$or;
    }
    if (req.query.startDate || req.query.endDate) {
      const dateRange = {};
      if (req.query.startDate) dateRange.$gte = new Date(`${req.query.startDate}T00:00:00.000Z`);
      if (req.query.endDate) dateRange.$lte = new Date(`${req.query.endDate}T23:59:59.999Z`);
      if (Object.values(dateRange).some((date) => Number.isNaN(date.getTime()))) {
        return res.status(400).json({ error: 'Date filters must be valid dates.' });
      }
      query.dcDate = dateRange;
    }

    const paginate = req.query.page !== undefined || req.query.limit !== undefined;
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
    const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 25));
    const [records, total] = await Promise.all([
      DeliveryChallan.find(query)
        .sort({ dcDate: -1, createdAt: -1, _id: -1 })
        .skip(paginate ? (page - 1) * limit : 0)
        .limit(paginate ? limit : 0)
        .lean(),
      DeliveryChallan.countDocuments(query),
    ]);
    const data = await resolveInventoryCreatorNames(records.map((challan) => ({
      ...challan,
      id: challan._id.toString(),
      items: challan.items || [],
    })));
    if (!paginate) return res.json(data);
    return res.json({
      data,
      pagination: { total, page, limit, totalPages: Math.ceil(total / limit) },
    });
  } catch (error) {
    console.error('Error fetching delivery challans:', error);
    res.status(500).json({ error: 'Failed to fetch delivery challans' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid delivery challan ID' });
    }
    const challan = await DeliveryChallan.findById(req.params.id).lean();
    if (!challan) return res.status(404).json({ error: 'Delivery challan not found' });
    return res.json(await resolveInventoryCreatorNames({
      ...challan,
      id: challan._id.toString(),
      items: challan.items || [],
    }));
  } catch (error) {
    console.error('Error fetching delivery challan:', error);
    return res.status(500).json({ error: 'Failed to fetch delivery challan' });
  }
});

router.post('/:id/dispatch', async (req, res) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid delivery challan ID' });
    }
    const challan = await DeliveryChallan.findById(req.params.id);
    if (!challan) return res.status(404).json({ error: 'Delivery challan not found' });
    if (challan.deliveryStatus === 'Dispatched') {
      return res.json({ ...challan.toObject(), id: challan._id.toString() });
    }
    if (!challan.items.some((item) => item.assetId)) {
      return res.status(409).json({ error: 'This Delivery Challan has no linked assets to dispatch.' });
    }

    try {
      await dispatchChallan(challan);
    } catch (error) {
      challan.deliveryStatus = 'Failed';
      challan.dispatchError = error.message || 'Asset movement could not be completed.';
      await challan.save();
      return res.status(error.statusCode || 500).json({
        error: `Delivery Challan ${challan.challanNumber} dispatch failed: ${challan.dispatchError}`,
        challan: { ...challan.toObject(), id: challan._id.toString() },
      });
    }
    return res.json({ ...challan.toObject(), id: challan._id.toString() });
  } catch (error) {
    console.error('Error retrying delivery challan dispatch:', error);
    return res.status(500).json({ error: 'Failed to retry Delivery Challan dispatch.' });
  }
});

router.post('/', async (req, res) => {
  let challan;
  let wasCreated = false;
  try {
    const fields = normalizeChallanFields(req.body || {});
    validateChallanFields(fields);
    const validatedItems = normalizeItems(req.body?.items);
    await validateDeliveryChallanOpfProducts({
      fields,
      items: validatedItems,
      authorization: req.get?.('authorization') || req.headers?.authorization || '',
    });
    const requestId = String(req.body?.requestId || '').trim();
    const linkedItems = validatedItems.filter((item) => item.assetId);
    if (linkedItems.length && !requestId) {
      return res.status(400).json({ error: 'A request ID is required for an asset dispatch.' });
    }

    if (requestId) challan = await DeliveryChallan.findOne({ requestId });
    if (!challan) {
      const subtotal = validatedItems.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
      const taxTotal = validatedItems.reduce((sum, item) => sum + item.quantity * item.unitPrice * item.tax / 100, 0);
      try {
        challan = await DeliveryChallan.create({
          challanNumber: await getNextChallanNumber(),
          requestId: requestId || undefined,
          ...fields,
          items: validatedItems,
          subtotal: Number(subtotal.toFixed(2)),
          taxTotal: Number(taxTotal.toFixed(2)),
          grandTotal: Number((subtotal + taxTotal).toFixed(2)),
          ...inventoryCreatorFields(req),
        });
        wasCreated = true;
      } catch (error) {
        if (error?.code !== 11000 || !requestId) throw error;
        challan = await DeliveryChallan.findOne({ requestId });
        if (!challan) throw error;
      }
    }

    if (!challan) throw new Error('Unable to create the Delivery Challan record.');
    if (challan.deliveryStatus === 'Dispatched' || !challan.items.some((item) => item.assetId)) {
      return res.status(wasCreated ? 201 : 200).json({
        ...challan.toObject(),
        id: challan._id.toString(),
      });
    }

    try {
      await dispatchChallan(challan);
    } catch (error) {
      challan.deliveryStatus = 'Failed';
      challan.dispatchError = error.message || 'Asset movement could not be completed.';
      await challan.save();
      return res.status(error.statusCode || 500).json({
        error: `Delivery Challan ${challan.challanNumber} was saved, but dispatch failed: ${challan.dispatchError}`,
        challan: { ...challan.toObject(), id: challan._id.toString() },
      });
    }

    return res.status(201).json({
      ...challan.toObject(),
      id: challan._id.toString(),
    });
  } catch (error) {
    console.error('Error creating delivery challan:', error);
    res.status(error.statusCode || 400).json({
      error: error.message || 'Failed to create delivery challan',
    });
  }
});

router.put('/:id', async (req, res) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid delivery challan ID' });
    }
    const fields = normalizeChallanFields(req.body || {});
    validateChallanFields(fields);
    const items = normalizeItems(req.body?.items);
    await validateDeliveryChallanOpfProducts({
      fields,
      items,
      authorization: req.get?.('authorization') || req.headers?.authorization || '',
    });
    const challan = await DeliveryChallan.findById(req.params.id);
    if (!challan) return res.status(404).json({ error: 'Delivery challan not found' });
    if (challan.pdfUrl) {
      return res.status(409).json({ error: 'A Delivery Challan with a permanent PDF cannot be edited.' });
    }
    if (challan.deliveryStatus === 'Dispatched' || challan.deliveryStatus === 'Returned'
      || challan.items.some((item) => item.assetId)) {
      return res.status(409).json({ error: 'A linked or dispatched Delivery Challan cannot be edited.' });
    }

    challan.set({ ...fields, items });
    await challan.save();
    return res.json(await resolveInventoryCreatorNames({
      ...challan.toObject(),
      id: challan._id.toString(),
    }));
  } catch (error) {
    console.error('Error updating delivery challan:', error);
    return     res.status(error.statusCode || 400).json({
      error: error.message || 'Failed to update delivery challan',
    });
  }
});

router.post('/:id/pdf', pdfUpload.single('pdf'), async (req, res) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid delivery challan ID' });
    }
    if (!req.file) return res.status(400).json({ error: 'A PDF file is required' });
    const challan = await DeliveryChallan.findById(req.params.id);
    if (!challan) {
      fs.unlinkSync(req.file.path);
      return res.status(404).json({ error: 'Delivery challan not found' });
    }
    if (challan.items.some((item) => item.assetId) && challan.deliveryStatus !== 'Dispatched') {
      fs.unlinkSync(req.file.path);
      return res.status(409).json({ error: 'A linked-asset Delivery Challan can only be saved as PDF after dispatch succeeds.' });
    }
    if (challan.pdfUrl) {
      fs.unlinkSync(req.file.path);
      return res.status(409).json({ error: 'This Delivery Challan already has a permanent PDF.' });
    }
    challan.pdfUrl = `/uploads/documents/delivery-challans/${path.basename(req.file.path)}`;
    challan.pdfGeneratedAt = new Date();
    await challan.save();
    return res.status(201).json({ pdfUrl: challan.pdfUrl, pdfGeneratedAt: challan.pdfGeneratedAt });
  } catch (error) {
    if (req.file?.path && fs.existsSync(req.file.path)) fs.unlinkSync(req.file.path);
    console.error('Error saving delivery challan PDF:', error);
    return res.status(500).json({ error: 'Failed to save Delivery Challan PDF' });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    if (!/^[a-f\d]{24}$/i.test(req.params.id)) {
      return res.status(400).json({ error: 'Invalid delivery challan ID' });
    }

    const challan = await DeliveryChallan.findById(req.params.id);
    if (!challan) return res.status(404).json({ error: 'Delivery challan not found' });
    return res.status(409).json({ error: 'Delivery Challans are permanent records and cannot be deleted.' });
  } catch (error) {
    console.error('Error deleting delivery challan:', error);
    return res.status(500).json({ error: 'Failed to delete delivery challan' });
  }
});

export default router;
