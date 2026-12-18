import React from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts';

const CLASS_DISTRIBUTION = [
  { name: 'Class 1', students: 45 },
  { name: 'Class 2', students: 52 },
  { name: 'Class 3', students: 38 },
  { name: 'Class 4', students: 65 },
  { name: 'Class 5', students: 48 },
];

const GENDER_DISTRIBUTION = [
  { name: 'Boys', value: 540 },
  { name: 'Girls', value: 430 },
];

const AdminDashboardCharts = () => (
  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 mb-10">
    <div
      className="bg-white rounded-xl p-6 border border-gray-100 shadow-[0_15px_40px_rgba(0,0,0,0.03)] animate-fadeIn"
    >
      <h3 className="text-lg font-black text-gray-800 mb-6">Student Distribution by Class</h3>
      <div className="h-64">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={CLASS_DISTRIBUTION}>
            <XAxis dataKey="name" tick={{ fontSize: 12 }} stroke="#9CA3AF" />
            <YAxis tick={{ fontSize: 12 }} stroke="#9CA3AF" />
            <Tooltip cursor={{ fill: 'transparent' }} contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)' }} />
            <Bar dataKey="students" fill="#3B82F6" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>

    <div
      className="bg-white rounded-xl p-6 border border-gray-100 shadow-[0_15px_40px_rgba(0,0,0,0.03)] animate-fadeIn"
    >
      <h3 className="text-lg font-black text-gray-800 mb-6">Gender Ratio</h3>
      <div className="h-64 flex justify-center">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={GENDER_DISTRIBUTION}
              cx="50%"
              cy="50%"
              innerRadius={60}
              outerRadius={80}
              paddingAngle={5}
              dataKey="value"
            >
              <Cell fill="#3B82F6" />
              <Cell fill="#EC4899" />
            </Pie>
            <Tooltip contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.1)' }} />
          </PieChart>
        </ResponsiveContainer>
      </div>
    </div>
  </div>
);

export default AdminDashboardCharts;
