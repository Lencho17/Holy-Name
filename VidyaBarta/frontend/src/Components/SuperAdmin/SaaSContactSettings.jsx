import React, { useState, useEffect } from 'react';
import axios from 'axios';
import { getAuthHeaders } from '../../utils/authHeaders';

export default function SaaSContactSettings() {
  const [settings, setSettings] = useState({
    contact_email: '',
    contact_phone: '',
    contact_address: ''
  });
  const [inquiries, setInquiries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const apiBase = import.meta.env.VITE_API_URL || '/api';

  useEffect(() => {
    const fetchSettings = async () => {
      try {
        setLoading(true);
        const [settingsRes, inquiriesRes] = await Promise.all([
          axios.get(`${apiBase}/saas-settings`),
          axios.get(`${apiBase}/saas-settings/inquiries`, { headers: getAuthHeaders('admin') }).catch(() => ({ data: [] })),
        ]);
        if (settingsRes.data) setSettings(settingsRes.data);
        setInquiries(Array.isArray(inquiriesRes.data) ? inquiriesRes.data : []);
      } catch (error) {
        console.error('Failed to fetch contact settings', error);
      } finally {
        setLoading(false);
      }
    };
    fetchSettings();
  }, [apiBase]);

  const handleStatusChange = async (id, nextStatus) => {
    try {
      await axios.patch(
        `${apiBase}/saas-settings/inquiries/${id}/status`,
        { status: nextStatus },
        { headers: getAuthHeaders('admin') }
      );
      setInquiries((prev) => prev.map((item) => (item.id === id ? { ...item, status: nextStatus } : item)));
    } catch (error) {
      console.error('Error updating inquiry status', error);
      alert('Failed to update lead status');
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      await axios.put(`${apiBase}/saas-settings`, settings, { headers: getAuthHeaders('admin') });
      alert('Contact settings updated successfully');
    } catch (error) {
      console.error('Error saving contact settings', error);
      alert('Failed to save settings');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-8 text-center text-gray-500">Loading settings...</div>;
  }

  return (
    <div className="space-y-8 max-w-5xl">
      <div className="bg-white p-8 rounded-xl shadow-md border border-gray-100 max-w-3xl">
        <h2 className="text-2xl font-bold mb-6 text-gray-800">Contact Us Settings</h2>
        <p className="text-gray-600 mb-8">Update the global contact information displayed on the VidyaBarta SaaS marketing website.</p>
        
        <form onSubmit={handleSave} className="space-y-6">
          <div>
            <label className="block text-sm font-semibold mb-2 text-gray-700">Contact Email Address</label>
            <input 
              type="email" 
              required 
              value={settings.contact_email} 
              onChange={e => setSettings({...settings, contact_email: e.target.value})} 
              className="w-full border px-4 py-3 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all" 
              placeholder="sales@vidyabarta.com"
            />
          </div>
          
          <div>
            <label className="block text-sm font-semibold mb-2 text-gray-700">Contact Phone Number</label>
            <input 
              type="text" 
              required 
              value={settings.contact_phone} 
              onChange={e => setSettings({...settings, contact_phone: e.target.value})} 
              className="w-full border px-4 py-3 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all" 
              placeholder="+91 98765 43210"
            />
          </div>

          <div>
            <label className="block text-sm font-semibold mb-2 text-gray-700">Physical Address (Optional)</label>
            <textarea 
              rows="3"
              value={settings.contact_address || ''} 
              onChange={e => setSettings({...settings, contact_address: e.target.value})} 
              className="w-full border px-4 py-3 rounded-lg focus:ring-2 focus:ring-blue-500 outline-none transition-all resize-none" 
              placeholder="123 Education Street, City"
            ></textarea>
          </div>

          <div className="pt-4">
            <button 
              type="submit" 
              disabled={saving}
              className={`px-6 py-3 rounded-lg font-bold text-white transition-all shadow-md ${saving ? 'bg-blue-400 cursor-not-allowed' : 'bg-blue-600 hover:bg-blue-700'}`}
            >
              {saving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </form>
      </div>

      <div className="bg-white p-8 rounded-xl shadow-md border border-gray-100">
        <div className="flex items-center justify-between gap-4 mb-6">
          <div>
            <h3 className="text-xl font-bold text-gray-800">Demo &amp; Consultation Requests</h3>
            <p className="text-sm text-gray-500 mt-1">Inbound institutional leads submitted from the VidyaBarta SaaS homepage.</p>
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-bold bg-blue-50 text-blue-700 border border-blue-100">
            {inquiries.length} {inquiries.length === 1 ? 'Lead' : 'Leads'}
          </span>
        </div>

        {inquiries.length === 0 ? (
          <p className="text-sm text-gray-500 py-6 text-center bg-gray-50 rounded-lg border border-dashed border-gray-200">
            No demo requests recorded yet.
          </p>
        ) : (
          <div className="space-y-4">
            {inquiries.map((lead) => (
              <div key={lead.id || lead.tracking_number} className="p-4 rounded-xl border border-gray-200 bg-gray-50/50 flex flex-col md:flex-row md:items-start justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-gray-900">
                      {[lead.first_name, lead.last_name].filter(Boolean).join(' ') || 'Prospective School'}
                    </span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded bg-slate-200 text-slate-700">
                      {lead.organization}
                    </span>
                    {lead.tracking_number && (
                      <span className="text-xs font-mono text-gray-500">{lead.tracking_number}</span>
                    )}
                  </div>
                  <div className="text-xs text-gray-600">{lead.email}</div>
                  <p className="text-sm text-gray-700 pt-1">{lead.message}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    value={lead.status || 'New'}
                    onChange={(e) => handleStatusChange(lead.id, e.target.value)}
                    className="border border-gray-300 bg-white rounded-lg px-3 py-1.5 text-xs font-semibold text-gray-800 outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="New">New</option>
                    <option value="Contacted">Contacted</option>
                    <option value="Scheduled">Scheduled</option>
                    <option value="Closed">Closed</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
