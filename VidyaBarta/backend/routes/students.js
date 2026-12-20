const express = require('express');
const router = express.Router();
const {
  getStudents,
  getStudentStats,
  getStudentById,
  getUnifiedStudentProfile,
  getStudentAuditHistory,
  checkStudentAadhaar,
  lookupStudentByPen,
  updateStudentNameOnce,
  searchImportByPen,
  getPenByAadhaarForImport,
  importOutsideStateStudent,
  getImportSummary,
  getDropboxSchools,
  getDropboxStudentList,
  lookupForSendToDropbox,
  moveStudentToDropbox,
  lookupForInactivateStudent,
  listWithoutPenStudents,
  getDuplicateStudents,
  inactivateStudentByPen,
  getTentativeAdmissionList,
  admitFromTentativeList,
  createStudent,
  updateStudent,
  updateStudentAcademicRecord,
  updateStudentFeeProfile,
  deleteStudent,
  exportStudents,
  updateStudentStatus,
  globalSearchStudents,
  importStudent,
  issueReadmission,
  promoteStudentSession
} = require('../controllers/studentController');
const { protect, protectAnyStaff } = require('../middleware/auth');

router.route('/')
  .get(protectAnyStaff, getStudents)
  .post(protect, createStudent);

router.get('/export', protect, exportStudents);
router.get('/stats', protectAnyStaff, getStudentStats);

router.post('/readmission-campaign', protect, issueReadmission);
router.post('/promote-session', protect, promoteStudentSession);

router.get('/global-search', protect, globalSearchStudents);
router.get('/check-aadhaar', protectAnyStaff, checkStudentAadhaar);
router.get('/lookup-by-pen', protectAnyStaff, lookupStudentByPen);
router.get('/import/search', protectAnyStaff, searchImportByPen);
router.get('/import/get-pen-by-aadhaar', protectAnyStaff, getPenByAadhaarForImport);
router.post('/import/outside-state', protect, importOutsideStateStudent);
router.get('/import/summary', protectAnyStaff, getImportSummary);
router.get('/dropbox-schools', protectAnyStaff, getDropboxSchools);
router.get('/dropbox/lookup-by-pen', protectAnyStaff, lookupForSendToDropbox);
router.get('/inactivate/lookup-by-pen', protectAnyStaff, lookupForInactivateStudent);
router.get('/inactivate/without-pen', protectAnyStaff, listWithoutPenStudents);
router.get('/duplicates', protectAnyStaff, getDuplicateStudents);
router.get('/dropbox-list', protectAnyStaff, getDropboxStudentList);
router.get('/tentative-list', protectAnyStaff, getTentativeAdmissionList);
router.post('/tentative-list/:admissionId/admit', protect, admitFromTentativeList);
router.get('/:id/unified', protectAnyStaff, getUnifiedStudentProfile);
router.get('/:id/audit-logs', protectAnyStaff, getStudentAuditHistory);
router.put('/:id/status', protect, updateStudentStatus);
router.put('/:id/update-name', protect, updateStudentNameOnce);
router.put('/:id/academic', protect, updateStudentAcademicRecord);
router.put('/:id/fees-profile', protect, updateStudentFeeProfile);
router.post('/:id/dropbox', protect, moveStudentToDropbox);
router.post('/:id/inactivate', protect, inactivateStudentByPen);
router.post('/:id/import', protect, importStudent);

router.route('/:id')
  .get(protectAnyStaff, getStudentById)
  .put(protect, updateStudent)
  .delete(protect, deleteStudent);

module.exports = router;
