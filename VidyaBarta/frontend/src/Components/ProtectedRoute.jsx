import React, { useEffect, useRef } from 'react';
import { Navigate, Outlet, useNavigate } from 'react-router-dom';
import toast from 'react-hot-toast';

const MAX_SESSION_MS = 2 * 60 * 60 * 1000; // 2 hours

const SESSION_KEYS_BY_ROLE = {
  admin: ['adminToken', 'adminData', 'loginTimestamp', 'adminActiveTab'],
  staff: ['staffToken', 'staffData', 'loginTimestamp'],
  default: ['adminToken', 'adminData', 'staffToken', 'staffData', 'loginTimestamp', 'adminActiveTab'],
};

const ProtectedRoute = ({ role }) => {
  const navigate = useNavigate();
  const expiredHandledRef = useRef(false);

  useEffect(() => {
    let loginTimestamp = localStorage.getItem('loginTimestamp');
    if (!loginTimestamp) {
      loginTimestamp = Date.now().toString();
      localStorage.setItem('loginTimestamp', loginTimestamp);
    }

    const checkSession = () => {
      const storedTimestamp = localStorage.getItem('loginTimestamp');
      if (!storedTimestamp) return;

      const elapsed = Date.now() - parseInt(storedTimestamp, 10);
      if (elapsed >= MAX_SESSION_MS && !expiredHandledRef.current) {
        expiredHandledRef.current = true;
        const keysToClear = SESSION_KEYS_BY_ROLE[role] || SESSION_KEYS_BY_ROLE.default;
        keysToClear.forEach((key) => localStorage.removeItem(key));
        toast.error('Your session has expired (2 hour limit). Please log in again.', {
          id: 'session-expired',
        });
        navigate('/login', { replace: true });
      }
    };

    const interval = setInterval(checkSession, 1000);
    checkSession();

    return () => clearInterval(interval);
  }, [navigate, role]);

  if (role === 'superadmin') {
    const adminToken = localStorage.getItem('adminToken');
    let parsedRole = null;
    try {
      parsedRole = JSON.parse(localStorage.getItem('adminData') || 'null')?.role || null;
    } catch {
      parsedRole = null;
    }
    if (!adminToken || (parsedRole !== 'superadmin' && parsedRole !== 'developer')) {
      return <Navigate to={adminToken ? '/admin' : '/login'} replace />;
    }
  } else if (role === 'admin') {
    const adminToken = localStorage.getItem('adminToken');
    if (!adminToken) {
      return <Navigate to="/login" replace />;
    }
  } else if (role === 'staff') {
    const staffToken = localStorage.getItem('staffToken');
    if (!staffToken) {
      return <Navigate to="/login" replace />;
    }
  } else {
    const token = localStorage.getItem('adminToken') || localStorage.getItem('staffToken');
    if (!token) {
      return <Navigate to="/login" replace />;
    }
  }

  return <Outlet />;
};

export default ProtectedRoute;
