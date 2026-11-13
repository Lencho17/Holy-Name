const assert = require('assert');
const { 
  cleanUtr, 
  extractUtrsFromText, 
  parseBankStatementCsv, 
  matchTransactionsWithStatement,
  calculate48HourSLA
} = require('../utils/bankStatementReconciler');

console.log('======================================================================');
console.log('🧪 RUNNING COMPREHENSIVE PAYMENT & ADMISSION RECONCILIATION TEST SUITE');
console.log('======================================================================\n');

// -------------------------------------------------------------
// TEST 1: Dynamic Amount-Encoded UPI URI Generation
// -------------------------------------------------------------
console.log('--- TEST 1: Dynamic Amount-Encoded UPI URI Specs ---');

function buildDynamicUpiUri({ upiId, schoolName, amount, refNote, merchantRef }) {
  const formattedAmount = Number(amount).toFixed(2);
  const cleanNote = String(refNote).replace(/[^a-zA-Z0-9-]/g, '').substring(0, 30);
  const mRef = merchantRef || `TR-${Date.now().toString(36).toUpperCase()}`;
  return `upi://pay?pa=${encodeURIComponent(upiId)}&pn=${encodeURIComponent(schoolName)}&am=${formattedAmount}&cu=INR&tn=${encodeURIComponent(cleanNote)}&tr=${encodeURIComponent(mRef)}`;
}

const testUri1 = buildDynamicUpiUri({
  upiId: 'holyname.fees@sbi',
  schoolName: 'Holy Name Higher Secondary School',
  amount: 2450,
  refNote: 'FEES-Q1-ADM2026101',
  merchantRef: 'TR-TEST001'
});

assert(testUri1.startsWith('upi://pay?'), 'URI must start with upi://pay?');
assert(testUri1.includes('pa=holyname.fees%40sbi'), 'URI must encode payee VPA');
assert(testUri1.includes('am=2450.00'), 'Amount must be formatted to 2 decimals');
assert(testUri1.includes('cu=INR'), 'Currency must be INR');
assert(testUri1.includes('tn=FEES-Q1-ADM2026101'), 'Transaction note must be present');
assert(testUri1.includes('tr=TR-TEST001'), 'Merchant reference must be present');

console.log('✅ [PASS] Dynamic UPI URI conforms to NPCI specs with locked amount and note');

// Test with Admission Reference
const admissionUri = buildDynamicUpiUri({
  upiId: 'holyname.fees@sbi',
  schoolName: 'Holy Name Higher Secondary School',
  amount: 8150.5,
  refNote: 'ADM-HNS-2026-F01B3C',
  merchantRef: 'TR-ADMTEST'
});
assert(admissionUri.includes('am=8150.50'), 'Admission amount correctly formatted to 2 decimals');
assert(admissionUri.includes('tn=ADM-HNS-2026-F01B3C'), 'Admission reference note preserved');
console.log('✅ [PASS] Admission checkout dynamic UPI URI encodes admission reference');


// -------------------------------------------------------------
// TEST 2: Bank Reconciliation with Both Fees & Admission Payments
// -------------------------------------------------------------
console.log('\n--- TEST 2: Bank Statement Reconciliation with Admission Transactions ---');

const bankCsvContent = `Account Name: Holy Name HS School
Account Number: 39123456789
Date,Narration,Chq/Ref No.,Value Dt,Withdrawal Amt.,Deposit Amt.,Closing Balance
02/11/2026,UPI/CR/402123456789/FEES/SBIN/RAHUL,402123456789,02/11/2026,,2450.00,12450.00
02/11/2026,UPI/CR/402987654321/ADM-HNS-2026-F01B3C/PRIYA,402987654321,02/11/2026,,8150.00,20600.00
02/11/2026,UPI/CR/402555666777/Q2FEE/ANKIT,402555666777,02/11/2026,,3100.00,23700.00
02/11/2026,CASH DEPOSIT BRANCH,,02/11/2026,,5000.00,28700.00
`;

const parsedStatement = parseBankStatementCsv(bankCsvContent);
assert.strictEqual(parsedStatement.entries.length, 4, 'Should parse 4 deposit entries');

// Mixed pending transactions: 1 regular quarter fee, 1 admission fee, 1 mismatch
const mockPendingTransactions = [
  {
    id: 'tx-quarter-1',
    school_id: 'school-1',
    student_id: 'stu-101',
    fee_record_id: 'QUARTER-1',
    gross_amount: 2450,
    net_to_school: 2450,
    sbi_reference_id: '402123456789',
    status: 'pending',
    created_at: new Date().toISOString(),
    students: {
      student_name: 'Rahul Sharma',
      admission_id: 'ADM2026-101',
      grade: 'CLASS X'
    }
  },
  {
    id: 'tx-admission-1',
    school_id: 'school-1',
    student_id: null,
    fee_record_id: 'ADMISSION-HNS-2026-F01B3C',
    gross_amount: 8150,
    net_to_school: 8150,
    sbi_reference_id: '402987654321',
    status: 'pending',
    created_at: new Date().toISOString(),
    sbi_response: {
      student_name: 'Priya Kalita',
      grade: 'CLASS IV',
      ref_num: 'HNS-2026-F01B3C'
    }
  },
  {
    id: 'tx-quarter-2-mismatch',
    school_id: 'school-1',
    student_id: 'stu-102',
    fee_record_id: 'QUARTER-2',
    gross_amount: 3500, // Statement only has 3100
    net_to_school: 3500,
    sbi_reference_id: '402555666777',
    status: 'pending',
    created_at: new Date().toISOString(),
    students: {
      student_name: 'Ankit Bora',
      admission_id: 'ADM2026-102',
      grade: 'CLASS VIII'
    }
  }
];

const matchResult = matchTransactionsWithStatement({
  pendingTransactions: mockPendingTransactions,
  statementEntries: parsedStatement.entries
});

assert.strictEqual(matchResult.matched.length, 2, 'Should match 2 transactions exactly');
const matchedAdmission = matchResult.matched.find(m => m.feeRecordId.startsWith('ADMISSION-'));
assert(matchedAdmission, 'Admission transaction must be auto-verified');
assert.strictEqual(matchedAdmission.matchedUtr, '402987654321');
assert.strictEqual(matchedAdmission.amount, 8150);

assert.strictEqual(matchResult.amountMismatches.length, 1, 'Should flag 1 amount mismatch');
assert.strictEqual(matchResult.amountMismatches[0].submittedUtr, '402555666777');
assert.strictEqual(matchResult.amountMismatches[0].difference, -400);

assert.strictEqual(matchResult.unclaimedBankCredits.length, 2, 'Unclaimed credits include unmatched cash deposit and un-settled mismatch deposit');
console.log('✅ [PASS] Reconciliation matches both student fee and admission UTRs seamlessly');


// -------------------------------------------------------------
// TEST 3: Number to Words Format for PDF Fee Receipt
// -------------------------------------------------------------
console.log('\n--- TEST 3: Currency to Indian Words Formatter ---');

const a = ['', 'One ', 'Two ', 'Three ', 'Four ', 'Five ', 'Six ', 'Seven ', 'Eight ', 'Nine ', 'Ten ', 'Eleven ', 'Twelve ', 'Thirteen ', 'Fourteen ', 'Fifteen ', 'Sixteen ', 'Seventeen ', 'Eighteen ', 'Nineteen '];
const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const inWords = (n) => {
  let str = '';
  if (n > 9999999) { str += inWords(Math.floor(n / 10000000)) + 'Crore '; n %= 10000000; }
  if (n > 99999) { str += inWords(Math.floor(n / 100000)) + 'Lakh '; n %= 100000; }
  if (n > 999) { str += inWords(Math.floor(n / 1000)) + 'Thousand '; n %= 1000; }
  if (n > 99) { str += inWords(Math.floor(n / 100)) + 'Hundred '; n %= 100; }
  if (n > 0) {
    if (str !== '') str += 'and ';
    if (n < 20) str += a[n];
    else str += b[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + a[n % 10] : ' ');
  }
  return str;
};
const numberToWords = (num) => {
  const rounded = Math.round(Number(num) || 0);
  if (rounded === 0) return 'Zero Rupees Only';
  return (inWords(rounded).trim() + ' Rupees Only');
};

assert.strictEqual(numberToWords(2450), 'Two Thousand Four Hundred and Fifty Rupees Only');
assert.strictEqual(numberToWords(8150), 'Eight Thousand One Hundred and Fifty Rupees Only');
assert.strictEqual(numberToWords(15000), 'Fifteen Thousand Rupees Only');
assert.strictEqual(numberToWords(125000), 'One Lakh Twenty Five Thousand Rupees Only');
console.log('✅ [PASS] Number to words converts Indian financial sums accurately');

console.log('\n======================================================================');
console.log('🎉 ALL PAYMENT & ADMISSION INTEGRATION TESTS PASSED!');
console.log('======================================================================');
