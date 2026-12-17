const PHONE_ERROR_MESSAGE = 'Please enter a valid 10-digit phone number.';

const normalizePhoneNumber = (value) => {
  let normalized = String(value ?? '').trim().replace(/[\s-]/g, '');
  if (normalized.startsWith('+91')) normalized = normalized.slice(3);
  if (normalized.startsWith('0')) normalized = normalized.slice(1);
  return normalized.replace(/\D/g, '');
};

const isValidPhoneNumber = (value) => /^\d{10}$/.test(normalizePhoneNumber(value));

module.exports = {
  PHONE_ERROR_MESSAGE,
  isValidPhoneNumber,
  normalizePhoneNumber,
};
