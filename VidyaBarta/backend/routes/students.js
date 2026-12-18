const express = require('express');
const router = express.Router();
const {
  getStudents,
  getStudentStats,
  getStudentById,
  getUnifiedStudentProfile,
  createStudent,
  updateStudent,
  updateStudentAcademicRecord,
  updateStudentFeeProfile,
  deleteStudent,
  exportStudents,
  updateStudentStatus,
  globalSearchStudents,
  importStudent,
  issueReadmission
} = require('../controllers/studentController');
const { protect, protectAnyStaff } = require('../middleware/auth');

router.route('/')
  .get(protectAnyStaff, getStudents)
  .post(protect, createStudent);

router.get('/export', protect, exportStudents);
router.get('/stats', protectAnyStaff, getStudentStats);

router.post('/readmission-campaign', protect, issueReadmission);

router.get('/global-search', protect, globalSearchStudents);
router.get('/:id/unified', protectAnyStaff, getUnifiedStudentProfile);
router.put('/:id/status', protect, updateStudentStatus);
router.put('/:id/academic', protect, updateStudentAcademicRecord);
router.put('/:id/fees-profile', protect, updateStudentFeeProfile);
router.post('/:id/import', protect, importStudent);

router.route('/:id')
  .get(protectAnyStaff, getStudentById)
  .put(protect, updateStudent)
  .delete(protect, deleteStudent);

module.exports = router;
