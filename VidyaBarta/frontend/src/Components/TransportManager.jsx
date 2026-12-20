import React, { useEffect, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  FaBus,
  FaMapMarkerAlt,
  FaPlus,
  FaSearch,
  FaSpinner,
  FaTrash,
  FaUserPlus,
} from 'react-icons/fa';

const TransportManager = ({ apiUrl, token }) => {
  const [routes, setRoutes] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [routeForm, setRouteForm] = useState({
    route_name: '',
    vehicle_number: '',
    driver_name: '',
    driver_phone: '',
    capacity: 40,
  });

  const [stopFormByRoute, setStopFormByRoute] = useState({});

  const [studentQuery, setStudentQuery] = useState('');
  const [students, setStudents] = useState([]);
  const [assignForm, setAssignForm] = useState({
    student_id: '',
    route_id: '',
    stop_id: '',
    academic_year: '2026-27',
  });

  const headers = { Authorization: `Bearer ${token}` };

  const loadData = async () => {
    try {
      setLoading(true);
      const [routesRes, assignRes] = await Promise.all([
        axios.get(`${apiUrl}/transport/routes`, { headers }),
        axios.get(`${apiUrl}/transport/assignments`, { headers }),
      ]);
      setRoutes(Array.isArray(routesRes.data) ? routesRes.data : []);
      setAssignments(Array.isArray(assignRes.data) ? assignRes.data : []);
    } catch {
      toast.error('Failed to load transport data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCreateRoute = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      await axios.post(`${apiUrl}/transport/routes`, routeForm, { headers });
      toast.success('Bus route added');
      setRouteForm({ route_name: '', vehicle_number: '', driver_name: '', driver_phone: '', capacity: 40 });
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add route');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteRoute = async (id) => {
    if (!window.confirm('Delete this bus route and its stops?')) return;
    try {
      await axios.delete(`${apiUrl}/transport/routes/${id}`, { headers });
      toast.success('Route removed');
      loadData();
    } catch {
      toast.error('Failed to delete route');
    }
  };

  const handleAddStop = async (routeId) => {
    const form = stopFormByRoute[routeId] || {};
    if (!form.stop_name) {
      toast.error('Stop name required');
      return;
    }
    try {
      await axios.post(
        `${apiUrl}/transport/routes/${routeId}/stops`,
        {
          stop_name: form.stop_name,
          pickup_time: form.pickup_time || '',
          drop_time: form.drop_time || '',
          monthly_fee: Number(form.monthly_fee || 0),
        },
        { headers }
      );
      toast.success('Bus stop added');
      setStopFormByRoute((prev) => ({ ...prev, [routeId]: {} }));
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add stop');
    }
  };

  const handleDeleteStop = async (stopId) => {
    try {
      await axios.delete(`${apiUrl}/transport/stops/${stopId}`, { headers });
      toast.success('Stop removed');
      loadData();
    } catch {
      toast.error('Failed to remove stop');
    }
  };

  const searchStudents = async () => {
    if (!studentQuery.trim()) return;
    try {
      const res = await axios.get(`${apiUrl}/students`, {
        params: { search: studentQuery.trim(), limit: 20 },
        headers,
      });
      const rows = res.data?.data || res.data || [];
      setStudents(rows);
      if (rows.length > 0) setAssignForm((prev) => ({ ...prev, student_id: rows[0].id }));
    } catch {
      toast.error('Student search failed');
    }
  };

  const handleAssignStudent = async (e) => {
    e.preventDefault();
    if (!assignForm.student_id || !assignForm.route_id || !assignForm.stop_id) {
      toast.error('Select student, route, and stop');
      return;
    }
    try {
      setSaving(true);
      await axios.post(`${apiUrl}/transport/assignments`, assignForm, { headers });
      toast.success('Student assigned to bus stop');
      loadData();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to assign student');
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveAssignment = async (id) => {
    try {
      await axios.delete(`${apiUrl}/transport/assignments/${id}`, { headers });
      toast.success('Student transport unassigned');
      loadData();
    } catch {
      toast.error('Failed to unassign student');
    }
  };

  const selectedRouteObj = routes.find((r) => r.id === assignForm.route_id);
  const totalMonthlyRevenue = assignments.reduce((sum, a) => sum + Number(a.monthly_fee || 0), 0);

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-xs border border-slate-200/80">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
              <FaBus className="text-lg" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mb-0">School Bus &amp; Stop Fee Mapping</h2>
              <p className="text-xs text-slate-500 mt-0.5 mb-0">
                Manage fleet routes, pickup stops, monthly transport tariffs, and student bus assignments
              </p>
            </div>
          </div>

          <div className="flex gap-3 text-xs font-semibold">
            <div className="px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700">
              Routes: {routes.length} • Riders: {assignments.length}
            </div>
            <div className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
              Est. Monthly Transport: ₹{totalMonthlyRevenue.toLocaleString('en-IN')}
            </div>
          </div>
        </div>

        {/* Add Route Form */}
        <form onSubmit={handleCreateRoute} className="p-4 rounded-xl bg-slate-50 border border-slate-200 mb-6">
          <h3 className="text-sm font-bold text-slate-900 mb-3">Add Bus Route</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <input
              required
              type="text"
              value={routeForm.route_name}
              onChange={(e) => setRouteForm({ ...routeForm, route_name: e.target.value })}
              placeholder="Route Name (e.g. Route 1 - Town)"
              className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
            />
            <input
              type="text"
              value={routeForm.vehicle_number}
              onChange={(e) => setRouteForm({ ...routeForm, vehicle_number: e.target.value })}
              placeholder="Bus Reg. No (AS-04-XXXX)"
              className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
            />
            <input
              type="text"
              value={routeForm.driver_name}
              onChange={(e) => setRouteForm({ ...routeForm, driver_name: e.target.value })}
              placeholder="Driver Name"
              className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
            />
            <input
              type="text"
              value={routeForm.driver_phone}
              onChange={(e) => setRouteForm({ ...routeForm, driver_phone: e.target.value })}
              placeholder="Driver Phone"
              className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
            />
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <FaPlus /> Add Route
            </button>
          </div>
        </form>

        {/* Routes & Stops Cards */}
        {loading ? (
          <div className="py-8 text-center text-xs text-slate-500">
            <FaSpinner className="animate-spin inline mr-2" /> Loading bus routes...
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
            {routes.map((rt) => {
              const stopDraft = stopFormByRoute[rt.id] || {};
              return (
                <div key={rt.id} className="p-4 rounded-xl border border-slate-200 bg-white space-y-3">
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <h4 className="font-bold text-slate-900 text-sm mb-0">
                        {rt.route_name} {rt.vehicle_number ? `(${rt.vehicle_number})` : ''}
                      </h4>
                      <p className="text-xs text-slate-500 mt-0.5 mb-0">
                        Driver: {rt.driver_name || 'N/A'} {rt.driver_phone ? `• ${rt.driver_phone}` : ''} • Riders: {rt.activeRiders}/{rt.capacity}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteRoute(rt.id)}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer text-xs"
                    >
                      <FaTrash />
                    </button>
                  </div>

                  {/* Stops List */}
                  <div className="divide-y divide-slate-100 border border-slate-100 rounded-lg bg-slate-50/70">
                    {(rt.stops || []).length === 0 ? (
                      <div className="p-2.5 text-xs text-slate-400">No stops configured yet.</div>
                    ) : (
                      rt.stops.map((st) => (
                        <div key={st.id} className="px-3 py-2 flex items-center justify-between gap-2 text-xs">
                          <div className="flex items-center gap-2 min-w-0">
                            <FaMapMarkerAlt className="text-amber-600 shrink-0" />
                            <span className="font-semibold text-slate-800 truncate">{st.stop_name}</span>
                            {(st.pickup_time || st.drop_time) && (
                              <span className="text-slate-500">
                                ({st.pickup_time || '—'} / {st.drop_time || '—'})
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <span className="font-bold text-emerald-700">₹{st.monthly_fee}/mo</span>
                            <button
                              type="button"
                              onClick={() => handleDeleteStop(st.id)}
                              className="text-red-500 hover:text-red-700 cursor-pointer"
                            >
                              <FaTrash />
                            </button>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  {/* Add Stop Inline */}
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    <input
                      type="text"
                      value={stopDraft.stop_name || ''}
                      onChange={(e) =>
                        setStopFormByRoute((p) => ({ ...p, [rt.id]: { ...stopDraft, stop_name: e.target.value } }))
                      }
                      placeholder="Stop name"
                      className="sm:col-span-2 border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="text"
                      value={stopDraft.pickup_time || ''}
                      onChange={(e) =>
                        setStopFormByRoute((p) => ({ ...p, [rt.id]: { ...stopDraft, pickup_time: e.target.value } }))
                      }
                      placeholder="Pickup (7:30 AM)"
                      className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
                    />
                    <input
                      type="number"
                      min="0"
                      value={stopDraft.monthly_fee ?? ''}
                      onChange={(e) =>
                        setStopFormByRoute((p) => ({ ...p, [rt.id]: { ...stopDraft, monthly_fee: e.target.value } }))
                      }
                      placeholder="Fee ₹/mo"
                      className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddStop(rt.id)}
                      className="px-2.5 py-1.5 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      + Stop
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Assign Student to Bus Stop */}
        <form onSubmit={handleAssignStudent} className="p-4 rounded-xl bg-amber-50/40 border border-amber-200/80 mb-5">
          <h3 className="text-sm font-bold text-slate-900 mb-3 flex items-center gap-2">
            <FaUserPlus className="text-amber-600" /> Assign Student to Bus Stop
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3 items-start">
            <div>
              <div className="flex gap-1.5">
                <input
                  type="text"
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      searchStudents();
                    }
                  }}
                  placeholder="Search student..."
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
                />
                <button
                  type="button"
                  onClick={searchStudents}
                  className="px-3 py-2 bg-slate-800 text-white rounded-lg text-xs cursor-pointer"
                >
                  <FaSearch />
                </button>
              </div>
              {students.length > 0 && (
                <select
                  value={assignForm.student_id}
                  onChange={(e) => setAssignForm({ ...assignForm, student_id: e.target.value })}
                  className="w-full mt-2 border border-slate-200 rounded-lg px-2.5 py-2 text-xs bg-white font-semibold"
                >
                  {students.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.student_name} ({s.admission_id})
                    </option>
                  ))}
                </select>
              )}
            </div>

            <select
              value={assignForm.route_id}
              onChange={(e) => setAssignForm({ ...assignForm, route_id: e.target.value, stop_id: '' })}
              className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white font-semibold"
            >
              <option value="">-- Select Route --</option>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>{r.route_name}</option>
              ))}
            </select>

            <select
              value={assignForm.stop_id}
              onChange={(e) => setAssignForm({ ...assignForm, stop_id: e.target.value })}
              className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white font-semibold"
            >
              <option value="">-- Select Stop --</option>
              {(selectedRouteObj?.stops || []).map((st) => (
                <option key={st.id} value={st.id}>
                  {st.stop_name} (₹{st.monthly_fee}/mo)
                </option>
              ))}
            </select>

            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold cursor-pointer"
            >
              Assign Bus Pass
            </button>
          </div>
        </form>

        {/* Active Riders Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider">
                <th className="p-3">Student</th>
                <th className="p-3">Route &amp; Bus</th>
                <th className="p-3">Stop &amp; Timings</th>
                <th className="p-3">Monthly Fee</th>
                <th className="p-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {assignments.map((a) => (
                <tr key={a.id} className="hover:bg-slate-50/70">
                  <td className="p-3">
                    <div className="font-bold text-slate-900">{a.students?.student_name || 'Student'}</div>
                    <div className="text-slate-500">{a.students?.admission_id} • Class {a.students?.grade}</div>
                  </td>
                  <td className="p-3 font-semibold text-slate-800">
                    {a.route?.route_name} {a.route?.vehicle_number ? `(${a.route.vehicle_number})` : ''}
                  </td>
                  <td className="p-3 text-slate-600">
                    <div>{a.stop?.stop_name}</div>
                    {a.stop?.pickup_time && <div className="text-slate-400">Pickup: {a.stop.pickup_time}</div>}
                  </td>
                  <td className="p-3 font-bold text-emerald-700">₹{a.monthly_fee}/mo</td>
                  <td className="p-3 text-right">
                    <button
                      type="button"
                      onClick={() => handleRemoveAssignment(a.id)}
                      className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                    >
                      <FaTrash />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

export default TransportManager;
