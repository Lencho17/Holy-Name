import React, { useMemo } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { sortClasses } from '../utils/classOrder';

const GENDER_COLORS = {
  Boys: '#2563EB',
  Girls: '#DB2777',
  Transgender: '#7C3AED',
  Unspecified: '#64748B',
};

const normalizeGenderCounts = (stats, students = []) => {
  if (stats && typeof stats.total === 'number') {
    const boys = Number(stats.boys || 0);
    const girls = Number(stats.girls || 0);
    const transgender = Number(stats.transgender || 0);
    const known = boys + girls + transgender;
    const total = Number(stats.totalActive ?? stats.total ?? known);
    const unspecified = Math.max(0, total - known);
    return { boys, girls, transgender, unspecified, total };
  }

  let boys = 0;
  let girls = 0;
  let transgender = 0;
  let unspecified = 0;

  (students || []).forEach((s) => {
    const status = String(s.enrollment_status || 'active').toLowerCase();
    if (status === 'dropbox' || status === 'alumni' || status === 'inactive') return;
    const g = String(s.gender || '').toLowerCase().trim();
    if (g === 'male' || g === 'boy') boys += 1;
    else if (g === 'female' || g === 'girl') girls += 1;
    else if (g === 'transgender') transgender += 1;
    else unspecified += 1;
  });

  return {
    boys,
    girls,
    transgender,
    unspecified,
    total: boys + girls + transgender + unspecified,
  };
};

const buildClassDistribution = (stats, students = [], activeClassList = [], formatClassDisplay) => {
  const formatName = (name) => (formatClassDisplay ? formatClassDisplay(name) : name);

  const countByClass = new Map();
  if (stats?.classes && typeof stats.classes === 'object' && Object.keys(stats.classes).length > 0) {
    Object.entries(stats.classes).forEach(([clsKey, info]) => {
      const count = Number(info?.total || 0);
      if (count > 0) countByClass.set(clsKey, count);
    });
  } else {
    (students || []).forEach((s) => {
      const status = String(s.enrollment_status || 'active').toLowerCase();
      if (status === 'dropbox' || status === 'alumni' || status === 'inactive') return;
      const cls = String(s.grade || s.classLevel || 'Unassigned').trim() || 'Unassigned';
      countByClass.set(cls, (countByClass.get(cls) || 0) + 1);
    });
  }

  const orderedKeys = [];
  const seen = new Set();
  (activeClassList || []).forEach((c) => {
    const name = c?.name || c;
    if (name && countByClass.has(name) && !seen.has(name)) {
      orderedKeys.push(name);
      seen.add(name);
    }
  });

  const remaining = sortClasses(
    Array.from(countByClass.keys()).filter((k) => !seen.has(k))
  );
  orderedKeys.push(...remaining);

  return orderedKeys.map((clsKey) => ({
    rawName: clsKey,
    name: formatName(clsKey),
    students: countByClass.get(clsKey) || 0,
  }));
};

const AdminDashboardCharts = ({
  stats = null,
  students = [],
  activeClassList = [],
  formatClassDisplay,
}) => {
  const classDistribution = useMemo(
    () => buildClassDistribution(stats, students, activeClassList, formatClassDisplay),
    [stats, students, activeClassList, formatClassDisplay]
  );

  const genderSummary = useMemo(
    () => normalizeGenderCounts(stats, students),
    [stats, students]
  );

  const genderSegments = useMemo(() => {
    const raw = [
      { name: 'Boys', value: genderSummary.boys, color: GENDER_COLORS.Boys },
      { name: 'Girls', value: genderSummary.girls, color: GENDER_COLORS.Girls },
    ];
    if (genderSummary.transgender > 0) {
      raw.push({ name: 'Transgender', value: genderSummary.transgender, color: GENDER_COLORS.Transgender });
    }
    if (genderSummary.unspecified > 0) {
      raw.push({ name: 'Unspecified', value: genderSummary.unspecified, color: GENDER_COLORS.Unspecified });
    }
    const denom = genderSummary.total > 0 ? genderSummary.total : 1;
    return raw.map((item) => ({
      ...item,
      pct: Math.round((item.value / denom) * 1000) / 10,
    }));
  }, [genderSummary]);

  const nonZeroGenderSlices = useMemo(
    () => genderSegments.filter((item) => item.value > 0),
    [genderSegments]
  );

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-6">
      {/* Left Card: Class Distribution */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs animate-fadeIn flex flex-col">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-0">Student Distribution by Class</h3>
            <p className="text-xs font-medium text-slate-500 mt-0.5 mb-0">
              Active enrollment across {classDistribution.length} {classDistribution.length === 1 ? 'class' : 'classes'}
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-blue-50 text-blue-700 text-xs font-bold border border-blue-100 shrink-0">
            {genderSummary.total} Total
          </span>
        </div>

        {classDistribution.length === 0 ? (
          <div className="h-64 flex items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
            No active student class distribution data available yet.
          </div>
        ) : (
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={classDistribution} margin={{ top: 8, right: 8, left: -12, bottom: 4 }}>
                <XAxis dataKey="name" tick={{ fontSize: 11, fill: '#475569' }} stroke="#CBD5E1" />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#475569' }} stroke="#CBD5E1" />
                <Tooltip
                  cursor={{ fill: 'rgba(59, 130, 246, 0.08)' }}
                  formatter={(value) => [`${value} students`, 'Enrolled']}
                  contentStyle={{
                    borderRadius: '10px',
                    border: '1px solid #E2E8F0',
                    boxShadow: '0 6px 16px rgba(15, 23, 42, 0.08)',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="students" fill="#2563EB" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Right Card: Gender Ratio with Donut Center Text & Legend */}
      <div className="bg-white rounded-2xl p-5 border border-slate-200/80 shadow-xs animate-fadeIn flex flex-col">
        <div className="flex items-center justify-between gap-3 mb-4">
          <div>
            <h3 className="text-base sm:text-lg font-bold text-slate-900 mb-0">Gender Ratio</h3>
            <p className="text-xs font-medium text-slate-500 mt-0.5 mb-0">
              Active students gender breakdown
            </p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-bold border border-slate-200 shrink-0">
            {genderSummary.total} Students
          </span>
        </div>

        {genderSummary.total === 0 ? (
          <div className="h-64 flex items-center justify-center rounded-lg border border-dashed border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
            No active student gender data available yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center my-auto">
            {/* Donut Chart with Center Summary */}
            <div className="sm:col-span-6 relative h-56 flex items-center justify-center">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={nonZeroGenderSlices}
                    cx="50%"
                    cy="50%"
                    innerRadius={58}
                    outerRadius={82}
                    paddingAngle={nonZeroGenderSlices.length > 1 ? 4 : 0}
                    dataKey="value"
                    stroke="none"
                  >
                    {nonZeroGenderSlices.map((entry) => (
                      <Cell key={entry.name} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    formatter={(value, name, item) => [
                      `${value} (${item?.payload?.pct ?? 0}%)`,
                      name,
                    ]}
                    contentStyle={{
                      borderRadius: '10px',
                      border: '1px solid #E2E8F0',
                      boxShadow: '0 6px 16px rgba(15, 23, 42, 0.08)',
                      fontSize: '12px',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>

              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
                <span className="text-2xl font-black text-slate-900 leading-none">
                  {genderSummary.total}
                </span>
                <span className="text-[11px] font-semibold text-slate-500 mt-1">
                  Total Students
                </span>
              </div>
            </div>

            {/* Accessible Text Legend & Counts */}
            <ul className="sm:col-span-6 space-y-2.5" aria-label="Gender ratio breakdown">
              {genderSegments.map((item) => (
                <li
                  key={item.name}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-lg bg-slate-50 border border-slate-200/80"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      aria-hidden="true"
                      className="w-3 h-3 rounded-full shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <span className="text-xs font-bold text-slate-800 truncate">
                      {item.name}
                    </span>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="text-sm font-black text-slate-900">{item.value}</span>
                    <span className="ml-1.5 text-xs font-semibold text-slate-600">
                      ({item.pct}%)
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminDashboardCharts;
