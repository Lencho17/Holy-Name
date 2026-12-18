const jwt = require('jsonwebtoken');
const supabase = require('../config/supabase');
const { getEnvSuperadminUser, isEnvSuperadminDecoded } = require('../utils/envAuth');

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
      if (user) {
        req.user = user;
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
    if (user) {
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
    if (user) {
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

module.exports = { protect, optionalProtect, authorize, protectStaff, protectStudent, protectAnyStaff, protectAnyUser };
