export const INACTIVATE_REASONS = [
  'Duplicate Entry',
  'Wrong Entry',
  'Due to Death',
];

export const generateConfirmationCode = () => {
  const chars = '0123456789abcdef';
  let out = '';
  for (let i = 0; i < 6; i += 1) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
};

export const formatDateLabel = (val) => {
  if (!val) return '—';
  const s = String(val).trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return s;
};

export const maskAadhaar = (val) => {
  const digits = String(val || '').replace(/[^0-9]/g, '');
  if (!digits) return 'Not Provided';
  return digits.length >= 4 ? `********${digits.slice(-4)}` : digits;
};
