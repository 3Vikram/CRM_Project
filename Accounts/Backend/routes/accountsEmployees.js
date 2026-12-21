const express = require('express');
const AccountsEmployee = require('../models/AccountsEmployee');
const { hashAccountsPassword } = require('../utils/accountsEmployeePassword');

const router = express.Router();
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const passwordByteLength = (password) => Buffer.byteLength(password, 'utf8');

function toPublicEmployee(employee) {
  return {
    _id: employee.id || String(employee._id),
    employeeName: employee.employeeName,
    email: employee.email,
    isActive: employee.isActive,
    createdAt: employee.createdAt,
    updatedAt: employee.updatedAt,
  };
}

function validateEmployeeName(value) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 120;
}

function validateEmail(value) {
  return typeof value === 'string'
    && value.trim().length <= 254
    && emailPattern.test(value.trim());
}

function validatePassword(value) {
  return typeof value === 'string'
    && value.length >= 8
    && passwordByteLength(value) <= 72;
}

router.get('/', async (_req, res) => {
  try {
    const employees = await AccountsEmployee.find().sort({ employeeName: 1 });
    return res.json({ data: employees.map(toPublicEmployee) });
  } catch (error) {
    console.error('[Accounts] Unable to load employees:', error.message);
    return res.status(500).json({ error: 'Unable to load Accounts employees.' });
  }
});

router.post('/', async (req, res) => {
  const employeeName = typeof req.body?.employeeName === 'string'
    ? req.body.employeeName.trim()
    : '';
  const email = typeof req.body?.email === 'string'
    ? req.body.email.trim().toLowerCase()
    : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!validateEmployeeName(employeeName) || !validateEmail(email) || !validatePassword(password)) {
    return res.status(400).json({
      error: 'Enter a name, valid email, and password between 8 and 72 bytes.',
    });
  }

  try {
    const employee = await AccountsEmployee.create({
      employeeName,
      email,
      passwordHash: await hashAccountsPassword(password),
    });
    return res.status(201).json({ data: toPublicEmployee(employee) });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: 'An Accounts employee already uses this email.' });
    }
    console.error('[Accounts] Unable to create employee:', error.message);
    return res.status(500).json({ error: 'Unable to create Accounts employee.' });
  }
});

router.put('/:id', async (req, res) => {
  const updates = {};
  const body = req.body || {};

  if (Object.hasOwn(body, 'employeeName')) {
    if (!validateEmployeeName(body.employeeName)) {
      return res.status(400).json({ error: 'Enter a valid employee name.' });
    }
    updates.employeeName = body.employeeName.trim();
  }
  if (Object.hasOwn(body, 'email')) {
    if (!validateEmail(body.email)) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }
    updates.email = body.email.trim().toLowerCase();
  }
  if (Object.hasOwn(body, 'password') && body.password !== '') {
    if (!validatePassword(body.password)) {
      return res.status(400).json({ error: 'Password must be between 8 and 72 bytes.' });
    }
  }

  const hasPasswordChange = Object.hasOwn(body, 'password') && body.password !== '';
  if (Object.keys(updates).length === 0 && !hasPasswordChange) {
    return res.status(400).json({ error: 'No employee changes were provided.' });
  }

  try {
    if (hasPasswordChange) updates.passwordHash = await hashAccountsPassword(body.password);
    const employee = await AccountsEmployee.findByIdAndUpdate(req.params.id, updates, {
      new: true,
      runValidators: true,
    });
    if (!employee) return res.status(404).json({ error: 'Accounts employee not found.' });
    return res.json({ data: toPublicEmployee(employee) });
  } catch (error) {
    if (error.code === 11000) {
      return res.status(409).json({ error: 'An Accounts employee already uses this email.' });
    }
    if (error.name === 'CastError' || error.name === 'ValidationError') {
      return res.status(400).json({ error: 'Invalid employee details.' });
    }
    console.error('[Accounts] Unable to update employee:', error.message);
    return res.status(500).json({ error: 'Unable to update Accounts employee.' });
  }
});

router.patch('/:id/deactivate', async (req, res) => {
  try {
    const employee = await AccountsEmployee.findByIdAndUpdate(
      req.params.id,
      { isActive: false },
      { new: true }
    );
    if (!employee) return res.status(404).json({ error: 'Accounts employee not found.' });
    return res.json({ data: toPublicEmployee(employee) });
  } catch (error) {
    if (error.name === 'CastError') return res.status(400).json({ error: 'Invalid employee id.' });
    console.error('[Accounts] Unable to deactivate employee:', error.message);
    return res.status(500).json({ error: 'Unable to deactivate Accounts employee.' });
  }
});

module.exports = router;
