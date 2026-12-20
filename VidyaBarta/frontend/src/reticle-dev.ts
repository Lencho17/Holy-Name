// Dev-only. Imported automatically by @reticlehq/vite-plugin, so you do not need to import it.
// Self-guards on import.meta.env.DEV, so it is a no-op in a production build.
import { install, registerCapabilities, registerStore } from '@reticlehq/react';

if (import.meta.env.DEV && typeof window !== 'undefined') {
  install();

  const readAuthSession = () => {
    let role = null;
    try {
      const raw = localStorage.getItem('adminData') || localStorage.getItem('staffData');
      role = raw ? JSON.parse(raw)?.role || null : null;
    } catch {
      role = null;
    }
    return {
      hasAdminToken: Boolean(localStorage.getItem('adminToken')),
      hasStaffToken: Boolean(localStorage.getItem('staffToken')),
      hasStudentToken: Boolean(localStorage.getItem('studentToken')),
      role,
    };
  };

  registerStore('authSession', readAuthSession, (listener) => {
    window.addEventListener('storage', listener);
    return () => window.removeEventListener('storage', listener);
  });

  registerStore(
    'navigation',
    () => ({
      path: window.location.pathname,
      search: window.location.search,
      hash: window.location.hash,
      host: window.location.hostname,
    }),
    (listener) => {
      window.addEventListener('popstate', listener);
      window.addEventListener('hashchange', listener);
      return () => {
        window.removeEventListener('popstate', listener);
        window.removeEventListener('hashchange', listener);
      };
    }
  );

  registerCapabilities({
    testids: [],
    signals: [],
    stores: ['authSession', 'navigation', '__reticle_renders'],
  });
}
