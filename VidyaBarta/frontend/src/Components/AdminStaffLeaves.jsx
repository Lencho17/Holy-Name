import React, { useEffect, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  FaCalendarAlt,
  FaChalkboardTeacher,
  FaCheckCircle,
  FaClock,
  FaExchangeAlt,
  FaSpinner,
  FaTimesCircle,
  FaTrash,
  FaUserCheck,
} from 'react-icons/fa';

const API_URL = import.meta.env.VITE_API_URL || '/api';

const formatDisplayDate = (dateStr) => {
  if (!dateStr) return '—';
  const d = new Date(dateStr);
  if (isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString('en-GB').replace(/\//g, '-');
};

const AdminStaffLeaves = () => {
  const [activeSubTab, setActiveSubTab] = useState('leaves');
  const [leaves, setLeaves] = useState([]);
  const [loading, setLoading] = useState(true);

  const [planDate, setPlanDate] = useState(new Date().toISOString().split('T')[0]);
  const [subPlan, setSubPlan] = useState(null);
  const [subLoading, setSubLoading] = useState(false);
  const [selectedProxyBySlot, setSelectedProxyBySlot] = useState({});
  const [assigningSlotKey, setAssigningSlotKey] = useState('');

  const getAuthHeaders = () => ({
    Authorization: `Bearer ${localStorage.getItem('adminToken')}`,
  });

  const fetchLeaves = async () => {
    try {
      const res = await axios.get(`${API_URL}/staff/admin/leaves`, {
        headers: getAuthHeaders(),
      });
      setLeaves(Array.isArray(res.data) ? res.data : []);
    } catch (err) {
      console.error('Failed to fetch staff leaves', err);
      toast.error('Failed to load leave requests');
    } finally {
      setLoading(false);
    }
  };

  const fetchSubstitutionPlan = async (targetDate = planDate) => {
    try {
      setSubLoading(true);
      const res = await axios.get(`${API_URL}/staff/admin/substitutions`, {
        params: { date: targetDate },
        headers: getAuthHeaders(),
      });
      const plan = res.data;
      setSubPlan(plan);

      const defaults = {};
      (plan?.affectedSlots || []).forEach((slot) => {
        const key = `${slot.periodNumber}-${slot.classLevel}-${slot.section}`;
        if (slot.assignedSubstitution?.substitute_staff_id) {
          defaults[key] = slot.assignedSubstitution.substitute_staff_id;
        } else if (slot.recommendedTeachers?.length > 0) {
          defaults[key] = slot.recommendedTeachers[0].id;
        }
      });
      setSelectedProxyBySlot(defaults);
    } catch (err) {
      console.error('Failed to fetch substitution plan', err);
      toast.error(err.response?.data?.message || 'Failed to load proxy planner');
    } finally {
      setSubLoading(false);
    }
  };

  useEffect(() => {
    fetchLeaves();
    fetchSubstitutionPlan(planDate);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleStatusUpdate = async (leaveItem, status) => {
    try {
      await axios.patch(
        `${API_URL}/staff/admin/leaves/${leaveItem.id}`,
        { status },
        { headers: getAuthHeaders() }
      );
      toast.success(`Leave ${status.toLowerCase()} successfully`);
      fetchLeaves();
      if (status === 'Approved' && leaveItem.start_date) {
        const targetDay = String(leaveItem.start_date).split('T')[0];
        setPlanDate(targetDay);
        fetchSubstitutionPlan(targetDay);
      } else {
        fetchSubstitutionPlan(planDate);
      }
    } catch {
      toast.error('Failed to update leave status');
    }
  };

  const handleAssignProxy = async (slot) => {
    const slotKey = `${slot.periodNumber}-${slot.classLevel}-${slot.section}`;
    const substituteStaffId = selectedProxyBySlot[slotKey];
    if (!substituteStaffId) {
      toast.error('Select a substitute teacher first');
      return;
    }

    try {
      setAssigningSlotKey(slotKey);
      await axios.post(
        `${API_URL}/staff/admin/substitutions`,
        {
          substitution_date: slot.substitutionDate,
          period_number: slot.periodNumber,
          class_level: slot.classLevel,
          section: slot.section,
          subject: slot.subject,
          absent_staff_id: slot.absentStaffId,
          substitute_staff_id: substituteStaffId,
          leave_id: slot.leaveId,
        },
        { headers: getAuthHeaders() }
      );
      toast.success(`Proxy assigned for ${slot.classLevel}-${slot.section} (Period ${slot.periodNumber})`);
      fetchSubstitutionPlan(planDate);
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to assign proxy teacher');
    } finally {
      setAssigningSlotKey('');
    }
  };

  const handleCancelProxy = async (subId) => {
    try {
      await axios.delete(`${API_URL}/staff/admin/substitutions/${subId}`, {
        headers: getAuthHeaders(),
      });
      toast.success('Proxy assignment cancelled');
      fetchSubstitutionPlan(planDate);
    } catch {
      toast.error('Failed to cancel proxy assignment');
    }
  };

  if (loading) return <div className="p-8 text-center text-sm text-slate-500">Loading leave requests...</div>;

  const summary = subPlan?.summary || {
    teachersOnLeaveCount: 0,
    totalAffectedPeriods: 0,
    assignedProxies: 0,
    uncoveredPeriods: 0,
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl shadow-xs border border-slate-200/80 overflow-hidden">
        <div className="p-5 sm:p-6 border-b border-slate-100 bg-slate-50/70 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-lg sm:text-xl font-bold text-slate-900 mb-0">
              Staff Leaves &amp; Proxy Substitution Planner
            </h3>
            <p className="text-xs text-slate-500 mt-1 mb-0">
              Approve staff leave requests and assign free teachers for uncovered timetable periods
            </p>
          </div>

          <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200 gap-1 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setActiveSubTab('leaves')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                activeSubTab === 'leaves' ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Leave Requests ({leaves.filter((l) => l.status === 'Pending').length} Pending)
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveSubTab('proxies');
                fetchSubstitutionPlan(planDate);
              }}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                activeSubTab === 'proxies' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <FaExchangeAlt />
              Daily Proxy Planner
              {summary.uncoveredPeriods > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 font-bold text-[11px]">
                  {summary.uncoveredPeriods}
                </span>
              )}
            </button>
          </div>
        </div>

        {activeSubTab === 'leaves' ? (
          <div className="p-5 sm:p-6">
            {leaves.length === 0 ? (
              <p className="text-slate-500 text-sm text-center py-8">No leave applications found.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200">
                      <th className="p-3.5 text-xs font-semibold text-slate-500 uppercase">Staff</th>
                      <th className="p-3.5 text-xs font-semibold text-slate-500 uppercase">Dates</th>
                      <th className="p-3.5 text-xs font-semibold text-slate-500 uppercase">Type</th>
                      <th className="p-3.5 text-xs font-semibold text-slate-500 uppercase">Reason</th>
                      <th className="p-3.5 text-xs font-semibold text-slate-500 uppercase">Status</th>
                      <th className="p-3.5 text-xs font-semibold text-slate-500 uppercase text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {leaves.map((leave, idx) => (
                      <tr key={leave.id || idx} className="hover:bg-slate-50/70 transition-colors">
                        <td className="p-3.5">
                          <p className="font-bold text-slate-900 mb-0">{leave.staff?.name || 'Unknown'}</p>
                          <p className="text-xs text-slate-500 mb-0">{leave.staff?.email || 'N/A'}</p>
                        </td>
                        <td className="p-3.5 font-medium text-slate-700 whitespace-nowrap text-xs">
                          {formatDisplayDate(leave.start_date)} to {formatDisplayDate(leave.end_date)}
                        </td>
                        <td className="p-3.5 text-slate-700 font-semibold text-xs">{leave.leave_type}</td>
                        <td className="p-3.5 text-xs text-slate-600 max-w-xs truncate" title={leave.reason}>
                          {leave.reason}
                        </td>
                        <td className="p-3.5">
                          {leave.status === 'Approved' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-100 text-emerald-700 font-semibold text-xs rounded-md">
                              <FaCheckCircle /> Approved
                            </span>
                          ) : leave.status === 'Rejected' ? (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-red-100 text-red-700 font-semibold text-xs rounded-md">
                              <FaTimesCircle /> Rejected
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2.5 py-1 bg-amber-100 text-amber-700 font-semibold text-xs rounded-md">
                              <FaClock /> Pending
                            </span>
                          )}
                        </td>
                        <td className="p-3.5 text-right">
                          {leave.status === 'Pending' ? (
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => handleStatusUpdate(leave, 'Approved')}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                onClick={() => handleStatusUpdate(leave, 'Rejected')}
                                className="px-3 py-1.5 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg cursor-pointer"
                              >
                                Reject
                              </button>
                            </div>
                          ) : leave.status === 'Approved' ? (
                            <button
                              type="button"
                              onClick={() => {
                                const d = String(leave.start_date || '').split('T')[0];
                                if (d) {
                                  setPlanDate(d);
                                  fetchSubstitutionPlan(d);
                                }
                                setActiveSubTab('proxies');
                              }}
                              className="px-2.5 py-1 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-xs font-semibold rounded-lg cursor-pointer"
                            >
                              Plan Proxies &rarr;
                            </button>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : (
          <div className="p-5 sm:p-6 space-y-5">
            {/* Controls & KPI Strip */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <label className="text-xs font-semibold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                  <FaCalendarAlt className="text-indigo-600" /> Target Date:
                </label>
                <input
                  type="date"
                  value={planDate}
                  onChange={(e) => {
                    const nextDate = e.target.value;
                    setPlanDate(nextDate);
                    if (nextDate) fetchSubstitutionPlan(nextDate);
                  }}
                  className="border border-slate-200 rounded-lg px-3 py-1.5 text-sm font-semibold text-slate-800"
                />
                {subPlan?.dayOfWeek && (
                  <span className="px-2.5 py-1 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100 text-xs font-bold">
                    {subPlan.dayOfWeek}
                  </span>
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="px-3 py-2 rounded-xl bg-slate-50 border border-slate-200">
                  <div className="text-xs text-slate-500">On Leave</div>
                  <div className="text-base font-bold text-slate-900">{summary.teachersOnLeaveCount}</div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="text-xs text-amber-700">Affected Periods</div>
                  <div className="text-base font-bold text-amber-900">{summary.totalAffectedPeriods}</div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div className="text-xs text-emerald-700">Assigned Proxies</div>
                  <div className="text-base font-bold text-emerald-900">{summary.assignedProxies}</div>
                </div>
                <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200">
                  <div className="text-xs text-rose-700">Uncovered</div>
                  <div className="text-base font-bold text-rose-900">{summary.uncoveredPeriods}</div>
                </div>
              </div>
            </div>

            {subLoading ? (
              <div className="py-12 text-center text-sm text-slate-500">
                <FaSpinner className="animate-spin inline mr-2 text-indigo-600" />
                Scanning timetable clashes &amp; teacher availability...
              </div>
            ) : !subPlan || subPlan.affectedSlots?.length === 0 ? (
              <div className="py-10 px-4 text-center bg-slate-50 rounded-xl border border-dashed border-slate-200">
                <FaUserCheck className="text-3xl text-emerald-500 mx-auto mb-2" />
                <h4 className="text-base font-bold text-slate-800 mb-1">All Timetable Periods Covered</h4>
                <p className="text-xs text-slate-500 mb-0">
                  {summary.teachersOnLeaveCount > 0
                    ? `${summary.teachersOnLeaveCount} staff member(s) are on approved leave on ${formatDisplayDate(planDate)}, with no conflicting class timetable periods scheduled on ${subPlan?.dayOfWeek || 'this day'}.`
                    : `No approved teacher leaves overlap ${formatDisplayDate(planDate)}.`}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-500 uppercase tracking-wider">
                      <th className="p-3.5">Period</th>
                      <th className="p-3.5">Class &amp; Subject</th>
                      <th className="p-3.5">Absent Teacher</th>
                      <th className="p-3.5">Recommended Free Teacher</th>
                      <th className="p-3.5 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-xs">
                    {subPlan.affectedSlots.map((slot) => {
                      const slotKey = `${slot.periodNumber}-${slot.classLevel}-${slot.section}`;
                      const assigned = slot.assignedSubstitution;
                      const isAssigning = assigningSlotKey === slotKey;

                      return (
                        <tr key={slotKey} className="hover:bg-slate-50/70">
                          <td className="p-3.5 whitespace-nowrap">
                            <span className="font-bold text-slate-900">Period {slot.periodNumber}</span>
                            {slot.startTime && (
                              <div className="text-slate-500 mt-0.5">
                                {slot.startTime}{slot.endTime ? ` - ${slot.endTime}` : ''}
                              </div>
                            )}
                          </td>
                          <td className="p-3.5">
                            <div className="font-bold text-slate-900">
                              {slot.classLevel} ({slot.section})
                            </div>
                            <div className="text-indigo-700 font-semibold">{slot.subject}</div>
                          </td>
                          <td className="p-3.5">
                            <div className="font-semibold text-rose-700">{slot.absentStaffName}</div>
                            <div className="text-slate-500">{slot.leaveType || 'Approved Leave'}</div>
                          </td>
                          <td className="p-3.5 min-w-[260px]">
                            {assigned ? (
                              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                                <FaChalkboardTeacher />
                                <span>{assigned.substituteStaffName}</span>
                              </div>
                            ) : (
                              <select
                                value={selectedProxyBySlot[slotKey] || ''}
                                onChange={(e) =>
                                  setSelectedProxyBySlot((prev) => ({ ...prev, [slotKey]: e.target.value }))
                                }
                                className="w-full border border-slate-200 rounded-lg px-2.5 py-2 text-xs font-semibold text-slate-800 bg-white"
                              >
                                <option value="">Select available teacher...</option>
                                {slot.recommendedTeachers.map((cand) => (
                                  <option key={cand.id} value={cand.id}>
                                    {cand.name}
                                    {cand.isSubjectMatch ? ' [Subject Match]' : ''}
                                    {` (${cand.dailyLoad} classes today)`}
                                  </option>
                                ))}
                              </select>
                            )}
                          </td>
                          <td className="p-3.5 text-right whitespace-nowrap">
                            {assigned ? (
                              <button
                                type="button"
                                onClick={() => handleCancelProxy(assigned.id)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-red-50 hover:bg-red-100 text-red-700 border border-red-200 rounded-lg text-xs font-semibold cursor-pointer"
                              >
                                <FaTrash /> Cancel Proxy
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isAssigning || !selectedProxyBySlot[slotKey]}
                                onClick={() => handleAssignProxy(slot)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                {isAssigning ? <FaSpinner className="animate-spin" /> : <FaCheckCircle />}
                                Assign Proxy
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminStaffLeaves;
