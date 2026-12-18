const CLASS_PREFIX_ONLY_RE = /^(?:Class|Grade|Std|Standard|KG|K\.G\.)$/i;
const ROMAN_AMBIGUOUS_SINGLE_RE = /^[IVX]$/i;

/**
 * Parses a student's stored grade and section without breaking multi-word
 * labels like "Class IV", "Class X", "KG I", or "XI Science".
 */
export function parseStudentClass(gradeInput, sectionInput) {
  let classLevel = String(gradeInput || '').trim();
  const explicitSection = String(sectionInput || '').trim().toUpperCase();
  let embeddedSection = '';

  if (classLevel) {
    const parenMatch = classLevel.match(/^(.*?)\s*\(\s*([A-Za-z]{1,2})\s*\)\s*$/);
    if (parenMatch && parenMatch[1].trim()) {
      classLevel = parenMatch[1].trim();
      embeddedSection = parenMatch[2].trim().toUpperCase();
    } else {
      const trailingMatch = classLevel.match(/^(.*?)[\s-]+([A-Za-z])$/);
      if (trailingMatch) {
        const head = trailingMatch[1].replace(/[\s-]+$/, '').trim();
        const candidate = trailingMatch[2].toUpperCase();
        const isPrefixedRomanClass =
          CLASS_PREFIX_ONLY_RE.test(head) && ROMAN_AMBIGUOUS_SINGLE_RE.test(candidate);

        if (head && !isPrefixedRomanClass) {
          classLevel = head;
          embeddedSection = candidate;
        }
      }
    }
  }

  return {
    classLevel,
    section: explicitSection || embeddedSection || 'A',
  };
}

export function formatStudentClassLabel(classLevel) {
  const clean = String(classLevel || '').trim();
  if (!clean) return 'Class';
  if (/^(?:Class|Grade|Std|Standard)\b/i.test(clean)) {
    return clean;
  }
  return `Class ${clean}`;
}
