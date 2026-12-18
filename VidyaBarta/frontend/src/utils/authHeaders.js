/**
 * Build Authorization headers from stored admin or staff tokens.
 * @param {'admin' | 'staff' | 'any'} scope
 */
export function getAuthHeaders(scope = 'admin') {
  let token = null;
  if (scope === 'staff') {
    token = localStorage.getItem('staffToken') || localStorage.getItem('adminToken');
  } else if (scope === 'any') {
    token = localStorage.getItem('adminToken') || localStorage.getItem('staffToken');
  } else {
    token = localStorage.getItem('adminToken');
  }
  return token ? { Authorization: `Bearer ${token}` } : {};
}
