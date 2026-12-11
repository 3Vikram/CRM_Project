const test = require('node:test');
const assert = require('node:assert/strict');
const { getEmployeePermissions } = require('../utils/employeePermissions');

test('selected modules grant module view independently from CRUD actions', () => {
  const permissions = getEmployeePermissions({
    crudOption: ['Create', 'Edit'],
    modulesOption: ['Dashboard', 'Contacts'],
  });

  assert.equal(permissions.dashboard, true);
  assert.deepEqual(permissions.contacts, {
    view: true,
    create: true,
    edit: true,
    delete: false,
  });
  assert.deepEqual(permissions.leads, {
    view: false,
    create: false,
    edit: false,
    delete: false,
  });
});

test('module names normalize to the route permission keys', () => {
  const permissions = getEmployeePermissions({
    crudOption: ['View'],
    modulesOption: ['Mail Campaign', 'Quotations', 'Company Profiles'],
  });

  assert.equal(permissions.mailCampaign.view, true);
  assert.equal(permissions.quotations.view, true);
  assert.equal(permissions.companyProfiles.view, true);
  assert.equal(permissions.activities.view, false);
});

test('legacy update CRUD label continues to grant edit permission', () => {
  const permissions = getEmployeePermissions({
    crudOption: ['Update'],
    modulesOption: ['Contacts'],
  });

  assert.equal(permissions.contacts.edit, true);
  assert.equal(permissions.contacts.create, false);
});
