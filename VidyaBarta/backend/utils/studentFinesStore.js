const FINE_CATEGORIES = [
  'Late Fee',
  'Library Fine',
  'Disciplinary Fine',
  'Lab / Property Damage',
  'Other',
];

const FINE_STATUSES = ['Unpaid', 'Paid', 'Waived'];

const INVOICE_TO_FINE_STATUS = {
  pending: 'Unpaid',
  overdue: 'Unpaid',
  paid: 'Paid',
  cancelled: 'Waived',
};

const FINE_TO_INVOICE_STATUS = {
  Unpaid: 'pending',
  Paid: 'paid',
  Waived: 'cancelled',
};

const isMissingTableError = (err) => Boolean(err && (err.code === '42P01' || err.code === 'PGRST205'));

const applySchoolScope = (query, schoolId, { allowNullSchool = false } = {}) => {
  if (!schoolId) return query;
  return allowNullSchool
    ? query.or(`school_id.eq.${schoolId},school_id.is.null`)
    : query.eq('school_id', schoolId);
};

const parseInvoiceFineDescription = (rawDescription) => {
  if (!rawDescription) return null;
  try {
    const parsed = JSON.parse(rawDescription);
    if (parsed && parsed.__kind === 'student_fine') {
      return parsed;
    }
  } catch {
    // ignore non-JSON descriptions belonging to regular invoices
  }
  return null;
};

const normalizeInvoiceAsFine = (row) => {
  const meta = parseInvoiceFineDescription(row.description);
  if (!meta) return null;
  return {
    id: row.id,
    school_id: row.school_id,
    student_id: row.student_id,
    students: row.students || null,
    category: meta.category || 'Late Fee',
    reason: meta.reason || 'Late Fee / Fine',
    amount: Number(row.amount || 0),
    due_date: row.due_date || null,
    quarter: meta.quarter ? Number(meta.quarter) : null,
    status: INVOICE_TO_FINE_STATUS[row.status] || 'Unpaid',
    admin_remarks: meta.admin_remarks || '',
    created_by: meta.created_by || '',
    paid_at: meta.paid_at || null,
    waived_at: meta.waived_at || null,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
};

const summarizeFines = (fines) => {
  return fines.reduce(
    (acc, fine) => {
      const amt = Number(fine.amount || 0);
      acc.totalCount += 1;
      if (fine.status === 'Unpaid') {
        acc.unpaidCount += 1;
        acc.unpaidTotal += amt;
      } else if (fine.status === 'Paid') {
        acc.paidCount += 1;
        acc.collectedTotal += amt;
      } else if (fine.status === 'Waived') {
        acc.waivedCount += 1;
        acc.waivedTotal += amt;
      }
      return acc;
    },
    {
      totalCount: 0,
      unpaidCount: 0,
      unpaidTotal: 0,
      paidCount: 0,
      collectedTotal: 0,
      waivedCount: 0,
      waivedTotal: 0,
    }
  );
};

async function listSchoolFines(supabase, schoolId, filters = {}) {
  const { status, studentId } = filters;

  let query = supabase
    .from('student_fines')
    .select('*, students(id, student_name, admission_id, grade, section, contact_number)')
    .order('created_at', { ascending: false });

  query = applySchoolScope(query, schoolId, { allowNullSchool: true });

  const { data, error } = await query;
  let rows = null;

  if (!error) {
    rows = (data || []).map((f) => ({
      ...f,
      amount: Number(f.amount || 0),
      quarter: f.quarter ? Number(f.quarter) : null,
    }));
  } else if (isMissingTableError(error)) {
    let invQuery = supabase
      .from('invoices')
      .select('*, students(id, student_name, admission_id, grade, section, contact_number)')
      .order('created_at', { ascending: false });

    invQuery = applySchoolScope(invQuery, schoolId, { allowNullSchool: true });
    const { data: invRows, error: invErr } = await invQuery;
    if (invErr) throw invErr;

    rows = (invRows || []).map(normalizeInvoiceAsFine).filter(Boolean);
  } else {
    throw error;
  }

  if (studentId) {
    rows = rows.filter((f) => String(f.student_id) === String(studentId));
  }

  const summary = summarizeFines(rows);

  const filteredFines = status && status !== 'all'
    ? rows.filter((f) => String(f.status).toLowerCase() === String(status).toLowerCase())
    : rows;

  return { fines: filteredFines, summary };
}

async function getUnpaidStudentFines(supabase, studentId, quarter) {
  if (!studentId) return [];
  const quarterNum = quarter ? Number(quarter) : null;

  try {
    const { data, error } = await supabase
      .from('student_fines')
      .select('*')
      .eq('student_id', studentId)
      .eq('status', 'Unpaid');

    let fines = [];
    if (!error) {
      fines = data || [];
    } else if (isMissingTableError(error)) {
      const { data: invRows, error: invErr } = await supabase
        .from('invoices')
        .select('*')
        .eq('student_id', studentId)
        .in('status', ['pending', 'overdue']);

      if (invErr) return [];
      fines = (invRows || []).map(normalizeInvoiceAsFine).filter(Boolean);
    } else {
      return [];
    }

    return fines.filter((f) => {
      const fineQuarter = f.quarter ? Number(f.quarter) : null;
      return fineQuarter === null || quarterNum === null || fineQuarter === quarterNum;
    });
  } catch {
    return [];
  }
}

async function createStudentFines(supabase, {
  schoolId,
  studentIds,
  category,
  reason,
  amount,
  dueDate,
  quarter,
  createdBy,
}) {
  const cleanCategory = FINE_CATEGORIES.includes(category) ? category : 'Late Fee';
  const cleanReason = String(reason || '').trim();
  const numericAmount = Number(amount);
  const parsedQuarter = quarter === '' || quarter === null || quarter === undefined ? null : parseInt(quarter, 10);

  if (!cleanReason) {
    const err = new Error('Fine reason is required');
    err.status = 400;
    throw err;
  }

  if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
    const err = new Error('Amount must be a positive number');
    err.status = 400;
    throw err;
  }

  if (parsedQuarter !== null && ![1, 2, 3, 4].includes(parsedQuarter)) {
    const err = new Error('Quarter must be 1, 2, 3, or 4');
    err.status = 400;
    throw err;
  }

  const uniqueStudentIds = Array.from(new Set((studentIds || []).filter(Boolean)));
  if (uniqueStudentIds.length === 0) {
    const err = new Error('At least one target student is required');
    err.status = 400;
    throw err;
  }

  const records = uniqueStudentIds.map((sid) => ({
    school_id: schoolId || null,
    student_id: sid,
    category: cleanCategory,
    reason: cleanReason,
    amount: numericAmount,
    due_date: dueDate || new Date().toISOString().split('T')[0],
    quarter: parsedQuarter,
    status: 'Unpaid',
    created_by: createdBy || '',
  }));

  const { data, error } = await supabase.from('student_fines').insert(records).select();
  if (!error) {
    return data || records;
  }

  if (isMissingTableError(error)) {
    const today = new Date().toISOString().split('T')[0];
    const invoiceRows = uniqueStudentIds.map((sid) => ({
      school_id: schoolId || null,
      student_id: sid,
      amount: numericAmount,
      due_date: dueDate || today,
      status: 'pending',
      description: JSON.stringify({
        __kind: 'student_fine',
        category: cleanCategory,
        reason: cleanReason,
        quarter: parsedQuarter,
        admin_remarks: '',
        created_by: createdBy || '',
      }),
    }));

    const { data: invData, error: invErr } = await supabase.from('invoices').insert(invoiceRows).select();
    if (invErr) throw invErr;
    return (invData || []).map(normalizeInvoiceAsFine).filter(Boolean);
  }

  throw error;
}

async function updateStudentFineStatus(supabase, { schoolId, id, status, adminRemarks }) {
  if (!FINE_STATUSES.includes(status)) {
    const err = new Error('Invalid status. Allowed: Unpaid, Paid, Waived');
    err.status = 400;
    throw err;
  }

  const nowIso = new Date().toISOString();
  const patch = {
    status,
    updated_at: nowIso,
    paid_at: status === 'Paid' ? nowIso : null,
    waived_at: status === 'Waived' ? nowIso : null,
  };
  if (adminRemarks !== undefined) {
    patch.admin_remarks = String(adminRemarks).trim();
  }

  let fetchQuery = supabase.from('student_fines').select('*').eq('id', id);
  fetchQuery = applySchoolScope(fetchQuery, schoolId, { allowNullSchool: true });
  const { data: existing, error: fetchErr } = await fetchQuery.maybeSingle();

  if (!fetchErr) {
    if (!existing) {
      const err = new Error('Fine record not found');
      err.status = 404;
      throw err;
    }

    const { data: updated, error: updateErr } = await supabase
      .from('student_fines')
      .update(patch)
      .eq('id', id)
      .select('*, students(id, student_name, admission_id, grade, section, contact_number)')
      .single();

    if (updateErr) throw updateErr;
    return updated;
  }

  if (isMissingTableError(fetchErr)) {
    let invFetch = supabase.from('invoices').select('*').eq('id', id);
    invFetch = applySchoolScope(invFetch, schoolId, { allowNullSchool: true });
    const { data: invRow, error: invFetchErr } = await invFetch.maybeSingle();
    if (invFetchErr) throw invFetchErr;

    const existingMeta = invRow ? parseInvoiceFineDescription(invRow.description) : null;
    if (!invRow || !existingMeta) {
      const err = new Error('Fine record not found');
      err.status = 404;
      throw err;
    }

    const nextMeta = {
      ...existingMeta,
      admin_remarks: adminRemarks !== undefined ? String(adminRemarks).trim() : existingMeta.admin_remarks || '',
      paid_at: patch.paid_at,
      waived_at: patch.waived_at,
    };

    const { data: updatedInv, error: invUpdateErr } = await supabase
      .from('invoices')
      .update({
        status: FINE_TO_INVOICE_STATUS[status],
        description: JSON.stringify(nextMeta),
        updated_at: nowIso,
      })
      .eq('id', id)
      .select('*, students(id, student_name, admission_id, grade, section, contact_number)')
      .single();

    if (invUpdateErr) throw invUpdateErr;
    return normalizeInvoiceAsFine(updatedInv);
  }

  throw fetchErr;
}

async function deleteStudentFine(supabase, { schoolId, id }) {
  let fetchQuery = supabase.from('student_fines').select('id').eq('id', id);
  fetchQuery = applySchoolScope(fetchQuery, schoolId, { allowNullSchool: true });
  const { data: existing, error: fetchErr } = await fetchQuery.maybeSingle();

  if (!fetchErr) {
    if (!existing) {
      const err = new Error('Fine record not found');
      err.status = 404;
      throw err;
    }
    const { error: delErr } = await supabase.from('student_fines').delete().eq('id', id);
    if (delErr) throw delErr;
    return true;
  }

  if (isMissingTableError(fetchErr)) {
    let invFetch = supabase.from('invoices').select('id, description').eq('id', id);
    invFetch = applySchoolScope(invFetch, schoolId, { allowNullSchool: true });
    const { data: invRow, error: invFetchErr } = await invFetch.maybeSingle();
    if (invFetchErr) throw invFetchErr;

    if (!invRow || !parseInvoiceFineDescription(invRow.description)) {
      const err = new Error('Fine record not found');
      err.status = 404;
      throw err;
    }
    const { error: delErr } = await supabase.from('invoices').delete().eq('id', id);
    if (delErr) throw delErr;
    return true;
  }

  throw fetchErr;
}

module.exports = {
  FINE_CATEGORIES,
  FINE_STATUSES,
  listSchoolFines,
  getUnpaidStudentFines,
  createStudentFines,
  updateStudentFineStatus,
  deleteStudentFine,
};
