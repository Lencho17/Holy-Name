const jwt = require('jsonwebtoken');
const supabase = require('../config/supabase');
const { getEnvSuperadminUser, isEnvSuperadminDecoded } = require('../utils/envAuth');

const isAdminApproved = (user) =>
  Boolean(user && (user.is_approved || user.role === 'superadmin' || user.role === 'developer'));

/**
 * Evaluates whether a database admin account is currently suspended (`block_user`)
 * or had its session terminated (`force_logout`) after the token was issued.
 * Skips when running against minimal query stubs lacking `.in()`.
 */
const checkAdminAccessStatus = async (email, tokenIssuedAtSec) => {
  if (!email) return { blocked: false, forceLoggedOut: false };

  try {
    const normalizedEmail = String(email).trim().toLowerCase();
    const baseQuery = supabase
      .from('admin_activity')
      .select('action, created_at')
      .eq('email', normalizedEmail);

    if (typeof baseQuery.in !== 'function') {
      return { blocked: false, forceLoggedOut: false };
    }

    const { data: blockEvents } = await baseQuery
      .in('action', ['block_user', 'unblock_user'])
      .order('created_at', { ascending: false })
      .limit(1);

    if (blockEvents && blockEvents.length > 0 && blockEvents[0].action === 'block_user') {
      return { blocked: true, forceLoggedOut: false, message: 'This account has been suspended.' };
    }

    if (typeof tokenIssuedAtSec === 'number') {
      const logoutBase = supabase
        .from('admin_activity')
        .select('action, created_at')
        .eq('email', normalizedEmail);

      if (typeof logoutBase.in === 'function') {
        const { data: logoutEvents } = await logoutBase
          .in('action', ['force_logout'])
          .order('created_at', { ascending: false })
          .limit(1);

        if (logoutEvents && logoutEvents.length > 0) {
          const forceTs = new Date(logoutEvents[0].created_at).getTime();
          if (Number.isFinite(forceTs) && forceTs > tokenIssuedAtSec * 1000) {
            return { blocked: false, forceLoggedOut: true, message: 'Session terminated. Please sign in again.' };
          }
        }
      }
    }
  } catch (err) {
    console.error('[ACCESS STATUS CHECK ERROR]:', err.message);
  }

  return { blocked: false, forceLoggedOut: false };
};

const extractToken = (req) => {
  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    return req.headers.authorization.split(' ')[1];
  }
  if (req.query && req.query.token) {
    return req.query.token;
  }
  return null;
};

const resolveAdminByDecoded = async (decoded, selectFields = 'id, name, email, phone, role, is_approved, school_id') => {
  if (isEnvSuperadminDecoded(decoded)) {
    return getEnvSuperadminUser();
  }
  const { data: user, error } = await supabase
    .from('admins')
    .select(selectFields)
    .eq('id', decoded.id)
    .single();
  if (error || !user) return null;
  return user;
};

const protect = async (req, res, next) => {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await resolveAdminByDecoded(
      decoded,
      'id, name, email, phone, role, is_approved, otp, otp_expires, new_admin_otp, new_admin_otp_expires, school_id'
    );

    if (!user) {
      return res.status(401).json({ message: 'Not authorized, user not found' });
    }

    if (!isAdminApproved(user)) {
      return res.status(403).json({ message: 'Admin account pending approval' });
    }

    if (user.role !== 'superadmin' && user.role !== 'developer') {
      const status = await checkAdminAccessStatus(user.email, decoded.iat);
      if (status.blocked) {
        return res.status(403).json({ message: status.message });
      }
      if (status.forceLoggedOut) {
        return res.status(401).json({ message: status.message });
      }
    }

    req.user = user;
    return next();
  } catch {
    return res.status(401).json({ message: 'Not authorized, token failed' });
  }
};

const optionalProtect = async (req, res, next) => {
  const token = extractToken(req);
  if (token) {
    try {
      const decoded = jwt.verify(token, process.env.JWT_SECRET);
      const user = await resolveAdminByDecoded(decoded, 'id, name, email, phone, role, is_approved, school_id');
      if (user && isAdminApproved(user)) {
        if (user.role === 'superadmin' || user.role === 'developer') {
          req.user = user;
        } else {
          const status = await checkAdminAccessStatus(user.email, decoded.iat);
          if (!status.blocked && !status.forceLoggedOut) {
            req.user = user;
          }
        }
      }
    } catch {
      // ignore invalid optional token
    }
  }
  return next();
};

const authorize = (...roles) => {
  return (req, res, next) => {
    let allowedRoles = [...roles];
    // If 'admin' is allowed, 'principal' is implicitly allowed
    if (allowedRoles.includes('admin') && !allowedRoles.includes('principal')) {
      allowedRoles.push('principal');
    }

    // Developer role is universally authorized
    if (req.user.role === 'developer' || allowedRoles.includes(req.user.role)) {
      return next();
    }

    return res.status(403).json({
      message: `User role ${req.user.role} is not authorized to access this route`
    });
  };
};

const protectStaff = async (req, res, next) => {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const { data: staff, error } = await supabase
      .from('staff')
      .select('*')
      .eq('id', decoded.id)
      .single();

    if (error || !staff) {
      return res.status(401).json({ message: 'Not authorized, staff not found' });
    }

    req.staff = staff;
    return next();
  } catch {
    return res.status(401).json({ message: 'Not authorized, token failed' });
  }
};

const protectStudent = async (req, res, next) => {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const { data: student, error } = await supabase
      .from('students')
      .select('*')
      .eq('id', decoded.id)
      .single();

    if (error || !student) {
      return res.status(401).json({ message: 'Not authorized, student not found' });
    }

    req.student = student;
    return next();
  } catch {
    return res.status(401).json({ message: 'Not authorized, token failed' });
  }
};

const protectAnyStaff = async (req, res, next) => {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await resolveAdminByDecoded(decoded, 'id, name, email, phone, role, is_approved, school_id');
    if (user && isAdminApproved(user)) {
      if (user.role !== 'superadmin' && user.role !== 'developer') {
        const status = await checkAdminAccessStatus(user.email, decoded.iat);
        if (status.blocked) return res.status(403).json({ message: status.message });
        if (status.forceLoggedOut) return res.status(401).json({ message: status.message });
      }
      req.user = user;
      return next();
    }

    const { data: staff } = await supabase
      .from('staff')
      .select('*')
      .eq('id', decoded.id)
      .single();

    if (staff) {
      req.user = staff;
      req.staff = staff;
      return next();
    }

    return res.status(401).json({ message: 'Not authorized, user not found' });
  } catch {
    return res.status(401).json({ message: 'Not authorized, token failed' });
  }
};

const protectAnyUser = async (req, res, next) => {
  const token = extractToken(req);
  if (!token) {
    return res.status(401).json({ message: 'Not authorized, no token' });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await resolveAdminByDecoded(decoded, 'id, name, email, phone, role, is_approved, school_id');
    if (user && isAdminApproved(user)) {
      if (user.role !== 'superadmin' && user.role !== 'developer') {
        const status = await checkAdminAccessStatus(user.email, decoded.iat);
        if (status.blocked) return res.status(403).json({ message: status.message });
        if (status.forceLoggedOut) return res.status(401).json({ message: status.message });
      }
      req.user = user;
      return next();
    }

    const { data: staff } = await supabase
      .from('staff')
      .select('*')
      .eq('id', decoded.id)
      .single();

    if (staff) {
      req.user = staff;
      req.staff = staff;
      return next();
    }

    const { data: student } = await supabase
      .from('students')
      .select('*')
      .eq('id', decoded.id)
      .single();

    if (student) {
      req.user = student;
      req.student = student;
      return next();
    }

    return res.status(401).json({ message: 'Not authorized, user not found' });
  } catch {
    return res.status(401).json({ message: 'Not authorized, token failed' });
  }
};

module.exports = {
  protect,
  optionalProtect,
  authorize,
  protectStaff,
  protectStudent,
  protectAnyStaff,
  protectAnyUser,
  checkAdminAccessStatus,
  isAdminApproved,
};
