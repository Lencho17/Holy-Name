import React, { useState, useEffect, useCallback, useMemo } from 'react';
import toast from 'react-hot-toast';
import { FaBookOpen, FaPlus, FaTrash, FaFileUpload, FaExternalLinkAlt, FaSpinner } from 'react-icons/fa';

const MATERIAL_TYPES = ['Homework', 'Syllabus', 'Study Material', 'Worksheet'];

export default function TeacherHomeworkPanel({ apiUrl, token, assignments = [], staffData }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const assignedClassOptions = useMemo(() => {
    const map = new Map();
    (assignments || []).forEach((a) => {
      const cls = a.class_name || a.class_level;
      if (!cls) return;
      const key = `${cls}__${a.section || 'ALL'}`;
      if (!map.has(key)) {
        map.set(key, { class_level: cls, section: a.section || 'ALL', subjects: new Set() });
      }
      (a.subject_teachers || []).forEach((st) => {
        if (st.subject) map.get(key).subjects.add(st.subject);
      });
    });
    return Array.from(map.values()).map((x) => ({ ...x, subjects: Array.from(x.subjects) }));
  }, [assignments]);

  const [form, setForm] = useState({
    class_level: '',
    section: 'A',
    subject: '',
    material_type: 'Homework',
    title: '',
    deadline: '',
    description: '',
    file_url: '',
  });

  useEffect(() => {
    if (assignedClassOptions.length > 0 && !form.class_level) {
      setForm((prev) => ({
        ...prev,
        class_level: assignedClassOptions[0].class_level,
        section: assignedClassOptions[0].section || 'A',
        subject: assignedClassOptions[0].subjects[0] || prev.subject,
      }));
    }
  }, [assignedClassOptions, form.class_level]);

  const activeToken = token || localStorage.getItem('staffToken') || localStorage.getItem('adminToken');

  const fetchItems = useCallback(async () => {
    if (!activeToken) return;
    setLoading(true);
    try {
      const res = await fetch(`${apiUrl}/staff/assignments`, {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (!res.ok) {
        setItems([]);
      } else {
        const data = await res.json();
        setItems(Array.isArray(data) ? data : []);
      }
    } catch {
      toast.error('Failed to load posted materials');
    } finally {
      setLoading(false);
    }
  }, [apiUrl, activeToken]);

  useEffect(() => {
    fetchItems();
  }, [fetchItems]);

  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const fd = new FormData();
    fd.append('file', file);
    setUploading(true);
    try {
      const res = await fetch(`${apiUrl}/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${activeToken}` },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Upload failed');
      setForm((prev) => ({ ...prev, file_url: data.url || data.secure_url || '' }));
      toast.success('Attachment uploaded');
    } catch (err) {
      toast.error(err.message || 'Attachment upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title.trim() || !form.class_level.trim() || !form.subject.trim()) {
      toast.error('Class, Subject, and Title are required');
      return;
    }
    setSaving(true);
    try {
      const res = await fetch(`${apiUrl}/staff/assignments`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({
          ...form,
          school_id: staffData?.school_id || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Failed to publish');
      toast.success(`${form.material_type} published for ${form.class_level}`);
      setForm((prev) => ({
        ...prev,
        title: '',
        description: '',
        deadline: '',
        file_url: '',
      }));
      fetchItems();
    } catch (err) {
      toast.error(err.message || 'Failed to publish item');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm('Delete this posted item?')) return;
    try {
      const res = await fetch(`${apiUrl}/staff/assignments/${id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if (!res.ok) throw new Error('Delete failed');
      setItems((prev) => prev.filter((item) => item.id !== id));
      toast.success('Removed');
    } catch (err) {
      toast.error(err.message || 'Failed to delete');
    }
  };

  return (
    <div className="space-y-6">
      {/* Publish Form */}
      <form onSubmit={handleSubmit} className="bg-slate-50/80 border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <FaBookOpen className="text-blue-600" /> Publish Homework, Syllabus or Study Material
          </h3>
          {assignedClassOptions.length > 0 && (
            <select
              value={`${form.class_level}__${form.section}`}
              onChange={(e) => {
                const [cls, sec] = e.target.value.split('__');
                const matched = assignedClassOptions.find((x) => x.class_level === cls && x.section === sec);
                setForm((prev) => ({
                  ...prev,
                  class_level: cls || prev.class_level,
                  section: sec || prev.section,
                  subject: matched?.subjects[0] || prev.subject,
                }));
              }}
              className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
            >
              {assignedClassOptions.map((opt) => (
                <option key={`${opt.class_level}__${opt.section}`} value={`${opt.class_level}__${opt.section}`}>
                  Quick Fill: Class {opt.class_level} ({opt.section})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Material Type</label>
            <select
              value={form.material_type}
              onChange={(e) => setForm({ ...form, material_type: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
            >
              {MATERIAL_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Class *</label>
            <input
              type="text"
              required
              placeholder="e.g. X"
              value={form.class_level}
              onChange={(e) => setForm({ ...form, class_level: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Section</label>
            <input
              type="text"
              placeholder="e.g. A or ALL"
              value={form.section}
              onChange={(e) => setForm({ ...form, section: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Subject *</label>
            <input
              type="text"
              required
              placeholder="e.g. Mathematics"
              value={form.subject}
              onChange={(e) => setForm({ ...form, subject: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2">
            <label className="block text-xs font-semibold text-slate-600 mb-1">Title *</label>
            <input
              type="text"
              required
              data-no-uppercase="true"
              placeholder="e.g. Chapter 4 Quadratic Equations Practice Sheet"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Submission Deadline</label>
            <input
              type="date"
              value={form.deadline}
              onChange={(e) => setForm({ ...form, deadline: e.target.value })}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Instructions / Topics Covered</label>
          <textarea
            rows={3}
            data-no-uppercase="true"
            placeholder="Write instructions, page numbers, or syllabus outline..."
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
          />
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 cursor-pointer">
              {uploading ? <FaSpinner className="animate-spin" /> : <FaFileUpload />}
              {uploading ? 'Uploading...' : 'Attach PDF / File'}
              <input type="file" onChange={handleFileUpload} className="hidden" />
            </label>
            {form.file_url && (
              <span className="text-xs text-emerald-700 font-semibold">
                Attachment ready ({form.file_url.slice(0, 32)}...)
              </span>
            )}
          </div>

          <button
            type="submit"
            disabled={saving || uploading}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-sm font-bold shadow-xs disabled:opacity-60 cursor-pointer"
          >
            <FaPlus /> {saving ? 'Publishing...' : 'Publish Item'}
          </button>
        </div>
      </form>

      {/* Published List */}
      <div>
        <h3 className="text-sm font-bold text-slate-700 mb-3">
          Your Posted Homework & Study Materials ({items.length})
        </h3>
        {loading ? (
          <p className="text-sm text-slate-500">Loading items...</p>
        ) : items.length === 0 ? (
          <p className="text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl p-6 text-center">
            You have not published any homework or study materials yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {items.map((item) => (
              <div key={item.id} className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-2">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-blue-50 text-blue-700">
                        {item.material_type || 'Homework'}
                      </span>
                      <span className="text-xs font-semibold text-slate-600">
                        Class {item.class_level} ({item.section || 'ALL'}) • {item.subject}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                      title="Delete item"
                    >
                      <FaTrash size={13} />
                    </button>
                  </div>
                  <h4 className="font-bold text-slate-900 text-sm">{item.title}</h4>
                  {item.description && (
                    <p className="text-xs text-slate-600 mt-1 line-clamp-3">{item.description}</p>
                  )}
                </div>
                <div className="flex items-center justify-between text-xs text-slate-500 pt-2 border-t border-slate-100">
                  <span>{item.deadline ? `Due: ${String(item.deadline).slice(0, 10)}` : 'No deadline'}</span>
                  {item.file_url && (
                    <a
                      href={item.file_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-600 hover:underline font-semibold"
                    >
                      Attachment <FaExternalLinkAlt size={10} />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
