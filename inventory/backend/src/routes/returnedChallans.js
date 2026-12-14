import express from 'express';
import mongoose from 'mongoose';
import { Asset } from '../models/Asset.js';
import { AssetMovement } from '../models/AssetMovement.js';
import { DeliveryChallan } from '../models/DeliveryChallan.js';
import { Product } from '../models/Product.js';
import { ReturnedChallan } from '../models/ReturnedChallan.js';
import { ReturnedChallanSequence } from '../models/ReturnedChallanSequence.js';
import { inventoryCreatorFields, resolveInventoryCreatorNames } from './inventoryAuth.js';

const router = express.Router();

const normalizeRecord = (record) => ({
  ...record,
  id: record._id.toString(),
  items: record.items || [],
});

const normalizeFields = (body) => ({
  customerName: String(body.customerName || '').trim(),
  contactPerson: String(body.contactPerson || '').trim(),
  rcDate: body.rcDate || null,
  collectingPerson: String(body.collectingPerson || ''),
  collectingName: String(body.collectingName || '').trim(),
  termsOfDelivery: String(body.termsOfDelivery || ''),
  purpose: String(body.purpose || '').trim(),
  remarks: String(body.remarks || '').trim(),
  status: String(body.status || 'Open'),
});

const validateFields = (fields) => {
  if (!fields.customerName) throw new Error('Customer name is required');
  if (!fields.rcDate || Number.isNaN(new Date(fields.rcDate).getTime())) {
    throw new Error('A valid RC date is required');
  }
  if (!['Person', 'Courier'].includes(fields.collectingPerson)) {
    throw new Error('Collecting Person must be Person or Courier');
  }
  if (!fields.collectingName) {
    throw new Error(`${fields.collectingPerson} name is required`);
  }
  if (!['Open', 'Close'].includes(fields.status)) {
    throw new Error('Status must be Open or Close');
  }
};

const parseTaxRate = (label) => {
  const match = String(label || '').match(/(\d+(?:\.\d+)?)\s*%/);
  if (match) return Number(match[1]);
  const legacyRate = Number(String(label || '').trim());
  return Number.isFinite(legacyRate) ? legacyRate : 0;
};

const escapeRegex = (value) => String(value || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const rentedAssetStatuses = ['rented', 'RENTED', 'RENT_OUT', 'RENTOUT'];
const isRentedStatus = (status) =>
  ['rented', 'rent_out', 'rentout'].includes(String(status || '').trim().toLowerCase());

const normalizeItems = async (items) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw new Error('At least one product is required');
  }

  const productIds = [...new Set(items.map((item) => String(item.productId || '')))];
  if (productIds.some((id) => !mongoose.isValidObjectId(id))) {
    throw new Error('Select a valid product for every row');
  }
  const products = await Product.find({ _id: { $in: productIds }, isActive: { $ne: false } }).lean();
  const productById = new Map(products.map((product) => [product._id.toString(), product]));
  if (products.length !== productIds.length) {
    throw new Error('One or more selected products are no longer available');
  }
  const configuredTaxes = new Set(
    (await Product.distinct('gst', { isActive: { $ne: false }, gst: { $exists: true, $ne: '' } }))
      .map((tax) => String(tax).trim())
  );

  return items.map((item) => {
    const productId = String(item.productId || '');
    const product = productById.get(productId);
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unitPrice);
    const taxLabel = String(item.taxLabel || '').trim();
    const assetId = String(item.assetId || '').trim();
    const deliveryChallanId = String(item.deliveryChallanId || '').trim();
    if (!product) throw new Error('Select a valid product for every row');
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new Error('Product quantity must be greater than 0');
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 0) {
      throw new Error('Unit price must be a valid non-negative number');
    }
    if (taxLabel && !configuredTaxes.has(taxLabel)) {
      throw new Error('Select a tax option configured in the Product module');
    }
    if (assetId && !mongoose.isValidObjectId(assetId)) {
      throw new Error('The linked asset ID is invalid.');
    }
    if (deliveryChallanId && !mongoose.isValidObjectId(deliveryChallanId)) {
      throw new Error('The linked Delivery Challan ID is invalid.');
    }

    return {
      productId,
      productName: String(product.productName || '').trim(),
      description: String(item.description ?? product.description ?? ''),
      hsnSac: String(item.hsnSac ?? product.hsnSac ?? ''),
      quantity,
      uom: String(item.uom || ''),
      serialNumber: String(item.serialNumber || '').trim(),
      assetId: assetId || null,
      deliveryChallanId: deliveryChallanId || null,
      unitPrice,
      taxLabel,
      taxRate: parseTaxRate(taxLabel),
    };
  });
};

const processClosedReturn = async (record) => {
  if (record.status !== 'Close' || record.returnProcessed) return;
  record.returnProcessingStarted = true;
  await record.save();

  const resolvedItems = [];
  const resolvedAssetIds = new Set();
  for (const item of record.items) {
    if (!item.serialNumber) continue;
    if (item.quantity > 1) {
      throw new Error(`Serial-numbered return ${item.serialNumber} must have quantity 1 or less.`);
    }

    let asset = item.assetId ? await Asset.findById(item.assetId) : null;
    if (!asset) {
      const serial = new RegExp(`^${escapeRegex(item.serialNumber)}$`, 'i');
      const matches = await Asset.find({
        status: { $in: rentedAssetStatuses },
        $or: [{ serialNumber: serial }, { productSerialNumber: serial }],
      }).limit(2);
      if (matches.length > 1) {
        throw new Error(`Serial number ${item.serialNumber} matches multiple rented assets.`);
      }
      asset = matches[0] || null;
    }
    if (!asset) {
      throw new Error(`No rented asset was found for serial number ${item.serialNumber}.`);
    }
    const assetSerials = [asset.serialNumber, asset.productSerialNumber]
      .map((serial) => String(serial || '').trim().toLowerCase())
      .filter(Boolean);
    if (!assetSerials.includes(item.serialNumber.toLowerCase())) {
      throw new Error(`Serial number ${item.serialNumber} does not match the linked asset.`);
    }
    const isRetryForThisReturn = String(asset.lastReturnChallanId || '') === String(record._id);
    if (!isRetryForThisReturn
      && String(asset.customerName || '').trim().toLowerCase() !== record.customerName.trim().toLowerCase()) {
      throw new Error(`Serial number ${item.serialNumber} is not currently rented to ${record.customerName}.`);
    }
    if (resolvedAssetIds.has(String(asset._id))) {
      throw new Error(`Asset serial number ${item.serialNumber} appears more than once in this return.`);
    }
    resolvedAssetIds.add(String(asset._id));

    let deliveryChallanId = item.deliveryChallanId || asset.currentDCId || null;
    let deliveryChallan = deliveryChallanId
      ? await DeliveryChallan.findById(deliveryChallanId)
      : null;
    if (deliveryChallan && deliveryChallan.transactionType !== 'Rent') {
      throw new Error(`Delivery Challan ${deliveryChallan.challanNumber} is not a rental delivery.`);
    }
    const rentOutMovement = await AssetMovement.findOne({
      assetId: asset._id,
      $or: [
        { type: 'RENT_OUT' },
        { type: 'OUTWARD', outwardType: 'Rent' },
      ],
    }).sort({ movementDate: -1, createdAt: -1 });
    if (!deliveryChallanId && rentOutMovement?.deliveryChallanId) {
      deliveryChallanId = rentOutMovement.deliveryChallanId;
      deliveryChallan = await DeliveryChallan.findById(deliveryChallanId);
      if (deliveryChallan && deliveryChallan.transactionType !== 'Rent') {
        throw new Error(`Delivery Challan ${deliveryChallan.challanNumber} is not a rental delivery.`);
      }
    }
    if (!isRentedStatus(asset.status) && String(asset.lastReturnChallanId || '') !== String(record._id)) {
      throw new Error(`Serial number ${item.serialNumber} is no longer in a returnable rental state.`);
    }
    if (deliveryChallanId && !deliveryChallan) {
      throw new Error(`The original Delivery Challan for serial number ${item.serialNumber} no longer exists.`);
    }

    item.assetId = asset._id;
    item.deliveryChallanId = deliveryChallanId;
    resolvedItems.push({ item, asset, deliveryChallan, rentOutMovement });
  }

  await record.save();
  for (const { item, asset, deliveryChallan, rentOutMovement } of resolvedItems) {
    const existingMovement = await AssetMovement.findOne({
      returnChallanId: record._id,
      assetId: asset._id,
    }).lean();
    let updatedAsset = asset;
    if (!existingMovement && String(asset.lastReturnChallanId || '') !== String(record._id)) {
      const availableQuantity = Number(asset.availableQuantity ?? 0);
      const nextAvailableQuantity = Math.min(
        Number(asset.quantity || 0),
        availableQuantity + Number(item.quantity || 0)
      );
      const fullyReturned = nextAvailableQuantity >= Number(asset.quantity || 0);
      updatedAsset = await Asset.findOneAndUpdate(
        {
          _id: asset._id,
          status: { $in: rentedAssetStatuses },
          ...(asset.currentDCId ? { currentDCId: asset.currentDCId } : {}),
        },
        {
          $set: {
            status: fullyReturned ? 'available' : 'rented',
            availableQuantity: nextAvailableQuantity,
            lastReturnChallanId: record._id,
            lastReturnChallanNumber: record.rcNumber,
            ...(fullyReturned ? {
              customerName: '',
              customerId: '',
              currentOPFNo: '',
              currentDCNumber: '',
              rentStartDate: '',
              rentEndDate: '',
              documentNumber: '',
            } : {}),
          },
          ...(fullyReturned ? { $unset: { currentDCId: '' } } : {}),
        },
        { new: true }
      );
      if (!updatedAsset) {
        throw new Error(`Asset ${item.serialNumber} changed while the return was being processed.`);
      }
    }

    if (!existingMovement) {
      try {
        await AssetMovement.create({
          assetId: asset._id,
          assetName: asset.name || item.productName,
          type: 'RETURNED',
          outwardType: 'Rent',
          quantity: item.quantity,
          serialNumber: item.serialNumber,
          productSerialNumber: item.serialNumber,
          productModel: asset.productModel || '',
          productName: item.productName || asset.productName || asset.name,
          productDescription: item.description || asset.productDescription || asset.description || '',
          price: Number(item.unitPrice) || Number(asset.price) || 0,
          customerName: record.customerName,
          customerId: asset.customerId || '',
          documentNumber: deliveryChallan?.challanNumber || asset.documentNumber || '',
          deliveryChallanId: deliveryChallan?._id || null,
          dcNumber: deliveryChallan?.challanNumber || '',
          opfNo: deliveryChallan?.opfNo || asset.currentOPFNo || '',
          transactionType: 'Rent',
          fromStatus: 'rented',
          toStatus: updatedAsset.status,
          movementDate: record.rcDate,
          rentStartDate: asset.rentStartDate || '',
          rentEndDate: new Date(record.rcDate).toISOString().slice(0, 10),
          returnChallanId: record._id,
          returnChallanNumber: record.rcNumber,
          customerSnapshot: { name: record.customerName, contactPerson: record.contactPerson },
          performedBy: record.createdBy || 'System',
          performedById: record.createdById || '',
          reference: record.rcNumber,
          remarks: record.remarks || '',
        });
      } catch (error) {
        if (error?.code !== 11000) throw error;
      }
    }

    if (rentOutMovement) {
      rentOutMovement.rentEndDate = new Date(record.rcDate).toISOString().slice(0, 10);
      rentOutMovement.returnChallanNumber = record.rcNumber;
      await rentOutMovement.save();
    }
  }

  const deliveryChallanIds = [...new Set(resolvedItems
    .map(({ deliveryChallan }) => deliveryChallan?._id?.toString())
    .filter(Boolean))];
  for (const deliveryChallanId of deliveryChallanIds) {
    const deliveryChallan = await DeliveryChallan.findById(deliveryChallanId);
    if (!deliveryChallan) continue;
    const linkedAssetIds = deliveryChallan.items
      .filter((item) => item.assetId)
      .map((item) => String(item.assetId));
    if (!linkedAssetIds.length) continue;
    const returnedCount = await AssetMovement.countDocuments({
      deliveryChallanId: deliveryChallan._id,
      type: 'RETURNED',
      returnChallanId: { $exists: true, $ne: null },
    });
    const stillOutCount = await Asset.countDocuments({
      _id: { $in: linkedAssetIds },
      currentDCId: deliveryChallan._id,
    });
    deliveryChallan.deliveryStatus = returnedCount >= linkedAssetIds.length && stillOutCount === 0
      ? 'Returned'
      : 'Partial Return';
    await deliveryChallan.save();
  }

  record.returnProcessed = true;
  record.returnError = '';
  await record.save();
};

router.get('/customers', async (_req, res) => {
  try {
    const customerGroups = await Promise.all([
      Asset.aggregate([
        { $match: { customerName: { $exists: true, $ne: '' } } },
        { $group: { _id: '$customerName', contacts: { $addToSet: '$contactPerson' } } },
      ]),
      AssetMovement.aggregate([
        { $match: { customerName: { $exists: true, $ne: '' } } },
        { $group: { _id: '$customerName', contacts: { $addToSet: '$contactPerson' } } },
      ]),
    ]);
    const byName = new Map();
    for (const group of customerGroups.flat()) {
      const name = String(group._id || '').trim();
      if (!name) continue;
      const contacts = (group.contacts || [])
        .map((contact) => String(contact || '').trim())
        .filter((contact) => contact && contact !== name);
      byName.set(name, [...new Set([...(byName.get(name) || []), ...contacts])]);
    }
    const data = [...byName.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([name, contactPersons]) => ({ id: name, name, contactPersons }));
    return res.json(data);
  } catch (error) {
    console.error('Error fetching returned challan customers:', error);
    return res.status(500).json({ error: 'Failed to fetch customers' });
  }
});

router.get('/', async (_req, res) => {
  try {
    const records = await ReturnedChallan.find().sort({ rcDate: -1, createdAt: -1 }).lean();
    return res.json(await resolveInventoryCreatorNames(records.map(normalizeRecord)));
  } catch (error) {
    console.error('Error fetching returned challans:', error);
    return res.status(500).json({ error: 'Failed to fetch returned challans' });
  }
});

router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid returned challan ID' });
    }
    const record = await ReturnedChallan.findById(req.params.id).lean();
    if (!record) return res.status(404).json({ error: 'Returned challan not found' });
    return res.json(await resolveInventoryCreatorNames(normalizeRecord(record)));
  } catch (error) {
    console.error('Error fetching returned challan:', error);
    return res.status(500).json({ error: 'Failed to fetch returned challan' });
  }
});

router.post('/', async (req, res) => {
  let record;
  try {
    const fields = normalizeFields(req.body || {});
    validateFields(fields);
    const items = await normalizeItems(req.body?.items);
    const year = new Date(fields.rcDate).getFullYear();
    const sequence = await ReturnedChallanSequence.findByIdAndUpdate(
      `returned-challan-${year}`,
      { $inc: { value: 1 } },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    const rcNumber = `RC-${year}-${String(sequence.value).padStart(6, '0')}`;
    record = await ReturnedChallan.create({
      ...fields,
      items,
      rcNumber,
      ...inventoryCreatorFields(req),
    });
    await processClosedReturn(record);
    return res.status(201).json(normalizeRecord(record.toObject()));
  } catch (error) {
    console.error('Error creating returned challan:', error);
    if (record) {
      record.returnError = error.message || 'Return processing failed.';
      try {
        await record.save();
      } catch (saveError) {
        console.error('Failed to store returned challan processing error:', saveError);
      }
    }
    return res.status(record ? 409 : 400).json({
      error: error.message || 'Failed to create returned challan',
      ...(record ? { challan: normalizeRecord(record.toObject()) } : {}),
    });
  }
});

router.put('/:id', async (req, res) => {
  let record;
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid returned challan ID' });
    }
    const fields = normalizeFields(req.body || {});
    validateFields(fields);
    const items = await normalizeItems(req.body?.items);
    record = await ReturnedChallan.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Returned challan not found' });
    if (record.returnProcessed) {
      return res.status(409).json({ error: 'A processed return challan is a permanent history record and cannot be edited.' });
    }
    const wasAlreadyClosed = record.status === 'Close';
    const savedItemsBySerial = new Map(record.items.map((item) => [item.serialNumber.toLowerCase(), item]));
    for (const item of items) {
      const savedItem = savedItemsBySerial.get(item.serialNumber.toLowerCase());
      if (savedItem) {
        item.assetId = savedItem.assetId;
        item.deliveryChallanId = savedItem.deliveryChallanId;
      }
    }
    record.set({ ...fields, items });
    await record.save();
    if (!wasAlreadyClosed || record.returnProcessingStarted) {
      await processClosedReturn(record);
    }
    return res.json(await resolveInventoryCreatorNames(normalizeRecord(record.toObject())));
  } catch (error) {
    console.error('Error updating returned challan:', error);
    if (record) {
      record.returnError = error.message || 'Return processing failed.';
      try {
        await record.save();
      } catch (saveError) {
        console.error('Failed to store returned challan processing error:', saveError);
      }
    }
    return res.status(record ? 409 : 400).json({
      error: error.message || 'Failed to update returned challan',
      ...(record ? { challan: normalizeRecord(record.toObject()) } : {}),
    });
  }
});

router.delete('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ error: 'Invalid returned challan ID' });
    }
    const record = await ReturnedChallan.findById(req.params.id);
    if (!record) return res.status(404).json({ error: 'Returned challan not found' });
    if (record.returnProcessed || record.status === 'Close') {
      return res.status(409).json({ error: 'A closed return challan is a permanent history record and cannot be deleted.' });
    }
    await record.deleteOne();
    return res.json({ message: 'Returned challan deleted successfully' });
  } catch (error) {
    console.error('Error deleting returned challan:', error);
    return res.status(500).json({ error: 'Failed to delete returned challan' });
  }
});

export default router;
