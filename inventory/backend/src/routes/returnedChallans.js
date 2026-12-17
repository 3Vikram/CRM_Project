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
  customerId: String(body.customerId || '').trim(),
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
      productModel: String(item.productModel || product.productModel || '').trim(),
      description: String(item.description ?? product.description ?? ''),
      hsnSac: String(item.hsnSac ?? product.hsnSac ?? ''),
      quantity,
      uom: String(item.uom || ''),
      serialNumber: String(item.serialNumber || '').trim(),
      condition: String(item.condition || '').trim(),
      assetId: assetId || null,
      deliveryChallanId: deliveryChallanId || null,
      unitPrice,
      taxLabel,
      taxRate: parseTaxRate(taxLabel),
    };
  });
};

const processClosedReturn = async (record, session) => {
  if (record.status !== 'Close' || record.returnProcessed) return;
  record.returnProcessingStarted = true;
  await record.save({ session });

  const resolvedItems = [];
  const resolvedAssetIds = new Set();
  for (const item of record.items) {
    if (!item.serialNumber) continue;
    if (item.quantity > 1) {
      throw new Error(`Serial-numbered return ${item.serialNumber} must have quantity 1 or less.`);
    }

    let asset = item.assetId ? await Asset.findById(item.assetId).session(session) : null;
    if (!asset) {
      const serial = new RegExp(`^${escapeRegex(item.serialNumber)}$`, 'i');
      const matches = await Asset.find({
        status: { $in: rentedAssetStatuses },
        $or: [{ serialNumber: serial }, { productSerialNumber: serial }],
      }).limit(2).session(session);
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

    let deliveryChallanId = asset.currentDCId || item.deliveryChallanId || null;
    if (item.deliveryChallanId && asset.currentDCId
      && String(item.deliveryChallanId) !== String(asset.currentDCId)) {
      throw new Error(`The selected Delivery Challan is no longer the active rental for ${item.serialNumber}.`);
    }
    let deliveryChallan = deliveryChallanId
      ? await DeliveryChallan.findById(deliveryChallanId).session(session)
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
    }).sort({ movementDate: -1, createdAt: -1 }).session(session);
    if (item.deliveryChallanId && rentOutMovement?.deliveryChallanId
      && String(item.deliveryChallanId) !== String(rentOutMovement.deliveryChallanId)) {
      throw new Error(`The selected Delivery Challan is not the active rental for ${item.serialNumber}.`);
    }
    if (!deliveryChallanId && rentOutMovement?.deliveryChallanId) {
      deliveryChallanId = rentOutMovement.deliveryChallanId;
      deliveryChallan = await DeliveryChallan.findById(deliveryChallanId).session(session);
      if (deliveryChallan && deliveryChallan.transactionType !== 'Rent') {
        throw new Error(`Delivery Challan ${deliveryChallan.challanNumber} is not a rental delivery.`);
      }
    }
    if (deliveryChallanId) {
      const previousReturn = await AssetMovement.findOne({
        assetId: asset._id,
        deliveryChallanId,
        type: 'RETURNED',
        returnChallanId: { $exists: true, $ne: null },
      }).session(session).lean();
      if (previousReturn && String(previousReturn.returnChallanId) !== String(record._id)) {
        throw new Error(`The active rental for ${item.serialNumber} already has a Return Challan.`);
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

  await record.save({ session });
  for (const { item, asset, deliveryChallan, rentOutMovement } of resolvedItems) {
    const existingMovement = await AssetMovement.findOne({
      returnChallanId: record._id,
      assetId: asset._id,
    }).session(session).lean();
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
        { new: true, session }
      );
      if (!updatedAsset) {
        throw new Error(`Asset ${item.serialNumber} changed while the return was being processed.`);
      }
    }

    if (!existingMovement) {
      try {
        await AssetMovement.create([{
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
        }], { session });
      } catch (error) {
        if (error?.code !== 11000) throw error;
      }
    }

    if (rentOutMovement) {
      rentOutMovement.rentEndDate = new Date(record.rcDate).toISOString().slice(0, 10);
      rentOutMovement.returnChallanNumber = record.rcNumber;
      await rentOutMovement.save({ session });
    }
  }

  const deliveryChallanIds = [...new Set(resolvedItems
    .map(({ deliveryChallan }) => deliveryChallan?._id?.toString())
    .filter(Boolean))];
  for (const deliveryChallanId of deliveryChallanIds) {
    const deliveryChallan = await DeliveryChallan.findById(deliveryChallanId).session(session);
    if (!deliveryChallan) continue;
    const linkedAssetIds = deliveryChallan.items
      .filter((item) => item.assetId)
      .map((item) => String(item.assetId));
    if (!linkedAssetIds.length) continue;
    const returnedCount = await AssetMovement.countDocuments({
      deliveryChallanId: deliveryChallan._id,
      type: 'RETURNED',
      returnChallanId: { $exists: true, $ne: null },
    }).session(session);
    const stillOutCount = await Asset.countDocuments({
      _id: { $in: linkedAssetIds },
      currentDCId: deliveryChallan._id,
    }).session(session);
    deliveryChallan.deliveryStatus = returnedCount >= linkedAssetIds.length && stillOutCount === 0
      ? 'Returned'
      : 'Partial Return';
    await deliveryChallan.save({ session });
  }

  record.returnProcessed = true;
  record.returnError = '';
  await record.save({ session });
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

router.get('/for-asset/:assetId', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.assetId)) {
      return res.status(400).json({ error: 'Invalid asset ID' });
    }

    const asset = await Asset.findById(req.params.assetId).lean();
    if (!asset) return res.status(404).json({ error: 'Asset not found' });
    if (!isRentedStatus(asset.status)) {
      return res.status(409).json({ error: 'This asset is not currently in Rent Out.' });
    }

    const rentOutMovement = await AssetMovement.findOne({
      assetId: asset._id,
      $or: [{ type: 'RENT_OUT' }, { type: 'OUTWARD', outwardType: 'Rent' }],
    }).sort({ movementDate: -1, createdAt: -1 }).lean();
    const deliveryChallanId = asset.currentDCId || rentOutMovement?.deliveryChallanId || null;
    const deliveryChallan = deliveryChallanId
      ? await DeliveryChallan.findById(deliveryChallanId).lean()
      : null;
    if (deliveryChallan && deliveryChallan.transactionType !== 'Rent') {
      return res.status(409).json({ error: 'The asset is not linked to an active rental Delivery Challan.' });
    }
    if (!deliveryChallan && !rentOutMovement) {
      return res.status(409).json({ error: 'The original rental transaction could not be found.' });
    }

    const serialNumber = String(asset.productSerialNumber || asset.serialNumber || '').trim();
    if (!serialNumber) {
      return res.status(409).json({ error: 'The rented asset has no serial number and cannot be returned through this workflow.' });
    }
    const challanItem = deliveryChallan?.items.find((item) =>
      String(item.assetId || '') === String(asset._id)
      || String(item.serialNumber || '').trim().toLowerCase() === serialNumber.toLowerCase()
    );
    const productId = String(asset.productId || challanItem?.productId || '');
    const product = productId && mongoose.isValidObjectId(productId)
      ? await Product.findById(productId).lean()
      : null;

    return res.json({
      assetId: String(asset._id),
      productId,
      productName: asset.productName || asset.name || challanItem?.productName || product?.productName || '',
      productModel: asset.productModel || challanItem?.productModel || product?.productModel || '',
      description: asset.productDescription || asset.description || challanItem?.description || product?.description || '',
      hsnSac: asset.hsnSac || product?.hsnSac || '',
      serialNumber,
      customerName: asset.customerName || deliveryChallan?.customerName || rentOutMovement?.customerName || '',
      customerId: asset.customerId || deliveryChallan?.customerId || rentOutMovement?.customerId || '',
      contactPerson: deliveryChallan?.contactPerson || rentOutMovement?.customerSnapshot?.contactPerson || '',
      deliveryChallanId: deliveryChallan ? String(deliveryChallan._id) : '',
      dcNumber: deliveryChallan?.challanNumber || rentOutMovement?.dcNumber || asset.currentDCNumber || asset.documentNumber || '',
      opfNo: deliveryChallan?.opfNo || rentOutMovement?.opfNo || asset.currentOPFNo || '',
      transactionType: deliveryChallan?.transactionType || rentOutMovement?.transactionType || 'Rent',
      rentStartDate: asset.rentStartDate || rentOutMovement?.rentStartDate || '',
      rentEndDate: asset.rentEndDate || '',
      rentalAmount: Number(rentOutMovement?.price ?? challanItem?.unitPrice ?? asset.price) || 0,
      quantity: 1,
      uom: challanItem?.uom || '',
      taxLabel: product?.gst || '',
    });
  } catch (error) {
    console.error('Error fetching returned challan asset details:', error);
    return res.status(500).json({ error: 'Failed to fetch rental transaction details' });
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
  const isClosedSubmission = String(req.body?.status || 'Open') === 'Close';
  try {
    const fields = normalizeFields(req.body || {});
    validateFields(fields);
    const items = await normalizeItems(req.body?.items);
    const year = new Date(fields.rcDate).getFullYear();
    if (isClosedSubmission) {
      const session = await mongoose.startSession();
      try {
        await session.withTransaction(async () => {
          const sequence = await ReturnedChallanSequence.findByIdAndUpdate(
            `returned-challan-${year}`,
            { $inc: { value: 1 } },
            { new: true, upsert: true, setDefaultsOnInsert: true, session }
          );
          const rcNumber = `RC-${year}-${String(sequence.value).padStart(6, '0')}`;
          [record] = await ReturnedChallan.create([{
            ...fields,
            items,
            rcNumber,
            ...inventoryCreatorFields(req),
          }], { session });
          await processClosedReturn(record, session);
        });
      } finally {
        await session.endSession();
      }
    } else {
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
    }
    return res.status(201).json(normalizeRecord(record.toObject()));
  } catch (error) {
    console.error('Error creating returned challan:', error);
    if (record && !isClosedSubmission) {
      record.returnError = error.message || 'Return processing failed.';
      try {
        await record.save();
      } catch (saveError) {
        console.error('Failed to store returned challan processing error:', saveError);
      }
    }
    return res.status(record ? 409 : 400).json({
      error: error.message || 'Failed to create returned challan',
      ...(record && !isClosedSubmission ? { challan: normalizeRecord(record.toObject()) } : {}),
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
    if (fields.status === 'Close') {
      const session = await mongoose.startSession();
      let updatedRecord = null;
      let recordNotFound = false;
      try {
        await session.withTransaction(async () => {
          updatedRecord = await ReturnedChallan.findById(req.params.id).session(session);
          if (!updatedRecord) {
            recordNotFound = true;
            return;
          }
          if (updatedRecord.returnProcessed) {
            throw new Error('A processed return challan is a permanent history record and cannot be edited.');
          }
          const wasAlreadyClosed = updatedRecord.status === 'Close';
          const savedItemsBySerial = new Map(
            updatedRecord.items.map((item) => [item.serialNumber.toLowerCase(), item])
          );
          for (const item of items) {
            const savedItem = savedItemsBySerial.get(item.serialNumber.toLowerCase());
            if (savedItem) {
              item.assetId = savedItem.assetId;
              item.deliveryChallanId = savedItem.deliveryChallanId;
            }
          }
          updatedRecord.set({ ...fields, items });
          await updatedRecord.save({ session });
          if (!wasAlreadyClosed || updatedRecord.returnProcessingStarted) {
            await processClosedReturn(updatedRecord, session);
          }
        });
      } catch (error) {
        console.error('Error updating returned challan:', error);
        return res.status(409).json({ error: error.message || 'Unable to process returned challan' });
      } finally {
        await session.endSession();
      }
      if (recordNotFound) return res.status(404).json({ error: 'Returned challan not found' });
      return res.json(await resolveInventoryCreatorNames(normalizeRecord(updatedRecord.toObject())));
    }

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
