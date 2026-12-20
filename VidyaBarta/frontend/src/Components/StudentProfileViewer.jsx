import React, { useEffect, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import { jsPDF } from 'jspdf';
import {
  FaEdit,
  FaSave,
  FaUser,
  FaDownload,
  FaTimes,
  FaPhone,
  FaMapMarkerAlt,
  FaEnvelope,
  FaBirthdayCake,
  FaTint,
  FaVenusMars,
  FaGraduationCap,
  FaRupeeSign,
  FaIdCard,
  FaCheckCircle,
  FaClock,
  FaHistory,
} from 'react-icons/fa';

const buildInitialForm = (data = {}) => ({
  // Part 1: Common Student Database
  student_name: data.studentName || data.student_name || data.name || '',
  admission_id: data.admissionId || data.admission_id || '',
  date_of_birth: data.dateOfBirth || data.date_of_birth || data.dob || '',
  blood_group: data.bloodGroup || data.blood_group || '',
  gender: data.gender || '',
  aadhar_number: data.aadharNumber || data.aadhar_number || '',
  pen_number: data.penNumber || data.pen_number || '',
  contact_number: data.contactNumber || data.contact_number || data.phone || '',
  email: data.email || '',
  address: data.address || '',
  father_name: data.fatherName || data.father_name || '',
  mother_name: data.motherName || data.mother_name || '',
  guardian_name: data.guardianName || data.guardian_name || data.parentsName || '',
  guardian_phone: data.guardianPhone || data.guardian_phone || data.parentsPhone || '',
  religion: data.religion || '',
  caste: data.caste || '',
  parent_status: data.parentStatus || data.parent_status || '',
  state_code: data.stateCode || data.state_code || '',
  aadhaar_name: data.aadhaarName || data.aadhaar_name || '',
  admission_date: data.admissionDate || data.admission_date || '',
  alternate_mobile: data.alternateMobile || data.alternate_mobile || '',
  is_cwsn: Boolean(data.isCwsn ?? data.is_cwsn),
  // Part 2: Academic Record Database
  academic_session: data.academicSession || data.academic_session || '2026-2027',
  grade: data.className || data.class_name || data.grade || '',
  section: data.section || '',
  roll_number: data.rollNumber || data.roll_number || '',
  stream: data.stream || '',
  enrollment_status: data.enrollmentStatus || data.enrollment_status || 'active',
  mil_subject: data.milSubject || data.mil_subject || '',
  elective_subject: data.electiveSubject || data.elective_subject || '',
  previous_school: data.previousSchool || data.previous_school || '',
  remarks: data.remarks || '',
  // Part 3: Fees Related Database
  fee_category: data.feeCategory || data.fee_category || 'Regular',
  concession_percentage: data.concessionPercentage ?? data.concession_percentage ?? 0,
  concession_note: data.concessionNote || data.concession_note || '',
  admission_fee_paid: Boolean(data.admissionFeePaid ?? data.admission_fee_paid),
  readmission_verified: Boolean(data.readmissionVerified ?? data.readmission_verified),
  readmission_deadline: data.readmissionDeadline || data.readmission_deadline || '',
});

const formatCurrency = (val) => `Rs. ${Number(val || 0).toLocaleString('en-IN')}`;

const FieldRow = ({ label, editing, children, value }) => (
  <div className="bg-slate-50/80 p-3 rounded-xl border border-slate-100">
    <span className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">
      {label}
    </span>
    {editing ? (
      children
    ) : (
      <span className="text-sm font-semibold text-slate-800 break-words">
        {value !== undefined && value !== null && String(value).trim() !== '' ? value : 'N/A'}
      </span>
    )}
  </div>
);

const StudentProfileViewer = ({ student, onClose, onEditSubjects, onUpdate, apiUrl }) => {
  const studentId = student?._id || student?.id;
  const [activePart, setActivePart] = useState('common');
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isLoadingUnified, setIsLoadingUnified] = useState(false);
  const [unified, setUnified] = useState(null);
  const [formData, setFormData] = useState(() => buildInitialForm(student));

  useEffect(() => {
    setFormData(buildInitialForm(student));
  }, [student]);

  useEffect(() => {
    if (!studentId || !apiUrl) return undefined;
    let cancelled = false;

    const loadUnifiedProfile = async () => {
      setIsLoadingUnified(true);
      try {
        const token = localStorage.getItem('adminToken') || localStorage.getItem('teacherToken');
        const res = await axios.get(`${apiUrl}/students/${studentId}/unified`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!cancelled && res.data) {
          setUnified(res.data);
          const loadedData = res.data.merged || res.data.common;
          if (loadedData) {
            setFormData(buildInitialForm(loadedData));
          }
        }
      } catch (err) {
        console.warn('Could not load unified student parts, using directory snapshot:', err.message);
      } finally {
        if (!cancelled) setIsLoadingUnified(false);
      }
    };

    loadUnifiedProfile();
    return () => {
      cancelled = true;
    };
  }, [apiUrl, studentId]);

  const commonView = unified?.common || student || {};
  const academicView = unified?.academic || student || {};
  const feeView = unified?.fees || student || {};
  const mergedView = unified?.merged || student || {};
  const relations = unified?.academic?.relations || {};
  const ledger = unified?.fees?.ledger || {};
  const auditLogs = unified?.auditLogs || [];

  const handleFieldChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = async () => {
    if (!studentId) return;
    setIsSaving(true);
    try {
      const token = localStorage.getItem('adminToken');
      const res = await axios.put(`${apiUrl}/students/${studentId}`, formData, {
        headers: { Authorization: `Bearer ${token}` },
      });

      if (res.data) {
        let latestLogs = unified?.auditLogs || [];
        try {
          const logRes = await axios.get(`${apiUrl}/students/${studentId}/audit-logs?limit=25`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (Array.isArray(logRes.data?.logs)) latestLogs = logRes.data.logs;
        } catch {
          // keep previous audit logs on transient fetch miss
        }

        setUnified((prev) => ({
          ...(prev || {}),
          common: res.data.common || prev?.common,
          academic: {
            ...(prev?.academic || {}),
            ...(res.data.academic || {}),
          },
          fees: {
            ...(prev?.fees || {}),
            ...(res.data.fees || {}),
          },
          merged: res.data,
          auditLogs: latestLogs,
        }));
      }

      setIsEditing(false);
      toast.success('Centralized student profile updated across all 3 parts');
      if (onUpdate) onUpdate();
    } catch (err) {
      console.error('Error saving centralized student profile:', err);
      toast.error(err.response?.data?.message || 'Failed to save centralized student profile');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadPDF = () => {
    const doc = new jsPDF();
    doc.setFillColor(30, 58, 138);
    doc.rect(0, 0, 210, 28, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(18);
    doc.setFont('helvetica', 'bold');
    doc.text('Centralized Student Dossier', 105, 17, { align: 'center' });

    const renderSection = (title, rows, startY) => {
      let y = startY;
      if (y > 250) {
        doc.addPage();
        y = 20;
      }
      doc.setTextColor(30, 58, 138);
      doc.setFontSize(13);
      doc.setFont('helvetica', 'bold');
      doc.text(title, 18, y);
      doc.setDrawColor(200);
      doc.line(18, y + 2, 192, y + 2);
      y += 10;

      doc.setTextColor(30, 41, 59);
      doc.setFontSize(10);
      rows.forEach(([label, val]) => {
        if (y > 275) {
          doc.addPage();
          y = 20;
        }
        doc.setFont('helvetica', 'bold');
        doc.text(String(label), 18, y);
        doc.setFont('helvetica', 'normal');
        doc.text(String(val || 'N/A'), 72, y);
        y += 7;
      });
      return y + 6;
    };

    let cursorY = 40;
    cursorY = renderSection(
      'Part 1: Common Student Profile',
      [
        ['Student Name:', formData.student_name],
        ['Admission ID:', formData.admission_id],
        ['Date of Birth:', formData.date_of_birth],
        ['Gender / Blood Group:', `${formData.gender || 'N/A'} / ${formData.blood_group || 'N/A'}`],
        ['Aadhar Number:', formData.aadhar_number],
        ['PEN Number:', formData.pen_number],
        ['Phone:', formData.contact_number],
        ['Email:', formData.email],
        ['Father / Mother:', `${formData.father_name || 'N/A'} / ${formData.mother_name || 'N/A'}`],
        ['Guardian:', `${formData.guardian_name || 'N/A'} (${formData.guardian_phone || 'N/A'})`],
        ['Address:', formData.address],
      ],
      cursorY
    );

    cursorY = renderSection(
      'Part 2: Academic Record Database',
      [
        ['Academic Session:', formData.academic_session],
        ['Class & Section:', `${formData.grade || 'N/A'} - ${formData.section || 'A'}`],
        ['Roll Number:', formData.roll_number],
        ['Stream:', formData.stream || 'General'],
        ['Enrollment Status:', String(formData.enrollment_status || 'active').toUpperCase()],
        ['MIL Subject:', formData.mil_subject],
        ['Elective Subject:', formData.elective_subject],
        ['Attendance Summary:', relations.attendanceSummary?.percentage !== null && relations.attendanceSummary?.percentage !== undefined ? `${relations.attendanceSummary.percentage}% (${relations.attendanceSummary.presentCount}/${relations.attendanceSummary.totalRecorded})` : 'No records yet'],
        ['Previous School:', formData.previous_school],
      ],
      cursorY
    );

    renderSection(
      'Part 3: Fees Related Database',
      [
        ['Fee Category:', formData.fee_category],
        ['Concession %:', `${Number(formData.concession_percentage || 0)}%`],
        ['Admission Fee Paid:', formData.admission_fee_paid ? 'Paid' : 'Pending'],
        ['Readmission Verified:', formData.readmission_verified ? 'Verified' : 'Pending'],
        ['Readmission Deadline:', formData.readmission_deadline || 'Not set'],
        ['Total Paid Recorded:', formatCurrency(feeView.total_paid)],
        ['Total Fines Due:', formatCurrency(feeView.total_fines_due)],
      ],
      cursorY
    );

    doc.save(`${formData.student_name || 'Student'}_Centralized_Profile.pdf`);
  };

  const enrollmentStatus = String(
    formData.enrollment_status || mergedView.enrollment_status || 'active'
  ).toLowerCase();
  const isActive = enrollmentStatus === 'active';

  const tabs = [
    { id: 'common', label: '1. Common Student DB', icon: <FaUser size={13} /> },
    { id: 'academic', label: '2. Academic Record DB', icon: <FaGraduationCap size={14} /> },
    { id: 'fees', label: '3. Fees Related DB', icon: <FaRupeeSign size={13} /> },
    { id: 'audit', label: `4. Audit Trail (${auditLogs.length})`, icon: <FaHistory size={12} /> },
  ];

  return (
    <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-[60] flex items-center justify-center p-4 animate-fadeIn">
      <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full overflow-hidden flex flex-col max-h-[92vh]">
        {/* Header */}
        <div className="flex justify-between items-center p-5 border-b border-slate-100 bg-slate-50">
          <div>
            <h3 className="text-xl font-bold text-slate-900 flex items-center gap-2">
              <FaIdCard className="text-blue-600" /> Centralized Student Record
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Single source of truth synchronized across Common, Academic &amp; Fee databases
            </p>
          </div>
          <div className="flex items-center gap-2">
            {!isEditing ? (
              <button
                onClick={() => setIsEditing(true)}
                className="flex items-center gap-2 text-xs sm:text-sm font-bold text-blue-600 bg-blue-50 px-3 py-1.5 rounded-lg hover:bg-blue-100 transition-colors"
              >
                <FaEdit /> Edit Profile
              </button>
            ) : (
              <>
                <button
                  onClick={() => {
                    setFormData(buildInitialForm(mergedView));
                    setIsEditing(false);
                  }}
                  className="text-xs sm:text-sm font-semibold text-slate-600 px-3 py-1.5 rounded-lg hover:bg-slate-200"
                >
                  Cancel
                </button>
                <button
                  onClick={handleSave}
                  disabled={isSaving}
                  className="flex items-center gap-2 text-xs sm:text-sm font-bold text-white bg-emerald-600 px-4 py-1.5 rounded-lg hover:bg-emerald-700 transition-colors disabled:opacity-50"
                >
                  <FaSave /> {isSaving ? 'Saving...' : 'Save All'}
                </button>
              </>
            )}
            <button onClick={onClose} className="text-slate-400 hover:text-slate-600 p-2 transition-colors">
              <FaTimes size={18} />
            </button>
          </div>
        </div>

        {/* Summary Banner + 3-Part Switcher */}
        <div className="px-6 pt-5 pb-3 border-b border-slate-100 bg-white">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 mb-4">
            <div className="w-16 h-16 bg-blue-50 border border-blue-200 rounded-xl overflow-hidden flex items-center justify-center flex-shrink-0">
              {commonView.photo_url ? (
                <img src={commonView.photo_url} alt="Profile" className="w-full h-full object-cover" />
              ) : (
                <FaUser className="text-3xl text-blue-400" />
              )}
            </div>
            <div className="flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-xl font-black text-slate-900 truncate">
                  {formData.student_name || 'Unnamed Student'}
                </h2>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider ${
                    isActive ? 'bg-emerald-100 text-emerald-700' : 'bg-amber-100 text-amber-700'
                  }`}
                >
                  {enrollmentStatus}
                </span>
                {isLoadingUnified && (
                  <span className="text-[11px] text-slate-400 font-medium">Syncing parts...</span>
                )}
              </div>
              <p className="text-xs font-medium text-slate-500 mt-1">
                Class {formData.grade || 'N/A'} {formData.section ? `- Sec ${formData.section}` : ''} • Admission ID:{' '}
                <span className="font-mono text-slate-700">{formData.admission_id || 'N/A'}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {tabs.map((tab) => {
              const active = activePart === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActivePart(tab.id)}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all ${
                    active
                      ? 'bg-blue-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                  }`}
                >
                  {tab.icon}
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Active Tab Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {activePart === 'common' && (
            <>
              <div>
                <h4 className="text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-3">
                  Core Identity &amp; Demographic Details
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <FieldRow label="Student Full Name" editing={isEditing} value={formData.student_name}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.student_name}
                      onChange={(e) => handleFieldChange('student_name', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Admission ID" editing={isEditing} value={formData.admission_id}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.admission_id}
                      onChange={(e) => handleFieldChange('admission_id', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Date of Birth"
                    editing={isEditing}
                    value={
                      formData.date_of_birth && (
                        <span className="inline-flex items-center gap-1.5">
                          <FaBirthdayCake className="text-slate-400" /> {formData.date_of_birth}
                        </span>
                      )
                    }
                  >
                    <input
                      type="date"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.date_of_birth}
                      onChange={(e) => handleFieldChange('date_of_birth', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Gender"
                    editing={isEditing}
                    value={
                      formData.gender && (
                        <span className="inline-flex items-center gap-1.5">
                          <FaVenusMars className="text-pink-400" /> {formData.gender}
                        </span>
                      )
                    }
                  >
                    <select
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.gender}
                      onChange={(e) => handleFieldChange('gender', e.target.value)}
                    >
                      <option value="">Select</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </FieldRow>
                  <FieldRow
                    label="Blood Group"
                    editing={isEditing}
                    value={
                      formData.blood_group && (
                        <span className="inline-flex items-center gap-1.5">
                          <FaTint className="text-red-400" /> {formData.blood_group}
                        </span>
                      )
                    }
                  >
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.blood_group}
                      onChange={(e) => handleFieldChange('blood_group', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="PEN Number" editing={isEditing} value={formData.pen_number}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.pen_number}
                      onChange={(e) => handleFieldChange('pen_number', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Aadhar Number" editing={isEditing} value={formData.aadhar_number}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.aadhar_number}
                      onChange={(e) => handleFieldChange('aadhar_number', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Religion" editing={isEditing} value={formData.religion}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.religion}
                      onChange={(e) => handleFieldChange('religion', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Caste / Category" editing={isEditing} value={formData.caste}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.caste}
                      onChange={(e) => handleFieldChange('caste', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Parent Status" editing={isEditing} value={formData.parent_status}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.parent_status}
                      onChange={(e) => handleFieldChange('parent_status', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Student State Code" editing={isEditing} value={formData.state_code}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.state_code}
                      onChange={(e) => handleFieldChange('state_code', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Name as per AADHAAR" editing={isEditing} value={formData.aadhaar_name}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.aadhaar_name}
                      onChange={(e) => handleFieldChange('aadhaar_name', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Admission Date" editing={isEditing} value={formData.admission_date}>
                    <input
                      type="date"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.admission_date}
                      onChange={(e) => handleFieldChange('admission_date', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Alternate Mobile" editing={isEditing} value={formData.alternate_mobile}>
                    <input
                      type="tel"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.alternate_mobile}
                      onChange={(e) => handleFieldChange('alternate_mobile', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Whether CWSN?" editing={isEditing} value={formData.is_cwsn ? 'Yes' : 'No'}>
                    <select
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.is_cwsn ? 'Yes' : 'No'}
                      onChange={(e) => handleFieldChange('is_cwsn', e.target.value === 'Yes')}
                    >
                      <option value="No">No</option>
                      <option value="Yes">Yes</option>
                    </select>
                  </FieldRow>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-3">
                  Parents, Guardian &amp; Contact Information
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <FieldRow label="Father's Name" editing={isEditing} value={formData.father_name}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.father_name}
                      onChange={(e) => handleFieldChange('father_name', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Mother's Name" editing={isEditing} value={formData.mother_name}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.mother_name}
                      onChange={(e) => handleFieldChange('mother_name', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Guardian Name" editing={isEditing} value={formData.guardian_name}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.guardian_name}
                      onChange={(e) => handleFieldChange('guardian_name', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Guardian Phone" editing={isEditing} value={formData.guardian_phone}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.guardian_phone}
                      onChange={(e) => handleFieldChange('guardian_phone', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Primary Contact Number"
                    editing={isEditing}
                    value={
                      formData.contact_number && (
                        <span className="inline-flex items-center gap-1.5">
                          <FaPhone className="text-blue-500" size={12} /> {formData.contact_number}
                        </span>
                      )
                    }
                  >
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.contact_number}
                      onChange={(e) => handleFieldChange('contact_number', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Email Address"
                    editing={isEditing}
                    value={
                      formData.email && (
                        <span className="inline-flex items-center gap-1.5">
                          <FaEnvelope className="text-purple-500" size={12} /> {formData.email}
                        </span>
                      )
                    }
                  >
                    <input
                      type="email"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.email}
                      onChange={(e) => handleFieldChange('email', e.target.value)}
                    />
                  </FieldRow>
                  <div className="sm:col-span-2">
                    <FieldRow
                      label="Residential Address"
                      editing={isEditing}
                      value={
                        formData.address && (
                          <span className="inline-flex items-center gap-1.5">
                            <FaMapMarkerAlt className="text-orange-500 flex-shrink-0" size={12} /> {formData.address}
                          </span>
                        )
                      }
                    >
                      <textarea
                        rows={2}
                        className="w-full text-sm p-1.5 border rounded bg-white"
                        value={formData.address}
                        onChange={(e) => handleFieldChange('address', e.target.value)}
                      />
                    </FieldRow>
                  </div>
                </div>
              </div>
            </>
          )}

          {activePart === 'academic' && (
            <>
              <div>
                <div className="flex justify-between items-center mb-3">
                  <h4 className="text-xs font-extrabold text-slate-500 uppercase tracking-wider">
                    Current Session Academic Profile
                  </h4>
                  {onEditSubjects && (
                    <button
                      type="button"
                      onClick={onEditSubjects}
                      className="text-xs font-bold text-blue-600 hover:text-blue-800 px-3 py-1 rounded-lg bg-blue-50"
                    >
                      Quick Subject Editor
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <FieldRow label="Academic Session" editing={isEditing} value={formData.academic_session}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.academic_session}
                      onChange={(e) => handleFieldChange('academic_session', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Class / Grade" editing={isEditing} value={formData.grade}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.grade}
                      onChange={(e) => handleFieldChange('grade', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Section" editing={isEditing} value={formData.section}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.section}
                      onChange={(e) => handleFieldChange('section', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Roll Number" editing={isEditing} value={formData.roll_number}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.roll_number}
                      onChange={(e) => handleFieldChange('roll_number', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Stream (XI / XII)" editing={isEditing} value={formData.stream || 'General'}>
                    <select
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.stream}
                      onChange={(e) => handleFieldChange('stream', e.target.value)}
                    >
                      <option value="">General / N/A</option>
                      <option value="Science">Science</option>
                      <option value="Arts">Arts</option>
                      <option value="Commerce">Commerce</option>
                    </select>
                  </FieldRow>
                  <FieldRow label="Enrollment Status" editing={isEditing} value={enrollmentStatus.toUpperCase()}>
                    <select
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.enrollment_status}
                      onChange={(e) => handleFieldChange('enrollment_status', e.target.value)}
                    >
                      <option value="active">Active</option>
                      <option value="not_progressed">Not Progressed</option>
                      <option value="dropbox">Dropbox</option>
                      <option value="prev_session">Previous Session</option>
                    </select>
                  </FieldRow>
                  <FieldRow label="MIL Subject" editing={isEditing} value={formData.mil_subject}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.mil_subject}
                      onChange={(e) => handleFieldChange('mil_subject', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Elective Subject" editing={isEditing} value={formData.elective_subject}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.elective_subject}
                      onChange={(e) => handleFieldChange('elective_subject', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Previous School" editing={isEditing} value={formData.previous_school}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.previous_school}
                      onChange={(e) => handleFieldChange('previous_school', e.target.value)}
                    />
                  </FieldRow>
                </div>
                <div className="mt-3">
                  <FieldRow label="Academic Remarks" editing={isEditing} value={formData.remarks || 'No remarks'}>
                    <textarea
                      rows={2}
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.remarks}
                      onChange={(e) => handleFieldChange('remarks', e.target.value)}
                    />
                  </FieldRow>
                </div>
              </div>

              {/* Linked Academic Snapshot */}
              <div>
                <h4 className="text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-3">
                  Linked Academic Records Summary
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="p-3 rounded-xl border border-slate-200 bg-white">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Attendance</span>
                    <span className="text-lg font-black text-slate-800">
                      {relations.attendanceSummary?.percentage !== null &&
                      relations.attendanceSummary?.percentage !== undefined
                        ? `${relations.attendanceSummary.percentage}%`
                        : '—'}
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      {relations.attendanceSummary?.totalRecorded || 0} days logged
                    </span>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 bg-white">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Exam Marks</span>
                    <span className="text-lg font-black text-slate-800">
                      {relations.marks?.length || 0}
                    </span>
                    <span className="block text-[11px] text-slate-500">subject entries</span>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 bg-white">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Admit Cards</span>
                    <span className="text-lg font-black text-slate-800">
                      {relations.admitCards?.length || 0}
                    </span>
                    <span className="block text-[11px] text-slate-500">linked exams</span>
                  </div>
                  <div className="p-3 rounded-xl border border-slate-200 bg-white">
                    <span className="text-[11px] font-bold text-slate-400 uppercase block">Certificates</span>
                    <span className="text-lg font-black text-slate-800">
                      {relations.certificates?.length || 0}
                    </span>
                    <span className="block text-[11px] text-slate-500">
                      {relations.udise ? 'UDISE Linked' : 'No UDISE'}
                    </span>
                  </div>
                </div>
                {Array.isArray(academicView.history) && academicView.history.length > 0 && (
                  <div className="mt-4 border border-slate-200 rounded-xl p-3 bg-white">
                    <span className="block text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                      Recorded Sessions ({academicView.history.length})
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {academicView.history.map((sess) => (
                        <span
                          key={sess.id || sess.academic_session}
                          className={`text-xs px-2.5 py-1 rounded-lg border font-semibold ${
                            sess.is_current
                              ? 'bg-blue-50 border-blue-200 text-blue-700'
                              : 'bg-slate-50 border-slate-200 text-slate-600'
                          }`}
                        >
                          {sess.academic_session}: {sess.grade || '—'} {sess.section ? `(${sess.section})` : ''}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          )}

          {activePart === 'fees' && (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-[11px] font-bold text-emerald-700 uppercase block">Total Paid Verified</span>
                  <span className="text-xl font-black text-emerald-900">
                    {formatCurrency(feeView.total_paid)}
                  </span>
                </div>
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                  <span className="text-[11px] font-bold text-amber-700 uppercase block">Unpaid Fines Due</span>
                  <span className="text-xl font-black text-amber-900">
                    {formatCurrency(feeView.total_fines_due)}
                  </span>
                </div>
                <div className="p-4 rounded-xl bg-blue-50 border border-blue-200">
                  <span className="text-[11px] font-bold text-blue-700 uppercase block">Admission / Readmission</span>
                  <div className="flex items-center gap-1.5 mt-1 text-sm font-bold text-blue-900">
                    {formData.admission_fee_paid ? (
                      <>
                        <FaCheckCircle className="text-emerald-600" /> Admission Paid
                      </>
                    ) : (
                      <>
                        <FaClock className="text-amber-600" /> Admission Unpaid
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-3">
                  Fee Profile &amp; Concession Rules
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  <FieldRow label="Fee Category" editing={isEditing} value={formData.fee_category}>
                    <select
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.fee_category}
                      onChange={(e) => handleFieldChange('fee_category', e.target.value)}
                    >
                      <option value="Regular">Regular</option>
                      <option value="Concession">Concession</option>
                      <option value="Scholarship">Scholarship</option>
                      <option value="Staff Ward">Staff Ward</option>
                      <option value="RTE">RTE</option>
                    </select>
                  </FieldRow>
                  <FieldRow
                    label="Concession %"
                    editing={isEditing}
                    value={`${Number(formData.concession_percentage || 0)}%`}
                  >
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.5"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.concession_percentage}
                      onChange={(e) => handleFieldChange('concession_percentage', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow label="Readmission Deadline" editing={isEditing} value={formData.readmission_deadline}>
                    <input
                      type="date"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.readmission_deadline || ''}
                      onChange={(e) => handleFieldChange('readmission_deadline', e.target.value)}
                    />
                  </FieldRow>
                  <FieldRow
                    label="Admission Fee Paid"
                    editing={isEditing}
                    value={formData.admission_fee_paid ? 'Paid' : 'Pending'}
                  >
                    <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 mt-1">
                      <input
                        type="checkbox"
                        checked={formData.admission_fee_paid}
                        onChange={(e) => handleFieldChange('admission_fee_paid', e.target.checked)}
                      />
                      Mark Paid
                    </label>
                  </FieldRow>
                  <FieldRow
                    label="Readmission Verified"
                    editing={isEditing}
                    value={formData.readmission_verified ? 'Verified' : 'Pending'}
                  >
                    <label className="inline-flex items-center gap-2 text-sm font-medium text-slate-700 mt-1">
                      <input
                        type="checkbox"
                        checked={formData.readmission_verified}
                        onChange={(e) => handleFieldChange('readmission_verified', e.target.checked)}
                      />
                      Mark Verified
                    </label>
                  </FieldRow>
                  <FieldRow label="Concession Note" editing={isEditing} value={formData.concession_note}>
                    <input
                      type="text"
                      className="w-full text-sm p-1.5 border rounded bg-white"
                      value={formData.concession_note}
                      onChange={(e) => handleFieldChange('concession_note', e.target.value)}
                    />
                  </FieldRow>
                </div>
              </div>

              {/* Recent Fines & Transactions */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="border border-slate-200 rounded-xl p-4 bg-white">
                  <h5 className="text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-2">
                    Recent Transactions ({ledger.transactions?.length || 0})
                  </h5>
                  {ledger.transactions && ledger.transactions.length > 0 ? (
                    <div className="space-y-2 max-h-40 overflow-y-auto">
                      {ledger.transactions.slice(0, 6).map((tx) => (
                        <div key={tx.id} className="flex justify-between items-center text-xs p-2 rounded bg-slate-50">
                          <div>
                            <div className="font-bold text-slate-800">{tx.fee_record_id || tx.payment_method || 'Payment'}</div>
                            <div className="text-slate-400 font-mono">{tx.sbi_reference_id || tx.order_id || '—'}</div>
                          </div>
                          <div className="text-right">
                            <div className="font-bold text-slate-900">{formatCurrency(tx.gross_amount)}</div>
                            <span className="text-[10px] font-bold uppercase text-blue-600">{tx.status}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic">No payment transactions recorded yet.</p>
                  )}
                </div>

                <div className="border border-slate-200 rounded-xl p-4 bg-white">
                  <h5 className="text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-2">
                    Late Fees &amp; Fines ({ledger.fines?.length || 0})
                  </h5>
                  {ledger.fines && ledger.fines.length > 0 ? (
                    <div className="space-y-2 max-h-40 overflow-y-auto">
                      {ledger.fines.slice(0, 6).map((fine) => (
                        <div key={fine.id} className="flex justify-between items-center text-xs p-2 rounded bg-slate-50">
                          <div>
                            <div className="font-bold text-slate-800">{fine.category}</div>
                            <div className="text-slate-500 truncate max-w-[170px]">{fine.reason}</div>
                          </div>
                          <div className="text-right">
                            <div className="font-bold text-slate-900">{formatCurrency(fine.amount)}</div>
                            <span className="text-[10px] font-bold uppercase text-amber-600">{fine.status}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400 italic">No late fees or disciplinary fines on file.</p>
                  )}
                </div>
              </div>
            </>
          )}

          {activePart === 'audit' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-extrabold text-slate-500 uppercase tracking-wider">
                  Centralized Student Change Audit Trail
                </h4>
                <span className="text-[11px] text-slate-400">Most recent 25 changes</span>
              </div>
              {auditLogs.length > 0 ? (
                <div className="space-y-2.5">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/70">
                      <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-bold uppercase bg-blue-100 text-blue-700">
                            {log.domain || 'general'}
                          </span>
                          <span className="text-xs font-bold text-slate-800 uppercase">{log.action}</span>
                        </div>
                        <span className="text-[11px] text-slate-400">
                          {log.created_at ? new Date(log.created_at).toLocaleString() : '—'}
                        </span>
                      </div>
                      {Array.isArray(log.changed_fields) && log.changed_fields.length > 0 && (
                        <div className="text-xs text-slate-600 mb-1">
                          Fields: <span className="font-mono text-slate-800">{log.changed_fields.join(', ')}</span>
                        </div>
                      )}
                      <div className="text-[11px] text-slate-500">
                        By: {log.actor_email || log.actor_role || 'System'}
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-6 text-center rounded-xl border border-dashed border-slate-200 text-xs text-slate-400">
                  No audit events logged for this student yet. Future profile, academic, fee, and promotion edits will appear here.
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-100 bg-slate-50 flex justify-between items-center gap-3 flex-shrink-0">
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            ID: <span className="font-mono">{studentId}</span>
          </span>
          <div className="flex items-center gap-3 ml-auto">
            <button
              onClick={onClose}
              className="px-5 py-2 text-sm font-bold text-slate-600 hover:bg-slate-200 rounded-xl transition-colors"
            >
              Close
            </button>
            <button
              onClick={handleDownloadPDF}
              className="px-5 py-2 text-sm font-bold text-white bg-blue-600 hover:bg-blue-700 rounded-xl shadow-sm flex items-center gap-2 transition-all"
            >
              <FaDownload /> Download Centralized PDF
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default StudentProfileViewer;
