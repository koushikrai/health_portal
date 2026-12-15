import React, { useState, useEffect, useRef } from 'react';
import * as XLSX from 'xlsx';
import { api } from '../../api/client';
import { SearchableSelect } from '../common/SearchableSelect';

export interface EmployeeMasterRecord {
  id: string;
  employeeNo: string;
  name: string;
  iqamaId?: string | null;
  department?: string | null;
  division?: string | null;
  position?: string | null;
  jobDesc?: string | null;
  employeeGroup?: string | null;
  nationality?: string | null;
  gender?: string | null;
  costCenter?: string | null;
  costCenterDesc?: string | null;
  status: string;
  _count?: {
    requests: number;
    reports: number;
  };
}

interface AdminEmployeeMasterPanelProps {
  standalone?: boolean;
}

const EMPTY_FORM = {
  employeeNo: '',
  name: '',
  iqamaId: '',
  department: '',
  division: '',
  position: '',
  employeeGroup: 'Expat',
  nationality: '',
  gender: 'MALE',
  costCenter: '',
  status: 'Active'
};

export const AdminEmployeeMasterPanel: React.FC<AdminEmployeeMasterPanelProps> = ({ standalone = false }) => {
  const [employees, setEmployees] = useState<EmployeeMasterRecord[]>([]);
  const [total, setTotal] = useState<number>(0);
  const [departments, setDepartments] = useState<string[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string>('');
  const [success, setSuccess] = useState<string>('');

  // Search, filters & server-side pagination (50 per page)
  const PAGE_SIZE = 50;
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [departmentFilter, setDepartmentFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState('ALL');
  const [page, setPage] = useState<number>(1);

  // Single Employee Add/Edit Modal
  const [showFormModal, setShowFormModal] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<EmployeeMasterRecord | null>(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [savingForm, setSavingForm] = useState(false);

  // Compact Searchable Department Dropdowns (Toolbar + Modal)
  const [filterDeptOpen, setFilterDeptOpen] = useState(false);
  const [filterDeptQuery, setFilterDeptQuery] = useState('');
  const filterDeptRef = useRef<HTMLDivElement | null>(null);

  const [modalDeptOpen, setModalDeptOpen] = useState(false);
  const [modalDeptQuery, setModalDeptQuery] = useState('');
  const modalDeptRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const handleClickOutside = (ev: MouseEvent) => {
      if (filterDeptRef.current && !filterDeptRef.current.contains(ev.target as Node)) {
        setFilterDeptOpen(false);
      }
      if (modalDeptRef.current && !modalDeptRef.current.contains(ev.target as Node)) {
        setModalDeptOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredToolbarDepts = departments.filter(d =>
    d.toLowerCase().includes(filterDeptQuery.trim().toLowerCase())
  );
  const filteredModalDepts = departments.filter(d =>
    d.toLowerCase().includes(modalDeptQuery.trim().toLowerCase())
  );

  // Bulk Excel/CSV Modal
  const [showBulkModal, setShowBulkModal] = useState(false);
  const [bulkRows, setBulkRows] = useState<any[]>([]);
  const [bulkFileName, setBulkFileName] = useState('');
  const [bulkError, setBulkError] = useState('');
  const [importingBulk, setImportingBulk] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Admin Update / Reset Password Modal (Existing Portal User OR Create Portal Login for Employee)
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [portalUsers, setPortalUsers] = useState<any[]>([]);
  const [pwdMode, setPwdMode] = useState<'existing' | 'create'>('existing');
  const [pwdTargetEmployee, setPwdTargetEmployee] = useState<EmployeeMasterRecord | null>(null);
  const [selectedPortalUserId, setSelectedPortalUserId] = useState('');
  const [newUserRole, setNewUserRole] = useState<'HR' | 'REQUESTER' | 'CENTRAL' | 'CLINIC' | 'FINANCE' | 'ADMIN'>('HR');
  const [newUserUsername, setNewUserUsername] = useState('');
  const [pwdValue, setPwdValue] = useState('');
  const [pwdConfirm, setPwdConfirm] = useState('');
  const [showPwdText, setShowPwdText] = useState(false);
  const [pwdError, setPwdError] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);

  const openPasswordModal = async (emp?: EmployeeMasterRecord) => {
    setPwdError('');
    setPwdValue('');
    setPwdConfirm('');
    setShowPwdText(false);
    setPwdTargetEmployee(emp || null);
    setShowPasswordModal(true);

    try {
      const res = await api.admin.getUsers();
      const list = res.data?.users || [];
      setPortalUsers(list);

      if (emp) {
        const matched = list.find(
          (u: any) =>
            u.username?.toLowerCase() === emp.employeeNo.toLowerCase() ||
            u.name?.toLowerCase() === emp.name.toLowerCase()
        );
        if (matched) {
          setPwdMode('existing');
          setSelectedPortalUserId(matched.id);
        } else {
          setPwdMode('create');
          const slug = emp.name.toLowerCase().trim().replace(/[^a-z0-9]+/g, '.').replace(/^\.|\.$/g, '') || emp.employeeNo;
          setNewUserUsername(`${slug}@expertise.com.sa`);
          setNewUserRole('HR');
          setSelectedPortalUserId(list[0]?.id || '');
        }
      } else {
        setPwdMode('existing');
        setSelectedPortalUserId(list[0]?.id || '');
      }
    } catch (e: any) {
      setPwdError(e.response?.data?.error || 'Failed to load portal user accounts.');
    }
  };

  const handleSaveAdminPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdError('');

    if (pwdValue.length < 8) {
      setPwdError('Password must be at least 8 characters long.');
      return;
    }
    if (pwdValue !== pwdConfirm) {
      setPwdError('New password and confirmation do not match.');
      return;
    }

    setSavingPwd(true);
    try {
      if (pwdMode === 'existing') {
        if (!selectedPortalUserId) {
          setPwdError('Please select a portal user account.');
          setSavingPwd(false);
          return;
        }
        const res = await api.admin.resetUserPassword(selectedPortalUserId, pwdValue);
        flashSuccess(res.data?.message || 'User password updated successfully.');
      } else {
        if (!newUserUsername.trim()) {
          setPwdError('Username is required to create a portal login.');
          setSavingPwd(false);
          return;
        }
        const res = await api.admin.createUser({
          username: newUserUsername.trim(),
          name: pwdTargetEmployee?.name || newUserUsername.trim(),
          role: newUserRole,
          password: pwdValue,
          isActive: true
        });
        flashSuccess(
          res.data?.message ||
            `Portal login created for ${pwdTargetEmployee?.name || newUserUsername.trim()} (${newUserUsername.trim()}).`
        );
      }
      setShowPasswordModal(false);
    } catch (e: any) {
      setPwdError(e.response?.data?.error || 'Failed to update password.');
    } finally {
      setSavingPwd(false);
    }
  };

  const loadEmployees = async (targetPage = page) => {
    setLoading(true);
    setError('');
    try {
      const offset = (targetPage - 1) * PAGE_SIZE;
      const res = await api.admin.getEmployees({
        q: debouncedSearch,
        department: departmentFilter,
        status: statusFilter,
        limit: PAGE_SIZE,
        offset
      });
      setEmployees(res.data?.employees || []);
      setTotal(res.data?.total ?? 0);
      if (Array.isArray(res.data?.departments)) {
        setDepartments(res.data.departments);
      }
    } catch (e: any) {
      setError(e.response?.data?.error || 'Failed to load employee master list.');
    } finally {
      setLoading(false);
    }
  };

  // Debounce database search input and reset to page 1
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(timer);
  }, [search]);

  // Fetch current page directly from database whenever search, filters, or page changes
  useEffect(() => {
    loadEmployees(page);
  }, [debouncedSearch, departmentFilter, statusFilter, page]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startRow = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endRow = Math.min(page * PAGE_SIZE, total);

  const flashSuccess = (msg: string) => {
    setSuccess(msg);
    setTimeout(() => setSuccess(''), 6000);
  };

  const openAddModal = () => {
    setEditingEmployee(null);
    setForm(EMPTY_FORM);
    setFormError('');
    setModalDeptOpen(false);
    setModalDeptQuery('');
    setShowFormModal(true);
  };

  const openEditModal = (emp: EmployeeMasterRecord) => {
    setEditingEmployee(emp);
    setForm({
      employeeNo: emp.employeeNo || '',
      name: emp.name || '',
      iqamaId: emp.iqamaId || '',
      department: emp.department || '',
      division: emp.division || '',
      position: emp.position || '',
      employeeGroup: emp.employeeGroup || 'Expat',
      nationality: emp.nationality || '',
      gender: emp.gender || 'MALE',
      costCenter: emp.costCenter || '',
      status: emp.status || 'Active'
    });
    setFormError('');
    setModalDeptOpen(false);
    setModalDeptQuery('');
    setShowFormModal(true);
  };

  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.employeeNo.trim()) {
      setFormError('SAP ID is required.');
      return;
    }
    if (!form.name.trim()) {
      setFormError('Employee full name is required.');
      return;
    }
    if (!form.department.trim()) {
      setFormError('Department is required for automatic department mapping.');
      return;
    }

    setSavingForm(true);
    setFormError('');
    try {
      if (editingEmployee) {
        const res = await api.admin.updateEmployee(editingEmployee.id, form);
        flashSuccess(res.data?.message || 'Employee updated successfully.');
      } else {
        const res = await api.admin.createEmployee(form);
        flashSuccess(res.data?.message || 'Employee added to database.');
      }
      setShowFormModal(false);
      await loadEmployees();
    } catch (e: any) {
      setFormError(e.response?.data?.error || 'Failed to save employee.');
    } finally {
      setSavingForm(false);
    }
  };

  const handleDeleteEmployee = async (emp: EmployeeMasterRecord) => {
    const hasHistory = (emp._count?.requests || 0) + (emp._count?.reports || 0) > 0;
    const promptMsg = hasHistory
      ? `${emp.name} (${emp.employeeNo}) has linked medical requests/reports. Mark this employee as Inactive?`
      : `Permanently delete employee ${emp.name} (${emp.employeeNo}) from the database?`;

    if (!window.confirm(promptMsg)) return;

    setError('');
    try {
      const res = await api.admin.deleteEmployee(emp.id);
      flashSuccess(res.data?.message || 'Employee updated.');
      await loadEmployees();
    } catch (e: any) {
      setError(e.response?.data?.error || 'Failed to remove employee.');
    }
  };

  // Download sample Excel template
  const handleDownloadTemplate = () => {
    const sampleData = [
      {
        'SAP ID': '11099001',
        'Employee Name': 'Ahmed Al-Qahtani',
        'Iqama ID': '2499123456',
        Department: 'Project Service',
        Division: 'Industrial Services',
        Position: 'Safety Supervisor',
        Nationality: 'SAUDI ARABIAN',
        Gender: 'MALE',
        'Employee Group': 'Saudi National',
        'Cost Center': '1000203040',
        Status: 'Active'
      },
      {
        'SAP ID': '11099002',
        'Employee Name': 'Rajesh Kumar',
        'Iqama ID': '2488654321',
        Department: 'Mechanical',
        Division: 'Operations',
        Position: 'Mechanical Technician',
        Nationality: 'INDIAN',
        Gender: 'MALE',
        'Employee Group': 'Expat',
        'Cost Center': '1000203055',
        Status: 'Active'
      }
    ];
    const ws = XLSX.utils.json_to_sheet(sampleData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Employees');
    XLSX.writeFile(wb, 'employee_master_template.xlsx');
  };

  // Export current filtered employee table to Excel
  const handleExportExcel = () => {
    const rows = employees.map(e => ({
      'SAP ID': e.employeeNo,
      'Employee Name': e.name,
      'Iqama ID': e.iqamaId || '',
      Department: e.department || '',
      Division: e.division || '',
      Position: e.position || '',
      Nationality: e.nationality || '',
      Gender: e.gender || '',
      'Employee Group': e.employeeGroup || '',
      'Cost Center': e.costCenter || '',
      Status: e.status
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Employee Master');
    XLSX.writeFile(wb, `employee_master_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  // Parse uploaded Excel/CSV file
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBulkError('');
    setBulkFileName(file.name);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = evt.target?.result;
        const workbook = XLSX.read(data, { type: 'binary' });
        const sheetName = workbook.SheetNames[0];
        const sheet = workbook.Sheets[sheetName];
        const rawJson: any[] = XLSX.utils.sheet_to_json(sheet, { defval: '' });

        if (!rawJson.length) {
          setBulkError('The uploaded file contains no data rows.');
          setBulkRows([]);
          return;
        }

        const normalizeKey = (obj: any, candidates: string[]) => {
          const keys = Object.keys(obj);
          for (const cand of candidates) {
            const found = keys.find(k => k.toLowerCase().replace(/[^a-z0-9]/g, '') === cand.toLowerCase().replace(/[^a-z0-9]/g, ''));
            if (found && obj[found] !== undefined && obj[found] !== null && String(obj[found]).trim() !== '') {
              return String(obj[found]).trim();
            }
          }
          return '';
        };

        const mapped = rawJson.map((r) => ({
          employeeNo: normalizeKey(r, ['SAP ID', 'EmployeeNo', 'Employee No', 'Badge', 'Emp ID', 'SAPID', 'ID']),
          name: normalizeKey(r, ['Employee Name', 'Full Name', 'Name', 'Worker Name']),
          iqamaId: normalizeKey(r, ['Iqama ID', 'Iqama', 'Iqama Number', 'National ID', 'Muqeem']),
          department: normalizeKey(r, ['Department', 'Dept', 'Department Desc']),
          division: normalizeKey(r, ['Division', 'Division Desc']),
          position: normalizeKey(r, ['Position', 'Position Desc', 'Designation', 'Title', 'Role']),
          nationality: normalizeKey(r, ['Nationality', 'Country']),
          gender: normalizeKey(r, ['Gender', 'Sex']),
          employeeGroup: normalizeKey(r, ['Employee Group', 'Group', 'Category']),
          costCenter: normalizeKey(r, ['Cost Center', 'CostCenter', 'CC']),
          status: normalizeKey(r, ['Status']) || 'Active'
        }));

        setBulkRows(mapped);
      } catch (err: any) {
        setBulkError('Could not parse file. Please upload a valid .xlsx, .xls, or .csv file.');
        setBulkRows([]);
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleConfirmBulkImport = async () => {
    const validRows = bulkRows.filter(r => r.employeeNo && r.name);
    if (validRows.length === 0) {
      setBulkError('No valid rows found. Each row must have at least a SAP ID and Employee Name.');
      return;
    }

    setImportingBulk(true);
    setBulkError('');
    try {
      const res = await api.admin.bulkImportEmployees(bulkRows);
      flashSuccess(res.data?.message || `Imported ${validRows.length} employees.`);
      setShowBulkModal(false);
      setBulkRows([]);
      setBulkFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      await loadEmployees();
    } catch (e: any) {
      setBulkError(e.response?.data?.error || 'Bulk import failed.');
    } finally {
      setImportingBulk(false);
    }
  };

  const validBulkCount = bulkRows.filter(r => r.employeeNo && r.name).length;
  const invalidBulkCount = bulkRows.length - validBulkCount;

  return (
    <div className={standalone ? 'p-6 max-w-[1400px] mx-auto space-y-6' : 'space-y-6'}>
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className={standalone ? 'text-2xl font-bold text-slate-900 tracking-tight' : 'text-lg font-bold text-slate-900'}>
            Employee Master Database
          </h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Maintain the central employee directory with SAP IDs, Iqama numbers, and departments via single entry or Excel/CSV bulk upload.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => openPasswordModal()}
            className="px-3.5 py-2 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]">lock_reset</span>
            Update User Password
          </button>
          <button
            onClick={handleExportExcel}
            className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]">download</span>
            Export Excel
          </button>
          <button
            onClick={() => {
              setBulkRows([]);
              setBulkFileName('');
              setBulkError('');
              setShowBulkModal(true);
            }}
            className="px-3.5 py-2 rounded-xl border border-primary/20 bg-primary/5 hover:bg-primary/10 text-primary text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]">upload_file</span>
            Bulk Excel / CSV Import
          </button>
          <button
            onClick={openAddModal}
            className="px-4 py-2 rounded-xl bg-secondary hover:bg-secondary-hover text-white text-xs font-semibold flex items-center gap-1.5 shadow-xs cursor-pointer"
          >
            <span className="material-symbols-outlined text-[17px]">person_add</span>
            Add Single Employee
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-[18px]">error</span>
            <span>{error}</span>
          </div>
          <button onClick={() => setError('')} className="text-xs font-bold cursor-pointer">Dismiss</button>
        </div>
      )}

      {success && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <span className="material-symbols-outlined text-[18px] text-emerald-600">check_circle</span>
          <span>{success}</span>
        </div>
      )}

      {/* Search & Filter Toolbar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setDebouncedSearch(search.trim());
            setPage(1);
          }}
          className="relative flex-1 max-w-lg flex items-center gap-2"
        >
          <div className="relative flex-1">
            <span className="material-symbols-outlined text-[18px] text-slate-400 absolute left-3 top-1/2 -translate-y-1/2">search</span>
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search database by SAP ID, name, Iqama, department, cost center..."
              className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-secondary/30 focus:border-secondary"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setDebouncedSearch('');
                  setPage(1);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                title="Clear search"
              >
                <span className="material-symbols-outlined text-[16px]">close</span>
              </button>
            )}
          </div>
          <button
            type="submit"
            className="px-3.5 py-2 rounded-xl bg-primary hover:bg-primary/90 text-white text-xs font-semibold cursor-pointer shrink-0"
          >
            Search
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Compact Searchable Department Filter Dropdown */}
          <div ref={filterDeptRef} className="relative">
            <button
              type="button"
              onClick={() => {
                setFilterDeptOpen(o => !o);
                setFilterDeptQuery('');
              }}
              className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white hover:bg-slate-50 focus:outline-none focus:border-secondary flex items-center justify-between gap-2 min-w-[180px] max-w-[220px] cursor-pointer"
            >
              <span className="truncate text-slate-700">
                {departmentFilter === 'ALL' ? `All Departments (${departments.length})` : departmentFilter}
              </span>
              <span className="material-symbols-outlined text-[16px] text-slate-400 shrink-0">
                {filterDeptOpen ? 'expand_less' : 'expand_more'}
              </span>
            </button>

            {filterDeptOpen && (
              <div className="absolute right-0 mt-1.5 w-64 bg-white border border-slate-200 rounded-xl shadow-lg z-40 overflow-hidden">
                <div className="p-2 border-b border-slate-100 bg-slate-50">
                  <div className="relative">
                    <span className="material-symbols-outlined text-[15px] text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2">search</span>
                    <input
                      type="text"
                      value={filterDeptQuery}
                      onChange={(e) => setFilterDeptQuery(e.target.value)}
                      placeholder="Search department..."
                      autoFocus
                      className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:border-secondary"
                    />
                  </div>
                </div>
                <div className="max-h-48 overflow-y-auto py-1">
                  <button
                    type="button"
                    onClick={() => {
                      setDepartmentFilter('ALL');
                      setPage(1);
                      setFilterDeptOpen(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 text-xs hover:bg-slate-100 cursor-pointer flex items-center justify-between ${
                      departmentFilter === 'ALL' ? 'bg-secondary/10 text-secondary font-bold' : 'text-slate-700'
                    }`}
                  >
                    <span>All Departments ({departments.length})</span>
                    {departmentFilter === 'ALL' && <span className="material-symbols-outlined text-[14px]">check</span>}
                  </button>
                  {filteredToolbarDepts.length === 0 ? (
                    <div className="px-3 py-2 text-[11px] text-slate-400 text-center">No matching departments</div>
                  ) : (
                    filteredToolbarDepts.map(dept => (
                      <button
                        key={dept}
                        type="button"
                        onClick={() => {
                          setDepartmentFilter(dept);
                          setPage(1);
                          setFilterDeptOpen(false);
                        }}
                        className={`w-full text-left px-3 py-1.5 text-xs hover:bg-slate-100 cursor-pointer flex items-center justify-between ${
                          departmentFilter === dept ? 'bg-secondary/10 text-secondary font-bold' : 'text-slate-700'
                        }`}
                      >
                        <span className="truncate">{dept}</span>
                        {departmentFilter === dept && <span className="material-symbols-outlined text-[14px] shrink-0">check</span>}
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 rounded-xl border border-slate-300 text-xs font-medium bg-white focus:outline-none focus:border-secondary"
          >
            <option value="ALL">All Statuses</option>
            <option value="Active">Active</option>
            <option value="On-Vacation">On-Vacation</option>
            <option value="Inactive">Inactive</option>
          </select>

          <div className="px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold">
            Showing {startRow.toLocaleString()}–{endRow.toLocaleString()} of {total.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Complete Employee Master Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-sm text-slate-500">Loading employee directory...</div>
        ) : employees.length === 0 ? (
          <div className="p-12 text-center">
            <span className="material-symbols-outlined text-4xl text-slate-300 mb-2">badge</span>
            <p className="text-sm font-semibold text-slate-700">No employees match your filters</p>
            <p className="text-xs text-slate-500 mt-1">Add a new employee or import from Excel/CSV to populate the master directory.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">SAP ID</th>
                  <th className="py-3 px-4">Employee Name</th>
                  <th className="py-3 px-4">Iqama ID</th>
                  <th className="py-3 px-4">Department</th>
                  <th className="py-3 px-4">Division</th>
                  <th className="py-3 px-4">Position</th>
                  <th className="py-3 px-4">Nationality</th>
                  <th className="py-3 px-4">Cost Center</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {employees.map((emp) => (
                  <tr key={emp.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-4 font-mono font-bold text-primary whitespace-nowrap">
                      {emp.employeeNo}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-semibold text-slate-900">{emp.name}</div>
                      {emp.employeeGroup && (
                        <div className="text-[11px] text-slate-400">{emp.employeeGroup}</div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                      {emp.iqamaId || '—'}
                    </td>
                    <td className="py-3 px-4 font-medium text-slate-800">
                      {emp.department ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                          {emp.department}
                        </span>
                      ) : '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-600">{emp.division || '—'}</td>
                    <td className="py-3 px-4 text-slate-600">{emp.position || '—'}</td>
                    <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{emp.nationality || '—'}</td>
                    <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">{emp.costCenter || '—'}</td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                        emp.status === 'Active'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : emp.status === 'On-Vacation'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200'
                            : 'bg-slate-100 text-slate-500 border border-slate-200'
                      }`}>
                        {emp.status}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          onClick={() => openPasswordModal(emp)}
                          className="px-2 py-1 rounded-lg border border-amber-200 bg-amber-50/70 text-amber-800 hover:bg-amber-100 text-[11px] font-semibold cursor-pointer inline-flex items-center gap-0.5"
                          title="Set or update portal password for this employee"
                        >
                          <span className="material-symbols-outlined text-[13px]">key</span>
                          Password
                        </button>
                        <button
                          onClick={() => openEditModal(emp)}
                          className="px-2 py-1 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-100 text-[11px] font-semibold cursor-pointer"
                          title="Edit employee"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => handleDeleteEmployee(emp)}
                          className="px-2 py-1 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 text-[11px] font-semibold cursor-pointer"
                          title="Remove or deactivate employee"
                        >
                          {(emp._count?.requests || 0) + (emp._count?.reports || 0) > 0 ? 'Deactivate' : 'Delete'}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Server-Side Pagination Footer (50 per page) */}
        {total > 0 && (
          <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div className="text-xs text-slate-600 font-medium">
              Showing <span className="font-bold text-slate-900">{startRow.toLocaleString()}</span> to{' '}
              <span className="font-bold text-slate-900">{endRow.toLocaleString()}</span> of{' '}
              <span className="font-bold text-slate-900">{total.toLocaleString()}</span> employees (50 per page)
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setPage(1)}
                disabled={page <= 1 || loading}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                First
              </button>
              <button
                type="button"
                onClick={() => setPage(p => Math.max(1, p - 1))}
                disabled={page <= 1 || loading}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 text-xs font-semibold flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]">chevron_left</span>
                Prev 50
              </button>

              <span className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-bold">
                Page {page.toLocaleString()} / {totalPages.toLocaleString()}
              </span>

              <button
                type="button"
                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages || loading}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 text-xs font-semibold flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Next 50
                <span className="material-symbols-outlined text-[15px]">chevron_right</span>
              </button>
              <button
                type="button"
                onClick={() => setPage(totalPages)}
                disabled={page >= totalPages || loading}
                className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              >
                Last
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Add / Edit Single Employee Modal */}
      {showFormModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl overflow-visible">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50 rounded-t-2xl">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary text-[22px]">
                  {editingEmployee ? 'edit_note' : 'person_add'}
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  {editingEmployee ? `Edit Employee — ${editingEmployee.employeeNo}` : 'Add Single Employee'}
                </h3>
              </div>
              <button
                onClick={() => setShowFormModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveEmployee} className="p-6 space-y-4">
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">SAP ID (Employee No) *</label>
                  <input
                    type="text"
                    value={form.employeeNo}
                    onChange={(e) => setForm({ ...form, employeeNo: e.target.value })}
                    placeholder="e.g. 11005432"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:border-secondary"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name *</label>
                  <input
                    type="text"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    placeholder="e.g. Mohammed Al-Harbi"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-secondary"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Iqama / National ID</label>
                  <input
                    type="text"
                    value={form.iqamaId}
                    onChange={(e) => setForm({ ...form, iqamaId: e.target.value })}
                    placeholder="10-digit Iqama ID"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:border-secondary"
                  />
                </div>
                <div ref={modalDeptRef} className="relative">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Department *</label>
                  <button
                    type="button"
                    onClick={() => {
                      setModalDeptOpen(o => !o);
                      setModalDeptQuery('');
                    }}
                    className={`w-full px-3 py-2 rounded-xl border text-sm text-left bg-white flex items-center justify-between gap-2 focus:outline-none cursor-pointer ${
                      modalDeptOpen ? 'border-secondary ring-2 ring-secondary/20' : 'border-slate-300'
                    }`}
                  >
                    <span className={`truncate ${form.department ? 'text-slate-900 font-medium' : 'text-slate-400'}`}>
                      {form.department || 'Select or search department...'}
                    </span>
                    <span className="material-symbols-outlined text-[18px] text-slate-400 shrink-0">
                      {modalDeptOpen ? 'expand_less' : 'expand_more'}
                    </span>
                  </button>

                  {modalDeptOpen && (
                    <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-50 overflow-hidden">
                      <div className="p-2 border-b border-slate-100 bg-slate-50">
                        <div className="relative">
                          <span className="material-symbols-outlined text-[15px] text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2">search</span>
                          <input
                            type="text"
                            value={modalDeptQuery}
                            onChange={(e) => setModalDeptQuery(e.target.value)}
                            placeholder="Search or type new department..."
                            autoFocus
                            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white focus:outline-none focus:border-secondary"
                          />
                        </div>
                      </div>
                      <div className="max-h-44 overflow-y-auto py-1">
                        {modalDeptQuery.trim() && !departments.some(d => d.toLowerCase() === modalDeptQuery.trim().toLowerCase()) && (
                          <button
                            type="button"
                            onClick={() => {
                              setForm({ ...form, department: modalDeptQuery.trim() });
                              setModalDeptOpen(false);
                              setModalDeptQuery('');
                            }}
                            className="w-full text-left px-3 py-1.5 text-xs text-secondary font-semibold hover:bg-secondary/10 cursor-pointer flex items-center gap-1.5 border-b border-slate-100"
                          >
                            <span className="material-symbols-outlined text-[14px]">add</span>
                            <span>Use "{modalDeptQuery.trim()}"</span>
                          </button>
                        )}
                        {filteredModalDepts.length === 0 ? (
                          <div className="px-3 py-2 text-[11px] text-slate-400 text-center">No matching departments</div>
                        ) : (
                          filteredModalDepts.map(d => (
                            <button
                              key={d}
                              type="button"
                              onClick={() => {
                                setForm({ ...form, department: d });
                                setModalDeptOpen(false);
                                setModalDeptQuery('');
                              }}
                              className={`w-full text-left px-3 py-1.5 text-xs hover:bg-slate-100 cursor-pointer flex items-center justify-between ${
                                form.department === d ? 'bg-secondary/10 text-secondary font-bold' : 'text-slate-700'
                              }`}
                            >
                              <span className="truncate">{d}</span>
                              {form.department === d && <span className="material-symbols-outlined text-[14px] shrink-0">check</span>}
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Division</label>
                  <input
                    type="text"
                    value={form.division}
                    onChange={(e) => setForm({ ...form, division: e.target.value })}
                    placeholder="e.g. Industrial Services"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-secondary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Position / Designation</label>
                  <input
                    type="text"
                    value={form.position}
                    onChange={(e) => setForm({ ...form, position: e.target.value })}
                    placeholder="e.g. Technician"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-secondary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Nationality</label>
                  <input
                    type="text"
                    value={form.nationality}
                    onChange={(e) => setForm({ ...form, nationality: e.target.value })}
                    placeholder="e.g. SAUDI ARABIAN, INDIAN"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-secondary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Cost Center</label>
                  <input
                    type="text"
                    value={form.costCenter}
                    onChange={(e) => setForm({ ...form, costCenter: e.target.value })}
                    placeholder="e.g. 1000203040"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-mono focus:outline-none focus:border-secondary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Employee Group</label>
                  <select
                    value={form.employeeGroup}
                    onChange={(e) => setForm({ ...form, employeeGroup: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:border-secondary"
                  >
                    <option value="Expat">Expat</option>
                    <option value="Saudi National">Saudi National</option>
                    <option value="Permanent">Permanent</option>
                    <option value="Contractor">Contractor</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm({ ...form, status: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:border-secondary"
                  >
                    <option value="Active">Active</option>
                    <option value="On-Vacation">On-Vacation</option>
                    <option value="Inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setShowFormModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingForm}
                  className="px-5 py-2 rounded-xl bg-secondary hover:bg-secondary-hover text-white text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-60"
                >
                  {savingForm ? 'Saving...' : editingEmployee ? 'Save Changes' : 'Add Employee'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin Update / Reset Password Modal */}
      {showPasswordModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-md overflow-visible">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50 rounded-t-2xl">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary text-[22px]">lock_reset</span>
                <div>
                  <h3 className="text-sm font-bold text-slate-900">
                    {pwdTargetEmployee
                      ? `Update Password — ${pwdTargetEmployee.name}`
                      : 'Admin: Update Portal User Password'}
                  </h3>
                  {pwdTargetEmployee && (
                    <p className="text-[11px] text-slate-500">SAP ID: {pwdTargetEmployee.employeeNo}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowPasswordModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <form onSubmit={handleSaveAdminPassword} className="p-6 space-y-4">
              {pwdError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                  {pwdError}
                </div>
              )}

              {pwdTargetEmployee && (
                <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setPwdMode('existing')}
                    className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      pwdMode === 'existing' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Existing Portal User
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPwdMode('create');
                      if (!newUserUsername) setNewUserUsername(pwdTargetEmployee.employeeNo);
                    }}
                    className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                      pwdMode === 'create' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Create Login for Employee
                  </button>
                </div>
              )}

              {pwdMode === 'existing' ? (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Select Portal User Account *
                  </label>
                  <SearchableSelect
                    value={selectedPortalUserId}
                    onChange={setSelectedPortalUserId}
                    placeholder="Select portal user..."
                    searchPlaceholder="Search username, name, role..."
                    options={portalUsers.map((u: any) => ({
                      value: u.id,
                      label: `${u.name} (${u.username})`,
                      subLabel: `Role: ${u.role}${u.isActive ? '' : ' • Inactive'}`
                    }))}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary"
                  />
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Portal Email *</label>
                    <input
                      type="email"
                      value={newUserUsername}
                      onChange={(e) => setNewUserUsername(e.target.value)}
                      placeholder="e.g. name@expertise.com.sa"
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs focus:outline-none focus:border-secondary"
                      required
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">Assign Role *</label>
                    <select
                      value={newUserRole}
                      onChange={(e) => setNewUserRole(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs bg-white font-semibold focus:outline-none focus:border-secondary"
                    >
                      <option value="HR">HR Coordinator</option>
                      <option value="REQUESTER">HSE Coordinator</option>
                      <option value="CENTRAL">Central Medical Team</option>
                      <option value="CLINIC">Clinic Desk</option>
                      <option value="FINANCE">Finance Controller</option>
                      <option value="ADMIN">Administrator</option>
                    </select>
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">New Password *</label>
                <input
                  type={showPwdText ? 'text' : 'password'}
                  value={pwdValue}
                  onChange={(e) => setPwdValue(e.target.value)}
                  placeholder="Minimum 8 characters"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-secondary"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Confirm New Password *</label>
                <input
                  type={showPwdText ? 'text' : 'password'}
                  value={pwdConfirm}
                  onChange={(e) => setPwdConfirm(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm focus:outline-none focus:border-secondary"
                  required
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-600 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={showPwdText}
                  onChange={(e) => setShowPwdText(e.target.checked)}
                  className="rounded border-slate-300"
                />
                <span>Show password</span>
              </label>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowPasswordModal(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingPwd}
                  className="px-5 py-2 rounded-xl bg-secondary hover:bg-secondary-hover text-white text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-60"
                >
                  {savingPwd
                    ? 'Saving...'
                    : pwdMode === 'existing'
                      ? 'Update Password'
                      : 'Create Login & Set Password'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Excel / CSV Import Modal */}
      {showBulkModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-secondary text-[22px]">upload_file</span>
                <div>
                  <h3 className="text-base font-bold text-slate-900">Bulk Employee Excel / CSV Import</h3>
                  <p className="text-xs text-slate-500">
                    Existing SAP IDs are updated automatically; new SAP IDs are inserted into the database.
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowBulkModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            <div className="p-6 overflow-y-auto space-y-4">
              {bulkError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                  {bulkError}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-slate-50 border border-dashed border-slate-300">
                <div>
                  <p className="text-xs font-bold text-slate-800">Step 1: Upload Excel (.xlsx, .xls) or CSV file</p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Required columns: <span className="font-semibold text-slate-700">SAP ID</span>, <span className="font-semibold text-slate-700">Employee Name</span>. Optional: Iqama ID, Department, Division, Position, Nationality, Cost Center, Status.
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleDownloadTemplate}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1 cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[15px]">download</span>
                    Template (.xlsx)
                  </button>
                  <label className="px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary/90 text-white text-xs font-semibold flex items-center gap-1 cursor-pointer">
                    <span className="material-symbols-outlined text-[15px]">folder_open</span>
                    Choose File
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                  </label>
                </div>
              </div>

              {bulkFileName && (
                <div className="flex items-center justify-between text-xs px-3 py-2 rounded-lg bg-blue-50 border border-blue-200 text-blue-800">
                  <span className="font-semibold">File loaded: {bulkFileName}</span>
                  <span>
                    <strong className="text-emerald-700">{validBulkCount} valid</strong>
                    {invalidBulkCount > 0 && <strong className="text-red-600 ml-2">{invalidBulkCount} missing SAP ID / Name</strong>}
                  </span>
                </div>
              )}

              {bulkRows.length > 0 && (
                <div className="border border-slate-200 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead className="bg-slate-50 sticky top-0 border-b border-slate-200 text-[10px] uppercase font-bold text-slate-500">
                      <tr>
                        <th className="py-2 px-3">#</th>
                        <th className="py-2 px-3">SAP ID</th>
                        <th className="py-2 px-3">Employee Name</th>
                        <th className="py-2 px-3">Iqama ID</th>
                        <th className="py-2 px-3">Department</th>
                        <th className="py-2 px-3">Position</th>
                        <th className="py-2 px-3">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bulkRows.slice(0, 100).map((row, idx) => {
                        const isValid = Boolean(row.employeeNo && row.name);
                        return (
                          <tr key={idx} className={isValid ? '' : 'bg-red-50/70'}>
                            <td className="py-2 px-3 text-slate-400">{idx + 1}</td>
                            <td className="py-2 px-3 font-mono font-semibold text-primary">
                              {row.employeeNo || <span className="text-red-600">Missing</span>}
                            </td>
                            <td className="py-2 px-3 font-medium text-slate-800">
                              {row.name || <span className="text-red-600">Missing</span>}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-600">{row.iqamaId || '—'}</td>
                            <td className="py-2 px-3 text-slate-700">{row.department || '—'}</td>
                            <td className="py-2 px-3 text-slate-600">{row.position || '—'}</td>
                            <td className="py-2 px-3 text-slate-600">{row.status || 'Active'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                  {bulkRows.length > 100 && (
                    <div className="p-2 text-center text-[11px] text-slate-500 bg-slate-50 border-t border-slate-200">
                      Showing first 100 of {bulkRows.length} rows. All valid rows will be imported.
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="px-6 py-4 border-t border-slate-100 flex items-center justify-end gap-2.5 bg-slate-50">
              <button
                type="button"
                onClick={() => setShowBulkModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmBulkImport}
                disabled={importingBulk || validBulkCount === 0}
                className="px-5 py-2 rounded-xl bg-secondary hover:bg-secondary-hover text-white text-xs font-semibold shadow-xs cursor-pointer disabled:opacity-50"
              >
                {importingBulk ? 'Importing...' : `Import ${validBulkCount} Employees`}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
