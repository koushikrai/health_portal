import React, { useEffect, useMemo, useState } from 'react';
import * as XLSX from 'xlsx';
import { api } from '../../api/client';
import { SearchableSelect } from '../common/SearchableSelect';

interface MonthlyReportModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export type ResolvedOutcome =
  | 'FIT'
  | 'CONDITIONAL'
  | 'UNFIT'
  | 'CONSULTATION_NEEDED'
  | 'ABSENT_NOT_ADDRESSED'
  | '';

export function resolveReportOutcome(report: any): ResolvedOutcome {
  if (!report) return '';
  const labOutcome =
    report.labData && typeof report.labData === 'object' ? String(report.labData.outcome || '') : '';
  const remStr = typeof report.remarks === 'string' ? report.remarks : '';
  if (labOutcome === 'CONSULTATION_NEEDED' || remStr.includes('[Outcome: CONSULTATION_NEEDED]')) {
    return 'CONSULTATION_NEEDED';
  }
  if (labOutcome === 'ABSENT_NOT_ADDRESSED' || remStr.includes('[Outcome: ABSENT_NOT_ADDRESSED]')) {
    return 'ABSENT_NOT_ADDRESSED';
  }
  if (report.result === 'FIT') return 'FIT';
  if (report.result === 'CONDITIONAL' || report.result === 'FIT_WITH_RESTRICTION') return 'CONDITIONAL';
  if (report.result === 'UNFIT') return 'UNFIT';
  return '';
}

export interface MonthlyReportRow {
  srNo: number;
  personnelNumber: string;
  personnelName: string;
  iqama: string;
  costCenter: string;
  dateOfIssue: string;
  issueMonth: string; // YYYY-MM
  hospital: string;
  requestedBy: string;
  isAbsent?: boolean;
}

export function extractCostCenterFromRecord(requestNote: any, employee: any, requestDepartment?: string): string {
  let meta: any = null;
  if (requestNote && typeof requestNote === 'string') {
    const trimmed = requestNote.trim();
    if (trimmed.startsWith('{')) {
      try {
        meta = JSON.parse(trimmed);
      } catch {
        // ignore invalid JSON
      }
    }
    if (meta) {
      if (meta.costCenter) return String(meta.costCenter).trim();
      const ccNum = meta.costCenterNumber ? String(meta.costCenterNumber).trim() : '';
      const ccName = meta.costCenterName ? String(meta.costCenterName).trim() : '';
      if (ccNum && ccName) return `${ccNum} - ${ccName}`;
      if (ccNum || ccName) return ccNum || ccName;
      if (meta.plant) return String(meta.plant).trim();
    }
    const ccMatch = requestNote.match(/\[(?:Cost Center(?:\s*\/\s*Project ID)?|Project ID):\s*([^\]]+)\]/i);
    if (ccMatch?.[1]) return ccMatch[1].trim();
    const siteMatch = requestNote.match(/\[Site:\s*([^\]]+)\]/i);
    if (siteMatch?.[1]) return siteMatch[1].trim();
  }

  const empCc = employee?.costCenter ? String(employee.costCenter).trim() : '';
  const empCcDesc = employee?.costCenterDesc ? String(employee.costCenterDesc).trim() : '';
  if (empCc && empCcDesc) return `${empCc} - ${empCcDesc}`;
  if (empCc || empCcDesc) return empCc || empCcDesc;

  return requestDepartment || employee?.department || employee?.division || '—';
}

export function extractRequestedByFromRecord(request: any): string {
  if (request?.createdBy?.name) return String(request.createdBy.name).trim();
  if (request?.note && typeof request.note === 'string' && request.note.trim().startsWith('{')) {
    try {
      const meta = JSON.parse(request.note);
      if (meta?.requestedBy) return String(meta.requestedBy).trim();
    } catch {
      // ignore
    }
  }
  return 'HR Coordinator';
}

export function formatIssueDate(iso?: string | Date | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const day = String(d.getDate()).padStart(2, '0');
  const mon = months[d.getMonth()];
  const yr = d.getFullYear();
  return `${day}-${mon}-${yr}`;
}

export const MONTHLY_REPORT_HEADERS = [
  'Sr.no',
  'Personnel Number',
  'Personnel Name',
  'IQAMA',
  'COST CENTER',
  'DATE OF ISSUE',
  'HOSPITAL',
  'REQUESTED BY'
] as const;

export const MonthlyReportModal: React.FC<MonthlyReportModalProps> = ({ isOpen, onClose }) => {
  const [reports, setReports] = useState<any[]>([]);
  const [dbCostCenters, setDbCostCenters] = useState<Array<{ code: string; description?: string }>>([]);
  const [loading, setLoading] = useState<boolean>(false);
  const [selectedMonth, setSelectedMonth] = useState<string>('ALL');
  const [selectedHospital, setSelectedHospital] = useState<string>('ALL');
  const [selectedCostCenter, setSelectedCostCenter] = useState<string>('ALL');
  const [projectIdFilter, setProjectIdFilter] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setLoading(true);
    Promise.all([
      api.getReports().catch((err) => {
        console.error('Failed to load monthly reports:', err);
        return { data: { reports: [] } };
      }),
      api.getCostCenters().catch(() => ({ data: { costCenters: [] } }))
    ])
      .then(([repRes, ccRes]) => {
        if (!active) return;
        setReports(repRes.data?.reports || []);
        if (Array.isArray(ccRes.data?.costCenters)) {
          setDbCostCenters(ccRes.data.costCenters);
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isOpen]);

  const availableMonths = useMemo(() => {
    const set = new Set<string>();
    reports.forEach((r) => {
      if (r.testDate) {
        const d = new Date(r.testDate);
        if (!Number.isNaN(d.getTime())) {
          set.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
        }
      }
    });
    return Array.from(set).sort((a, b) => b.localeCompare(a));
  }, [reports]);

  const availableHospitals = useMemo(() => {
    const set = new Set<string>();
    reports.forEach((r) => {
      if (r.vendor?.name) set.add(r.vendor.name);
    });
    return Array.from(set).sort();
  }, [reports]);

  const availableCostCenterOptions = useMemo(() => {
    const map = new Map<string, string>();
    dbCostCenters.forEach((cc) => {
      if (cc.code) {
        map.set(cc.code, cc.description ? `${cc.code} — ${cc.description}` : cc.code);
      }
    });
    reports.forEach((r) => {
      const noteStr = typeof r.request?.note === 'string' ? r.request.note : '';
      if (/\[Project ID:/i.test(noteStr)) return;
      const cc = extractCostCenterFromRecord(r.request?.note, r.employee, r.request?.department);
      if (cc && cc !== '—' && !map.has(cc)) {
        const codePart = cc.split(' - ')[0].trim();
        if (!map.has(codePart)) {
          map.set(cc, cc);
        }
      }
    });
    return Array.from(map.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [dbCostCenters, reports]);

  const availableProjectIds = useMemo(() => {
    const set = new Set<string>();
    reports.forEach((r) => {
      const noteStr = typeof r.request?.note === 'string' ? r.request.note : '';
      const m = noteStr.match(/\[Project ID:\s*([^\]]+)\]/i);
      if (m?.[1]) set.add(m[1].trim());
    });
    return Array.from(set).sort();
  }, [reports]);

  const rows: MonthlyReportRow[] = useMemo(() => {
    const filtered = reports.filter((r) => {
      const d = r.testDate ? new Date(r.testDate) : null;
      const ym = d && !Number.isNaN(d.getTime())
        ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
        : '';

      if (selectedMonth !== 'ALL' && ym !== selectedMonth) return false;
      if (selectedHospital !== 'ALL' && (r.vendor?.name || '') !== selectedHospital) return false;

      const resolvedCc = extractCostCenterFromRecord(r.request?.note, r.employee, r.request?.department);
      const noteStr = typeof r.request?.note === 'string' ? r.request.note : '';

      if (selectedCostCenter !== 'ALL') {
        const target = selectedCostCenter.toLowerCase();
        const ccLower = resolvedCc.toLowerCase();
        const empCcLower = (r.employee?.costCenter || '').toLowerCase();
        if (!ccLower.includes(target) && empCcLower !== target) return false;
      }

      if (projectIdFilter.trim()) {
        const pQuery = projectIdFilter.trim().toLowerCase();
        const projMatch = noteStr.match(/\[Project ID:\s*([^\]]+)\]/i)?.[1]?.toLowerCase() || '';
        if (!projMatch.includes(pQuery) && !resolvedCc.toLowerCase().includes(pQuery)) return false;
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const cc = resolvedCc.toLowerCase();
        const reqBy = extractRequestedByFromRecord(r.request).toLowerCase();
        const hay = [
          r.employee?.employeeNo || '',
          r.employee?.name || '',
          r.employee?.iqamaId || '',
          cc,
          r.vendor?.name || '',
          reqBy
        ]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }

      return true;
    });

    return filtered.map((r, idx) => {
      const d = r.testDate ? new Date(r.testDate) : null;
      const ym = d && !Number.isNaN(d.getTime())
        ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
        : '';

      const outcome = resolveReportOutcome(r);
      const isAbsent = outcome === 'ABSENT_NOT_ADDRESSED';

      return {
        srNo: idx + 1,
        personnelNumber: r.employee?.employeeNo || '—',
        personnelName: r.employee?.name || '—',
        iqama: r.employee?.iqamaId || '—',
        costCenter: extractCostCenterFromRecord(r.request?.note, r.employee, r.request?.department),
        dateOfIssue: isAbsent ? 'Marked Absent (Did Not Attend)' : formatIssueDate(r.testDate),
        issueMonth: ym,
        hospital: r.vendor?.name || '—',
        requestedBy: extractRequestedByFromRecord(r.request),
        isAbsent
      };
    });
  }, [reports, selectedMonth, selectedHospital, selectedCostCenter, projectIdFilter, searchQuery]);

  const buildFileSuffix = () => {
    const parts: string[] = [selectedMonth === 'ALL' ? new Date().toISOString().slice(0, 7) : selectedMonth];
    if (selectedCostCenter !== 'ALL') {
      parts.push(`CC_${selectedCostCenter.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24)}`);
    }
    if (projectIdFilter.trim()) {
      parts.push(`PRJ_${projectIdFilter.trim().replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 24)}`);
    }
    return parts.join('_');
  };

  const handleDownloadExcel = () => {
    const sheetRows = rows.map((r) => ({
      'Sr.no': r.srNo,
      'Personnel Number': r.personnelNumber,
      'Personnel Name': r.personnelName,
      'IQAMA': r.iqama,
      'COST CENTER': r.costCenter,
      'DATE OF ISSUE': r.dateOfIssue,
      'HOSPITAL': r.hospital,
      'REQUESTED BY': r.requestedBy
    }));

    const ws = XLSX.utils.json_to_sheet(sheetRows, { header: [...MONTHLY_REPORT_HEADERS] });
    ws['!cols'] = [
      { wch: 8 },
      { wch: 18 },
      { wch: 28 },
      { wch: 16 },
      { wch: 28 },
      { wch: 16 },
      { wch: 30 },
      { wch: 22 }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Monthly Report');
    XLSX.writeFile(wb, `Monthly_Medical_Report_${buildFileSuffix()}.xlsx`);
  };

  const handleDownloadCsv = () => {
    const csvRows = [
      [...MONTHLY_REPORT_HEADERS],
      ...rows.map((r) => [
        String(r.srNo),
        r.personnelNumber,
        r.personnelName,
        r.iqama,
        r.costCenter,
        r.dateOfIssue,
        r.hospital,
        r.requestedBy
      ])
    ];
    const csv = csvRows
      .map((line) => line.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Monthly_Medical_Report_${buildFileSuffix()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-6xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 bg-primary text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-white/15 flex items-center justify-center">
              <span className="material-symbols-outlined text-[20px] text-secondary">table_view</span>
            </div>
            <div>
              <h2 className="text-base font-bold m-0">Monthly Medical Report</h2>
              <p className="text-[11px] text-white/75 m-0">
                Standardized 8-column monthly register (Excel &amp; CSV export)
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-white/15 text-white/80 hover:text-white cursor-pointer transition-colors"
            aria-label="Close modal"
          >
            <span className="material-symbols-outlined text-[20px]">close</span>
          </button>
        </div>

        {/* Filters */}
        <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1">
            <div className="w-44">
              <SearchableSelect
                value={selectedMonth}
                onChange={setSelectedMonth}
                searchPlaceholder="Search month..."
                options={[
                  { value: 'ALL', label: 'All Months' },
                  ...availableMonths.map((ym) => {
                    const [yr, mo] = ym.split('-');
                    const d = new Date(Number(yr), Number(mo) - 1, 1);
                    const label = d.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
                    return { value: ym, label: `${label} (${ym})` };
                  })
                ]}
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-700 font-semibold"
              />
            </div>

            <div className="w-52">
              <SearchableSelect
                value={selectedHospital}
                onChange={setSelectedHospital}
                searchPlaceholder="Search hospital..."
                options={[
                  { value: 'ALL', label: 'All Hospitals' },
                  ...availableHospitals.map((h) => ({ value: h, label: h }))
                ]}
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-700 font-semibold"
              />
            </div>

            <div className="w-56">
              <SearchableSelect
                value={selectedCostCenter}
                onChange={setSelectedCostCenter}
                searchPlaceholder="Search cost center..."
                options={[
                  { value: 'ALL', label: 'All Cost Centers' },
                  ...availableCostCenterOptions
                ]}
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-700 font-semibold"
              />
            </div>

            <div className="w-44">
              <input
                type="text"
                list="monthly-report-project-ids"
                value={projectIdFilter}
                onChange={(e) => setProjectIdFilter(e.target.value)}
                placeholder="Filter by Project ID..."
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-secondary font-medium"
              />
              <datalist id="monthly-report-project-ids">
                {availableProjectIds.map((pid) => (
                  <option key={pid} value={pid} />
                ))}
              </datalist>
            </div>

            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search Personnel No, Name, Iqama..."
              className="bg-white border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-secondary w-52"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-slate-500 mr-1">
              {rows.length} record{rows.length === 1 ? '' : 's'}
            </span>
            <button
              type="button"
              onClick={handleDownloadCsv}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-40 text-slate-700 font-bold text-xs cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-[15px]">csv</span>
              <span>Export CSV</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadExcel}
              disabled={rows.length === 0}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-secondary hover:bg-secondary-hover disabled:opacity-40 text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-[15px]">download</span>
              <span>Export Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="flex-1 overflow-auto">
          {loading ? (
            <div className="p-12 text-center text-xs text-slate-500 font-semibold">
              Loading monthly report records...
            </div>
          ) : rows.length === 0 ? (
            <div className="p-12 text-center text-xs text-slate-500 font-semibold">
              No completed medical reports found for the selected month / filters.
            </div>
          ) : (
            <table className="w-full text-left border-collapse text-xs">
              <thead className="bg-slate-100/90 border-b border-slate-200 text-slate-600 uppercase text-[10px] font-bold tracking-wider sticky top-0 z-10">
                <tr>
                  <th className="py-2.5 px-3 w-14">Sr.no</th>
                  <th className="py-2.5 px-3">Personnel Number</th>
                  <th className="py-2.5 px-3">Personnel Name</th>
                  <th className="py-2.5 px-3">IQAMA</th>
                  <th className="py-2.5 px-3">COST CENTER</th>
                  <th className="py-2.5 px-3">DATE OF ISSUE</th>
                  <th className="py-2.5 px-3">HOSPITAL</th>
                  <th className="py-2.5 px-3">REQUESTED BY</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={`${row.srNo}-${row.personnelNumber}-${row.dateOfIssue}`} className="hover:bg-slate-50/80">
                    <td className="py-2.5 px-3 font-mono text-slate-500">{row.srNo}</td>
                    <td className="py-2.5 px-3 font-mono font-bold text-slate-800">{row.personnelNumber}</td>
                    <td className="py-2.5 px-3 font-semibold text-slate-900">{row.personnelName}</td>
                    <td className="py-2.5 px-3 font-mono text-slate-700">{row.iqama}</td>
                    <td className="py-2.5 px-3 text-slate-700">{row.costCenter}</td>
                    <td className="py-2.5 px-3 font-medium text-slate-700 whitespace-nowrap">
                      {row.isAbsent ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-50 text-amber-800 border border-amber-200">
                          Marked Absent (Did Not Attend)
                        </span>
                      ) : (
                        row.dateOfIssue
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-slate-800">{row.hospital}</td>
                    <td className="py-2.5 px-3 text-slate-700">{row.requestedBy}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
};
