import React, { useState, useEffect, useRef } from 'react';
import {
  FiArrowRight,
  FiShield,
  FiMonitor,
  FiTrendingUp,
  FiCheck,
  FiCheckCircle,
  FiCalendar,
  FiCreditCard,
  FiUsers,
  FiBookOpen,
  FiLayers,
  FiGlobe,
  FiFileText,
  FiMail,
  FiPhoneCall,
  FiClock,
  FiAward,
  FiSliders,
} from 'react-icons/fi';
import * as Icons from 'react-icons/fi';
import { Link } from 'react-router-dom';
import axios from 'axios';

const DEFAULT_FEATURES = [
  {
    id: 'feat-upi',
    icon: 'FiCreditCard',
    tag: 'Finance & UPI',
    title: 'Dynamic UPI QR & Bank CSV Reconciliation',
    description:
      'Collect semester fees with amount-encoded UPI QR codes, capture UTR transaction IDs, auto-match against uploaded bank CSV statements, and generate instant PDF receipts.',
  },
  {
    id: 'feat-timetable',
    icon: 'FiCalendar',
    tag: 'Academics',
    title: 'Conflict-Free Timetable Engine',
    description:
      'Assign Class Teachers and subject specialists in compact views and auto-generate conflict-free class and staff schedules with configurable recess breaks.',
  },
  {
    id: 'feat-admissions',
    icon: 'FiFileText',
    tag: 'Admissions',
    title: 'Digital Admissions & Checkout',
    description:
      'Launch online admission forms, custom document uploads, UDISE student records, live application tracking, and integrated admission checkout.',
  },
  {
    id: 'feat-exams',
    icon: 'FiAward',
    tag: 'Examinations',
    title: 'Exams, Admit Cards & Marksheets',
    description:
      'Schedule terminal & grading exams, automate hall seating arrangements, issue verified admit cards, and publish spreadsheets & mark sheets.',
  },
  {
    id: 'feat-portals',
    icon: 'FiUsers',
    tag: 'Portals',
    title: 'Dedicated Student & Faculty Hubs',
    description:
      'Separate role-scoped portals for principals, teachers, staff, and students to check daily timetables, attendance, leaves, payroll, and fee dues.',
  },
  {
    id: 'feat-multitenant',
    icon: 'FiGlobe',
    tag: 'SaaS Ready',
    title: 'Multi-School Custom Domains',
    description:
      'Run multiple schools from a single SuperAdmin console with isolated tenants, custom school domains, theme presets, and subscription controls.',
  },
];

const DEFAULT_PRICING_PLANS = [
  {
    id: 'plan-starter',
    name: 'Campus Starter',
    description: 'Essential digital website, admissions, and core student directory for growing schools.',
    price: '₹2,999',
    interval: '/month',
    is_popular: false,
    button_text: 'Start with Starter',
    button_link: '/admin-signup',
    features: [
      'Branded School Website & Notices',
      'Online Admission Form & Tracker',
      'Student & Staff Directory (up to 500)',
      'Digital Attendance & Holidays Calendar',
      'Email Support',
    ],
  },
  {
    id: 'plan-growth',
    name: 'Campus Pro OS',
    description: 'Complete academic automation, multi-head semester fees, UPI reconciliation, and portals.',
    price: '₹5,999',
    interval: '/month',
    is_popular: true,
    button_text: 'Register Your School',
    button_link: '/admin-signup',
    features: [
      'Everything in Campus Starter',
      'Dynamic UPI QR + Bank CSV Reconciliation',
      '10-Head Semester Fees & PDF Fee Receipts',
      'Auto Timetable Generator & Teacher Mapping',
      'Exams, Admit Cards & Student/Staff Portals',
      'Custom Domain Support & Priority Assistance',
    ],
  },
  {
    id: 'plan-enterprise',
    name: 'Trust & Group',
    description: 'Multi-school network management with SuperAdmin analytics and custom onboarding.',
    price: 'Custom',
    interval: 'pricing',
    is_popular: false,
    button_text: 'Talk to Sales',
    button_link: '#contact',
    features: [
      'Unlimited Schools & Campuses',
      'Central SuperAdmin Governance Console',
      'Custom UDISE & Bulk Data Migration',
      'Dedicated Account Onboarding',
      'SLA Uptime Guarantee',
    ],
  },
];

const DEFAULT_FAQS = [
  {
    question: 'How does VidyaBarta verify student UPI fee payments without costly payment gateways?',
    answer:
      'Parents scan a dynamic amount-encoded UPI QR or pay via any UPI app and submit their transaction/UTR reference ID. Payments stay marked Pending (48-hour verification window) until the school admin uploads the bank statement CSV, which our engine automatically matches and reconciles.',
  },
  {
    question: 'Can multiple schools run on VidyaBarta with their own domain names?',
    answer:
      'Yes. VidyaBarta is built as a multi-tenant SaaS architecture. Each institution receives isolated student, staff, academic, and fee records, along with its own branded website and custom domain routing.',
  },
  {
    question: 'How quickly can we configure classes, subjects, and automated timetables?',
    answer:
      'Admins can import school classes, assign Class Teachers and subject specialists from our compact row-based assignment view, configure recess breaks, and auto-fill weekly schedules without teacher double-bookings in minutes.',
  },
  {
    question: 'Are separate logins provided for Principals, Teachers, Staff, and Students?',
    answer:
      'Yes. Role-based portals ensure Admins manage operations, Teachers view class schedules and upload marks/attendance, and Students download timetables, admit cards, and fee receipts.',
  },
];

const WORKSPACE_TABS = [
  {
    id: 'overview',
    label: 'Command Center',
    icon: FiMonitor,
    summary: 'Real-time enrollment, fee collection, and academic operations at a glance.',
  },
  {
    id: 'fees',
    label: 'UPI & Bank CSV Fees',
    icon: FiCreditCard,
    summary: '10 semester fee heads, dynamic UPI QR codes, UTR tracking & instant PDF receipts.',
  },
  {
    id: 'academics',
    label: 'Timetable & Teachers',
    icon: FiCalendar,
    summary: 'Compact Class-Subject-Teacher mapping and automated conflict-free schedules.',
  },
  {
    id: 'portals',
    label: 'Student & Staff Portals',
    icon: FiUsers,
    summary: 'Dedicated mobile-ready portals for students, parents, teachers, and admissions.',
  },
];

const WORKSPACE_CHART_BARS = [42, 58, 51, 68, 63, 79, 74, 88, 84, 94, 91, 98];

const WorkspacePreview = () => {
  const [activeTab, setActiveTab] = useState('overview');
  const [expandFeeSample, setExpandFeeSample] = useState('sem1');
  const tabRefs = useRef({});

  const handleTabSelect = (tabId) => {
    setActiveTab(tabId);
    tabRefs.current[tabId]?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
      behavior: 'smooth',
    });
  };

  const handleTabKeyDown = (e, idx) => {
    let nextIdx = null;
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % WORKSPACE_TABS.length;
    else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + WORKSPACE_TABS.length) % WORKSPACE_TABS.length;
    else if (e.key === 'Home') nextIdx = 0;
    else if (e.key === 'End') nextIdx = WORKSPACE_TABS.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      const nextTab = WORKSPACE_TABS[nextIdx];
      handleTabSelect(nextTab.id);
      tabRefs.current[nextTab.id]?.focus();
    }
  };

  const activeMeta = WORKSPACE_TABS.find((t) => t.id === activeTab) || WORKSPACE_TABS[0];

  return (
    <div className="max-w-6xl mx-auto">
      {/* Accessible Tablist */}
      <div className="flex flex-col items-center mb-6">
        <div
          role="tablist"
          aria-label="VidyaBarta Platform Modules"
          className="saas-tablist inline-flex items-center gap-1 p-1.5 bg-slate-100/90 border border-slate-200/90 rounded-2xl max-w-full overflow-x-auto"
        >
          {WORKSPACE_TABS.map((tab, idx) => {
            const TabIcon = tab.icon;
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                type="button"
                role="tab"
                id={`workspace-tab-${tab.id}`}
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => handleTabSelect(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`saas-tab relative flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  selected
                    ? 'bg-white text-blue-700 shadow-sm'
                    : 'text-slate-600 hover:text-slate-950 hover:bg-white/60'
                }`}
              >
                <TabIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
        <p className="text-xs sm:text-sm text-slate-500 mt-3 text-center max-w-xl">
          {activeMeta.summary}
        </p>
      </div>

      {/* Browser-Chrome Showcase Frame */}
      <div className="rounded-3xl border border-slate-200/90 bg-white shadow-2xl shadow-slate-900/10 overflow-hidden">
        {/* Window Top Chrome */}
        <div className="h-11 bg-slate-950 px-4 sm:px-6 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2" aria-hidden="true">
            <span className="w-3 h-3 rounded-full bg-rose-500/80" />
            <span className="w-3 h-3 rounded-full bg-amber-400/80" />
            <span className="w-3 h-3 rounded-full bg-emerald-400/80" />
          </div>
          <div className="px-3 py-1 rounded-lg bg-slate-900 border border-slate-800 text-[11px] font-mono text-slate-300 truncate max-w-[260px] sm:max-w-none">
            app.vidyabarta.com / workspace / {activeTab}
          </div>
          <div className="hidden sm:flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
            Live Sync
          </div>
        </div>

        {/* Panel Content */}
        <div className="bg-slate-50/70">
          {/* Tab Panel 1: Command Center */}
          <div
            role="tabpanel"
            aria-labelledby="workspace-tab-overview"
            hidden={activeTab !== 'overview'}
          >
            <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[420px]">
              {/* Mini Sidebar */}
              <div className="hidden lg:flex lg:col-span-3 bg-white border-r border-slate-200/80 p-5 flex-col justify-between">
                <div className="space-y-1.5">
                  <div className="px-3 py-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    School Operations
                  </div>
                  {[
                    { label: 'Overview', icon: FiMonitor, active: true },
                    { label: 'Students (1,420)', icon: FiUsers, active: false },
                    { label: 'Fee & UPI Desk', icon: FiCreditCard, active: false },
                    { label: 'Timetables', icon: FiCalendar, active: false },
                    { label: 'Exams & Marks', icon: FiAward, active: false },
                  ].map((item) => {
                    const NavIcon = item.icon;
                    return (
                      <div
                        key={item.label}
                        className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold ${
                          item.active
                            ? 'bg-blue-50 text-blue-700 border border-blue-200/60'
                            : 'text-slate-600'
                        }`}
                      >
                        <NavIcon className="w-4 h-4 shrink-0" aria-hidden="true" />
                        <span>{item.label}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="p-3.5 rounded-2xl bg-slate-900 text-white space-y-1">
                  <div className="text-[11px] font-semibold text-blue-300 uppercase tracking-wider">
                    Academic Session
                  </div>
                  <div className="text-sm font-bold">2026–2027 Active</div>
                  <div className="text-[11px] text-slate-400">12 Classes • 24 Sections</div>
                </div>
              </div>

              {/* Main Area */}
              <div className="lg:col-span-9 p-5 sm:p-7 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  {[
                    { label: 'Active Students', value: '1,428', delta: '+8.4% vs last term', badge: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
                    { label: 'UPI Verified Collection', value: '₹18.6L', delta: '99.2% reconciled', badge: 'bg-blue-50 text-blue-700 border-blue-200' },
                    { label: 'Daily Attendance', value: '96.4%', delta: '41 teachers marked', badge: 'bg-indigo-50 text-indigo-700 border-indigo-200' },
                  ].map((kpi) => (
                    <div key={kpi.label} className="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-xs">
                      <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
                      <div className="text-2xl font-extrabold text-slate-950 mt-1 tracking-tight">{kpi.value}</div>
                      <span className={`inline-block mt-2 text-[11px] font-semibold px-2 py-0.5 rounded-full border ${kpi.badge}`}>
                        {kpi.delta}
                      </span>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                  {/* Chart Card */}
                  <div className="md:col-span-7 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs flex flex-col justify-between">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">Fee &amp; Enrollment Velocity</h4>
                        <p className="text-xs text-slate-500">12-month campus operational trend</p>
                      </div>
                      <span className="text-xs font-bold text-blue-700 bg-blue-50 px-2.5 py-1 rounded-lg">
                        +24% YoY
                      </span>
                    </div>
                    <div className="h-36 flex items-end gap-2 pt-3" aria-hidden="true">
                      {WORKSPACE_CHART_BARS.map((height, i) => (
                        <div key={i} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                          <div
                            className={`w-full rounded-t-lg transition-all ${
                              i >= 9 ? 'bg-blue-600' : 'bg-blue-100 hover:bg-blue-300'
                            }`}
                            style={{ height: `${height}%` }}
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Activity Stream */}
                  <div className="md:col-span-5 bg-white p-5 rounded-2xl border border-slate-200/80 shadow-xs space-y-3">
                    <h4 className="text-sm font-bold text-slate-900">Live Campus Feed</h4>
                    <div className="space-y-2.5">
                      {[
                        { title: 'CSV Reconciliation Run', meta: '38 UTR matches verified', tag: 'Verified', cls: 'text-emerald-700 bg-emerald-50' },
                        { title: 'Class X-A Timetable', meta: 'Auto-filled 42 weekly slots', tag: 'Published', cls: 'text-blue-700 bg-blue-50' },
                        { title: 'Admission #VB-2094', meta: 'Fee receipt PDF generated', tag: 'Paid', cls: 'text-indigo-700 bg-indigo-50' },
                      ].map((row) => (
                        <div key={row.title} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100">
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-slate-900 truncate">{row.title}</div>
                            <div className="text-[11px] text-slate-500 truncate">{row.meta}</div>
                          </div>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${row.cls}`}>
                            {row.tag}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Tab Panel 2: UPI & Bank CSV Fees */}
          <div
            role="tabpanel"
            aria-labelledby="workspace-tab-fees"
            hidden={activeTab !== 'fees'}
          >
            <div className="p-5 sm:p-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start min-h-[420px]">
              {/* Left Fee Structure Card */}
              <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 p-5 shadow-xs space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">Class X — Semester Fee Structure</h4>
                    <p className="text-xs text-slate-500">Configurable 10 fee heads per semester with live dues calculation</p>
                  </div>
                  <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setExpandFeeSample('sem1')}
                      className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                        expandFeeSample === 'sem1' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      Semester 1
                    </button>
                    <button
                      type="button"
                      onClick={() => setExpandFeeSample('sem2')}
                      className={`px-3 py-1 rounded-lg cursor-pointer transition-colors ${
                        expandFeeSample === 'sem2' ? 'bg-white text-blue-700 shadow-xs' : 'text-slate-600'
                      }`}
                    >
                      Semester 2
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {(expandFeeSample === 'sem1'
                    ? [
                        ['Tuition Fee', '₹7,000'],
                        ['Lab Fees', '₹1,500'],
                        ['Smart Board Fees', '₹600'],
                        ['Library Fees', '₹400'],
                        ['Books & Syllabus', '₹3,200'],
                        ['ID Card & Photo', '₹350'],
                      ]
                    : [
                        ['Tuition Fee', '₹7,000'],
                        ['Lab Fees', '₹1,500'],
                        ['Smart Board Fees', '₹600'],
                        ['Library Fees', '₹400'],
                        ['Books & Mock Papers', '₹1,100'],
                        ['Re-Admission / Fines', '₹0'],
                      ]
                  ).map(([head, amt]) => (
                    <div key={head} className="p-3 rounded-xl bg-slate-50 border border-slate-200/70">
                      <div className="text-[11px] font-medium text-slate-500">{head}</div>
                      <div className="text-sm font-bold text-slate-900 mt-0.5">{amt}</div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between p-3.5 rounded-xl bg-blue-50/80 border border-blue-200/80">
                  <div>
                    <div className="text-xs font-semibold text-blue-900">Net Payable Amount</div>
                    <div className="text-[11px] text-blue-700">Auto-encoded into dynamic UPI QR link</div>
                  </div>
                  <div className="text-xl font-extrabold text-blue-800">
                    {expandFeeSample === 'sem1' ? '₹13,050' : '₹10,600'}
                  </div>
                </div>
              </div>

              {/* Right UPI & Bank CSV Verification Flow */}
              <div className="lg:col-span-5 bg-slate-900 text-white rounded-2xl p-5 space-y-4 shadow-md">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold uppercase tracking-wider text-blue-300">
                    Zero-Fee UPI Reconciliation
                  </span>
                  <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                    Matched via Bank CSV
                  </span>
                </div>
                <div className="space-y-3 text-xs">
                  <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-between">
                    <span>1. Student scans amount-locked UPI QR</span>
                    <FiCheckCircle className="text-emerald-400 shrink-0" aria-hidden="true" />
                  </div>
                  <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-between">
                    <span>2. Enters UTR: 432819904412 (48h Pending)</span>
                    <FiClock className="text-amber-400 shrink-0" aria-hidden="true" />
                  </div>
                  <div className="p-3 rounded-xl bg-slate-800/80 border border-slate-700 flex items-center justify-between">
                    <span>3. Admin uploads bank CSV → Auto-Verified &amp; PDF Receipt</span>
                    <FiFileText className="text-blue-400 shrink-0" aria-hidden="true" />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Tab Panel 3: Timetable & Teachers */}
          <div
            role="tabpanel"
            aria-labelledby="workspace-tab-academics"
            hidden={activeTab !== 'academics'}
          >
            <div className="p-5 sm:p-7 space-y-5 min-h-[420px]">
              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-100">
                  <h4 className="text-sm font-bold text-slate-900">Class Subject Teacher Allocation (Compact Row View)</h4>
                  <span className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
                    Class X • Sec A • Class Teacher Assigned
                  </span>
                </div>
                <div className="divide-y divide-slate-100 text-xs">
                  {[
                    { subject: 'Mathematics', code: 'VB-MATH', teachers: ['Dr. A. Goswami (Primary)', 'S. Das'] },
                    { subject: 'English', code: 'VB-ENG', teachers: ['R. Hazarika (CT)'] },
                    { subject: 'Science', code: 'VB-SCI', teachers: ['M. Bora (Primary)', 'P. Kalita'] },
                  ].map((row) => (
                    <div key={row.subject} className="py-2.5 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-[160px]">
                        <span className="font-bold text-slate-900">{row.subject}</span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">{row.code}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 flex-1">
                        {row.teachers.map((t) => (
                          <span key={t} className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 font-semibold">
                            {t} <span aria-hidden="true" className="text-blue-400">×</span>
                          </span>
                        ))}
                        <span className="px-2.5 py-1 rounded-lg border border-dashed border-slate-300 text-slate-500 font-medium">
                          + Add Teacher
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white rounded-2xl border border-slate-200/80 p-4 sm:p-5 shadow-xs">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center text-xs">
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <div className="text-[10px] font-bold text-slate-400">PERIOD 1</div>
                    <div className="font-bold text-slate-900 mt-1">English</div>
                    <div className="text-[11px] text-blue-600">Class Teacher</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <div className="text-[10px] font-bold text-slate-400">PERIOD 2</div>
                    <div className="font-bold text-slate-900 mt-1">Mathematics</div>
                    <div className="text-[11px] text-slate-500">Dr. Goswami</div>
                  </div>
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                    <div className="text-[10px] font-bold text-amber-700">BREAK</div>
                    <div className="font-bold text-amber-950 mt-1">Tiffin Recess</div>
                    <div className="text-[11px] text-amber-700">11:15 – 11:45</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <div className="text-[10px] font-bold text-slate-400">PERIOD 3</div>
                    <div className="font-bold text-slate-900 mt-1">Science</div>
                    <div className="text-[11px] text-slate-500">M. Bora</div>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80">
                    <div className="text-[10px] font-bold text-slate-400">PERIOD 4</div>
                    <div className="font-bold text-slate-900 mt-1">Computer Lab</div>
                    <div className="text-[11px] text-slate-500">S. Das</div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Tab Panel 4: Multi-Role Portals */}
          <div
            role="tabpanel"
            aria-labelledby="workspace-tab-portals"
            hidden={activeTab !== 'portals'}
          >
            <div className="p-5 sm:p-7 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 min-h-[420px] items-stretch">
              {[
                {
                  role: 'School Admin',
                  path: '/login',
                  desc: 'Manage admissions, fees, reconciliation, classes, staff payroll, exams, and school site CMS.',
                  color: 'border-blue-200 bg-blue-50/40 text-blue-700',
                },
                {
                  role: 'Teachers & Staff',
                  path: '/login',
                  desc: 'Daily schedules, student attendance, exam mark entries, leave requests, and payslips.',
                  color: 'border-indigo-200 bg-indigo-50/40 text-indigo-700',
                },
                {
                  role: 'Students & Parents',
                  path: '/student-login',
                  desc: 'Timetable PDF download, fee dues & UPI QR checkout, admit cards, and report cards.',
                  color: 'border-emerald-200 bg-emerald-50/40 text-emerald-700',
                },
                {
                  role: 'SuperAdmin Console',
                  path: '/superadmin',
                  desc: 'Tenant onboarding, pricing plans, custom domains, revenue tracking, and global defaults.',
                  color: 'border-slate-300 bg-white text-slate-900',
                },
              ].map((card) => (
                <div
                  key={card.role}
                  className="bg-white rounded-2xl border border-slate-200/90 p-5 shadow-xs flex flex-col justify-between"
                >
                  <div>
                    <span className={`inline-block text-[11px] font-bold px-2.5 py-1 rounded-lg border mb-3 ${card.color}`}>
                      {card.role}
                    </span>
                    <p className="text-xs text-slate-600 leading-relaxed">{card.desc}</p>
                  </div>
                  <Link
                    to={card.path}
                    className="mt-5 inline-flex items-center gap-1.5 text-xs font-bold text-blue-700 hover:text-blue-900"
                  >
                    <span>Open {card.role}</span>
                    <FiArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </Link>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

const SaaSHome = () => {
  const [pricingPlans, setPricingPlans] = useState(DEFAULT_PRICING_PLANS);
  const [faqs, setFaqs] = useState(DEFAULT_FAQS);
  const [features, setFeatures] = useState(DEFAULT_FEATURES);
  const [loadingPricing, setLoadingPricing] = useState(true);
  const [contactSettings, setContactSettings] = useState({
    contact_email: 'sales@vidyabarta.com',
    contact_phone: '+91 98765 43210',
  });
  const [contactSubmitted, setContactSubmitted] = useState(false);
  const [contactSubmitting, setContactSubmitting] = useState(false);
  const [contactError, setContactError] = useState('');
  const [contactTrackingRef, setContactTrackingRef] = useState('');

  const handleDemoSubmit = async (e) => {
    e.preventDefault();
    if (contactSubmitting) return;

    const form = e.currentTarget;
    const formData = new FormData(form);
    const payload = {
      firstName: String(formData.get('firstName') || '').trim(),
      lastName: String(formData.get('lastName') || '').trim(),
      email: String(formData.get('email') || '').trim(),
      organization: String(formData.get('organization') || '').trim(),
      message: String(formData.get('message') || '').trim(),
    };

    try {
      setContactSubmitting(true);
      setContactError('');
      setContactSubmitted(false);

      const apiBase = import.meta.env.VITE_API_URL || '/api';
      const res = await axios.post(`${apiBase}/saas-settings/inquiries`, payload);
      setContactTrackingRef(res.data?.inquiry?.tracking_number || '');
      setContactSubmitted(true);
      form.reset();
    } catch (err) {
      setContactError(
        err.response?.data?.error ||
          err.response?.data?.message ||
          'Unable to submit your request right now. Please try again.'
      );
    } finally {
      setContactSubmitting(false);
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      try {
        const apiBase = import.meta.env.VITE_API_URL || '/api';
        const [pricingRes, contactRes, faqsRes, featuresRes] = await Promise.all([
          axios.get(`${apiBase}/saas-pricing`).catch(() => ({ data: [] })),
          axios.get(`${apiBase}/saas-settings`).catch(() => ({
            data: { contact_email: 'sales@vidyabarta.com', contact_phone: '+91 98765 43210' },
          })),
          axios.get(`${apiBase}/saas-settings/faqs`).catch(() => ({ data: [] })),
          axios.get(`${apiBase}/saas-settings/features`).catch(() => ({ data: [] })),
        ]);
        if (Array.isArray(pricingRes.data) && pricingRes.data.length > 0) {
          setPricingPlans(pricingRes.data);
        }
        if (Array.isArray(faqsRes.data) && faqsRes.data.length > 0) {
          setFaqs(faqsRes.data);
        }
        if (Array.isArray(featuresRes.data) && featuresRes.data.length > 0) {
          setFeatures(featuresRes.data);
        }
        if (contactRes.data && contactRes.data.contact_email) {
          setContactSettings(contactRes.data);
        }
      } catch (e) {
        console.error('Failed to load SaaS data, using defaults', e);
      } finally {
        setLoadingPricing(false);
      }
    };
    fetchData();
  }, []);

  return (
    <div id="top" className="min-h-screen bg-white text-slate-900 font-sans overflow-x-clip">
      {/* ====================================================== */}
      {/* 1. HERO SECTION                                        */}
      {/* ====================================================== */}
      <section className="relative pt-28 pb-16 lg:pt-36 lg:pb-24 bg-gradient-to-b from-slate-50 via-white to-white overflow-hidden">
        {/* Ambient grid + glow */}
        <div className="saas-grid-bg absolute inset-0 pointer-events-none opacity-60" aria-hidden="true" />
        <div
          className="absolute -top-24 left-1/4 w-[520px] h-[520px] rounded-full bg-blue-500/10 blur-3xl pointer-events-none"
          aria-hidden="true"
        />
        <div
          className="absolute bottom-0 right-1/6 w-[440px] h-[440px] rounded-full bg-indigo-500/10 blur-3xl pointer-events-none"
          aria-hidden="true"
        />

        <div className="max-w-7xl mx-auto px-4 sm:px-6 relative z-10">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
            {/* Hero Copy */}
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-blue-50 border border-blue-200/80 text-blue-800 text-xs font-semibold">
                <span className="w-2 h-2 rounded-full bg-blue-600" aria-hidden="true" />
                <span>VidyaBarta • The Complete School Operating System</span>
              </div>

              <h1 className="text-4xl sm:text-5xl lg:text-[3.35rem] font-extrabold font-headline text-slate-950 tracking-tight leading-[1.12]">
                Run Every Campus Workflow From{' '}
                <span className="text-transparent bg-clip-text bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700">
                  One Unified Platform.
                </span>
              </h1>

              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                Replace fragmented spreadsheets and paperwork. VidyaBarta unifies school websites, digital admissions, dynamic UPI fee reconciliation, automated timetables, examinations, and multi-role portals.
              </p>

              <div className="flex flex-wrap items-center gap-3.5 pt-2">
                <Link
                  to="/admin-signup"
                  className="px-6 py-3.5 rounded-xl bg-slate-950 hover:bg-blue-600 text-white font-bold text-sm shadow-lg shadow-slate-950/15 transition-all inline-flex items-center gap-2"
                >
                  <span>Register Your School</span>
                  <FiArrowRight className="w-4 h-4" aria-hidden="true" />
                </Link>
                <a
                  href="#platform"
                  className="px-6 py-3.5 rounded-xl bg-white hover:bg-slate-50 text-slate-800 border border-slate-200 font-semibold text-sm shadow-xs transition-all inline-flex items-center gap-2"
                >
                  <FiSliders className="w-4 h-4 text-blue-600" aria-hidden="true" />
                  <span>Explore Interactive Preview</span>
                </a>
              </div>

              <div className="pt-4 border-t border-slate-200/80 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-medium text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <FiCheckCircle className="text-emerald-600 w-4 h-4" aria-hidden="true" />
                  Zero-Commission UPI QR Fees
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <FiCheckCircle className="text-emerald-600 w-4 h-4" aria-hidden="true" />
                  Automated Timetables
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <FiCheckCircle className="text-emerald-600 w-4 h-4" aria-hidden="true" />
                  Custom School Domains
                </span>
              </div>
            </div>

            {/* Hero Right Visual Frame */}
            <div className="lg:col-span-6 relative">
              <div className="relative rounded-3xl border border-slate-200/90 bg-gradient-to-br from-blue-50/70 via-white to-indigo-50/70 p-4 sm:p-6 shadow-2xl shadow-blue-950/10">
                <div className="rounded-2xl overflow-hidden bg-slate-100/70 border border-white flex items-center justify-center">
                  <img
                    src="/hero_student.png"
                    alt="Student and administrator using the VidyaBarta platform"
                    className="w-full max-h-[390px] object-contain"
                  />
                </div>

                {/* Floating Bento Metric 1 */}
                <div className="mt-4 sm:mt-0 sm:absolute sm:top-6 sm:-left-6 bg-white/95 backdrop-blur-md border border-slate-200/90 rounded-2xl p-3.5 shadow-lg max-w-[230px]">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center shrink-0">
                      <FiCreditCard className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">UPI Fee Reconciliation</div>
                      <div className="text-[11px] text-slate-500">UTR matched via CSV</div>
                    </div>
                  </div>
                </div>

                {/* Floating Bento Metric 2 */}
                <div className="mt-3 sm:mt-0 sm:absolute sm:bottom-6 sm:-right-5 bg-slate-950/95 text-white backdrop-blur-md border border-slate-800 rounded-2xl p-3.5 shadow-xl max-w-[235px]">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-xl bg-blue-500/20 text-blue-300 border border-blue-400/30 flex items-center justify-center shrink-0">
                      <FiCalendar className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="text-xs font-bold">Auto-Fill Timetables</div>
                      <div className="text-[11px] text-slate-400">Zero teacher slot clashes</div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Portal Quick-Access Strip */}
          <div className="mt-14 pt-8 border-t border-slate-200/70 grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { title: 'School Admin Hub', sub: 'Operations, Finance & Setup', to: '/login', icon: FiShield },
              { title: 'Faculty Portal', sub: 'Timetables, Marks & Leave', to: '/login', icon: FiBookOpen },
              { title: 'Student Portal', sub: 'Dues, UPI Receipts & PDFs', to: '/student-login', icon: FiUsers },
              { title: 'Admission Portal', sub: 'Online Apply & Status', to: '/admission', icon: FiLayers },
            ].map((item) => {
              const IconEl = item.icon;
              return (
                <Link
                  key={item.title}
                  to={item.to}
                  className="group p-4 rounded-2xl bg-white border border-slate-200/80 hover:border-blue-300 hover:shadow-md transition-all flex items-center gap-3.5"
                >
                  <div className="w-10 h-10 rounded-xl bg-slate-100 group-hover:bg-blue-600 text-slate-700 group-hover:text-white flex items-center justify-center shrink-0 transition-colors">
                    <IconEl className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-bold text-slate-900 truncate">{item.title}</div>
                    <div className="text-[11px] text-slate-500 truncate">{item.sub}</div>
                  </div>
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {/* ====================================================== */}
      {/* 2. INTERACTIVE PLATFORM PREVIEW (#platform)            */}
      {/* ====================================================== */}
      <section id="platform" className="py-20 lg:py-24 bg-slate-50/70 border-y border-slate-200/70 scroll-mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <span className="inline-block text-xs font-bold uppercase tracking-wider text-blue-700 bg-blue-50 border border-blue-200/70 px-3 py-1 rounded-full mb-3">
              Interactive Workspace
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-headline text-slate-950 tracking-tight mb-3">
              Built for Speed Across Every Department
            </h2>
            <p className="text-sm sm:text-base text-slate-600">
              Switch through VidyaBarta&apos;s core workflows—from fee reconciliation to conflict-free class scheduling.
            </p>
          </div>

          <WorkspacePreview />
        </div>
      </section>

      {/* ====================================================== */}
      {/* 3. BENTO CAPABILITIES GRID (#features)                 */}
      {/* ====================================================== */}
      <section id="features" className="py-20 lg:py-24 bg-white scroll-mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
            <div className="max-w-2xl">
              <span className="inline-block text-xs font-bold uppercase tracking-wider text-indigo-700 bg-indigo-50 border border-indigo-200/70 px-3 py-1 rounded-full mb-3">
                Platform Capabilities
              </span>
              <h2 className="text-3xl sm:text-4xl font-extrabold font-headline text-slate-950 tracking-tight">
                Everything Your Institution Needs—Without Bloat
              </h2>
            </div>
            <p className="text-sm text-slate-600 max-w-md">
              Purpose-built workflows for Indian and international schools, connecting public admissions directly to classroom operations.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((feature, idx) => {
              const IconComponent = Icons[feature.icon] || FiMonitor;
              const isHighlighted = idx === 0;
              return (
                <div
                  key={feature.id || idx}
                  className={`rounded-3xl p-7 border transition-all duration-300 flex flex-col justify-between ${
                    isHighlighted
                      ? 'md:col-span-2 lg:col-span-1 bg-slate-950 text-white border-slate-800 shadow-xl shadow-slate-950/10'
                      : 'bg-white text-slate-900 border-slate-200/90 hover:border-blue-300 hover:shadow-lg shadow-xs'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2 mb-5">
                      <div
                        className={`w-12 h-12 rounded-2xl flex items-center justify-center ${
                          isHighlighted
                            ? 'bg-blue-600 text-white shadow-md shadow-blue-600/30'
                            : 'bg-blue-50 text-blue-700 border border-blue-100'
                        }`}
                      >
                        <IconComponent size={22} aria-hidden="true" />
                      </div>
                      {feature.tag && (
                        <span
                          className={`text-[11px] font-bold px-2.5 py-1 rounded-full ${
                            isHighlighted
                              ? 'bg-slate-800 text-blue-300 border border-slate-700'
                              : 'bg-slate-100 text-slate-600'
                          }`}
                        >
                          {feature.tag}
                        </span>
                      )}
                    </div>

                    <h3
                      className={`text-lg font-bold font-headline mb-2.5 ${
                        isHighlighted ? 'text-white' : 'text-slate-950'
                      }`}
                    >
                      {feature.title}
                    </h3>
                    <p
                      className={`text-sm leading-relaxed ${
                        isHighlighted ? 'text-slate-300' : 'text-slate-600'
                      }`}
                    >
                      {feature.description}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ====================================================== */}
      {/* 4. CAMPUS EMPOWERMENT SHOWCASE                         */}
      {/* ====================================================== */}
      <section className="py-20 lg:py-24 bg-slate-50/70 border-y border-slate-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
            <div className="lg:col-span-6 relative">
              <div className="rounded-3xl overflow-hidden border border-slate-200/90 shadow-xl bg-white p-2">
                <img
                  src="/modern_classroom.png"
                  alt="Modern digital classroom powered by VidyaBarta"
                  className="rounded-2xl w-full h-auto object-cover aspect-[4/3]"
                />
              </div>
              <div className="grid grid-cols-3 gap-3 mt-4">
                {[
                  { stat: '10+', label: 'Fee Heads / Sem' },
                  { stat: '48h', label: 'UPI CSV Window' },
                  { stat: '100%', label: 'Role Isolated' },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="bg-white rounded-2xl border border-slate-200/90 p-3.5 text-center shadow-xs"
                  >
                    <div className="text-lg sm:text-xl font-extrabold text-blue-700">{metric.stat}</div>
                    <div className="text-[11px] font-semibold text-slate-500">{metric.label}</div>
                  </div>
                ))}
              </div>
            </div>

            <div className="lg:col-span-6 space-y-6">
              <span className="inline-block text-xs font-bold uppercase tracking-wider text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                Designed for Schools &amp; Educators
              </span>
              <h2 className="text-3xl sm:text-4xl font-extrabold font-headline text-slate-950 tracking-tight leading-tight">
                Less Administrative Friction. More Time for Students.
              </h2>
              <p className="text-base text-slate-600 leading-relaxed">
                VidyaBarta bridges administrators, faculty, and families on a single reliable backbone—eliminating manual reconciliation, paper notices, and scheduling headaches.
              </p>

              <div className="space-y-4 pt-2">
                {[
                  {
                    icon: FiShield,
                    title: 'Enterprise Role & Session Security',
                    desc: 'Protected JWT portals for SuperAdmins, School Admins, Faculty, and Students.',
                  },
                  {
                    icon: FiMonitor,
                    title: 'Responsive Across Desktop, Tablet & Mobile',
                    desc: 'Manage admissions, fees, and PDF timetables seamlessly on any screen.',
                  },
                  {
                    icon: FiTrendingUp,
                    title: 'Built-In Audit Trail & Financial Clarity',
                    desc: 'Track pending UTR references, verified bank statements, and downloaded fee receipts.',
                  },
                ].map((item) => {
                  const ItemIcon = item.icon;
                  return (
                    <div
                      key={item.title}
                      className="flex items-start gap-4 p-4 rounded-2xl bg-white border border-slate-200/80 shadow-xs"
                    >
                      <div className="w-10 h-10 rounded-xl bg-blue-50 text-blue-700 border border-blue-100 flex items-center justify-center shrink-0">
                        <ItemIcon className="w-5 h-5" aria-hidden="true" />
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-slate-900">{item.title}</h3>
                        <p className="text-xs sm:text-sm text-slate-600 mt-0.5">{item.desc}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ====================================================== */}
      {/* 5. PRICING SECTION (#pricing)                          */}
      {/* ====================================================== */}
      <section id="pricing" className="py-20 lg:py-24 bg-white scroll-mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          <div className="text-center max-w-2xl mx-auto mb-14">
            <span className="inline-block text-xs font-bold uppercase tracking-wider text-blue-700 bg-blue-50 border border-blue-200/70 px-3 py-1 rounded-full mb-3">
              Transparent Pricing
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-headline text-slate-950 tracking-tight mb-3">
              Plans That Scale With Your Institution
            </h2>
            <p className="text-sm sm:text-base text-slate-600">
              Start fast with a single school or onboard an entire multi-campus trust.
            </p>
          </div>

          {loadingPricing && pricingPlans.length === 0 ? (
            <div className="text-center py-12 text-slate-500 text-sm font-medium">
              Loading pricing plans...
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-stretch">
              {pricingPlans.map((plan) => {
                let featuresList = [];
                try {
                  featuresList =
                    typeof plan.features === 'string'
                      ? JSON.parse(plan.features)
                      : Array.isArray(plan.features)
                      ? plan.features
                      : [];
                } catch {
                  featuresList = [];
                }

                const btnLink = plan.button_link || '/admin-signup';
                const btnText = plan.button_text || 'Get Started';
                const isHashLink = btnLink.startsWith('#');

                if (plan.is_popular) {
                  return (
                    <div
                      key={plan.id || plan.name}
                      className="relative rounded-3xl bg-slate-950 text-white p-8 border border-slate-800 shadow-2xl shadow-slate-950/20 flex flex-col justify-between"
                    >
                      <div className="absolute top-5 right-5 px-3 py-1 rounded-full bg-blue-600 text-white text-[11px] font-bold uppercase tracking-wider">
                        Most Popular
                      </div>
                      <div>
                        <h3 className="text-xl font-bold font-headline text-white">{plan.name}</h3>
                        <p className="text-sm text-slate-400 mt-2 min-h-[40px]">{plan.description}</p>
                        <div className="mt-6 pb-6 border-b border-slate-800 flex items-baseline gap-1.5">
                          <span className="text-4xl font-extrabold text-white tracking-tight">
                            {plan.price}
                          </span>
                          <span className="text-sm text-slate-400 font-medium">{plan.interval}</span>
                        </div>
                        <ul className="mt-6 space-y-3.5 text-sm">
                          {featuresList.map((feat, i) => (
                            <li key={i} className="flex items-start gap-3 text-slate-200">
                              <FiCheck className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="mt-8">
                        {isHashLink ? (
                          <a
                            href={btnLink}
                            className="w-full py-3.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm text-center block transition-colors shadow-lg shadow-blue-600/25"
                          >
                            {btnText}
                          </a>
                        ) : (
                          <Link
                            to={btnLink}
                            className="w-full py-3.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm text-center block transition-colors shadow-lg shadow-blue-600/25"
                          >
                            {btnText}
                          </Link>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={plan.id || plan.name}
                    className="rounded-3xl bg-white p-8 border border-slate-200/90 shadow-xs hover:border-slate-300 hover:shadow-md transition-all flex flex-col justify-between"
                  >
                    <div>
                      <h3 className="text-xl font-bold font-headline text-slate-950">{plan.name}</h3>
                      <p className="text-sm text-slate-600 mt-2 min-h-[40px]">{plan.description}</p>
                      <div className="mt-6 pb-6 border-b border-slate-100 flex items-baseline gap-1.5">
                        <span className="text-4xl font-extrabold text-slate-950 tracking-tight">
                          {plan.price}
                        </span>
                        <span className="text-sm text-slate-500 font-medium">{plan.interval}</span>
                      </div>
                      <ul className="mt-6 space-y-3.5 text-sm">
                        {featuresList.map((feat, i) => (
                          <li key={i} className="flex items-start gap-3 text-slate-700">
                            <FiCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" aria-hidden="true" />
                            <span>{feat}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="mt-8">
                      {isHashLink ? (
                        <a
                          href={btnLink}
                          className="w-full py-3.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-900 hover:text-white text-slate-900 font-bold text-sm text-center block transition-colors"
                        >
                          {btnText}
                        </a>
                      ) : (
                        <Link
                          to={btnLink}
                          className="w-full py-3.5 px-4 rounded-xl bg-slate-100 hover:bg-slate-900 hover:text-white text-slate-900 font-bold text-sm text-center block transition-colors"
                        >
                          {btnText}
                        </Link>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* ====================================================== */}
      {/* 6. ACCESSIBLE NATIVE FAQ ACCORDION (#faq)              */}
      {/* ====================================================== */}
      <section
        id="faq"
        aria-labelledby="faq-heading"
        className="py-20 lg:py-24 bg-slate-50/80 border-y border-slate-200/70 scroll-mt-20"
      >
        <div className="max-w-4xl mx-auto px-4 sm:px-6">
          <div className="text-center mb-12">
            <span className="inline-block text-xs font-bold uppercase tracking-wider text-blue-700 bg-blue-50 border border-blue-200/70 px-3 py-1 rounded-full mb-3">
              Frequently Asked Questions
            </span>
            <h2
              id="faq-heading"
              className="text-3xl sm:text-4xl font-extrabold font-headline text-slate-950 tracking-tight mb-3"
            >
              Everything You Need to Know
            </h2>
            <p className="text-sm sm:text-base text-slate-600">
              Clear answers on onboarding, UPI fee reconciliation, and school customization.
            </p>
          </div>

          <div className="space-y-3">
            {faqs.map((faq, index) => (
              <details
                key={faq.id || index}
                open={index === 0}
                className="saas-faq-details group rounded-2xl border border-slate-200/90 bg-white shadow-2xs overflow-hidden"
              >
                <summary className="saas-faq-summary px-6 py-4 text-sm sm:text-base font-bold text-slate-900 hover:bg-slate-50/80 transition-colors select-none">
                  <span>{faq.question}</span>
                </summary>
                <div className="saas-faq-body px-6 pb-5 pt-1 text-sm text-slate-600 leading-relaxed border-t border-slate-100">
                  {faq.answer}
                </div>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* ====================================================== */}
      {/* 7. CONTACT & DEMO SECTION (#contact)                   */}
      {/* ====================================================== */}
      <section id="contact" className="py-20 lg:py-24 bg-white scroll-mt-20">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 grid grid-cols-1 lg:grid-cols-12 gap-12 items-start">
          <div className="lg:col-span-5 space-y-6">
            <span className="inline-block text-xs font-bold uppercase tracking-wider text-indigo-700 bg-indigo-50 border border-indigo-200/70 px-3 py-1 rounded-full">
              Talk With Us
            </span>
            <h2 className="text-3xl sm:text-4xl font-extrabold font-headline text-slate-950 tracking-tight">
              Ready to Upgrade Your School Operations?
            </h2>
            <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
              Reach out for a live walkthrough, custom domain setup, or migrating your existing student records into VidyaBarta.
            </p>

            <div className="space-y-4 pt-2">
              <a
                href={`mailto:${contactSettings?.contact_email || 'sales@vidyabarta.com'}`}
                className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50 hover:bg-blue-50/60 border border-slate-200/80 transition-colors"
              >
                <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 text-blue-700 flex items-center justify-center shrink-0">
                  <FiMail className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-500">Sales &amp; Onboarding Email</div>
                  <div className="text-sm font-bold text-slate-900">
                    {contactSettings?.contact_email || 'sales@vidyabarta.com'}
                  </div>
                </div>
              </a>

              <a
                href={`tel:${(contactSettings?.contact_phone || '+919876543210').replace(/\s+/g, '')}`}
                className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50 hover:bg-blue-50/60 border border-slate-200/80 transition-colors"
              >
                <div className="w-11 h-11 rounded-xl bg-white border border-slate-200 text-blue-700 flex items-center justify-center shrink-0">
                  <FiPhoneCall className="w-5 h-5" aria-hidden="true" />
                </div>
                <div>
                  <div className="text-xs font-semibold text-slate-500">Direct Support Line</div>
                  <div className="text-sm font-bold text-slate-900">
                    {contactSettings?.contact_phone || '+91 98765 43210'}
                  </div>
                </div>
              </a>
            </div>
          </div>

          <div className="lg:col-span-7 bg-slate-50/80 p-6 sm:p-8 rounded-3xl border border-slate-200/90 shadow-xs">
            {contactSubmitted && (
              <div
                role="status"
                className="mb-6 p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-sm font-semibold flex items-center gap-2.5"
              >
                <FiCheckCircle className="text-emerald-600 w-5 h-5 shrink-0" aria-hidden="true" />
                <span>
                  Thank you! Your demo request has been recorded
                  {contactTrackingRef ? ` (Ref: ${contactTrackingRef})` : ''}
                  —our onboarding team will contact you shortly.
                </span>
              </div>
            )}

            {contactError && (
              <div
                role="alert"
                className="mb-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-sm font-semibold"
              >
                {contactError}
              </div>
            )}

            <form onSubmit={handleDemoSubmit} className="space-y-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="saas-first-name" className="block text-xs font-bold text-slate-700 mb-1.5">
                    First Name
                  </label>
                  <input
                    id="saas-first-name"
                    name="firstName"
                    type="text"
                    autoComplete="given-name"
                    required
                    className="w-full px-4 py-3 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600"
                    placeholder="Ananya"
                    data-no-uppercase="true"
                  />
                </div>
                <div>
                  <label htmlFor="saas-last-name" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Last Name
                  </label>
                  <input
                    id="saas-last-name"
                    name="lastName"
                    type="text"
                    autoComplete="family-name"
                    required
                    className="w-full px-4 py-3 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600"
                    placeholder="Sarma"
                    data-no-uppercase="true"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div>
                  <label htmlFor="saas-email" className="block text-xs font-bold text-slate-700 mb-1.5">
                    Work Email
                  </label>
                  <input
                    id="saas-email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    spellCheck={false}
                    required
                    className="w-full px-4 py-3 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600"
                    placeholder="principal@school.edu"
                  />
                </div>
                <div>
                  <label htmlFor="saas-institution" className="block text-xs font-bold text-slate-700 mb-1.5">
                    School / Institution Name
                  </label>
                  <input
                    id="saas-institution"
                    name="organization"
                    type="text"
                    autoComplete="organization"
                    required
                    className="w-full px-4 py-3 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600"
                    placeholder="Holy Name HS School"
                    data-no-uppercase="true"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="saas-message" className="block text-xs font-bold text-slate-700 mb-1.5">
                  What would you like to streamline?
                </label>
                <textarea
                  id="saas-message"
                  name="message"
                  required
                  rows={4}
                  className="w-full px-4 py-3 bg-white border border-slate-300 rounded-xl text-sm text-slate-900 placeholder-slate-400 focus:border-blue-600 resize-none"
                  placeholder="Tell us about student count, fee reconciliation needs, or domain onboarding..."
                  data-no-uppercase="true"
                />
              </div>

              <button
                type="submit"
                disabled={contactSubmitting}
                className="w-full py-3.5 px-6 rounded-xl bg-slate-950 hover:bg-blue-600 disabled:bg-slate-400 disabled:cursor-not-allowed text-white font-bold text-sm shadow-md transition-colors cursor-pointer"
              >
                {contactSubmitting ? 'Sending Request...' : 'Request Demo & Consultation'}
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* ====================================================== */}
      {/* 8. CLOSING CALL TO ACTION                              */}
      {/* ====================================================== */}
      <section className="py-16 px-4 sm:px-6 bg-white">
        <div className="max-w-7xl mx-auto rounded-3xl bg-slate-950 text-white px-6 py-16 sm:px-12 text-center relative overflow-hidden border border-slate-800 shadow-2xl">
          <div
            className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(37,99,235,0.28),transparent_55%)] pointer-events-none"
            aria-hidden="true"
          />
          <div className="relative z-10 max-w-2xl mx-auto space-y-5">
            <h2 className="text-3xl sm:text-4xl font-extrabold font-headline tracking-tight text-white">
              Transform Your Campus Administration Today
            </h2>
            <p className="text-sm sm:text-base text-slate-300 leading-relaxed">
              Launch your school portal, automate timetables, and reconcile UPI payments with zero friction.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
              <Link
                to="/admin-signup"
                className="px-7 py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-sm shadow-lg shadow-blue-600/30 transition-all inline-flex items-center gap-2"
              >
                <span>Register Your School</span>
                <FiArrowRight className="w-4 h-4" aria-hidden="true" />
              </Link>
              <Link
                to="/login"
                className="px-7 py-3.5 rounded-xl bg-white/10 hover:bg-white/20 text-white border border-white/15 font-semibold text-sm transition-all"
              >
                Sign In to Portal
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default SaaSHome;
