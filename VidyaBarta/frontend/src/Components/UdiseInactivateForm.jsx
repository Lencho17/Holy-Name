import React, { useEffect, useId, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { FaSpinner, FaSyncAlt } from 'react-icons/fa';
import {
  INACTIVATE_REASONS,
  generateConfirmationCode,
} from '../utils/udiseFormatters';

const UdiseInactivateForm = ({
  apiUrl,
  studentId,
  enabled = true,
  initialReason = '',
  initialDuplicatePen = '',
  initialRemarks = '',
  resetKey = 0,
  helperNote = '',
  onSuccess,
  onCancel = null,
}) => {
  const [reason, setReason] = useState(initialReason);
  const [duplicatePen, setDuplicatePen] = useState(initialDuplicatePen);
  const [remarks, setRemarks] = useState(initialRemarks);
  const [captchaToken, setCaptchaToken] = useState(() => generateConfirmationCode());
  const [captchaInput, setCaptchaInput] = useState('');
  const [captchaError, setCaptchaError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const uid = useId();
  const reasonId = `${uid}-reason`;
  const dupPenId = `${uid}-dup-pen`;
  const remarksId = `${uid}-remarks`;
  const captchaId = `${uid}-captcha`;

  useEffect(() => {
    setReason(initialReason);
    setDuplicatePen(initialDuplicatePen);
    setRemarks(initialRemarks);
    setCaptchaInput('');
    setCaptchaError('');
    setCaptchaToken(generateConfirmationCode());
  }, [resetKey, initialReason, initialDuplicatePen, initialRemarks]);

  const refreshCaptcha = () => {
    setCaptchaToken(generateConfirmationCode());
    setCaptchaInput('');
    setCaptchaError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!studentId || !enabled) return;

    if (!reason) {
      toast.error('Please select a reason.');
      return;
    }
    if (reason === 'Duplicate Entry' && !duplicatePen.trim()) {
      toast.error('Enter PEN with Duplicate is required when Duplicate Entry is selected.');
      return;
    }
    if (captchaInput.trim().toLowerCase() !== captchaToken.toLowerCase()) {
      setCaptchaError('Confirmation code does not match. Please enter the exact characters shown.');
      return;
    }

    setCaptchaError('');
    setIsSubmitting(true);
    try {
      const token = localStorage.getItem('adminToken');
      const res = await axios.post(
        `${apiUrl}/students/${studentId}/inactivate`,
        {
          reason,
          duplicatePen: reason === 'Duplicate Entry' ? duplicatePen.trim() : '',
          remarks: remarks.trim(),
        },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      toast.success(res.data?.message || 'Student marked as inactive.');
      setReason('');
      setDuplicatePen('');
      setRemarks('');
      setCaptchaInput('');
      setCaptchaToken(generateConfirmationCode());
      if (typeof onSuccess === 'function') onSuccess(res.data);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to mark student as inactive');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isDup = reason === 'Duplicate Entry';
  const ready =
    Boolean(enabled) &&
    Boolean(studentId) &&
    Boolean(reason) &&
    (!isDup || Boolean(duplicatePen.trim())) &&
    Boolean(captchaInput.trim());

  return (
    <form onSubmit={handleSubmit} className="udise-form space-y-3 text-xs">
      {helperNote && (
        <div className="rounded bg-blue-50 border border-blue-200 px-3 py-2 text-[11px] font-medium text-blue-900">
          {helperNote}
        </div>
      )}

      <fieldset disabled={!enabled} className="space-y-3 disabled:opacity-60">
        <legend className="sr-only">Mark Student Inactive Details</legend>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor={reasonId} className="block text-xs font-semibold text-slate-700 mb-1">
              Select Reason :
            </label>
            <select
              id={reasonId}
              required
              value={reason}
              onChange={(e) => {
                const next = e.target.value;
                setReason(next);
                if (next !== 'Duplicate Entry') setDuplicatePen('');
              }}
              className="w-full h-9 px-2.5 rounded border border-slate-300 bg-white text-xs text-slate-900 outline-none focus:border-[#1E4E8C]"
            >
              <option value="">Select</option>
              {INACTIVATE_REASONS.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor={dupPenId} className="block text-xs font-semibold text-slate-700 mb-1">
              Enter PEN with Duplicate :
            </label>
            <input
              id={dupPenId}
              type="text"
              disabled={!isDup}
              required={isDup}
              value={duplicatePen}
              onChange={(e) => setDuplicatePen(e.target.value)}
              placeholder="Enter PEN with Duplicate"
              className="w-full h-9 px-2.5 rounded border border-slate-300 text-xs font-mono text-slate-900 disabled:bg-slate-200/70 disabled:text-slate-500 outline-none focus:border-[#1E4E8C]"
            />
          </div>
        </div>

        <div>
          <label htmlFor={remarksId} className="sr-only">
            Remarks
          </label>
          <textarea
            id={remarksId}
            rows={3}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            placeholder="Enter remarks / verification note (optional)..."
            className="w-full px-3 py-2 rounded border border-slate-300 text-xs text-slate-800 outline-none focus:border-[#1E4E8C]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5 pt-1">
          <label htmlFor={captchaId} className="text-xs font-bold text-slate-700">
            Captcha :
          </label>
          <input
            id={captchaId}
            type="text"
            required
            value={captchaInput}
            onChange={(e) => {
              setCaptchaInput(e.target.value);
              if (captchaError) setCaptchaError('');
            }}
            className="w-24 h-8 px-2.5 rounded border border-slate-300 text-xs font-mono text-slate-900 outline-none focus:border-[#1E4E8C]"
          />
          <span
            aria-label={`Security confirmation code ${captchaToken.split('').join(' ')}`}
            className="select-none font-serif italic font-bold text-base tracking-widest text-[#C81E1E] px-2 py-0.5 rounded bg-slate-50 border border-dashed border-slate-200 -skew-x-12"
          >
            {captchaToken}
          </span>
          <button
            type="button"
            onClick={refreshCaptcha}
            aria-label="Refresh confirmation code"
            className="p-1.5 rounded hover:bg-slate-100 text-slate-600 cursor-pointer"
          >
            <FaSyncAlt aria-hidden="true" className="text-xs" />
          </button>
        </div>

        {captchaError && (
          <p className="text-[11px] font-semibold text-rose-700">{captchaError}</p>
        )}

        <div className="pt-2 flex justify-center gap-2">
          {typeof onCancel === 'function' && (
            <button
              type="button"
              onClick={onCancel}
              className="h-9 px-4 rounded border border-slate-300 text-xs font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
          )}
          <button
            type="submit"
            disabled={!ready || isSubmitting}
            className={`h-9 px-6 rounded text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors ${
              ready && !isSubmitting
                ? 'bg-[#B91C2B] hover:bg-[#991B1B] cursor-pointer shadow-xs'
                : 'bg-[#D3868D] cursor-not-allowed'
            }`}
          >
            {isSubmitting ? <FaSpinner className="animate-spin text-[11px]" /> : null}
            <span>Inactivate</span>
          </button>
        </div>
      </fieldset>
    </form>
  );
};

export default UdiseInactivateForm;
