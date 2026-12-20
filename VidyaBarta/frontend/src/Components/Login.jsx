import React, { useState, useEffect, useContext } from "react";
import { Link, useNavigate } from 'react-router-dom';
import axios from "axios";
import {
  FaExclamationCircle,
  FaCheckCircle,
  FaEye,
  FaEyeSlash,
  FaArrowLeft,
  FaShieldAlt,
  FaChalkboardTeacher,
  FaUserGraduate
} from "react-icons/fa";
import { SiteDataContext } from "../context/SiteDataContext";
import { isPayPupilDomain } from "../utils/domainHelper";

function Login() {
  const { schoolProfile } = useContext(SiteDataContext);
  const isPayPupil = isPayPupilDomain();
  const hostname = typeof window !== 'undefined' ? window.location.hostname : '';
  const isLocalhost = hostname === 'localhost' || hostname === '127.0.0.1';
  const hasTestDomain = Boolean(typeof window !== 'undefined' && localStorage.getItem('test_domain'));
  const testDomainVal = typeof window !== 'undefined' ? localStorage.getItem('test_domain') : '';
  const isCentralSaaS = (
    hostname === 'vidyabarta.com' ||
    hostname === 'www.vidyabarta.com' ||
    hostname === 'paypupil.in' ||
    hostname === 'www.paypupil.in' ||
    (testDomainVal && (testDomainVal === 'paypupil.in' || testDomainVal === 'www.paypupil.in')) ||
    (hostname.includes('vidyabarta') && hostname.includes('vercel.app') && !hasTestDomain) ||
    (isLocalhost && !hasTestDomain)
  );

  const displayLogo = (!isCentralSaaS && schoolProfile?.logo) ? schoolProfile.logo : "/logo.png";
  const displaySchoolName = (!isCentralSaaS && schoolProfile?.name) ? schoolProfile.name : (isPayPupil ? "PayPupil" : "VidyaBarta Systems");
  const portalHeading = (!isCentralSaaS && schoolProfile?.name) ? `${schoolProfile.name} Portal` : "Sign in to VidyaBarta";
  const copyrightName = (!isCentralSaaS && schoolProfile?.name) ? schoolProfile.name : (isPayPupil ? "PayPupil" : "VidyaBarta Systems");

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [statusMessage, setStatusMessage] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [token, setToken] = useState(null);
  const [view, setView] = useState('login'); // 'login' | 'forgot' | 'reset'
  const [resetOtp, setResetOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const navigate = useNavigate();

  const handleSubmit = (event) => {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setStatusMessage(null);

    if (!username || !password) {
      setError("Please fill in both email address and password.");
      setLoading(false);
      return;
    }

    const apiBase = import.meta.env.VITE_API_URL || '/api';
    const endpoint = '/auth/login';

    axios.post(`${apiBase}${endpoint}`, { email: username, password })
      .then((res) => {
        if (res.data.token && res.data._id) {
          const userInfo = {
            id: res.data.id || res.data._id,
            _id: res.data._id || res.data.id,
            name: res.data.name,
            email: res.data.email,
            role: res.data.role,
            type: res.data.type
          };
          const userDataStr = JSON.stringify(userInfo);

          if (userDataStr && userDataStr !== "undefined") {
            if (res.data.type === 'staff') {
              localStorage.setItem('staffToken', res.data.token);
              localStorage.setItem('staffData', userDataStr);
              setToken(res.data.token);
              navigate('/staff', { replace: true });
            } else {
              localStorage.setItem('adminToken', res.data.token);
              localStorage.setItem('adminData', userDataStr);
              localStorage.setItem('loginTimestamp', Date.now().toString());
              localStorage.setItem('adminActiveTab', 'dashboard');
              setToken(res.data.token);

              if (res.data.role === 'superadmin' || res.data.role === 'developer') {
                navigate('/superadmin', { replace: true });
              } else {
                navigate('/admin', { replace: true });
              }
            }
          } else {
            throw new Error('Server returned invalid user data object');
          }
        } else {
          throw new Error('Invalid server response: Missing required session fields');
        }
        setLoading(false);
      })
      .catch((err) => {
        setError(err.response?.data?.message || 'Invalid credentials. Please try again.');
        setLoading(false);
      });
  };

  useEffect(() => {
    const existingToken = localStorage.getItem('adminToken');
    const existingStaffToken = localStorage.getItem('staffToken');
    if (existingToken && !existingStaffToken) {
      const adminData = JSON.parse(localStorage.getItem('adminData') || '{}');
      if (adminData.role === 'superadmin' || adminData.role === 'developer') {
        navigate('/superadmin', { replace: true });
      } else {
        navigate('/admin', { replace: true });
      }
    } else if (existingStaffToken) {
      navigate('/staff', { replace: true });
    }
  }, [token, navigate]);

  const handleForgotPassword = (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setStatusMessage(null);
    if (!username) {
      setError("Please enter your email address to reset your password.");
      setLoading(false);
      return;
    }
    const apiBase = import.meta.env.VITE_API_URL || '/api';
    axios.post(`${apiBase}/auth/forgot-password`, { email: username })
      .then((res) => {
        setStatusMessage(res.data.message || 'Verification OTP sent to your email.');
        setView('reset');
        setLoading(false);
      })
      .catch((err) => {
        setError(err.response?.data?.message || 'Failed to request reset OTP.');
        setLoading(false);
      });
  };

  const handleResetPassword = (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setStatusMessage(null);
    if (!username || !resetOtp || !newPassword) {
      setError("Please fill in your OTP and new password.");
      setLoading(false);
      return;
    }
    const apiBase = import.meta.env.VITE_API_URL || '/api';
    axios.post(`${apiBase}/auth/reset-password`, { email: username, otp: resetOtp, newPassword })
      .then(() => {
        setStatusMessage("Password reset successfully. Please sign in with your new password.");
        setView('login');
        setPassword('');
        setResetOtp('');
        setNewPassword('');
        setLoading(false);
      })
      .catch((err) => {
        setError(err.response?.data?.message || 'Failed to reset password.');
        setLoading(false);
      });
  };

  return (
    <div className="min-h-screen flex font-sans bg-slate-50">
      {/* Left Executive Visual Showcase */}
      <div className="hidden lg:flex lg:w-5/12 relative bg-slate-950 overflow-hidden">
        <img
          src="/modern_classroom.png"
          alt="Modern classroom environment"
          className="absolute inset-0 w-full h-full object-cover opacity-35"
        />
        <div
          className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/75 to-blue-950/50"
          aria-hidden="true"
        />

        <div className="relative z-10 flex flex-col justify-between h-full w-full p-10 xl:p-14 text-white">
          <div className="inline-flex items-center gap-2 self-start px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-xs font-semibold text-blue-200">
            <FaShieldAlt className="text-blue-400" aria-hidden="true" />
            <span>Role-Isolated Campus Security</span>
          </div>

          <div className="space-y-6 my-auto">
            <h1 className="text-3xl xl:text-4xl font-extrabold text-white leading-tight font-headline tracking-tight">
              Centralized Control for Modern Schools.
            </h1>
            <p className="text-slate-300 text-base leading-relaxed max-w-md">
              Manage admissions, UPI fee reconciliation, class timetables, exams, and staff workflows from one unified portal.
            </p>

            <div className="grid grid-cols-1 gap-3 pt-2 max-w-sm">
              {[
                { icon: FaShieldAlt, title: 'School Admins & Principals', desc: 'Fees, timetables, admissions & staff management' },
                { icon: FaChalkboardTeacher, title: 'Faculty & Staff', desc: 'Daily schedules, marks entry & attendance' },
              ].map((item) => {
                const IconEl = item.icon;
                return (
                  <div
                    key={item.title}
                    className="flex items-start gap-3 p-3.5 rounded-2xl bg-white/10 backdrop-blur-md border border-white/15"
                  >
                    <div className="w-9 h-9 rounded-xl bg-blue-500/20 text-blue-300 flex items-center justify-center shrink-0">
                      <IconEl size={15} aria-hidden="true" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-white">{item.title}</div>
                      <div className="text-[11px] text-slate-300 mt-0.5">{item.desc}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="text-xs text-slate-400">
            Powered by {displaySchoolName}
          </div>
        </div>
      </div>

      {/* Right Sign-In Container */}
      <div className="w-full lg:w-7/12 flex flex-col justify-between p-6 sm:p-10 lg:p-14 bg-slate-50">
        {/* Top Navigation Row */}
        <div className="flex items-center justify-between gap-4">
          <Link
            to="/"
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-600 hover:text-slate-950 px-3 py-1.5 rounded-xl bg-white border border-slate-200 shadow-2xs transition-colors"
          >
            <FaArrowLeft size={12} aria-hidden="true" />
            <span>Back to Home</span>
          </Link>

          <img
            src={displayLogo}
            alt={displaySchoolName}
            className="h-9 sm:h-10 w-auto object-contain"
          />
        </div>

        {/* Form Card */}
        <div className="w-full max-w-md mx-auto my-8 bg-white rounded-3xl border border-slate-200/90 shadow-xl shadow-slate-900/5 p-7 sm:p-9">
          <div className="mb-7">
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-950 mb-1.5 tracking-tight font-headline">
              {view === 'login' ? portalHeading : view === 'forgot' ? 'Reset Password' : 'Enter Verification OTP'}
            </h2>
            <p className="text-slate-500 text-sm">
              {view === 'login'
                ? 'Enter your institution email and password to continue.'
                : view === 'forgot'
                ? 'We will send a 6-digit verification OTP to your registered email.'
                : 'Check your email inbox for the OTP and set a new password.'}
            </p>
          </div>

          {statusMessage && (
            <div
              role="status"
              className="p-3.5 mb-6 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl flex items-start gap-2.5 text-xs sm:text-sm font-medium"
            >
              <FaCheckCircle className="mt-0.5 flex-shrink-0 text-emerald-600" aria-hidden="true" />
              <span>{statusMessage}</span>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="p-3.5 mb-6 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl flex items-start gap-2.5 text-xs sm:text-sm font-medium"
            >
              <FaExclamationCircle className="mt-0.5 flex-shrink-0 text-rose-600" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}

          {view === 'login' && (
            <>
              <form onSubmit={handleSubmit} className="space-y-5">
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1.5" htmlFor="username">
                    Email Address
                  </label>
                  <input
                    className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-white focus:border-blue-600 transition-all text-sm text-slate-900 placeholder-slate-400"
                    id="username"
                    name="email"
                    type="email"
                    autoComplete="username"
                    spellCheck={false}
                    enterKeyHint="next"
                    required
                    value={username}
                    onChange={(event) => setUsername(event.target.value)}
                    placeholder="admin@holynameschool.edu"
                  />
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="block text-xs font-bold text-slate-700" htmlFor="password">
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setView('forgot');
                        setError(null);
                        setStatusMessage(null);
                      }}
                      className="text-xs font-semibold text-blue-600 hover:text-blue-800 transition-colors cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      className="w-full pl-4 pr-12 py-3 rounded-xl border border-slate-300 bg-white focus:border-blue-600 transition-all text-sm text-slate-900 placeholder-slate-400"
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      autoComplete="current-password"
                      enterKeyHint="done"
                      required
                      value={password}
                      onChange={(event) => setPassword(event.target.value)}
                      placeholder="Enter your password"
                      data-no-uppercase="true"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      aria-pressed={showPassword}
                      className="absolute inset-y-0 right-0 px-3.5 flex items-center text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                    >
                      {showPassword ? <FaEyeSlash aria-hidden="true" /> : <FaEye aria-hidden="true" />}
                    </button>
                  </div>
                </div>

                <button
                  className="w-full text-white font-bold text-sm py-3.5 rounded-xl bg-slate-950 hover:bg-blue-600 transition-colors shadow-md shadow-slate-950/10 cursor-pointer disabled:opacity-60"
                  type="submit"
                  disabled={loading}
                >
                  {loading ? "Signing In..." : "Sign In"}
                </button>
              </form>

              <div className="mt-7 pt-5 border-t border-slate-100 space-y-3">
                <div className="flex flex-wrap items-center justify-center gap-4 text-xs">
                  <Link to="/staff-signup" className="text-blue-700 font-semibold hover:underline">
                    Request Staff Access
                  </Link>
                  <span className="text-slate-300" aria-hidden="true">|</span>
                  <Link to="/admin-signup" className="text-blue-700 font-semibold hover:underline">
                    Request Admin Access
                  </Link>
                </div>
                <div className="text-center">
                  <Link
                    to="/student-login"
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200/80 px-3.5 py-2 rounded-xl transition-colors"
                  >
                    <FaUserGraduate size={12} aria-hidden="true" />
                    <span>Are you a Student? Open Student Login</span>
                  </Link>
                </div>
              </div>
            </>
          )}

          {view === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="space-y-5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5" htmlFor="forgot-username">
                  Registered Email Address
                </label>
                <input
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-white focus:border-blue-600 transition-all text-sm text-slate-900 placeholder-slate-400"
                  id="forgot-username"
                  name="email"
                  type="email"
                  autoComplete="username"
                  spellCheck={false}
                  required
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  placeholder="admin@holynameschool.edu"
                />
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setView('login');
                    setError(null);
                  }}
                  className="w-1/3 py-3 font-bold text-xs sm:text-sm text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Back
                </button>
                <button
                  className="w-2/3 text-white font-bold text-xs sm:text-sm py-3 rounded-xl bg-blue-600 hover:bg-blue-700 transition-colors cursor-pointer disabled:opacity-60"
                  type="submit"
                  disabled={loading}
                >
                  {loading ? 'Sending OTP...' : 'Send Reset OTP'}
                </button>
              </div>
            </form>
          )}

          {view === 'reset' && (
            <form onSubmit={handleResetPassword} className="space-y-5">
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5" htmlFor="reset-email">
                  Email Address
                </label>
                <input
                  id="reset-email"
                  className="w-full px-4 py-3 rounded-xl border border-slate-200 bg-slate-50 text-sm text-slate-500 cursor-not-allowed"
                  type="email"
                  value={username}
                  readOnly
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5" htmlFor="reset-otp">
                  6-Digit OTP from Email
                </label>
                <input
                  className="w-full px-4 py-3 rounded-xl border border-slate-300 bg-white focus:border-blue-600 transition-all text-sm text-slate-900 placeholder-slate-400 font-mono tracking-widest"
                  id="reset-otp"
                  name="otp"
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  required
                  value={resetOtp}
                  onChange={(event) => setResetOtp(event.target.value)}
                  placeholder="123456"
                  maxLength={6}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1.5" htmlFor="new-password">
                  New Password
                </label>
                <div className="relative">
                  <input
                    className="w-full pl-4 pr-12 py-3 rounded-xl border border-slate-300 bg-white focus:border-blue-600 transition-all text-sm text-slate-900 placeholder-slate-400"
                    id="new-password"
                    name="newPassword"
                    type={showNewPassword ? "text" : "password"}
                    autoComplete="new-password"
                    required
                    value={newPassword}
                    onChange={(event) => setNewPassword(event.target.value)}
                    placeholder="Enter new password"
                    data-no-uppercase="true"
                  />
                  <button
                    type="button"
                    onClick={() => setShowNewPassword(!showNewPassword)}
                    aria-label={showNewPassword ? "Hide new password" : "Show new password"}
                    aria-pressed={showNewPassword}
                    className="absolute inset-y-0 right-0 px-3.5 flex items-center text-slate-400 hover:text-slate-700 transition-colors cursor-pointer"
                  >
                    {showNewPassword ? <FaEyeSlash aria-hidden="true" /> : <FaEye aria-hidden="true" />}
                  </button>
                </div>
              </div>

              <div className="flex gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setView('login');
                    setError(null);
                  }}
                  className="w-1/3 py-3 font-bold text-xs sm:text-sm text-slate-700 bg-slate-100 rounded-xl hover:bg-slate-200 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  className="w-2/3 text-white font-bold text-xs sm:text-sm py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 transition-colors cursor-pointer disabled:opacity-60"
                  type="submit"
                  disabled={loading}
                >
                  {loading ? 'Resetting...' : 'Confirm Password Reset'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <p className="text-center text-slate-500 text-xs">
          &copy; {new Date().getFullYear()} {copyrightName}. All rights reserved.
        </p>
      </div>
    </div>
  );
}

export default Login;
