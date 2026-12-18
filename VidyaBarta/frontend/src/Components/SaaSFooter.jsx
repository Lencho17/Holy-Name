import React from 'react';
import { Link } from 'react-router-dom';
import { FiMail, FiPhoneCall, FiShield, FiArrowUpRight } from 'react-icons/fi';

const SaaSFooter = () => {
  return (
    <footer className="bg-slate-950 text-slate-300 border-t border-slate-800/80 pt-16 pb-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10 pb-12 border-b border-slate-800/80">
          {/* Brand Column */}
          <div className="md:col-span-5 space-y-5">
            <a
              href="#top"
              onClick={(e) => {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="inline-flex items-center gap-3 rounded-xl bg-white/95 px-3.5 py-2 shadow-sm"
            >
              <img src="/logo.png" alt="VidyaBarta" className="h-8 w-auto object-contain" />
            </a>
            <p className="text-sm text-slate-400 max-w-md leading-relaxed">
              The unified School Operating System powering admissions, dynamic UPI fee reconciliation, automated timetables, examinations, and real-time student and faculty portals.
            </p>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-emerald-300 text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-emerald-400" aria-hidden="true" />
              All Campus Portals Operational
            </div>
          </div>

          {/* Platform Links */}
          <div className="md:col-span-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white mb-4">Platform</h3>
            <ul className="space-y-3 text-sm">
              <li>
                <a href="#platform" className="text-slate-400 hover:text-white transition-colors">
                  Live Workspace
                </a>
              </li>
              <li>
                <a href="#features" className="text-slate-400 hover:text-white transition-colors">
                  Capabilities
                </a>
              </li>
              <li>
                <a href="#pricing" className="text-slate-400 hover:text-white transition-colors">
                  Pricing Plans
                </a>
              </li>
              <li>
                <a href="#faq" className="text-slate-400 hover:text-white transition-colors">
                  FAQs
                </a>
              </li>
            </ul>
          </div>

          {/* Portals Links */}
          <div className="md:col-span-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white mb-4">Portals</h3>
            <ul className="space-y-3 text-sm">
              <li>
                <Link to="/login" className="text-slate-400 hover:text-white transition-colors inline-flex items-center gap-1">
                  Admin &amp; Staff Login
                  <FiArrowUpRight className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
                </Link>
              </li>
              <li>
                <Link to="/student-login" className="text-slate-400 hover:text-white transition-colors inline-flex items-center gap-1">
                  Student Portal
                  <FiArrowUpRight className="w-3.5 h-3.5 opacity-60" aria-hidden="true" />
                </Link>
              </li>
              <li>
                <Link to="/admin-signup" className="text-slate-400 hover:text-white transition-colors">
                  Register Institution
                </Link>
              </li>
              <li>
                <Link to="/admission-tracker" className="text-slate-400 hover:text-white transition-colors">
                  Admission Tracker
                </Link>
              </li>
            </ul>
          </div>

          {/* Contact */}
          <div className="md:col-span-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white mb-4">Connect</h3>
            <ul className="space-y-3 text-sm text-slate-400">
              <li className="flex items-center gap-2.5">
                <FiMail className="w-4 h-4 text-blue-400 shrink-0" aria-hidden="true" />
                <a href="mailto:sales@vidyabarta.com" className="hover:text-white transition-colors">
                  sales@vidyabarta.com
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <FiPhoneCall className="w-4 h-4 text-blue-400 shrink-0" aria-hidden="true" />
                <a href="tel:+919876543210" className="hover:text-white transition-colors">
                  +91 98765 43210
                </a>
              </li>
              <li className="flex items-center gap-2.5">
                <FiShield className="w-4 h-4 text-blue-400 shrink-0" aria-hidden="true" />
                <span>Multi-Tenant &amp; Role-Isolated Security</span>
              </li>
            </ul>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="pt-7 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p className="text-slate-400">
            &copy; {new Date().getFullYear()} VidyaBarta Systems. All rights reserved.
          </p>
          <div className="flex items-center gap-6">
            <a href="#contact" className="text-slate-400 hover:text-white transition-colors">
              Request Demo
            </a>
            <Link to="/superadmin" className="text-slate-400 hover:text-white transition-colors">
              SuperAdmin Console
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};

export default SaaSFooter;
