const romanToArabic = {
  'I': '1', 'II': '2', 'III': '3', 'IV': '4', 'V': '5',
  'VI': '6', 'VII': '7', 'VIII': '8', 'IX': '9', 'X': '10',
  'XI': '11', 'XII': '12'
};

const arabicToRoman = {
  '1': 'I', '2': 'II', '3': 'III', '4': 'IV', '5': 'V',
  '6': 'VI', '7': 'VII', '8': 'VIII', '9': 'IX', '10': 'X',
  '11': 'XI', '12': 'XII'
};

const kg1Variants = ['KG-I', 'KG-1', 'KG I', 'KG 1', 'KGI', 'KG1'];
const kg2Variants = ['KG-II', 'KG-2', 'KG II', 'KG 2', 'KGII', 'KG2'];
const nurseryVariants = ['NURSERY', 'NUR', 'NUR.'];
const lkgVariants = ['LKG', 'L.K.G', 'L.K.G.'];
const ukgVariants = ['UKG', 'U.K.G', 'U.K.G.'];

function getEquivalentClasses(classLevel) {
  if (!classLevel) return [];
  const rawStr = String(classLevel).trim();
  if (!rawStr) return [];

  const variants = new Set();
  variants.add(rawStr);

  // Strip prefix: Class, Grade, Std, Standard
  let clean = rawStr.replace(/^(?:Class|Grade|Std|Standard)\s*/i, '').trim();
  if (clean) variants.add(clean);

  const cleanUpper = clean.toUpperCase();

  // Check pre-primary
  if (kg1Variants.some(m => cleanUpper === m)) {
    kg1Variants.forEach(m => {
      variants.add(m);
      variants.add(`Class ${m}`);
    });
    return Array.from(variants);
  }

  if (kg2Variants.some(m => cleanUpper === m)) {
    kg2Variants.forEach(m => {
      variants.add(m);
      variants.add(`Class ${m}`);
    });
    return Array.from(variants);
  }

  if (nurseryVariants.some(m => cleanUpper === m)) {
    nurseryVariants.forEach(m => {
      variants.add(m);
      variants.add(`Class ${m}`);
    });
    return Array.from(variants);
  }

  if (lkgVariants.some(m => cleanUpper === m)) {
    lkgVariants.forEach(m => {
      variants.add(m);
      variants.add(`Class ${m}`);
    });
    return Array.from(variants);
  }

  if (ukgVariants.some(m => cleanUpper === m)) {
    ukgVariants.forEach(m => {
      variants.add(m);
      variants.add(`Class ${m}`);
    });
    return Array.from(variants);
  }

  // Check stream/subject suffix e.g. "XI-Science", "11 Science", "XII Commerce"
  const streamMatch = clean.match(/^([0-9]{1,2}|[IVXLCDM]+)[\s\-]+([A-Za-z]+)$/i);
  let baseClass = clean;
  let streamSuffix = '';
  if (streamMatch) {
    baseClass = streamMatch[1];
    streamSuffix = streamMatch[2];
  }

  const baseUpper = baseClass.toUpperCase();
  let arabic = null;
  let roman = null;

  if (arabicToRoman[baseUpper]) {
    arabic = baseUpper;
    roman = arabicToRoman[baseUpper];
  } else if (romanToArabic[baseUpper]) {
    roman = baseUpper;
    arabic = romanToArabic[baseUpper];
  }

  if (arabic && roman) {
    if (streamSuffix) {
      const suffixes = [`-${streamSuffix}`, ` ${streamSuffix}`];
      suffixes.forEach(suf => {
        variants.add(`${arabic}${suf}`);
        variants.add(`${roman}${suf}`);
        variants.add(`Class ${arabic}${suf}`);
        variants.add(`Class ${roman}${suf}`);
      });
    } else {
      variants.add(arabic);
      variants.add(roman);
      variants.add(`Class ${arabic}`);
      variants.add(`Class ${roman}`);
      variants.add(`Grade ${arabic}`);
      variants.add(`Grade ${roman}`);
      variants.add(`Std ${arabic}`);
      variants.add(`Std ${roman}`);
    }
  }

  return Array.from(variants);
}

const CLASS_PREFIX_ONLY_RE = /^(?:Class|Grade|Std|Standard|KG|K\.G\.)$/i;
const ROMAN_AMBIGUOUS_SINGLE_RE = /^[IVX]$/i;

/**
 * Extracts canonical classLevel and section from student records while preserving
 * multi-word class names such as "Class IV", "Class V", "KG I", and "XI Science".
 */
function parseStudentClass(studentOrGrade, sectionInput) {
  const isObject = studentOrGrade && typeof studentOrGrade === 'object';
  const rawGrade = isObject ? studentOrGrade.grade : studentOrGrade;
  const rawSection = isObject ? studentOrGrade.section : sectionInput;

  let classLevel = String(rawGrade || '').trim();
  const explicitSection = String(rawSection || '').trim().toUpperCase();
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

module.exports = {
  romanToArabic,
  arabicToRoman,
  getEquivalentClasses,
  parseStudentClass,
};
