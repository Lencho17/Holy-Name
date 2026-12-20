const crypto = require('crypto');
const jwt = require('jsonwebtoken');

const ENV_SUPERADMIN_ID = 'super-admin-id';

/**
 * Constant-time SHA-256 digest comparison so credential lengths and prefixes never leak via timing.
 */
function safeEqual(a, b) {
  const hashA = crypto.createHash('sha256').update(String(a)).digest();
  const hashB = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

/**
 * Verifies submitted email/password against backend environment variable keys.
 * Fails closed when either env variable is missing or empty.
 */
function matchesEnvCredentials(email, password, emailEnvKey, passwordEnvKey) {
  const expectedEmail = process.env[emailEnvKey]?.trim().toLowerCase();
  const expectedPassword = process.env[passwordEnvKey];
  if (!expectedEmail || !expectedPassword) return false;

  const normalizedEmail = String(email || '').trim().toLowerCase();
  const passwordStr = String(password || '');
  if (!normalizedEmail || !passwordStr) return false;

  return safeEqual(normalizedEmail, expectedEmail) && safeEqual(passwordStr, expectedPassword);
}

/**
 * Returns the virtual SuperAdmin user profile backed by SUPERADMIN_* env vars,
 * or null if disabled/unconfigured.
 */
function getEnvSuperadminUser() {
  const email = process.env.SUPERADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.SUPERADMIN_PASSWORD;
  if (!email || !password) return null;

  return {
    id: ENV_SUPERADMIN_ID,
    _id: ENV_SUPERADMIN_ID,
    name: process.env.SUPERADMIN_NAME?.trim() || 'System Admin',
    email,
    role: 'superadmin',
    type: 'admin',
    is_approved: true,
  };
}

/**
 * Validates that a verified JWT payload belongs to the env-configured SuperAdmin
 * and that env SuperAdmin credentials are currently enabled.
 */
function isEnvSuperadminDecoded(decoded) {
  return Boolean(
    decoded &&
    decoded.envSuperadmin === true &&
    decoded.id === ENV_SUPERADMIN_ID &&
    decoded.role === 'superadmin' &&
    getEnvSuperadminUser()
  );
}

/**
 * Resolves school_id from verified JWT claims or database admin record,
 * skipping database UUID lookups when acting as the env SuperAdmin.
 */
async function resolveSchoolIdFromAuth(req, supabase) {
  const isSuper = req.user?.role === 'superadmin' || req.user?.role === 'developer';
  let school_id = req.user?.school_id || (isSuper ? (req.query?.school_id || req.body?.school_id) : null);
  if (!school_id && req.headers?.authorization && req.headers.authorization.startsWith('Bearer')) {
    try {
      const token = req.headers.authorization.split(' ')[1];
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      if (decoded?.school_id) {
        school_id = decoded.school_id;
      } else if (decoded?.id && decoded.id !== ENV_SUPERADMIN_ID) {
        const { data: admin } = await supabase.from('admins').select('school_id').eq('id', decoded.id).maybeSingle();
        if (admin?.school_id) school_id = admin.school_id;
      }
    } catch {
      // Ignore invalid or expired token when falling back to domain/default resolution
    }
  }
  if (!school_id && req.user?.id && req.user.id !== ENV_SUPERADMIN_ID) {
    const { data: admin } = await supabase.from('admins').select('school_id').eq('id', req.user.id).maybeSingle();
    if (admin?.school_id) school_id = admin.school_id;
  }
  if (!school_id && (!req.user || isSuper)) {
    school_id = req.query?.school_id || req.body?.school_id || null;
  }
  return school_id || null;
}

module.exports = {
  ENV_SUPERADMIN_ID,
  matchesEnvCredentials,
  getEnvSuperadminUser,
  isEnvSuperadminDecoded,
  resolveSchoolIdFromAuth,
};
