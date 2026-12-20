import React, { useEffect, useRef, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { QRCodeCanvas } from 'qrcode.react';
import {
  FaBan,
  FaCertificate,
  FaCheckCircle,
  FaCopy,
  FaDownload,
  FaExchangeAlt,
  FaExternalLinkAlt,
  FaHistory,
  FaQrcode,
  FaSearch,
  FaSpinner,
  FaTrash,
  FaUndo,
} from 'react-icons/fa';
import { generateCertificatePDF } from '../utils/certificatePdfGenerator';

const CertificateGenerator = ({ apiUrl, token, schoolProfile, onOpenDropboxWithPen }) => {
  const [students, setStudents] = useState([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);

  const [selectedStudent, setSelectedStudent] = useState(null);
  const [certType, setCertType] = useState('Transfer Certificate');
  const [issueDate, setIssueDate] = useState(new Date().toISOString().split('T')[0]);
  const [remarks, setRemarks] = useState('');

  const [issuedList, setIssuedList] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [lastIssued, setLastIssued] = useState(null);
  const [qrExportItem, setQrExportItem] = useState(null);
  const qrCanvasRef = useRef(null);

  const authHeaders = { Authorization: `Bearer ${token}` };

  const fetchIssuedCertificates = async () => {
    try {
      setListLoading(true);
      const res = await axios.get(`${apiUrl}/certificates`, { headers: authHeaders });
      setIssuedList(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to load certificates:', err);
    } finally {
      setListLoading(false);
    }
  };

  useEffect(() => {
    fetchIssuedCertificates();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const searchStudents = async () => {
    if (!search.trim()) return;
    try {
      setLoading(true);
      const res = await axios.get(`${apiUrl}/students`, {
        params: { search: search.trim(), limit: 25 },
        headers: authHeaders,
      });
      setStudents(res.data?.data || res.data || []);
    } catch (err) {
      console.error(err);
      toast.error('Failed to search students');
    } finally {
      setLoading(false);
    }
  };

  const downloadCertPdfWithQr = (certItem) => {
    setQrExportItem(certItem);
    // Defer 1 tick so QRCodeCanvas draws cleanly before reading canvas.toDataURL
    setTimeout(() => {
      let qrDataUrl = null;
      const canvas = qrCanvasRef.current?.querySelector('canvas');
      if (canvas) {
        try {
          qrDataUrl = canvas.toDataURL('image/png');
        } catch {
          qrDataUrl = null;
        }
      }
      const doc = generateCertificatePDF(
        {
          ...certItem,
          school: certItem.school || schoolProfile || {},
        },
        qrDataUrl
      );
      const fileSlug = (certItem.certificate_number || certItem.certificate_type || 'Certificate').replace(/\s+/g, '_');
      doc.save(`${fileSlug}.pdf`);
    }, 60);
  };

  const handleGenerate = async () => {
    if (!selectedStudent) {
      toast.error('Select a student first');
      return;
    }
    try {
      setGenerating(true);
      const res = await axios.post(
        `${apiUrl}/certificates`,
        {
          student_id: selectedStudent.id,
          certificate_type: certType,
          issue_date: issueDate,
          remarks,
        },
        { headers: authHeaders }
      );

      const created = res.data;
      setLastIssued(created);
      setQrExportItem(created);
      toast.success(`${certType} (${created.certificate_number}) issued!`);

      setSelectedStudent(null);
      setSearch('');
      setStudents([]);
      setRemarks('');
      fetchIssuedCertificates();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to record certificate');
    } finally {
      setGenerating(false);
    }
  };

  const handleToggleRevoke = async (cert) => {
    const isRevoked = Boolean(cert.qr_token_revoked_at);
    try {
      await axios.patch(
        `${apiUrl}/certificates/${cert.id}/revoke`,
        { revoke: !isRevoked },
        { headers: authHeaders }
      );
      toast.success(isRevoked ? 'Certificate verification restored' : 'Certificate verification revoked');
      fetchIssuedCertificates();
    } catch {
      toast.error('Failed to update verification status');
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this certificate record permanently?')) return;
    try {
      await axios.delete(`${apiUrl}/certificates/${id}`, { headers: authHeaders });
      toast.success('Certificate deleted');
      if (lastIssued?.id === id) setLastIssued(null);
      fetchIssuedCertificates();
    } catch {
      toast.error('Failed to delete certificate');
    }
  };

  const copyVerifyLink = async (url) => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Verification URL copied');
    } catch {
      toast.error('Could not copy URL');
    }
  };

  const activeQrUrl = qrExportItem?.verificationUrl || (qrExportItem?.qr_token ? `${window.location.origin}/verify/certificate/${qrExportItem.qr_token}` : '');

  return (
    <div className="space-y-6">
      {/* Off-screen canvas for PDF QR rasterization */}
      <div ref={qrCanvasRef} className="sr-only" aria-hidden="true">
        {activeQrUrl && <QRCodeCanvas value={activeQrUrl} size={180} includeMargin />}
      </div>

      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-xs border border-slate-200/80">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <FaCertificate className="text-lg" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mb-0">QR Digital Certificate Generator</h2>
              <p className="text-xs text-slate-500 mt-0.5 mb-0">
                Issue serial-numbered TC, Character, Bonafide &amp; Migration PDFs with public QR verification
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* LEFT: Search & Select */}
          <div>
            <div className="mb-3">
              <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1.5">Search Student</label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && searchStudents()}
                  placeholder="Search by name, admission ID, or PEN..."
                  className="w-full border border-slate-200 px-3.5 py-2.5 rounded-xl text-sm focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
                <button
                  type="button"
                  onClick={searchStudents}
                  className="bg-slate-800 text-white px-4 py-2.5 rounded-xl hover:bg-slate-900 transition-colors shrink-0"
                  title="Search students"
                >
                  {loading ? <FaSpinner className="animate-spin" /> : <FaSearch />}
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl max-h-72 overflow-y-auto divide-y divide-slate-100">
              {students.length > 0 ? (
                students.map((st) => (
                  <div
                    key={st.id}
                    onClick={() => setSelectedStudent(st)}
                    className={`p-3.5 cursor-pointer hover:bg-amber-50/70 transition-colors ${
                      selectedStudent?.id === st.id ? 'bg-amber-50 border-l-4 border-l-amber-500' : ''
                    }`}
                  >
                    <div className="font-bold text-sm text-slate-900">{st.student_name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      ID: {st.admission_id || '—'} • Class: {st.grade || '—'} {st.section ? `(${st.section})` : ''} • PEN: {st.pen_number || 'Not Assigned'}
                    </div>
                  </div>
                ))
              ) : (
                <div className="p-8 text-center text-slate-400 text-xs">
                  Search for an active or alumni student above to issue a certificate.
                </div>
              )}
            </div>
          </div>

          {/* RIGHT: Issue Form */}
          <div className="bg-amber-50/40 p-5 rounded-2xl border border-amber-200/70">
            <h3 className="font-bold text-slate-900 text-base mb-4">Issue Official Certificate</h3>
            {selectedStudent ? (
              <div className="space-y-4">
                <div className="bg-white p-3.5 rounded-xl border border-amber-200 flex justify-between items-center gap-3">
                  <div className="min-w-0">
                    <span className="text-xs text-slate-500 block">Selected Student</span>
                    <div className="font-bold text-base text-slate-900 truncate">{selectedStudent.student_name}</div>
                    <div className="text-xs text-slate-500">
                      {selectedStudent.admission_id || 'N/A'} • Class {selectedStudent.grade || 'N/A'}
                    </div>
                  </div>
                  {selectedStudent.pen_number && (
                    <span className="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 font-mono text-xs font-semibold shrink-0">
                      PEN: {selectedStudent.pen_number}
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">Certificate Type</label>
                    <select
                      value={certType}
                      onChange={(e) => setCertType(e.target.value)}
                      className="w-full border border-slate-200 px-3 py-2.5 rounded-xl text-sm bg-white font-semibold"
                    >
                      <option value="Transfer Certificate">Transfer Certificate (TC)</option>
                      <option value="Character Certificate">Character Certificate</option>
                      <option value="Bonafide Certificate">Bonafide Certificate</option>
                      <option value="Migration Certificate">Migration Certificate</option>
                      <option value="Provisional Marksheet">Provisional Marksheet</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">Issue Date</label>
                    <input
                      type="date"
                      value={issueDate}
                      onChange={(e) => setIssueDate(e.target.value)}
                      className="w-full border border-slate-200 px-3 py-2.5 rounded-xl text-sm bg-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 uppercase tracking-wider mb-1">Remarks / Conduct</label>
                  <textarea
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    rows={2}
                    className="w-full border border-slate-200 p-2.5 rounded-xl text-sm bg-white"
                    placeholder="e.g. Good conduct and dues cleared"
                  />
                </div>

                <button
                  type="button"
                  onClick={handleGenerate}
                  disabled={generating}
                  className="bg-amber-600 text-white w-full py-3 px-4 rounded-xl text-sm font-bold hover:bg-amber-700 flex justify-center items-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {generating ? <FaSpinner className="animate-spin" /> : <FaQrcode />}
                  Issue QR-Signed Certificate
                </button>
              </div>
            ) : (
              <div className="text-center py-12 text-slate-400 text-xs">
                Select a student from the left list to issue and generate a printable QR certificate.
              </div>
            )}
          </div>
        </div>

        {/* Last Issued Quick Action Card */}
        {lastIssued && (
          <div className="mt-5 p-4 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
            <div className="flex items-start gap-3">
              <FaCheckCircle className="text-emerald-600 text-lg mt-0.5 shrink-0" />
              <div>
                <div className="font-bold text-sm text-emerald-950">
                  Issued {lastIssued.certificate_type} ({lastIssued.certificate_number}) for{' '}
                  {lastIssued.student?.student_name || lastIssued.metadata?.studentName}
                </div>
                <div className="text-xs text-emerald-800 mt-0.5">
                  Verification link:{' '}
                  <a
                    href={`/verify/certificate/${lastIssued.qr_token}`}
                    target="_blank"
                    rel="noreferrer"
                    className="underline font-semibold"
                  >
                    /verify/certificate/{lastIssued.qr_token?.slice(0, 12)}...
                  </a>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => downloadCertPdfWithQr(lastIssued)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
              >
                <FaDownload /> Download PDF
              </button>
              <button
                type="button"
                onClick={() => copyVerifyLink(lastIssued.verificationUrl || `${window.location.origin}/verify/certificate/${lastIssued.qr_token}`)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold cursor-pointer"
              >
                <FaCopy /> Copy Verify Link
              </button>
              {lastIssued.certificate_type === 'Transfer Certificate' && onOpenDropboxWithPen && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenDropboxWithPen(lastIssued.student?.pen_number || lastIssued.metadata?.penNumber || '')
                  }
                  className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
                >
                  <FaExchangeAlt /> Open UDISE+ DropBox
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Issued Certificates Register */}
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-xs border border-slate-200/80">
        <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-4 flex items-center gap-2">
          <FaHistory className="text-slate-500" /> Issued Certificates Register
        </h3>

        {listLoading ? (
          <div className="py-6 text-center text-xs text-slate-500">Loading register...</div>
        ) : issuedList.length === 0 ? (
          <div className="py-6 text-center text-xs text-slate-400">No certificates issued yet.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  <th className="py-2.5 pr-4">Serial No.</th>
                  <th className="py-2.5 pr-4">Student</th>
                  <th className="py-2.5 pr-4">Certificate</th>
                  <th className="py-2.5 pr-4">Issue Date</th>
                  <th className="py-2.5 pr-4">QR Status</th>
                  <th className="py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {issuedList.map((cert) => {
                  const isRevoked = Boolean(cert.qr_token_revoked_at);
                  const stuName = cert.students?.student_name || cert.metadata?.studentName || 'Student';
                  const stuPen = cert.students?.pen_number || cert.metadata?.penNumber || '';
                  const verifyUrl = cert.verificationUrl || (cert.qr_token ? `${window.location.origin}/verify/certificate/${cert.qr_token}` : null);
                  return (
                    <tr key={cert.id} className="hover:bg-slate-50/70">
                      <td className="py-3 pr-4 font-mono font-bold text-blue-700 whitespace-nowrap">
                        {cert.certificate_number || `CERT-${String(cert.id).slice(0, 6).toUpperCase()}`}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="font-semibold text-slate-900">{stuName}</div>
                        <div className="text-slate-500">
                          {cert.students?.admission_id || cert.metadata?.admissionId || '—'} • Class {cert.students?.grade || cert.metadata?.grade || '—'}
                        </div>
                      </td>
                      <td className="py-3 pr-4 font-medium text-slate-700">{cert.certificate_type}</td>
                      <td className="py-3 pr-4 whitespace-nowrap text-slate-500">
                        {cert.issue_date ? new Date(cert.issue_date).toLocaleDateString('en-GB') : '—'}
                      </td>
                      <td className="py-3 pr-4">
                        {cert.qr_token ? (
                          <span
                            className={`px-2 py-0.5 rounded-full text-xs font-semibold ${
                              isRevoked ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-700'
                            }`}
                          >
                            {isRevoked ? 'Revoked' : 'Verified Active'}
                          </span>
                        ) : (
                          <span className="text-slate-400">Legacy</span>
                        )}
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => downloadCertPdfWithQr(cert)}
                            className="p-1.5 text-blue-600 hover:bg-blue-50 rounded-lg cursor-pointer"
                            title="Download QR PDF"
                          >
                            <FaDownload />
                          </button>
                          {verifyUrl && (
                            <a
                              href={`/verify/certificate/${cert.qr_token}`}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 text-indigo-600 hover:bg-indigo-50 rounded-lg"
                              title="Open Public Verification"
                            >
                              <FaExternalLinkAlt />
                            </a>
                          )}
                          {cert.certificate_type === 'Transfer Certificate' && onOpenDropboxWithPen && (
                            <button
                              type="button"
                              onClick={() => onOpenDropboxWithPen(stuPen)}
                              className="p-1.5 text-amber-600 hover:bg-amber-50 rounded-lg cursor-pointer"
                              title="Send Student to UDISE+ DropBox"
                            >
                              <FaExchangeAlt />
                            </button>
                          )}
                          {cert.qr_token && (
                            <button
                              type="button"
                              onClick={() => handleToggleRevoke(cert)}
                              className={`p-1.5 rounded-lg cursor-pointer ${
                                isRevoked ? 'text-emerald-600 hover:bg-emerald-50' : 'text-orange-600 hover:bg-orange-50'
                              }`}
                              title={isRevoked ? 'Restore Verification' : 'Revoke Verification'}
                            >
                              {isRevoked ? <FaUndo /> : <FaBan />}
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleDelete(cert.id)}
                            className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                            title="Delete Record"
                          >
                            <FaTrash />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default CertificateGenerator;
