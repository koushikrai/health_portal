import React, { useState, useEffect } from 'react';
import { api } from '../../api/client';
import { SearchableSelect } from '../common/SearchableSelect';

export interface SelectedEmployeeOption {
  id: string;
  employeeNo: string;
  name: string;
  iqamaId?: string | null;
  department?: string | null;
}

interface BulkPdfDownloadModalProps {
  isOpen: boolean;
  onClose: () => void;
  lockedVendorId?: string; // If set (e.g. Clinic Portal), scopes download to this clinic
  defaultBatchId?: string;
  scopedBatchLabel?: string; // When opened inside a specific request batch
  scopedEmployees?: SelectedEmployeeOption[]; // Restricts employee search strictly to this batch's employees
}

export const BulkPdfDownloadModal: React.FC<BulkPdfDownloadModalProps> = ({
  isOpen,
  onClose,
  lockedVendorId,
  defaultBatchId = '',
  scopedBatchLabel,
  scopedEmployees
}) => {
  const isBatchScoped = Array.isArray(scopedEmployees);
  const [clinics, setClinics] = useState<Array<{ id: string; code?: string; name: string }>>([]);
  const [departments, setDepartments] = useState<string[]>([]);

  const [vendorId, setVendorId] = useState<string>(lockedVendorId || 'ALL');
  const [department, setDepartment] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [result, setResult] = useState<string>('ALL');
  const [batchId, setBatchId] = useState<string>(defaultBatchId);

  // Multi-select employee search state
  const [empSearchQuery, setEmpSearchQuery] = useState<string>('');
  const [empSearchResults, setEmpSearchResults] = useState<SelectedEmployeeOption[]>([]);
  const [searchingEmps, setSearchingEmps] = useState<boolean>(false);
  const [selectedEmployees, setSelectedEmployees] = useState<SelectedEmployeeOption[]>([]);
  const [clinicReportEmployees, setClinicReportEmployees] = useState<SelectedEmployeeOption[]>([]);

  const [downloading, setDownloading] = useState<boolean>(false);
  const [error, setError] = useState<string>('');
  const [success, setSuccess] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    setError('');
    setSuccess('');
    setEmpSearchQuery('');
    setEmpSearchResults([]);
    setSelectedEmployees([]);
    setVendorId(lockedVendorId || 'ALL');
    setBatchId(defaultBatchId || '');

    if (isBatchScoped) {
      return;
    }

    Promise.all([
      api.getClinics().catch(() => ({ data: { clinics: [] } })),
      api.getDepartments().catch(() => ({ data: { departments: [] } })),
      lockedVendorId ? api.getReports().catch(() => ({ data: { reports: [] } })) : Promise.resolve(null)
    ]).then(([cRes, dRes, repRes]) => {
      setClinics(cRes.data?.clinics || []);
      const deptNames = (dRes.data?.departments || [])
        .map((d: any) => d.name || d.code || d)
        .filter(Boolean);
      setDepartments(Array.from(new Set<string>(deptNames)).sort());

      if (repRes?.data?.reports) {
        const map = new Map<string, SelectedEmployeeOption>();
        for (const r of repRes.data.reports) {
          if (r.employee?.id && !map.has(r.employee.id)) {
            map.set(r.employee.id, {
              id: r.employee.id,
              employeeNo: r.employee.employeeNo || r.employee.id,
              name: r.employee.name || 'Employee',
              iqamaId: r.employee.iqamaId,
              department: r.employee.department || r.request?.department
            });
          }
        }
        setClinicReportEmployees(Array.from(map.values()));
      }
    });
  }, [isOpen, lockedVendorId, defaultBatchId, isBatchScoped]);

  // Debounced live employee search (strictly scoped to batch employees when inside a batch)
  useEffect(() => {
    if (!isOpen) return;
    const q = empSearchQuery.trim();

    if (isBatchScoped) {
      const pool = scopedEmployees || [];
      if (!q) {
        setEmpSearchResults(pool);
      } else {
        const lower = q.toLowerCase();
        setEmpSearchResults(
          pool.filter(
            (e) =>
              e.name.toLowerCase().includes(lower) ||
              e.employeeNo.toLowerCase().includes(lower) ||
              (e.iqamaId && e.iqamaId.toLowerCase().includes(lower)) ||
              (e.department && e.department.toLowerCase().includes(lower))
          )
        );
      }
      setSearchingEmps(false);
      return;
    }

    if (q.length < 2) {
      setEmpSearchResults([]);
      setSearchingEmps(false);
      return;
    }

    const timer = setTimeout(async () => {
      setSearchingEmps(true);
      try {
        if (lockedVendorId) {
          const lower = q.toLowerCase();
          const matches = clinicReportEmployees
            .filter(
              (e) =>
                e.name.toLowerCase().includes(lower) ||
                e.employeeNo.toLowerCase().includes(lower) ||
                (e.iqamaId && e.iqamaId.toLowerCase().includes(lower))
            )
            .slice(0, 15);
          setEmpSearchResults(matches);
        } else {
          const res = await api.searchEmployees(q, 20);
          const list = (res.data?.employees || []).map((e: any) => ({
            id: e.id,
            employeeNo: e.employeeNo || e.id,
            name: e.name || 'Employee',
            iqamaId: e.iqamaId,
            department: e.department || e.division
          }));
          setEmpSearchResults(list);
        }
      } catch {
        setEmpSearchResults([]);
      } finally {
        setSearchingEmps(false);
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [empSearchQuery, isOpen, lockedVendorId, clinicReportEmployees, isBatchScoped, scopedEmployees]);

  if (!isOpen) return null;

  const toggleSelectEmployee = (emp: SelectedEmployeeOption) => {
    setSelectedEmployees((prev) => {
      if (prev.some((e) => e.id === emp.id)) {
        return prev.filter((e) => e.id !== emp.id);
      }
      return [...prev, emp];
    });
  };

  const removeSelectedEmployee = (id: string) => {
    setSelectedEmployees((prev) => prev.filter((e) => e.id !== id));
  };

  const handleDownload = async (e: React.FormEvent) => {
    e.preventDefault();
    setDownloading(true);
    setError('');
    setSuccess('');

    try {
      const res = await api.bulkDownloadReportPdfs({
        vendorId: lockedVendorId || (vendorId !== 'ALL' ? vendorId : undefined),
        department: department !== 'ALL' ? department : undefined,
        dateFrom: dateFrom || undefined,
        dateTo: dateTo || undefined,
        result: result !== 'ALL' ? result : undefined,
        batchId: batchId.trim() || undefined,
        employeeIds:
          selectedEmployees.length > 0
            ? selectedEmployees.map((emp) => emp.employeeNo || emp.id).join(',')
            : undefined
      });

      const blob = new Blob([res.data], { type: 'application/zip' });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      const stamp = new Date().toISOString().slice(0, 10);
      link.setAttribute('download', `Medical_Reports_${stamp}.zip`);
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);

      const countHeader = res.headers?.['x-pdf-count'];
      setSuccess(
        countHeader
          ? `Downloaded ${countHeader} matching PDF report(s) as Medical_Reports_${stamp}.zip.`
          : `Downloaded matching PDF reports as Medical_Reports_${stamp}.zip.`
      );
    } catch (err: any) {
      let msg = 'Failed to download bulk PDF reports.';
      if (err?.response?.data instanceof Blob) {
        try {
          const text = await err.response.data.text();
          const parsed = JSON.parse(text);
          if (parsed?.error) msg = parsed.error;
        } catch {}
      } else if (err?.response?.data?.error) {
        msg = err.response.data.error;
      }
      setError(msg);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-visible">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between bg-slate-50 rounded-t-2xl">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-primary text-secondary flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px]">folder_zip</span>
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold text-slate-900">Bulk Download Report PDFs (.zip)</h3>
                {isBatchScoped && (
                  <span className="text-[10.5px] font-mono font-bold px-2 py-0.5 rounded-md bg-primary/10 text-primary">
                    {scopedBatchLabel || defaultBatchId}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500">
                {isBatchScoped
                  ? `Scoped to this request batch (${scopedEmployees?.length || 0} employees) — search & select employees inside this batch or download all`
                  : 'Filter by clinic, department, date, result — or search & select specific employees'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <span className="material-symbols-outlined">close</span>
          </button>
        </div>

        <form onSubmit={handleDownload} className="p-6 space-y-4 overflow-y-auto">
          {error && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px] text-amber-600">info</span>
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px] text-emerald-600">check_circle</span>
              <span>{success}</span>
            </div>
          )}

          {/* Search & Select Specific Employees */}
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="block text-xs font-bold text-slate-800">
                {isBatchScoped
                  ? `Select Employees in This Batch (${scopedEmployees?.length || 0})`
                  : 'Search & Select Specific Employees (Optional)'}
              </label>
              <div className="flex items-center gap-2">
                {isBatchScoped && (scopedEmployees?.length || 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedEmployees(scopedEmployees || [])}
                    className="text-[11px] font-bold text-primary hover:text-secondary cursor-pointer"
                  >
                    Select all ({scopedEmployees?.length})
                  </button>
                )}
                {selectedEmployees.length > 0 && (
                  <>
                    <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-secondary/15 text-secondary">
                      {selectedEmployees.length} selected
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedEmployees([])}
                      className="text-[11px] font-semibold text-slate-500 hover:text-red-600 cursor-pointer"
                    >
                      Clear all
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="relative">
              <span className="material-symbols-outlined text-[16px] text-slate-400 absolute left-3 top-1/2 -translate-y-1/2">
                person_search
              </span>
              <input
                type="text"
                value={empSearchQuery}
                onChange={(e) => setEmpSearchQuery(e.target.value)}
                placeholder={
                  isBatchScoped
                    ? 'Filter employees inside this batch by SAP ID, name, or Iqama...'
                    : 'Type SAP ID, employee name, or Iqama to search & add...'
                }
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-slate-300 bg-white text-xs text-slate-800 focus:outline-none focus:border-secondary"
              />
              {empSearchQuery && (
                <button
                  type="button"
                  onClick={() => {
                    setEmpSearchQuery('');
                    if (!isBatchScoped) setEmpSearchResults([]);
                  }}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[15px]">close</span>
                </button>
              )}

              {/* Search Results: inline checklist when scoped to a batch, floating dropdown when global */}
              {isBatchScoped ? (
                <div className="mt-2 bg-white border border-slate-200 rounded-xl max-h-48 overflow-y-auto divide-y divide-slate-100">
                  {empSearchResults.length === 0 ? (
                    <div className="p-3 text-center text-xs text-slate-500">
                      No employees inside this batch match "{empSearchQuery}".
                    </div>
                  ) : (
                    empSearchResults.map((emp) => {
                      const isChecked = selectedEmployees.some((s) => s.id === emp.id);
                      return (
                        <button
                          key={emp.id}
                          type="button"
                          onClick={() => toggleSelectEmployee(emp)}
                          className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer ${
                            isChecked ? 'bg-secondary/10' : ''
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="font-bold text-slate-900 truncate">
                              {emp.name}{' '}
                              <span className="font-mono text-primary font-semibold">({emp.employeeNo})</span>
                            </div>
                            <div className="text-[10.5px] text-slate-500 truncate">
                              {emp.department || '—'} {emp.iqamaId ? `• Iqama: ${emp.iqamaId}` : ''}
                            </div>
                          </div>
                          <span
                            className={`text-[11px] font-bold px-2 py-0.5 rounded-lg shrink-0 ${
                              isChecked
                                ? 'bg-secondary text-white'
                                : 'bg-slate-100 text-slate-700 border border-slate-200'
                            }`}
                          >
                            {isChecked ? 'Selected ✓' : '+ Select'}
                          </span>
                        </button>
                      );
                    })
                  )}
                </div>
              ) : (
                (searchingEmps || empSearchResults.length > 0) && (
                  <div className="absolute left-0 right-0 mt-1 bg-white border border-slate-200 rounded-xl shadow-lg z-50 max-h-44 overflow-y-auto divide-y divide-slate-100">
                    {searchingEmps ? (
                      <div className="p-3 text-center text-xs text-slate-500">Searching employees...</div>
                    ) : (
                      empSearchResults.map((emp) => {
                        const isChecked = selectedEmployees.some((s) => s.id === emp.id);
                        return (
                          <button
                            key={emp.id}
                            type="button"
                            onClick={() => toggleSelectEmployee(emp)}
                            className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between gap-2 hover:bg-slate-50 cursor-pointer ${
                              isChecked ? 'bg-secondary/10' : ''
                            }`}
                          >
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">
                                {emp.name}{' '}
                                <span className="font-mono text-primary font-semibold">({emp.employeeNo})</span>
                              </div>
                              <div className="text-[10.5px] text-slate-500 truncate">
                                {emp.department || '—'} {emp.iqamaId ? `• Iqama: ${emp.iqamaId}` : ''}
                              </div>
                            </div>
                            <span
                              className={`text-[11px] font-bold px-2 py-0.5 rounded-lg shrink-0 ${
                                isChecked
                                  ? 'bg-secondary text-white'
                                  : 'bg-slate-100 text-slate-700 border border-slate-200'
                              }`}
                            >
                              {isChecked ? 'Selected ✓' : '+ Select'}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )
              )}
            </div>

            {/* Selected Employee Chips */}
            {selectedEmployees.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-1 max-h-24 overflow-y-auto">
                {selectedEmployees.map((emp) => (
                  <span
                    key={emp.id}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-white border border-secondary/40 text-xs font-semibold text-slate-800 shadow-2xs"
                  >
                    <span className="font-mono text-primary font-bold">{emp.employeeNo}</span>
                    <span className="truncate max-w-[150px]">{emp.name}</span>
                    <button
                      type="button"
                      onClick={() => removeSelectedEmployee(emp.id)}
                      className="text-slate-400 hover:text-red-600 cursor-pointer leading-none"
                      title="Remove employee"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Standard Filters Grid (hidden clinic/dept clutter when scoped to a batch, keep Result & Date) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {!lockedVendorId && !isBatchScoped && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Medical Center / Clinic</label>
                <SearchableSelect
                  value={vendorId}
                  onChange={setVendorId}
                  searchPlaceholder="Search clinic..."
                  options={[
                    { value: 'ALL', label: 'All Medical Centers' },
                    ...clinics.map((c) => ({
                      value: c.id,
                      label: c.code ? `${c.code} — ${c.name}` : c.name
                    }))
                  ]}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary"
                />
              </div>
            )}

            {!isBatchScoped && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Department</label>
                <SearchableSelect
                  value={department}
                  onChange={setDepartment}
                  searchPlaceholder="Search department..."
                  options={[
                    { value: 'ALL', label: 'All Departments' },
                    ...departments.map((d) => ({ value: d, label: d }))
                  ]}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Report Date From</label>
              <input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Report Date To</label>
              <input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">Fitness Result</label>
              <select
                value={result}
                onChange={(e) => setResult(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary"
              >
                <option value="ALL">All Results</option>
                <option value="FIT">Fit</option>
                <option value="CONDITIONAL">Restricted / Consultation Needed</option>
                <option value="UNFIT">Unfit</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                {isBatchScoped ? 'Batch / Request No. (Locked)' : 'Batch / Request No. (Optional)'}
              </label>
              <input
                type="text"
                value={batchId}
                readOnly={isBatchScoped}
                onChange={(e) => {
                  if (!isBatchScoped) setBatchId(e.target.value);
                }}
                placeholder="e.g. MR-2026-12-0001"
                className={`w-full px-3 py-2 rounded-xl border text-xs font-mono focus:outline-none ${
                  isBatchScoped
                    ? 'border-slate-200 bg-slate-100 text-slate-600 cursor-not-allowed'
                    : 'border-slate-300 text-slate-800 focus:border-secondary'
                }`}
              />
            </div>
          </div>

          <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                if (!lockedVendorId) setVendorId('ALL');
                setDepartment('ALL');
                setDateFrom('');
                setDateTo('');
                setResult('ALL');
                if (!isBatchScoped) setBatchId('');
                setEmpSearchQuery('');
                if (!isBatchScoped) setEmpSearchResults([]);
                setSelectedEmployees([]);
                setError('');
                setSuccess('');
              }}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              Reset Filters
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={downloading}
                className="px-4 py-2 rounded-xl bg-secondary hover:bg-secondary-hover text-white text-xs font-bold shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <span className="material-symbols-outlined text-[16px]">download</span>
                <span>
                  {downloading
                    ? 'Packaging ZIP...'
                    : selectedEmployees.length > 0
                    ? `Download PDFs for ${selectedEmployees.length} Employee${selectedEmployees.length > 1 ? 's' : ''} (.zip)`
                    : 'Download PDFs (.zip)'}
                </span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
