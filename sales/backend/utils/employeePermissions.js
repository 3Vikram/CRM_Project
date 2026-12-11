const employeeModuleLabels = {
  customers: 'Customer',
  contacts: 'Contact',
  leads: 'Lead',
  activities: 'Activity',
  mailCampaign: 'Mail Campaign',
  suppliers: 'Supplier',
  quotations: 'Quotation',
  opf: 'OPF',
  calendar: 'Calendar',
  funnels: 'Funnel',
  renewals: 'Renewals',
  reports: 'Report',
  dataAdmin: 'Data Admin',
  employees: 'Employees',
  companyProfiles: 'Company Profiles',
  inventory: 'Inventory',
  purchaseOrders: 'Purchase Orders',
  dcTracking: 'DC Tracking',
  billSale: 'Bill Sale',
};

const normalizeOption = (value) => String(value).trim().toLowerCase().replace(/[^a-z0-9]/g, '');

const toSelectionSet = (values) => new Set(
  (Array.isArray(values) ? values : values ? [values] : []).map(normalizeOption)
);

const getEmployeePermissions = (employee = {}) => {
  const selectedModules = toSelectionSet(employee.modulesOption);
  const selectedCrud = toSelectionSet(employee.crudOption);
  const hasCrud = (...actions) => actions.some((action) => selectedCrud.has(action));
  const hasModule = (moduleName, label = moduleName) => (
    selectedModules.has(normalizeOption(moduleName))
    || selectedModules.has(normalizeOption(label))
  );
  const permissions = {
    dashboard: hasModule('dashboard'),
  };

  Object.entries(employeeModuleLabels).forEach(([moduleName, label]) => {
    const moduleSelected = hasModule(moduleName, label);
    permissions[moduleName] = {
      view: moduleSelected,
      create: moduleSelected && hasCrud('create'),
      edit: moduleSelected && hasCrud('edit', 'update'),
      delete: moduleSelected && hasCrud('delete'),
    };
  });

  return permissions;
};

module.exports = { getEmployeePermissions };
