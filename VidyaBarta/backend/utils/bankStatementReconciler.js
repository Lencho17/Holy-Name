/**
 * Bank Statement CSV Parser & Automated Payment Reconciliation Engine
 * 
 * Supports parsing CSV statements from SBI (State Bank of India), HDFC, ICICI,
 * Axis, PNB, Canara Bank, and standard bank statement formats.
 * Automatically reconciles student UPI / Bank Transfer pending fee payments
 * against credit (deposit) entries in the statement.
 */

/**
 * Clean and normalize a UTR / Transaction ID string
 * @param {string} raw 
 * @returns {string}
 */
function cleanUtr(raw) {
  if (!raw) return '';
  return String(raw)
    .trim()
    .toUpperCase()
    .replace(/^UPI-?/, '')
    .replace(/^TXN-?/, '')
    .replace(/^REF-?/, '')
    .replace(/\s+/g, '');
}

/**
 * Extract potential UTR and reference numbers from narration / description text
 * @param {string} text 
 * @returns {string[]}
 */
function extractUtrsFromText(text) {
  if (!text) return [];
  const found = new Set();
  const str = String(text);

  // 1. Standard 12-digit Indian UPI UTR (e.g. 421512345678)
  const upi12Matches = str.match(/\b\d{12}\b/g);
  if (upi12Matches) {
    upi12Matches.forEach(m => found.add(cleanUtr(m)));
  }

  // 2. Patterns like UPI/421512345678/..., UPI-421512345678, UTR: 421512345678
  const prefixRegex = /(?:UPI|UTR|REF|IMPS|NEFT)[\s/:\-_]+([A-Za-z0-9]{8,24})/gi;
  let match;
  while ((match = prefixRegex.exec(str)) !== null) {
    if (match[1]) {
      found.add(cleanUtr(match[1]));
    }
  }

  // 3. Fallback alphanumeric tokens of length 9 to 20
  const anyTokenMatches = str.match(/\b[A-Za-z0-9]{9,22}\b/g);
  if (anyTokenMatches) {
    anyTokenMatches.forEach(t => {
      // Exclude common words
      const upper = t.toUpperCase();
      if (!['TRANSFER', 'STATEMENT', 'WITHDRAWAL', 'CHEQUE', 'PARTICULARS', 'TRANSACTION'].includes(upper)) {
        found.add(cleanUtr(upper));
      }
    });
  }

  return Array.from(found);
}

/**
 * Parse numeric currency amount from string (e.g. " 4,500.00 ", "4500", "₹ 12,345.50")
 * @param {string|number} val 
 * @returns {number}
 */
function parseAmount(val) {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return isNaN(val) ? 0 : val;
  const cleaned = String(val)
    .replace(/[₹$,\s]/g, '')
    .replace(/CR|DR/gi, '')
    .trim();
  const num = parseFloat(cleaned);
  return isNaN(num) ? 0 : num;
}

/**
 * Parse CSV content into lines, handling quotes and multi-line fields
 * @param {string} csvText 
 * @returns {string[][]}
 */
function parseCsvRows(csvText) {
  const rows = [];
  let currentRow = [];
  let currentField = '';
  let inQuotes = false;

  const text = String(csvText).replace(/\r\n/g, '\n').replace(/\r/g, '\n');

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    const nextChar = text[i + 1];

    if (char === '"') {
      if (inQuotes && nextChar === '"') {
        currentField += '"';
        i++; // skip escaped quote
      } else {
        inQuotes = !inQuotes;
      }
    } else if ((char === ',' || char === '\t' || char === ';') && !inQuotes) {
      currentRow.push(currentField.trim());
      currentField = '';
    } else if (char === '\n' && !inQuotes) {
      currentRow.push(currentField.trim());
      if (currentRow.some(f => f.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = '';
    } else {
      currentField += char;
    }
  }

  if (currentField || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some(f => f.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

/**
 * Parse Bank Statement CSV text/buffer and extract valid credit entries
 * @param {string|Buffer} content 
 * @returns {{ headers: string[], entries: Array<{ rowNumber: number, date: string, narration: string, refNo: string, creditAmount: number, rawCredit: string, balance: number, extractedUtrs: string[] }> }}
 */
function parseBankStatementCsv(content) {
  const text = Buffer.isBuffer(content) ? content.toString('utf-8') : String(content);
  const rawRows = parseCsvRows(text);

  if (rawRows.length === 0) {
    throw new Error('Bank statement CSV file is empty.');
  }

  // 1. Locate the header row
  let headerIndex = -1;
  let dateCol = -1;
  let narrationCol = -1;
  let refCol = -1;
  let creditCol = -1;
  let debitCol = -1;
  let balanceCol = -1;

  for (let i = 0; i < Math.min(rawRows.length, 30); i++) {
    const row = rawRows[i].map(c => c.toLowerCase().trim());
    
    // Check if this row looks like a header
    const dIdx = row.findIndex(c => /date|txn\s*date|value\s*date|posting\s*date/i.test(c));
    const nIdx = row.findIndex(c => /desc|narration|particular|detail|remark/i.test(c));
    const cIdx = row.findIndex(c => /credit|deposit|amount\(cr\)|cr\b|deposit.*amt/i.test(c));

    if (dIdx !== -1 && (nIdx !== -1 || cIdx !== -1)) {
      headerIndex = i;
      dateCol = dIdx;
      narrationCol = nIdx;
      creditCol = cIdx;
      refCol = row.findIndex(c => /ref|utr|chq|cheque|tran.*id|txn.*id/i.test(c));
      debitCol = row.findIndex(c => /debit|withdrawal|amount\(dr\)|dr\b/i.test(c));
      balanceCol = row.findIndex(c => /balance|bal/i.test(c));
      break;
    }
  }

  if (headerIndex === -1) {
    // Fallback: Check if row 0 could be the header
    const firstRow = rawRows[0].map(c => c.toLowerCase().trim());
    dateCol = firstRow.findIndex(c => /date/i.test(c));
    narrationCol = firstRow.findIndex(c => /desc|particular|narration/i.test(c));
    creditCol = firstRow.findIndex(c => /credit|deposit|amount/i.test(c));
    refCol = firstRow.findIndex(c => /ref|utr|chq/i.test(c));

    if (dateCol !== -1 && creditCol !== -1) {
      headerIndex = 0;
    } else {
      throw new Error(
        'Could not detect bank statement columns. Ensure your CSV contains "Date", "Description/Narration", and "Credit/Deposit" columns.'
      );
    }
  }

  const headerRow = rawRows[headerIndex];
  const entries = [];

  // 2. Parse data rows after header
  for (let i = headerIndex + 1; i < rawRows.length; i++) {
    const row = rawRows[i];
    if (!row || row.length === 0) continue;

    // Stop at known bank statement footers
    const firstCell = (row[0] || '').toLowerCase();
    if (
      firstCell.includes('total') ||
      firstCell.includes('closing balance') ||
      firstCell.includes('this is a computer generated') ||
      firstCell.includes('end of statement') ||
      firstCell.includes('statement summary')
    ) {
      continue;
    }

    const dateVal = dateCol !== -1 ? (row[dateCol] || '').trim() : '';
    const narrationVal = narrationCol !== -1 ? (row[narrationCol] || '').trim() : '';
    const refVal = refCol !== -1 ? (row[refCol] || '').trim() : '';
    const creditRaw = creditCol !== -1 ? (row[creditCol] || '').trim() : '';
    const balanceRaw = balanceCol !== -1 ? (row[balanceCol] || '').trim() : '';

    const creditAmount = parseAmount(creditRaw);

    // Only process credit entries (money received / deposits into school bank)
    if (creditAmount <= 0) continue;

    const extractedUtrs = new Set();
    if (refVal) {
      extractedUtrs.add(cleanUtr(refVal));
      extractUtrsFromText(refVal).forEach(u => extractedUtrs.add(u));
    }
    if (narrationVal) {
      extractUtrsFromText(narrationVal).forEach(u => extractedUtrs.add(u));
    }

    entries.push({
      rowNumber: i + 1,
      date: dateVal,
      narration: narrationVal,
      refNo: refVal,
      creditAmount,
      rawCredit: creditRaw,
      balance: parseAmount(balanceRaw),
      extractedUtrs: Array.from(extractedUtrs).filter(Boolean)
    });
  }

  return {
    headers: headerRow,
    entries
  };
}

/**
 * Match a set of pending student transactions against parsed bank statement entries
 * 
 * @param {Object} params
 * @param {Array} params.pendingTransactions - Pending transactions from DB
 * @param {Array} params.statementEntries - Credit entries parsed from CSV statement
 * @returns {Object} Reconciliation results & categorization
 */
function matchTransactionsWithStatement({ pendingTransactions = [], statementEntries = [] }) {
  const matched = [];
  const amountMismatches = [];
  const unmatchedPending = [];
  const matchedStatementIndices = new Set();

  for (const tx of pendingTransactions) {
    const rawStudentUtr = tx.sbi_reference_id || tx.transaction_id || tx.utr_number || tx.order_id || '';
    const cleanedStudentUtr = cleanUtr(rawStudentUtr);
    const expectedAmount = Number(tx.gross_amount) || 0;

    if (!cleanedStudentUtr) {
      unmatchedPending.push({
        transaction: tx,
        reason: 'Missing Transaction ID / UTR on student record'
      });
      continue;
    }

    let foundMatch = null;
    let foundEntryIndex = -1;

    // Search statement entries for matching UTR
    for (let idx = 0; idx < statementEntries.length; idx++) {
      if (matchedStatementIndices.has(idx)) continue; // Don't double match statement row

      const entry = statementEntries[idx];
      const entryRefClean = cleanUtr(entry.refNo);
      
      // Match condition 1: Exact UTR match in refNo or extractedUtrs
      const exactUtrMatch = entryRefClean === cleanedStudentUtr || entry.extractedUtrs.includes(cleanedStudentUtr);

      // Match condition 2: Substring in narration or ref
      const inNarration = entry.narration && entry.narration.toUpperCase().includes(cleanedStudentUtr);
      const inRef = entry.refNo && entry.refNo.toUpperCase().includes(cleanedStudentUtr);
      const reverseInRef = cleanedStudentUtr.length >= 8 && entryRefClean.length >= 8 && entryRefClean.includes(cleanedStudentUtr);

      if (exactUtrMatch || inNarration || inRef || reverseInRef) {
        foundMatch = entry;
        foundEntryIndex = idx;
        break;
      }
    }

    if (foundMatch) {
      const actualAmount = foundMatch.creditAmount;
      const amountDiff = Math.abs(expectedAmount - actualAmount);

      if (amountDiff < 0.01) {
        // High confidence match!
        matchedStatementIndices.add(foundEntryIndex);
        matched.push({
          transactionId: tx.id,
          studentId: tx.student_id,
          studentName: tx.students?.student_name || tx.student_name || 'Student',
          admissionId: tx.students?.admission_id || tx.admission_id || '',
          grade: tx.students?.grade || tx.class_level || '',
          feeRecordId: tx.fee_record_id,
          submittedUtr: rawStudentUtr,
          matchedUtr: foundMatch.refNo || foundMatch.extractedUtrs[0] || cleanedStudentUtr,
          amount: expectedAmount,
          statementDate: foundMatch.date,
          statementNarration: foundMatch.narration,
          statementRow: foundMatch.rowNumber,
          netToSchool: tx.net_to_school || expectedAmount,
          schoolId: tx.school_id
        });
      } else {
        // UTR matched, but amount differs (e.g. partial payment or fee difference)
        amountMismatches.push({
          transaction: tx,
          studentName: tx.students?.student_name || tx.student_name || 'Student',
          submittedUtr: rawStudentUtr,
          expectedAmount,
          actualAmount,
          difference: actualAmount - expectedAmount,
          statementEntry: foundMatch
        });
      }
    } else {
      unmatchedPending.push({
        transaction: tx,
        studentName: tx.students?.student_name || tx.student_name || 'Student',
        submittedUtr: rawStudentUtr,
        expectedAmount,
        reason: 'UTR not found in uploaded bank statement'
      });
    }
  }

  // Identify unclaimed bank deposits (credits in statement not claimed by any pending transaction)
  const unclaimedBankCredits = statementEntries
    .filter((_, idx) => !matchedStatementIndices.has(idx))
    .map(e => ({
      rowNumber: e.rowNumber,
      date: e.date,
      amount: e.creditAmount,
      refNo: e.refNo,
      narration: e.narration,
      extractedUtrs: e.extractedUtrs
    }));

  const totalCreditVolume = statementEntries.reduce((sum, e) => sum + e.creditAmount, 0);
  const matchedVolume = matched.reduce((sum, m) => sum + m.amount, 0);

  return {
    summary: {
      totalStatementRows: statementEntries.length,
      totalCreditVolume,
      totalPendingScanned: pendingTransactions.length,
      matchedCount: matched.length,
      matchedVolume,
      mismatchCount: amountMismatches.length,
      unmatchedPendingCount: unmatchedPending.length,
      unclaimedCreditsCount: unclaimedBankCredits.length
    },
    matched,
    amountMismatches,
    unmatchedPending,
    unclaimedBankCredits
  };
}

/**
 * Calculate 48-hour SLA metrics for a pending transaction
 * @param {string|Date} createdAt 
 * @returns {{ hoursElapsed: number, hoursRemaining: number, isOverdue: boolean, slaStatus: 'within_24h'|'warning_24_48h'|'overdue_48h', label: string }}
 */
function calculate48HourSLA(createdAt) {
  if (!createdAt) {
    return {
      hoursElapsed: 0,
      hoursRemaining: 48,
      isOverdue: false,
      slaStatus: 'within_24h',
      label: 'Submitted recently (Pending 48h SLA)'
    };
  }

  const createdMs = new Date(createdAt).getTime();
  const nowMs = Date.now();
  const diffHours = Math.max(0, (nowMs - createdMs) / (1000 * 60 * 60));
  const hoursElapsed = Math.round(diffHours * 10) / 10;
  const hoursRemaining = Math.max(0, Math.round((48 - hoursElapsed) * 10) / 10);
  const isOverdue = hoursElapsed > 48;

  let slaStatus = 'within_24h';
  let label = `${hoursElapsed}h ago (${hoursRemaining}h left in 48h SLA)`;

  if (hoursElapsed > 48) {
    slaStatus = 'overdue_48h';
    label = `Overdue 48h (${hoursElapsed}h elapsed - Reconcile Now)`;
  } else if (hoursElapsed > 24) {
    slaStatus = 'warning_24_48h';
    label = `${hoursElapsed}h ago (${hoursRemaining}h left - SLA Due Soon)`;
  }

  return {
    hoursElapsed,
    hoursRemaining,
    isOverdue,
    slaStatus,
    label
  };
}

module.exports = {
  cleanUtr,
  extractUtrsFromText,
  parseAmount,
  parseBankStatementCsv,
  matchTransactionsWithStatement,
  calculate48HourSLA
};

