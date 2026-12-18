const supabase = require('../config/supabase');
const { getEquivalentClasses, parseStudentClass } = require('./classMapping');
const { getUnpaidStudentFines } = require('./studentFinesStore');
const { getCentralStudentById } = require('../services/centralStudentService');

/**
 * Calculates the fee for a student for a specific semester or quarter.
 * @param {string} studentId - The UUID of the student
 * @param {number} quarter - The quarter or semester number (1, 2, 3, or 4)
 * @param {boolean} isNewAdmission - Whether the student is a new admission this year
 * @param {boolean} isReadmission - Whether this is an annual session re-admission
 */
async function calculateStudentFee(studentId, quarter = 1, isNewAdmission = false, isReadmission = false) {
  try {
    // 1. Fetch centralized student details across Common, Academic, and Fee profiles
    const unifiedStudent = await getCentralStudentById(supabase, studentId);
    const student = unifiedStudent?.merged || null;

    if (!student) {
      throw new Error('Student not found');
    }

    // Fetch school separately since there may not be an explicit FK constraint
    let school = null;
    if (student.school_id) {
      const { data: schoolData } = await supabase
        .from('schools')
        .select('id, platform_fee, transaction_fee')
        .eq('id', student.school_id)
        .maybeSingle();
      school = schoolData;
    }

    const schoolId = school?.id || student.school_id || 'b0fbd2ff-17c1-4b04-8a0d-0167cce6020a';
    student.schools = school || { platform_fee: 0, transaction_fee: 0 };
    const parsedClass = parseStudentClass(student);
    let classLevel = parsedClass.classLevel;
    const bareGrade = classLevel.replace(/^(?:Class|Grade|Std|Standard)\s+/i, '').trim().toUpperCase();

    if (['11', '12', 'XI', 'XII'].includes(bareGrade) && student.stream) {
      const streamCapitalized = student.stream.charAt(0).toUpperCase() + student.stream.slice(1).toLowerCase();
      classLevel = `${bareGrade} - ${streamCapitalized}`;
    }

    // 2. Fetch fee structure for this class using equivalent classes
    const equivClasses = getEquivalentClasses(classLevel);
    const { data: feeStructures, error: feeStructError } = await supabase
      .from('fee_structures')
      .select('*')
      .eq('school_id', schoolId)
      .in('class_level', equivClasses);

    const feeStructure = feeStructures && feeStructures.length > 0 ? feeStructures[0] : null;
    const unpaidFines = await getUnpaidStudentFines(supabase, studentId, quarter);

    if (feeStructError || !feeStructure) {
      if (unpaidFines.length === 0) {
        // Return 0 if no fee structure or individual fine is defined
        return { total: 0, breakdown: {}, error: 'No fee structure defined for this class' };
      }
    }

    let total = 0;
    const breakdown = {};
    const semKey = String(quarter || 1);
    const semFees = feeStructure?.subject_fees?.semester_fees;
    const currentSem = (semFees && semFees[semKey]) ? semFees[semKey] : (semFees && semFees['1'] ? semFees['1'] : null);

    if (currentSem) {
      // 1. Base Tuition Fee
      const tuition = parseFloat(currentSem.tuition_fee ?? feeStructure.base_tuition_fee ?? 0);
      if (tuition > 0) {
        breakdown[`Tuition Fee (Semester ${quarter})`] = tuition;
        total += tuition;
      }

      // 2. Lab Fees
      const labFees = parseFloat(currentSem.lab_fees ?? 0);
      if (labFees > 0) {
        breakdown['Lab Fees'] = labFees;
        total += labFees;
      }

      // 3. Fines / Late Fees
      const fines = parseFloat(currentSem.fines ?? 0);
      if (fines > 0) {
        breakdown['Fines & Late Charges'] = fines;
        total += fines;
      }

      // 4. Library Fees
      const libraryFees = parseFloat(currentSem.library_fees ?? 0);
      if (libraryFees > 0) {
        breakdown['Library Fees'] = libraryFees;
        total += libraryFees;
      }

      // 5. Smart Board Fees
      const smartBoardFees = parseFloat(currentSem.smart_board_fees ?? 0);
      if (smartBoardFees > 0) {
        breakdown['Smart Board Fees'] = smartBoardFees;
        total += smartBoardFees;
      }

      // 6. ID Card Fees
      const idCardFees = parseFloat(currentSem.id_card_fees ?? 0);
      if (idCardFees > 0) {
        breakdown['ID Card Fee'] = idCardFees;
        total += idCardFees;
      }

      // 7. Photo Fees
      const photoFees = parseFloat(currentSem.photo_fees ?? 0);
      if (photoFees > 0) {
        breakdown['Photo Fee'] = photoFees;
        total += photoFees;
      }

      // 8. New Admission Fees
      const newAdm = parseFloat(currentSem.new_admission_fees ?? feeStructure.admission_fee ?? 0);
      if (isNewAdmission && newAdm > 0) {
        breakdown['New Admission Fee'] = newAdm;
        total += newAdm;
      }

      // 9. Re-Admission Fees
      const readmissionFee = parseFloat(currentSem.readmission_fees ?? 0);
      if ((isReadmission || student.readmission_deadline) && readmissionFee > 0 && student.admission_fee_paid === false) {
        breakdown['Re-Admission Fee'] = readmissionFee;
        total += readmissionFee;
      } else if (isReadmission && readmissionFee > 0) {
        breakdown['Re-Admission Fee'] = readmissionFee;
        total += readmissionFee;
      }

      // 10. Books Fees
      const booksFees = parseFloat(currentSem.books_fees ?? 0);
      if (booksFees > 0) {
        breakdown['Books & Syllabus Materials'] = booksFees;
        total += booksFees;
      }

      // 11. Other Fees
      const otherFees = parseFloat(currentSem.other_fees ?? 0);
      if (otherFees > 0) {
        const desc = currentSem.other_fees_description?.trim() || 'Other / Miscellaneous Fees';
        breakdown[desc] = otherFees;
        total += otherFees;
      }
    } else if (feeStructure) {
      // Legacy fallback
      const tuitionFee = parseFloat(feeStructure.base_tuition_fee || 0);
      if (tuitionFee > 0) {
        breakdown[`Tuition Fee (Quarter ${quarter})`] = tuitionFee;
        total += tuitionFee;
      }

      const classNum = parseInt(classLevel.replace(/[^0-9]/g, ''), 10) || 0;
      if (isNewAdmission && quarter === 1 && classNum < 10) {
        const admissionFee = parseFloat(feeStructure.admission_fee || 0);
        if (admissionFee > 0) {
          breakdown['New Admission Fee'] = admissionFee;
          total += admissionFee;
        }
      }
    }

    // Apply Dynamic Subject Fees
    const subjectFees = (feeStructure?.subject_fees && feeStructure.subject_fees.subjects) 
      ? feeStructure.subject_fees.subjects 
      : (feeStructure?.subject_fees || {});

    const mil = student.mil_subject ? student.mil_subject.toUpperCase() : null;
    const elective = student.elective_subject ? student.elective_subject.toUpperCase() : null;
    const selectedSubjects = Array.isArray(student.selected_subjects) 
      ? student.selected_subjects.map(s => s.toUpperCase()) 
      : [];

    Object.keys(subjectFees).forEach(subjectName => {
      // Ignore meta keys
      if (['semester_fees', 'fee_components', 'semesters_count', 'subjects'].includes(subjectName)) return;
      const upperSubject = subjectName.toUpperCase();
      const feeAmount = parseFloat(subjectFees[subjectName]) || 0;

      if (feeAmount > 0) {
        let applyFee = false;

        // Check if it matches MIL or Elective
        if (mil && upperSubject === mil) {
          applyFee = true;
        } else if (elective && upperSubject === elective) {
          applyFee = true;
        } 
        // Check if it matches any Selected Subjects (for Class 11/12)
        else if (selectedSubjects.some(s => upperSubject.includes(s) || s.includes(upperSubject))) {
          applyFee = true;
        }

        if (applyFee) {
          breakdown[`Subject Fee: ${subjectName}`] = feeAmount;
          total += feeAmount;
        }
      }
    });

    // Apply Individual Unpaid Student Fines (Late Fees / Disciplinary / Library)
    unpaidFines.forEach((fine, idx) => {
      const fineAmount = parseFloat(fine.amount || 0);
      if (fineAmount > 0) {
        const baseLabel = `${fine.category || 'Fine'}: ${fine.reason || 'Late Charge'}`;
        const key = breakdown[baseLabel] !== undefined ? `${baseLabel} (#${idx + 1})` : baseLabel;
        breakdown[key] = fineAmount;
        total += fineAmount;
      }
    });

    return { 
      total, 
      breakdown, 
      individualFines: unpaidFines,
      platformFeePct: student.schools.platform_fee || 0,
      transactionFeePct: student.schools.transaction_fee || 0
    };

  } catch (error) {
    console.error('Fee Calculation Error:', error);
    throw error;
  }
}

module.exports = { calculateStudentFee };
