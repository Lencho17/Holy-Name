/**
 * Sanitizes user-supplied strings before embedding into Supabase/PostgREST
 * `.or(...)` filter expressions to prevent operator or clause injection.
 */
function sanitizeFilterValue(value) {
  return String(value ?? '')
    .replace(/[,()"'\\;]/g, ' ')
    .replace(/[\r\n\t\x00-\x1f]/g, ' ')
    .trim()
    .slice(0, 120);
}

/**
 * Validates that an ID used inside a filter expression contains only safe identifier chars.
 */
function sanitizeIdentifier(value) {
  const str = String(value ?? '').trim();
  return /^[a-zA-Z0-9_-]{1,64}$/.test(str) ? str : null;
}

module.exports = {
  sanitizeFilterValue,
  sanitizeIdentifier,
};
