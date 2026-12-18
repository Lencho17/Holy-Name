import React, { useState, useEffect, useCallback } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { FiMenu, FiX, FiArrowRight } from 'react-icons/fi';

const NAV_LINKS = [
  { href: '#platform', label: 'Platform' },
  { href: '#features', label: 'Capabilities' },
  { href: '#pricing', label: 'Pricing' },
  { href: '#faq', label: 'FAQs' },
  { href: '#contact', label: 'Contact' },
];

const SaaSHeader = () => {
  const [isScrolled, setIsScrolled] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [activeHash, setActiveHash] = useState('#platform');
  const location = useLocation();

  useEffect(() => {
    const handleScroll = () => {
      setIsScrolled(window.scrollY > 20);
    };
    handleScroll();
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const handleSectionNav = useCallback(
    (e, href) => {
      setActiveHash(href);
      setMobileMenuOpen(false);
      if (location.pathname === '/') {
        const target = document.querySelector(href);
        if (target) {
          e.preventDefault();
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          window.history.replaceState(null, '', href);
        }
      }
    },
    [location.pathname]
  );

  return (
    <header
      className={`fixed top-0 inset-x-0 z-50 transition-colors duration-300 ${
        isScrolled
          ? 'bg-white/90 backdrop-blur-xl border-b border-slate-200/80 shadow-sm shadow-slate-900/5 py-2.5'
          : 'bg-white/70 backdrop-blur-md border-b border-slate-200/40 py-3.5'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between gap-4">
        {/* Brand */}
        <a
          href="#top"
          onClick={(e) => {
            e.preventDefault();
            setMobileMenuOpen(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          className="flex items-center gap-2.5 shrink-0 group rounded-lg px-1 py-0.5"
          aria-label="VidyaBarta Home"
        >
          <img
            src="/logo.png"
            alt="VidyaBarta"
            className="h-9 w-auto object-contain transition-transform duration-200 group-hover:scale-[1.03]"
          />
          <span className="hidden lg:inline-flex items-center gap-1 text-[11px] font-bold tracking-wide uppercase px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200/70">
            School OS
          </span>
        </a>

        {/* Desktop Nav */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-1">
          {NAV_LINKS.map((item) => {
            const isCurrent = activeHash === item.href;
            return (
              <a
                key={item.href}
                href={item.href}
                onClick={(e) => handleSectionNav(e, item.href)}
                aria-current={isCurrent ? 'location' : undefined}
                className={`relative px-3.5 py-2 rounded-xl text-sm font-medium transition-colors whitespace-nowrap ${
                  isCurrent
                    ? 'text-blue-700 bg-blue-50/80 font-semibold'
                    : 'text-slate-600 hover:text-slate-950 hover:bg-slate-100/80'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* CTA Buttons (preserved Login & Dashboard routes) */}
        <div className="hidden md:flex items-center gap-4 shrink-0">
          <Link
            to="/login"
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm font-bold text-slate-700 hover:text-blue-600 transition-colors whitespace-nowrap"
          >
            Login
          </Link>
          <Link
            to="/superadmin"
            target="_blank"
            rel="noopener noreferrer"
            className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold text-sm transition-all shadow-md shadow-blue-600/20 flex items-center gap-2 whitespace-nowrap"
          >
            <span>Dashboard</span>
            <FiArrowRight className="w-4 h-4" aria-hidden="true" />
          </Link>
        </div>

        {/* Mobile Menu Toggle */}
        <button
          type="button"
          className="md:hidden inline-flex items-center justify-center w-10 h-10 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-expanded={mobileMenuOpen}
          aria-controls="saas-mobile-nav"
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
        >
          {mobileMenuOpen ? <FiX size={20} aria-hidden="true" /> : <FiMenu size={20} aria-hidden="true" />}
        </button>
      </div>

      {/* Mobile Menu Drawer */}
      {mobileMenuOpen && (
        <nav
          id="saas-mobile-nav"
          aria-label="Mobile Navigation"
          className="md:hidden bg-white/95 backdrop-blur-xl border-t border-slate-200 shadow-xl px-4 py-4 space-y-1.5 animate-slideDown"
        >
          {NAV_LINKS.map((item) => (
            <a
              key={item.href}
              href={item.href}
              onClick={(e) => handleSectionNav(e, item.href)}
              className="block px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-700 hover:bg-blue-50 hover:text-blue-700 transition-colors"
            >
              {item.label}
            </a>
          ))}
          <div className="pt-3 mt-2 border-t border-slate-200 grid grid-cols-1 gap-2.5">
            <Link
              to="/login"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileMenuOpen(false)}
              className="text-center py-2.5 rounded-xl text-sm font-bold text-slate-800 border border-slate-300 hover:bg-slate-50"
            >
              Login
            </Link>
            <Link
              to="/superadmin"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setMobileMenuOpen(false)}
              className="text-center py-2.5 rounded-xl text-sm font-bold text-white bg-blue-600 hover:bg-blue-700"
            >
              Go to Dashboard
            </Link>
          </div>
        </nav>
      )}
    </header>
  );
};

export default SaaSHeader;
