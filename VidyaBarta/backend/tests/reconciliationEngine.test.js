const assert = require('assert');
const {
  cleanUtr,
  extractUtrsFromText,
  parseAmount,
  parseBankStatementCsv,
  matchTransactionsWithStatement,
  calculate48HourSLA
} = require('../utils/bankStatementReconciler');

console.log('======================================================================');
console.log('🧪 RUNNING BANK STATEMENT RECONCILIATION ENGINE TEST SUITE');
console.log('======================================================================\n');

// --- TEST 1: UTR Cleaning & Extraction ---
console.log('--- TEST 1: UTR Cleaning & Extraction ---');
assert.strictEqual(cleanUtr('  421512345678  '), '421512345678');
assert.strictEqual(cleanUtr('UPI-421512345678'), '421512345678');
assert.strictEqual(cleanUtr('TXN-421512345678'), '421512345678');
assert.strictEqual(cleanUtr('REF-421512345678'), '421512345678');
console.log('✅ [PASS] UTR cleaning handles prefixes and whitespace');

const narration1 = 'BY TRANSFER-INB UPI/CR/421512345678/JOHN DOE/Quarter 1 Fee';
const utrs1 = extractUtrsFromText(narration1);
assert.ok(utrs1.includes('421512345678'), 'Should extract 12-digit UPI UTR from narration');
console.log('✅ [PASS] Extracts 12-digit UPI UTR from complex bank narration');

// --- TEST 2: Amount Parsing ---
console.log('\n--- TEST 2: Amount Parsing ---');
assert.strictEqual(parseAmount('4500'), 4500);
assert.strictEqual(parseAmount('4,500.00'), 4500);
assert.strictEqual(parseAmount('₹ 12,345.50 CR'), 12345.5);
assert.strictEqual(parseAmount(''), 0);
assert.strictEqual(parseAmount(null), 0);
console.log('✅ [PASS] Amount parser handles formatted Indian currency, commas, and CR suffixes');

// --- TEST 3: Parse SBI CSV Statement ---
console.log('\n--- TEST 3: Parse SBI Bank CSV Statement ---');
const sbiCsv = `Account Name\t:\tHOLY NAME HIGHER SECONDARY SCHOOL
Account Number\t:\t00000039123456789
Branch\t:\tSIVASAGAR
Date: 01/11/2026 to 02/11/2026

Txn Date,Value Date,Description,Ref No./Cheque No.,Debit,Credit,Balance
01 Nov 2026,01 Nov 2026,TRANSFER FROM 501002345678 - UPI/421512345678/DR/student@okaxis/Fee,TRANSFER-UPI/421512345678,,4500.00,124500.00
01 Nov 2026,01 Nov 2026,CASH WITHDRAWAL BY CHEQUE 123456,,10000.00,,114500.00
02 Nov 2026,02 Nov 2026,BY TRANSFER-INB UPI/CR/430891234567/JOHN DOE/Quarter 1 Fee,430891234567,,5200.00,119700.00
02 Nov 2026,02 Nov 2026,IMPS/P2A/430987654321/STUDENT PAYMENT,430987654321,,3800.00,123500.00

**This is a computer generated statement and does not require a signature.**
`;

const parsedSbi = parseBankStatementCsv(sbiCsv);
assert.strictEqual(parsedSbi.entries.length, 3, 'Should parse exactly 3 credit entries (ignoring debit withdrawal & metadata)');
assert.strictEqual(parsedSbi.entries[0].creditAmount, 4500);
assert.ok(parsedSbi.entries[0].extractedUtrs.includes('421512345678'));
assert.strictEqual(parsedSbi.entries[1].creditAmount, 5200);
assert.ok(parsedSbi.entries[1].extractedUtrs.includes('430891234567'));
assert.strictEqual(parsedSbi.entries[2].creditAmount, 3800);
console.log('✅ [PASS] Successfully parses SBI statement with metadata preamble and footers');

// --- TEST 4: Parse HDFC / Generic CSV Statement ---
console.log('\n--- TEST 4: Parse Generic Bank CSV Statement ---');
const genericCsv = `Date,Particulars,Chq/Ref No,Withdrawal (Dr),Deposit (Cr),Balance
01/11/2026,UPI-421512345678-ADMISSION FEE,421512345678,,4500.00,50000.00
02/11/2026,ELECTRICITY BILL AUTO DEBIT,,2500.00,,47500.00
02/11/2026,NEFT-CMS-430987654321-MONTHLY DUES,430987654321,,3800.00,51300.00
`;
const parsedGeneric = parseBankStatementCsv(genericCsv);
assert.strictEqual(parsedGeneric.entries.length, 2, 'Should parse 2 deposit rows');
console.log('✅ [PASS] Successfully parses generic CSV statement with Deposit/Withdrawal columns');

// --- TEST 5: Automated Payment Matching Engine ---
console.log('\n--- TEST 5: Automated Payment Matching Engine ---');
const mockPendingTransactions = [
  {
    id: 'tx-1',
    student_id: 'stu-1',
    student_name: 'Rahul Sharma',
    admission_id: 'ADM-2026-001',
    class_level: 'X',
    fee_record_id: 'QUARTER-1',
    gross_amount: 4500,
    net_to_school: 4500,
    sbi_reference_id: '421512345678',
    created_at: new Date(Date.now() - 4 * 60 * 60 * 1000).toISOString() // 4 hours ago
  },
  {
    id: 'tx-2',
    student_id: 'stu-2',
    student_name: 'Priya Das',
    admission_id: 'ADM-2026-002',
    class_level: 'IX',
    fee_record_id: 'QUARTER-1',
    gross_amount: 5200,
    net_to_school: 5200,
    sbi_reference_id: 'UPI-430891234567', // user added prefix
    created_at: new Date(Date.now() - 28 * 60 * 60 * 1000).toISOString() // 28 hours ago
  },
  {
    id: 'tx-3',
    student_id: 'stu-3',
    student_name: 'Anupam Barua',
    admission_id: 'ADM-2026-003',
    class_level: 'VIII',
    fee_record_id: 'QUARTER-1',
    gross_amount: 4000, // Expected 4000, but statement has 3800 (amount mismatch)
    net_to_school: 4000,
    sbi_reference_id: '430987654321',
    created_at: new Date(Date.now() - 50 * 60 * 60 * 1000).toISOString() // 50 hours ago (overdue 48h)
  },
  {
    id: 'tx-4',
    student_id: 'stu-4',
    student_name: 'Unpaid Student',
    admission_id: 'ADM-2026-004',
    class_level: 'VII',
    fee_record_id: 'QUARTER-1',
    gross_amount: 3500,
    net_to_school: 3500,
    sbi_reference_id: '999999999999', // Not in bank statement
    created_at: new Date(Date.now() - 10 * 60 * 60 * 1000).toISOString()
  }
];

const reconciliation = matchTransactionsWithStatement({
  pendingTransactions: mockPendingTransactions,
  statementEntries: parsedSbi.entries
});

assert.strictEqual(reconciliation.summary.matchedCount, 2, 'Exactly 2 transactions should match with high confidence');
assert.strictEqual(reconciliation.summary.mismatchCount, 1, 'Exactly 1 amount mismatch should be flagged');
assert.strictEqual(reconciliation.summary.unmatchedPendingCount, 1, 'Exactly 1 pending transaction should remain unmatched');

// Verify matched entries
assert.strictEqual(reconciliation.matched[0].transactionId, 'tx-1');
assert.strictEqual(reconciliation.matched[0].amount, 4500);
assert.strictEqual(reconciliation.matched[1].transactionId, 'tx-2');
assert.strictEqual(reconciliation.matched[1].amount, 5200);

// Verify mismatch entry
assert.strictEqual(reconciliation.amountMismatches[0].transaction.id, 'tx-3');
assert.strictEqual(reconciliation.amountMismatches[0].expectedAmount, 4000);
assert.strictEqual(reconciliation.amountMismatches[0].actualAmount, 3800);

console.log('✅ [PASS] Reconciliation matches valid UTRs, flags amount mismatches, and preserves unmatched pending');

// --- TEST 6: 48-Hour SLA Status Calculation ---
console.log('\n--- TEST 6: 48-Hour SLA Status Calculation ---');
const recentSla = calculate48HourSLA(new Date(Date.now() - 5 * 60 * 60 * 1000)); // 5 hours ago
assert.strictEqual(recentSla.slaStatus, 'within_24h');
assert.strictEqual(recentSla.isOverdue, false);
assert.ok(recentSla.hoursRemaining > 40);

const warningSla = calculate48HourSLA(new Date(Date.now() - 30 * 60 * 60 * 1000)); // 30 hours ago
assert.strictEqual(warningSla.slaStatus, 'warning_24_48h');
assert.strictEqual(warningSla.isOverdue, false);
assert.ok(warningSla.hoursRemaining < 20);

const overdueSla = calculate48HourSLA(new Date(Date.now() - 52 * 60 * 60 * 1000)); // 52 hours ago
assert.strictEqual(overdueSla.slaStatus, 'overdue_48h');
assert.strictEqual(overdueSla.isOverdue, true);
assert.strictEqual(overdueSla.hoursRemaining, 0);

console.log('✅ [PASS] 48-hour SLA calculation correctly tags within_24h, warning_24_48h, and overdue_48h');

console.log('\n======================================================================');
console.log('🎉 ALL 6/6 BANK RECONCILIATION TESTS PASSED!');
console.log('======================================================================');

