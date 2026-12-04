import test from 'node:test';
import assert from 'node:assert/strict';
import { Asset } from '../src/models/Asset.js';
import { AssetMovement } from '../src/models/AssetMovement.js';
import router from '../src/routes/inventory.js';

const outwardHandler = router.stack
  .find((layer) => layer.route?.path === '/outward')
  .route.stack[0].handle;

const runOutwardRequests = async (assets, requests) => {
  const savedMovements = [];
  const originalFindById = Asset.findById;
  const originalMovementSave = AssetMovement.prototype.save;
  Asset.findById = async (id) => assets.get(String(id)) || null;
  AssetMovement.prototype.save = async function saveMovement() {
    savedMovements.push(this);
    return this;
  };

  try {
    for (const body of requests) {
      const response = {
        statusCode: 200,
        status(code) {
          this.statusCode = code;
          return this;
        },
        json(payload) {
          this.body = payload;
          return this;
        },
      };

      await outwardHandler({
        body,
        inventoryUser: { name: 'Test User', id: 'test-user' },
      }, response);
      assert.equal(response.statusCode, 201);
    }
  } finally {
    Asset.findById = originalFindById;
    AssetMovement.prototype.save = originalMovementSave;
  }

  return savedMovements;
};

const makeAsset = (id, description) => ({
  _id: id,
  assetId: `ASSET-${id.slice(-4)}`,
  name: `Asset ${id.slice(-4)}`,
  productName: `Asset ${id.slice(-4)}`,
  productDescription: description,
  description,
  serialNumber: `SERIAL-${id.slice(-4)}`,
  productSerialNumber: `SERIAL-${id.slice(-4)}`,
  productModel: 'Model',
  status: 'available',
  quantity: 1,
  availableQuantity: 1,
  save: async () => {},
});

const outwardRequest = (assetId, productDescription) => ({
  assetId,
  assetName: `Asset ${assetId.slice(-4)}`,
  customerId: 'sales-customer-id',
  customerName: 'Customer',
  outwardType: 'Rent',
  quantity: 1,
  rentStartDate: '2026-01-01',
  productDescription,
});

test('outward saves each selected asset description independently', async () => {
  const ids = [
    '64b000000000000000000001',
    '64b000000000000000000002',
    '64b000000000000000000003',
    '64b000000000000000000006',
  ];
  const assets = new Map([
    [ids[0], makeAsset(ids[0], 'Original one')],
    [ids[1], makeAsset(ids[1], 'Original two')],
    [ids[2], makeAsset(ids[2], 'Original three')],
    [ids[3], makeAsset(ids[3], 'Not selected')],
  ]);
  const movements = await runOutwardRequests(assets, [
    outwardRequest(ids[0], 'Updated one'),
    outwardRequest(ids[1], 'Original two'),
    outwardRequest(ids[2], 'Updated three'),
  ]);

  assert.equal(assets.get(ids[0]).productDescription, 'Updated one');
  assert.equal(assets.get(ids[0]).description, 'Updated one');
  assert.equal(assets.get(ids[1]).productDescription, 'Original two');
  assert.equal(assets.get(ids[1]).description, 'Original two');
  assert.equal(assets.get(ids[2]).productDescription, 'Updated three');
  assert.equal(assets.get(ids[2]).description, 'Updated three');
  assert.equal(assets.get(ids[3]).productDescription, 'Not selected');
  assert.ok(ids.slice(0, 3).every((id) => assets.get(id).customerId === 'sales-customer-id'));
  assert.deepEqual(movements.map((movement) => String(movement.assetId)), ids.slice(0, 3));
  assert.deepEqual(movements.map((movement) => movement.productDescription), ['Updated one', 'Original two', 'Updated three']);
  assert.deepEqual(movements.map((movement) => movement.customerId), ['sales-customer-id', 'sales-customer-id', 'sales-customer-id']);
});

test('outward preserves an explicitly cleared description and leaves omitted descriptions unchanged', async () => {
  const clearedId = '64b000000000000000000004';
  const omittedId = '64b000000000000000000005';
  const assets = new Map([
    [clearedId, makeAsset(clearedId, 'Clear this')],
    [omittedId, makeAsset(omittedId, 'Keep this')],
  ]);
  await runOutwardRequests(assets, [
    outwardRequest(clearedId, ''),
    { ...outwardRequest(omittedId), productDescription: undefined },
  ]);

  assert.equal(assets.get(clearedId).productDescription, '');
  assert.equal(assets.get(clearedId).description, '');
  assert.equal(assets.get(omittedId).productDescription, 'Keep this');
  assert.equal(assets.get(omittedId).description, 'Keep this');
});
