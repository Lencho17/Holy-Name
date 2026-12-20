import React, { useEffect, useState } from 'react';
import axios from 'axios';
import toast from 'react-hot-toast';
import {
  FaBook,
  FaCheckCircle,
  FaExchangeAlt,
  FaPlus,
  FaSearch,
  FaSpinner,
  FaTrash,
  FaUndo,
} from 'react-icons/fa';

const LibraryManager = ({ apiUrl, token }) => {
  const [subTab, setSubTab] = useState('issues');
  const [books, setBooks] = useState([]);
  const [issues, setIssues] = useState([]);
  const [students, setStudents] = useState([]);
  const [loading, setLoading] = useState(true);

  const [bookSearch, setBookSearch] = useState('');
  const [bookForm, setBookForm] = useState({
    title: '',
    author: '',
    isbn: '',
    category: 'General',
    shelf_location: '',
    total_copies: 1,
    daily_fine_rate: 5,
  });

  const [issueForm, setIssueForm] = useState({
    book_id: '',
    student_id: '',
    due_date: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    remarks: '',
  });
  const [studentQuery, setStudentQuery] = useState('');
  const [saving, setSaving] = useState(false);

  const headers = { Authorization: `Bearer ${token}` };

  const loadAll = async () => {
    try {
      setLoading(true);
      const [booksRes, issuesRes] = await Promise.all([
        axios.get(`${apiUrl}/library/books`, { headers }),
        axios.get(`${apiUrl}/library/issues`, { headers }),
      ]);
      setBooks(Array.isArray(booksRes.data) ? booksRes.data : []);
      setIssues(Array.isArray(issuesRes.data) ? issuesRes.data : []);
    } catch {
      toast.error('Failed to load library data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const searchStudents = async () => {
    if (!studentQuery.trim()) return;
    try {
      const res = await axios.get(`${apiUrl}/students`, {
        params: { search: studentQuery.trim(), limit: 20 },
        headers,
      });
      const rows = res.data?.data || res.data || [];
      setStudents(rows);
      if (rows.length > 0 && !issueForm.student_id) {
        setIssueForm((prev) => ({ ...prev, student_id: rows[0].id }));
      }
    } catch {
      toast.error('Student search failed');
    }
  };

  const handleAddBook = async (e) => {
    e.preventDefault();
    try {
      setSaving(true);
      await axios.post(`${apiUrl}/library/books`, bookForm, { headers });
      toast.success('Book added to catalog');
      setBookForm({
        title: '',
        author: '',
        isbn: '',
        category: 'General',
        shelf_location: '',
        total_copies: 1,
        daily_fine_rate: 5,
      });
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to add book');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteBook = async (id) => {
    if (!window.confirm('Remove this book from catalog?')) return;
    try {
      await axios.delete(`${apiUrl}/library/books/${id}`, { headers });
      toast.success('Book deleted');
      loadAll();
    } catch {
      toast.error('Failed to delete book');
    }
  };

  const handleIssueBook = async (e) => {
    e.preventDefault();
    if (!issueForm.book_id || !issueForm.student_id) {
      toast.error('Select both book and student');
      return;
    }
    try {
      setSaving(true);
      await axios.post(`${apiUrl}/library/issue`, issueForm, { headers });
      toast.success('Book issued to student');
      setIssueForm((prev) => ({ ...prev, book_id: '', remarks: '' }));
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to issue book');
    } finally {
      setSaving(false);
    }
  };

  const handleReturnBook = async (issue, waiveFine = false) => {
    try {
      const res = await axios.post(
        `${apiUrl}/library/issues/${issue.id}/return`,
        { waive_fine: waiveFine },
        { headers }
      );
      toast.success(res.data?.message || 'Book returned');
      loadAll();
    } catch (err) {
      toast.error(err.response?.data?.message || 'Failed to process return');
    }
  };

  const filteredBooks = books.filter((b) => {
    if (!bookSearch.trim()) return true;
    const q = bookSearch.toLowerCase();
    return (
      String(b.title || '').toLowerCase().includes(q) ||
      String(b.author || '').toLowerCase().includes(q) ||
      String(b.isbn || '').toLowerCase().includes(q)
    );
  });

  const activeIssuesCount = issues.filter((i) => i.status === 'Issued').length;
  const overdueIssuesCount = issues.filter((i) => i.status === 'Issued' && i.overdueDays > 0).length;

  return (
    <div className="space-y-6">
      <div className="bg-white p-5 sm:p-6 rounded-2xl shadow-xs border border-slate-200/80">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-5 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
              <FaBook className="text-lg" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-bold text-slate-900 mb-0">Library Management &amp; Auto-Fines</h2>
              <p className="text-xs text-slate-500 mt-0.5 mb-0">
                Catalog inventory, book circulation, and overdue fine posting directly to student fee ledgers
              </p>
            </div>
          </div>

          <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200 gap-1 self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setSubTab('issues')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                subTab === 'issues' ? 'bg-slate-900 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Issue &amp; Return ({activeIssuesCount} Active)
            </button>
            <button
              type="button"
              onClick={() => setSubTab('catalog')}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                subTab === 'catalog' ? 'bg-indigo-600 text-white shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Book Catalog ({books.length})
            </button>
          </div>
        </div>

        {/* Summary KPI Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-xs text-slate-500">Catalog Titles</div>
            <div className="text-lg font-bold text-slate-900">{books.length}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-indigo-50 border border-indigo-200">
            <div className="text-xs text-indigo-700">Available Copies</div>
            <div className="text-lg font-bold text-indigo-900">
              {books.reduce((s, b) => s + Number(b.available_copies || 0), 0)}
            </div>
          </div>
          <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
            <div className="text-xs text-amber-700">Issued Out</div>
            <div className="text-lg font-bold text-amber-900">{activeIssuesCount}</div>
          </div>
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200">
            <div className="text-xs text-rose-700">Overdue Books</div>
            <div className="text-lg font-bold text-rose-900">{overdueIssuesCount}</div>
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-slate-500">
            <FaSpinner className="animate-spin inline mr-2 text-indigo-600" /> Loading library records...
          </div>
        ) : subTab === 'issues' ? (
          <div className="space-y-6">
            {/* Issue Book Form */}
            <form onSubmit={handleIssueBook} className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
              <h3 className="text-sm font-bold text-slate-900 mb-0 flex items-center gap-2">
                <FaExchangeAlt className="text-indigo-600" /> Issue Book to Student
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">1. Find Student</label>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={studentQuery}
                      onChange={(e) => setStudentQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          searchStudents();
                        }
                      }}
                      placeholder="Name or Admission ID..."
                      className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
                    />
                    <button
                      type="button"
                      onClick={searchStudents}
                      className="px-3 py-2 bg-slate-800 text-white rounded-lg text-xs cursor-pointer"
                    >
                      <FaSearch />
                    </button>
                  </div>
                  {students.length > 0 && (
                    <select
                      value={issueForm.student_id}
                      onChange={(e) => setIssueForm({ ...issueForm, student_id: e.target.value })}
                      className="w-full mt-2 border border-slate-200 rounded-lg px-2.5 py-2 text-xs bg-white font-semibold"
                    >
                      {students.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.student_name} ({s.admission_id} • {s.grade})
                        </option>
                      ))}
                    </select>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">2. Select Available Book</label>
                  <select
                    required
                    value={issueForm.book_id}
                    onChange={(e) => setIssueForm({ ...issueForm, book_id: e.target.value })}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white font-semibold"
                  >
                    <option value="">-- Choose book --</option>
                    {books
                      .filter((b) => Number(b.available_copies || 0) > 0)
                      .map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.title} ({b.available_copies} avail • ₹{b.daily_fine_rate}/day late)
                        </option>
                      ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">3. Return Due Date</label>
                  <input
                    required
                    type="date"
                    value={issueForm.due_date}
                    onChange={(e) => setIssueForm({ ...issueForm, due_date: e.target.value })}
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {saving ? <FaSpinner className="animate-spin" /> : <FaPlus />} Issue Book
                </button>
              </div>
            </form>

            {/* Circulation Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider">
                    <th className="p-3">Student</th>
                    <th className="p-3">Book</th>
                    <th className="p-3">Issued / Due</th>
                    <th className="p-3">Status / Overdue</th>
                    <th className="p-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {issues.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="p-8 text-center text-slate-400">
                        No library books issued yet.
                      </td>
                    </tr>
                  ) : (
                    issues.map((item) => (
                      <tr key={item.id} className="hover:bg-slate-50/70">
                        <td className="p-3">
                          <div className="font-bold text-slate-900">{item.students?.student_name || 'Student'}</div>
                          <div className="text-slate-500">
                            {item.students?.admission_id || '—'} • Class {item.students?.grade || '—'}
                          </div>
                        </td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-800">{item.book?.title || 'Book'}</div>
                          <div className="text-slate-500">{item.book?.author || item.book?.isbn || '—'}</div>
                        </td>
                        <td className="p-3 whitespace-nowrap text-slate-600">
                          <div>Out: {item.issue_date}</div>
                          <div className="font-semibold">Due: {item.due_date}</div>
                        </td>
                        <td className="p-3">
                          {item.status === 'Returned' ? (
                            <div>
                              <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700 font-semibold">
                                Returned ({item.returned_date})
                              </span>
                              {Number(item.fine_amount || 0) > 0 && (
                                <div className="text-amber-700 font-semibold mt-1">
                                  Fine posted: ₹{item.fine_amount}
                                </div>
                              )}
                            </div>
                          ) : item.overdueDays > 0 ? (
                            <div>
                              <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-semibold">
                                Overdue {item.overdueDays}d (₹{item.accruedFine})
                              </span>
                            </div>
                          ) : (
                            <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-semibold">
                              On Time
                            </span>
                          )}
                        </td>
                        <td className="p-3 text-right whitespace-nowrap">
                          {item.status === 'Issued' && (
                            <div className="flex justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleReturnBook(item, false)}
                                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-semibold cursor-pointer inline-flex items-center gap-1"
                              >
                                <FaCheckCircle />
                                {item.overdueDays > 0 ? `Return & Fine ₹${item.accruedFine}` : 'Return Book'}
                              </button>
                              {item.overdueDays > 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleReturnBook(item, true)}
                                  className="px-2.5 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg font-semibold cursor-pointer inline-flex items-center gap-1"
                                  title="Return book and waive overdue fine"
                                >
                                  <FaUndo /> Waive
                                </button>
                              )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Add Book Form */}
            <form onSubmit={handleAddBook} className="p-4 sm:p-5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
              <h3 className="text-sm font-bold text-slate-900 mb-0">Add Book to School Catalog</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <input
                  required
                  type="text"
                  value={bookForm.title}
                  onChange={(e) => setBookForm({ ...bookForm, title: e.target.value })}
                  placeholder="Book Title *"
                  className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
                />
                <input
                  type="text"
                  value={bookForm.author}
                  onChange={(e) => setBookForm({ ...bookForm, author: e.target.value })}
                  placeholder="Author Name"
                  className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
                />
                <input
                  type="text"
                  value={bookForm.isbn}
                  onChange={(e) => setBookForm({ ...bookForm, isbn: e.target.value })}
                  placeholder="ISBN / Accession Code"
                  className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
                />
                <input
                  type="text"
                  value={bookForm.category}
                  onChange={(e) => setBookForm({ ...bookForm, category: e.target.value })}
                  placeholder="Category (e.g. Science, Fiction)"
                  className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
                />
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="number"
                    min="1"
                    value={bookForm.total_copies}
                    onChange={(e) => setBookForm({ ...bookForm, total_copies: e.target.value })}
                    placeholder="Copies"
                    title="Total copies"
                    className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.5"
                    value={bookForm.daily_fine_rate}
                    onChange={(e) => setBookForm({ ...bookForm, daily_fine_rate: e.target.value })}
                    placeholder="Fine/day ₹"
                    title="Overdue daily fine in ₹"
                    className="border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
                  />
                </div>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={bookForm.shelf_location}
                    onChange={(e) => setBookForm({ ...bookForm, shelf_location: e.target.value })}
                    placeholder="Shelf (e.g. A-12)"
                    className="w-full border border-slate-200 rounded-lg px-3 py-2 text-xs bg-white"
                  />
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    Add Book
                  </button>
                </div>
              </div>
            </form>

            {/* Book Search & Table */}
            <div className="flex justify-between items-center gap-3">
              <div className="relative w-full sm:w-72">
                <FaSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs" />
                <input
                  type="text"
                  value={bookSearch}
                  onChange={(e) => setBookSearch(e.target.value)}
                  placeholder="Filter by title, author, ISBN..."
                  className="w-full pl-8 pr-3 py-2 border border-slate-200 rounded-lg text-xs"
                />
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 font-semibold uppercase tracking-wider">
                    <th className="p-3">Title &amp; Author</th>
                    <th className="p-3">ISBN / Shelf</th>
                    <th className="p-3">Stock</th>
                    <th className="p-3">Late Fine/Day</th>
                    <th className="p-3 text-right">Delete</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredBooks.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="p-3">
                        <div className="font-bold text-slate-900">{b.title}</div>
                        <div className="text-slate-500">{b.author || 'Unknown Author'} • {b.category || 'General'}</div>
                      </td>
                      <td className="p-3 text-slate-600">
                        <div>{b.isbn || '—'}</div>
                        <div className="text-slate-400">Shelf: {b.shelf_location || '—'}</div>
                      </td>
                      <td className="p-3 font-semibold text-slate-800">
                        {b.available_copies} / {b.total_copies} available
                      </td>
                      <td className="p-3 font-semibold text-amber-700">₹{b.daily_fine_rate}/day</td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteBook(b.id)}
                          className="p-1.5 text-red-600 hover:bg-red-50 rounded-lg cursor-pointer"
                        >
                          <FaTrash />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

export default LibraryManager;
