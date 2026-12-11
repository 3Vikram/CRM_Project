const bcrypt = require('bcryptjs');
const Employee = require('../models/Employee');
const Counter = require('../models/Counter');
const { DEFAULT_PAGE_SIZE, parsePagination, normalizeSort, regexFromSearch, escapeRegex } = require('../utils/queryUtils');
const { creatorFields, resolveCreatorNames } = require('../utils/accessScope');
const { getEmployeePermissions } = require('../utils/employeePermissions');

const duplicateEmployeeResponses = {
  email: {
    code: 'DUPLICATE_EMPLOYEE_EMAIL',
    message: 'An employee account with this email address already exists. Please use a different email address.',
  },
  employeeId: {
    code: 'DUPLICATE_EMPLOYEE_ID',
    message: 'This Official Employee ID is already registered. Please enter a different Employee ID.',
  },
  conflict: {
    code: 'EMPLOYEE_CONFLICT',
    message: 'The employee record conflicts with existing data. Please review the details and try again.',
  },
};

const duplicateEmployeeField = (error) => {
  const fields = Object.keys(error.keyPattern || error.keyValue || {});
  if (fields.includes('email') || /email_1/.test(error.message || '')) return 'email';
  if (
    fields.includes('employeeCode')
    || fields.includes('officialEmployeeId')
    || /(?:employeeCode|officialEmployeeId)_1/.test(error.message || '')
  ) {
    return 'employeeId';
  }
  return null;
};

const normalizeSelections = (value) => (
  (Array.isArray(value) ? value : value ? [value] : [])
    .map((item) => String(item).trim().toLowerCase().replace(/[^a-z0-9]/g, ''))
    .filter(Boolean)
    .sort()
);

const sameSelections = (first, second) => (
  JSON.stringify(normalizeSelections(first)) === JSON.stringify(normalizeSelections(second))
);

const logEmployeePermissionSave = (operation, employee) => {
  if (process.env.NODE_ENV === 'production') return;

  const permissions = getEmployeePermissions(employee);
  console.debug(`[Sales employee ${operation} permission diagnostic]`, {
    moduleSelectionType: Array.isArray(employee.modulesOption) ? 'array' : typeof employee.modulesOption,
    crudSelectionType: Array.isArray(employee.crudOption) ? 'array' : typeof employee.crudOption,
    modulesOption: employee.modulesOption || [],
    crudOption: employee.crudOption || [],
    dashboard: permissions.dashboard,
    viewModules: Object.entries(permissions)
      .filter(([moduleName, value]) => moduleName !== 'dashboard' && value?.view === true)
      .map(([moduleName]) => moduleName),
  });
};

const normaliseEmployeePayload = (body = {}) => {
  const payload = {};
  Object.entries(body || {}).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    if (typeof value === 'string') {
      const trimmed = value.trim();
      if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
        try {
          payload[key] = JSON.parse(trimmed);
          return;
        } catch (_error) {
          payload[key] = value;
          return;
        }
      }
    }
    payload[key] = value;
  });

  const employeeName = payload.employeeName || payload.fullName || '';
  const employeeCode = payload.employeeCode || payload.officialEmployeeId || '';
  const email = payload.email || payload.emailId || '';
  const phone = payload.phone || payload.contactNo || '';
  const crudOption = Array.isArray(payload.crudOption) ? payload.crudOption : (payload.crudOption ? [payload.crudOption] : []);
  const modulesOption = Array.isArray(payload.modulesOption) ? payload.modulesOption : (payload.modulesOption ? [payload.modulesOption] : []);

  const next = {
    employeeCode: employeeCode ? String(employeeCode).trim().toUpperCase() : undefined,
    officialEmployeeId: employeeCode ? String(employeeCode).trim().toUpperCase() : '',
    employeeName: employeeName ? String(employeeName).trim() : '',
    fullName: employeeName ? String(employeeName).trim() : '',
    email: email ? String(email).trim().toLowerCase() : '',
    phone: phone ? String(phone).trim() : '',
    contactNo: phone ? String(phone).trim() : '',
    designation: payload.designation ? String(payload.designation).trim() : '',
    department: payload.department ? String(payload.department).trim() : 'Sales',
    role: payload.role ? String(payload.role).trim() : 'Sales Executive',
    status: payload.status ? String(payload.status).trim() : 'Active',
    joiningDate: payload.joiningDate || payload.dateOfJoin || new Date(),
    dateOfJoin: payload.dateOfJoin || payload.joiningDate || null,
    dateOfBirth: payload.dateOfBirth || null,
    employeeType: payload.employeeType ? String(payload.employeeType).trim() : '',
    reportingTo: payload.reportingTo ? String(payload.reportingTo).trim() : '',
    orderApprovalTo: payload.orderApprovalTo ? String(payload.orderApprovalTo).trim() : '',
    branchCode: payload.branchCode ? String(payload.branchCode).trim() : '',
    crudOption,
    modulesOption,
    address: payload.address ? String(payload.address).trim() : '',
    notes: payload.notes ? String(payload.notes).trim() : '',
    createdBy: payload.createdBy ? String(payload.createdBy).trim() : 'Admin',
    createdById: payload.createdById ? String(payload.createdById).trim() : '',
    permissions: getEmployeePermissions({ crudOption, modulesOption }),
  };

  if (payload.password) {
    next.password = String(payload.password);
  }

  return next;
};

const generateEmployeeCode = async () => {
  const counter = await Counter.findOneAndUpdate(
    { name: 'employeeSequence' },
    { $inc: { value: 1 } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );

  if (!counter || !Number.isSafeInteger(counter.value)) {
    throw new Error('Failed to generate employee code.');
  }

  return `EMP-${String(counter.value).padStart(4, '0')}`;
};

const hashEmployeePassword = async (password) => {
  if (!password) return '';
  return bcrypt.hash(password, 10);
};

const serializeEmployee = (employee) => {
  const source = employee && employee.toObject ? employee.toObject() : employee || {};
  const crudOption = Array.isArray(source.crudOption) ? source.crudOption : [];
  const modulesOption = Array.isArray(source.modulesOption) ? source.modulesOption : [];
  return {
    _id: source._id ? String(source._id) : '',
    employeeCode: source.employeeCode || '',
    employeeName: source.employeeName || '',
    fullName: source.fullName || source.employeeName || '',
    email: source.email || '',
    phone: source.phone || '',
    contactNo: source.contactNo || source.phone || '',
    designation: source.designation || '',
    department: source.department || 'Sales',
    role: source.role || 'Sales Executive',
    status: source.status || 'Active',
    joiningDate: source.joiningDate || null,
    dateOfJoin: source.dateOfJoin || null,
    dateOfBirth: source.dateOfBirth || null,
    employeeType: source.employeeType || '',
    reportingTo: source.reportingTo || '',
    orderApprovalTo: source.orderApprovalTo || '',
    branchCode: source.branchCode || '',
    address: source.address || '',
    notes: source.notes || '',
    createdBy: source.createdBy || 'Admin',
    createdById: source.createdById || '',
    crudOption,
    modulesOption,
    permissions: getEmployeePermissions({ crudOption, modulesOption }),
    createdAt: source.createdAt || null,
    updatedAt: source.updatedAt || null,
  };
};

exports.getEmployees = async (req, res) => {
  try {
    const {
      page = 1,
      limit = DEFAULT_PAGE_SIZE,
      sortBy = 'createdAt',
      sortOrder = 'desc',
      search = '',
      role = '',
      status = '',
      department = '',
    } = req.query;

    const query = {};
    const searchValue = regexFromSearch(search);
    if (searchValue) {
      query.$or = [
        { employeeName: searchValue },
        { email: searchValue },
        { employeeCode: searchValue },
        { designation: searchValue },
        { department: searchValue },
      ];
    }

    if (role) query.role = new RegExp(`^${escapeRegex(role)}$`, 'i');
    if (status) query.status = new RegExp(`^${escapeRegex(status)}$`, 'i');
    if (department) query.department = new RegExp(`^${escapeRegex(department)}$`, 'i');

    const { page: pageNum, limit: limitNum, skip } = parsePagination({ page, limit });
    const sortOptions = normalizeSort(sortBy, sortOrder, ['createdAt', 'employeeName', 'employeeCode', 'role', 'department', 'status']);

    const [employees, total] = await Promise.all([
      Employee.find(query).sort(sortOptions).skip(skip).limit(limitNum).lean(),
      Employee.countDocuments(query),
    ]);

    res.status(200).json({
      success: true,
      data: await resolveCreatorNames(employees.map(serializeEmployee)),
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message || 'Unable to load employees.' });
  }
};

exports.getEmployeeById = async (req, res) => {
  try {
    const employee = await Employee.findById(req.params.id).lean();
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    res.status(200).json({ success: true, data: await resolveCreatorNames(serializeEmployee(employee)) });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message || 'Unable to load employee.' });
  }
};

exports.createEmployee = async (req, res) => {
  try {
    if (req.user?.role !== 'admin' && (
      normalizeSelections(req.body?.crudOption).length > 0
      || normalizeSelections(req.body?.modulesOption).length > 0
    )) {
      return res.status(403).json({
        success: false,
        message: 'Only an administrator can assign employee module permissions.',
      });
    }

    const employeeInput = req.user?.role === 'admin'
      ? req.body
      : { ...req.body, crudOption: [], modulesOption: [] };
    const payload = normaliseEmployeePayload(employeeInput);
    Object.assign(payload, creatorFields(req));
    if (!payload.employeeName || !payload.email) {
      return res.status(400).json({ success: false, message: 'Employee name and email are required.' });
    }
    if (!payload.password || !String(payload.password).trim()) {
      return res.status(400).json({ success: false, message: 'Employee password is required.' });
    }

    const [existingEmail, existingEmployeeId] = await Promise.all([
      Employee.exists({ email: payload.email }),
      payload.officialEmployeeId
        ? Employee.exists({
          $or: [
            { employeeCode: payload.employeeCode },
            { officialEmployeeId: payload.officialEmployeeId },
          ],
        })
        : Promise.resolve(null),
    ]);

    if (existingEmail) {
      return res.status(409).json({ success: false, ...duplicateEmployeeResponses.email });
    }
    if (existingEmployeeId) {
      return res.status(409).json({ success: false, ...duplicateEmployeeResponses.employeeId });
    }

    payload.passwordHash = await hashEmployeePassword(payload.password);
    payload.passwordSalt = '';
    delete payload.password;

    if (!payload.employeeCode) {
      payload.employeeCode = await generateEmployeeCode();
    }

    const employee = await Employee.create(payload);
    logEmployeePermissionSave('create', employee);
    res.status(201).json({ success: true, message: 'Employee created successfully.', data: serializeEmployee(employee) });
  } catch (error) {
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((item) => item.message);
      return res.status(400).json({ success: false, message: messages.join(', ') });
    }
    if (error.code === 11000) {
      const duplicateField = duplicateEmployeeField(error);
      return res.status(409).json({
        success: false,
        ...(duplicateField ? duplicateEmployeeResponses[duplicateField] : duplicateEmployeeResponses.conflict),
      });
    }
    res.status(500).json({ success: false, message: error.message || 'Unable to create employee.' });
  }
};

exports.updateEmployee = async (req, res) => {
  try {
    let employeeInput = req.body;
    if (req.user?.role !== 'admin') {
      const currentEmployee = await Employee.findById(req.params.id)
        .select('crudOption modulesOption role status')
        .lean();
      if (!currentEmployee) {
        return res.status(404).json({ success: false, message: 'Employee not found.' });
      }

      const submittedPermissions = normaliseEmployeePayload(req.body);
      if (
        (
          Object.prototype.hasOwnProperty.call(req.body, 'crudOption')
          && !sameSelections(submittedPermissions.crudOption, currentEmployee.crudOption)
        )
        || (
          Object.prototype.hasOwnProperty.call(req.body, 'modulesOption')
          && !sameSelections(submittedPermissions.modulesOption, currentEmployee.modulesOption)
        )
      ) {
        return res.status(403).json({
          success: false,
          message: 'Only an administrator can change employee module permissions.',
        });
      }

      employeeInput = {
        ...req.body,
        crudOption: currentEmployee.crudOption,
        modulesOption: currentEmployee.modulesOption,
        role: currentEmployee.role,
        status: currentEmployee.status,
      };
    }

    const payload = normaliseEmployeePayload(employeeInput);
    delete payload.createdBy;
    delete payload.createdById;
    if (!payload.employeeName || !payload.email) {
      return res.status(400).json({ success: false, message: 'Employee name and email are required.' });
    }

    if (payload.password) {
      payload.passwordHash = await hashEmployeePassword(payload.password);
      payload.passwordSalt = '';
      delete payload.password;
    }

    const employee = await Employee.findByIdAndUpdate(req.params.id, payload, { new: true, runValidators: true });
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    logEmployeePermissionSave('update', employee);
    res.status(200).json({ success: true, message: 'Employee updated successfully.', data: serializeEmployee(employee) });
  } catch (error) {
    if (error.name === 'ValidationError') {
      const messages = Object.values(error.errors).map((item) => item.message);
      return res.status(400).json({ success: false, message: messages.join(', ') });
    }
    if (error.code === 11000) {
      return res.status(409).json({ success: false, message: 'An employee with this email or code already exists.' });
    }
    res.status(500).json({ success: false, message: error.message || 'Unable to update employee.' });
  }
};

exports.deleteEmployee = async (req, res) => {
  try {
    const employee = await Employee.findByIdAndDelete(req.params.id);
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found.' });
    }

    res.status(200).json({ success: true, message: 'Employee deleted successfully.' });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message || 'Unable to delete employee.' });
  }
};

module.exports = {
  getEmployees: exports.getEmployees,
  getEmployeeById: exports.getEmployeeById,
  createEmployee: exports.createEmployee,
  updateEmployee: exports.updateEmployee,
  deleteEmployee: exports.deleteEmployee,
};
