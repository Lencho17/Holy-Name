const assert = require('assert');
const {
  parseBankStatementCsv,
  matchTransactionsWithStatement,
  calculate48HourSLA,
  cleanUtr
} = require('../utils/bankStatementReconciler');

console.log('======================================================================');
console.log('🧪 RUNNING FEES & STATEMENT RECONCILIATION INTEGRATION TEST SUITE');
console.log('======================================================================\n');

// 1. Test CSV format with various bank statement structures
console.log('--- TEST 1: SBI Bank Statement Multi-line & Header Detection ---');
const sbiStatement = `
State Bank of India
Branch: SIVASAGAR (00123)
Account: 00000039123456789
From: 01/11/2026 To: 02/11/2026

Txn Date,Value Date,Description,Ref No./Cheque No.,Debit,Credit,Balance
01 Nov 2026,01 Nov 2026,TRANSFER FROM 501002345678 - UPI/421512345678/DR/rahul@upi/Q1Fee,TRANSFER-UPI/421512345678,,4500.00,124500.00
01 Nov 2026,01 Nov 2026,BY TRANSFER-INB UPI/CR/430891234567/PRIYA DAS/School Fee,430891234567,,5200.00,129700.00
02 Nov 2026,02 Nov 2026,IMPS/P2A/430987654321/ANUPAM/FEES,430987654321,,4000.00,133700.00
02 Nov 2026,02 Nov 2026,NEFT-CMS-430999888777-KABIR DAS,430999888777,,3500.00,137200.00

**This is a computer generated statement and does not require a signature.**
`;

const parsed = parseBankStatementCsv(sbiStatement);
assert.strictEqual(parsed.entries.length, 4, 'Should extract 4 credit entries from SBI statement');
console.log('✅ [PASS] Successfully parsed SBI statement with 4 credits');

// 2. Test Matching against pending transactions
console.log('\n--- TEST 2: Transaction Matching & SLA Metrics ---');
const pendingTxns = [
  {
    id: 'tx-001',
    student_id: 'stu-001',
    student_name: 'Rahul Sharma',
    admission_id: 'ADM-2026-001',
    class_level: 'X',
    fee_record_id: 'QUARTER-1',
    gross_amount: 4500,
    sbi_reference_id: '421512345678', // exact 12-digit UTR
    created_at: new Date(Date.now() - 2 * 60 * 60 * 1000).toISOString() // 2 hours ago
  },
  {
    id: 'tx-002',
    student_id: 'stu-002',
    student_name: 'Priya Das',
    admission_id: 'ADM-2026-002',
    class_level: 'IX',
    fee_record_id: 'QUARTER-1',
    gross_amount: 5200,
    sbi_reference_id: 'UPI-430891234567', // prefix attached
    created_at: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString() // 25 hours ago
  },
  {
    id: 'tx-003',
    student_id: 'stu-003',
    student_name: 'Anupam Barua',
    admission_id: 'ADM-2026-003',
    class_level: 'VIII',
    fee_record_id: 'QUARTER-1',
    gross_amount: 4000,
    sbi_reference_id: '430987654321', // exact match
    created_at: new Date(Date.now() - 49 * 60 * 60 * 1000).toISOString() // 49 hours ago (overdue SLA)
  },
  {
    id: 'tx-004',
    student_id: 'stu-004',
    student_name: 'Unmatched Student',
    admission_id: 'ADM-2026-004',
    class_level: 'VII',
    fee_record_id: 'QUARTER-1',
    gross_amount: 3000,
    sbi_reference_id: '999111222333', // Not in statement
    created_at: new Date(Date.now() - 10 * 60 * 60 * 1000).toISOString()
  }
];

const result = matchTransactionsWithStatement({
  pendingTransactions: pendingTxns,
  statementEntries: parsed.entries
});

assert.strictEqual(result.summary.matchedCount, 3, 'Should match exactly 3 transactions');
assert.strictEqual(result.summary.unmatchedPendingCount, 1, '1 transaction should remain pending');
assert.strictEqual(result.summary.unclaimedCreditsCount, 1, '1 statement credit was unclaimed (Kabir Das)');
assert.strictEqual(result.summary.matchedVolume, 13700, 'Sum of matched amounts should equal 4500+5200+4000 = 13700');

console.log('✅ [PASS] Reconciler matched all 3 valid transactions and isolated 1 unclaimed bank credit');

// 3. Test SLA metrics
console.log('\n--- TEST 3: Verification SLA Status Calculation ---');
const sla1 = calculate48HourSLA(pendingTxns[0].created_at);
assert.strictEqual(sla1.slaStatus, 'within_24h');
assert.strictEqual(sla1.isOverdue, false);

const sla2 = calculate48HourSLA(pendingTxns[1].created_at);
assert.strictEqual(sla2.slaStatus, 'warning_24_48h');
assert.strictEqual(sla2.isOverdue, false);

const sla3 = calculate48HourSLA(pendingTxns[2].created_at);
assert.strictEqual(sla3.slaStatus, 'overdue_48h');
assert.strictEqual(sla3.isOverdue, true);

console.log('✅ [PASS] 48-hour SLA status transitions correctly across time boundaries');

console.log('\n======================================================================');
console.log('🎉 ALL INTEGRATION TESTS PASSED SUCCESSFULLY!');
console.log('======================================================================');

