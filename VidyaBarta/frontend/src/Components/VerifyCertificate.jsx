import React, { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router-dom';
import axios from 'axios';
import { FaCertificate, FaCheckCircle, FaSpinner, FaTimesCircle } from 'react-icons/fa';

const API_URL = import.meta.env.VITE_API_URL || '/api';

const VerifyCertificate = () => {
  const { token } = useParams();
  const [loading, setLoading] = useState(true);
  const [result, setResult] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let cancelled = false;
    const verifyToken = async () => {
      try {
        setLoading(true);
        const res = await axios.get(`${API_URL}/certificates/verify/${encodeURIComponent(token || '')}`);
        if (!cancelled) {
          setResult(res.data?.data || null);
          setErrorMsg('');
        }
      } catch (err) {
        if (!cancelled) {
          setResult(null);
          setErrorMsg(err.response?.data?.message || 'Certificate verification failed or token is invalid.');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    if (token) verifyToken();
    else {
      setLoading(false);
      setErrorMsg('No verification token supplied.');
    }
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <div className="bg-white max-w-lg w-full rounded-2xl shadow-lg border border-slate-200 overflow-hidden">
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center gap-3">
          <FaCertificate className="text-amber-400 text-xl" />
          <div>
            <h1 className="text-base sm:text-lg font-bold mb-0">Official Certificate Verification</h1>
            <p className="text-xs text-slate-300 mb-0">VidyaBarta Digital Credential Check</p>
          </div>
        </div>

        <div className="p-6">
          {loading ? (
            <div className="py-12 text-center text-slate-500">
              <FaSpinner className="animate-spin text-2xl mx-auto mb-3 text-blue-600" />
              <p className="text-sm font-medium mb-0">Verifying certificate authenticity...</p>
            </div>
          ) : result ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center gap-3">
                <FaCheckCircle className="text-emerald-600 text-2xl shrink-0" />
                <div>
                  <div className="text-sm font-bold text-emerald-900">Authentic Certificate Verified</div>
                  <div className="text-xs text-emerald-700">Issued by {result.schoolName}</div>
                </div>
              </div>

              <div className="border border-slate-200 rounded-xl divide-y divide-slate-100 text-sm">
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-slate-500 text-xs font-semibold uppercase">Serial No.</span>
                  <span className="font-mono font-bold text-blue-700">{result.certificateNumber}</span>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-slate-500 text-xs font-semibold uppercase">Certificate</span>
                  <span className="font-semibold text-slate-900">{result.certificateType}</span>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-slate-500 text-xs font-semibold uppercase">Student Name</span>
                  <span className="font-bold text-slate-900">{result.studentName}</span>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-slate-500 text-xs font-semibold uppercase">Admission ID</span>
                  <span className="font-medium text-slate-800">{result.admissionId}</span>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-slate-500 text-xs font-semibold uppercase">Class &amp; Sec</span>
                  <span className="font-medium text-slate-800">{result.className} ({result.section})</span>
                </div>
                <div className="px-4 py-2.5 flex justify-between gap-4">
                  <span className="text-slate-500 text-xs font-semibold uppercase">Issue Date</span>
                  <span className="font-medium text-slate-800">
                    {result.issueDate ? new Date(result.issueDate).toLocaleDateString('en-GB') : '—'}
                  </span>
                </div>
                {result.academicYear && (
                  <div className="px-4 py-2.5 flex justify-between gap-4">
                    <span className="text-slate-500 text-xs font-semibold uppercase">Session</span>
                    <span className="font-medium text-slate-800">{result.academicYear}</span>
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="p-5 rounded-xl bg-red-50 border border-red-200 text-center">
              <FaTimesCircle className="text-red-500 text-3xl mx-auto mb-2" />
              <h2 className="text-base font-bold text-red-900 mb-1">Verification Failed</h2>
              <p className="text-xs text-red-700 mb-0">{errorMsg}</p>
            </div>
          )}

          <div className="mt-6 text-center">
            <Link to="/" className="text-xs font-semibold text-blue-600 hover:underline">
              &larr; Return to Portal Home
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
};

export default VerifyCertificate;
