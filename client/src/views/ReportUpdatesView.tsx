import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { CertificateModal } from '../components/certificate/CertificateModal';
import { PdfReportViewerModal } from '../components/certificate/PdfReportViewerModal';
import { BulkPdfDownloadModal } from '../components/reports/BulkPdfDownloadModal';
import {
  MonthlyReportModal,
  MONTHLY_REPORT_HEADERS,
  ResolvedOutcome,
  resolveReportOutcome,
  extractCostCenterFromRecord,
  extractRequestedByFromRecord,
  formatIssueDate
} from '../components/reports/MonthlyReportModal';

interface ReportUpdateItem {
  id: string;
  batchId: string;
  batchLabel: string;
  company: string;
  employeeName: string;
  employeeNo: string;
  iqamaId: string;
  department: string;
  costCenter: string;
  requestedBy: string;
  testName: string;
  testId: string;
  clinicName: string;
  clinicCode: string;
  status: 'COMPLETED' | 'PENDING';
  fitness: ResolvedOutcome;
  reportId?: string;
  testDate?: string;
  validUntil?: string;
  fileUrl?: string;
  fileName?: string;
  remarks?: string;
  updatedAt: string;
}

interface BatchGroup {
  batchId: string;
  batchLabel: string;
  company: string;
  testName: string;
  clinics: string[];
  items: ReportUpdateItem[];
  total: number;
  completed: number;
  fitCount: number;
  restrictedCount: number;
  unfitCount: number;
  pdfCount: number;
  latestUpdate: string;
  batchStatus: 'COMPLETED' | 'IN_PROGRESS' | 'PENDING';
}

export const ReportUpdatesView: React.FC = () => {
  const { batchId: routeBatchId } = useParams<{ batchId?: string }>();
  const navigate = useNavigate();
  const activeRouteBatchId = routeBatchId ? decodeURIComponent(routeBatchId) : null;

  const [viewMode, setViewMode] = useState<'batch' | 'employee'>('batch');
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  // Batch-wise filters (only batches with completed reports)
  const [batchStatusFilter, setBatchStatusFilter] = useState<'ALL' | 'COMPLETED' | 'IN_PROGRESS'>('ALL');
  const [batchSearch, setBatchSearch] = useState<string>('');

  // Standalone batch detail page filters
  const [detailSearch, setDetailSearch] = useState<string>('');
  const [detailFitnessFilter, setDetailFitnessFilter] = useState<'ALL' | Exclude<ResolvedOutcome, ''>>('ALL');

  // Employee-wise filters (only completed reports)
  const [empSearch, setEmpSearch] = useState<string>('');
  const [empFitnessFilter, setEmpFitnessFilter] = useState<'ALL' | Exclude<ResolvedOutcome, ''>>('ALL');
  const [empBatchFilter, setEmpBatchFilter] = useState<string>('ALL');

  // Modals
  const [selectedPdfReport, setSelectedPdfReport] = useState<any>(null);
  const [selectedCertificate, setSelectedCertificate] = useState<any>(null);
  const [isBulkDownloadOpen, setIsBulkDownloadOpen] = useState<boolean>(false);
  const [isMonthlyReportOpen, setIsMonthlyReportOpen] = useState<boolean>(false);

  const loadData = async (isSilent = false) => {
    try {
      if (isSilent) setRefreshing(true);
      else setLoading(true);
      const res = await api.getRequests();
      setRequests(res.data?.requests || []);
    } catch (e) {
      console.error('Failed to load report updates:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  // Normalize requests into ReportUpdateItem[]
  const allItems: ReportUpdateItem[] = useMemo(() => {
    return requests.map((r: any) => {
      let batchId = 'SINGLE';
      let batchLabel = 'Individual Request';
      const srMatch = r.id?.match(/^(SR-\d+)/);
      const bulkMatch = r.id?.match(/^(BULK-[\w-]+)/);

      let meta: any = null;
      if (r.note && typeof r.note === 'string') {
        try {
          if (r.note.trim().startsWith('{')) meta = JSON.parse(r.note);
        } catch (_) {}
      }

      if (srMatch) {
        batchId = srMatch[1];
        batchLabel = meta?.slotTitle || r.test?.name || srMatch[1];
      } else if (bulkMatch) {
        batchId = bulkMatch[1];
        batchLabel = meta?.batchName || r.test?.name || bulkMatch[1];
      } else if (meta?.slotRequestId) {
        batchId = meta.slotRequestId;
        batchLabel = meta.slotTitle || r.test?.name || meta.slotRequestId;
      } else if (meta?.batchId) {
        batchId = meta.batchId;
        batchLabel = meta.batchName || r.test?.name || meta.batchId;
      } else {
        batchId = `REQ-${r.test?.id || 'GENERAL'}`;
        batchLabel = `${r.test?.name || 'Medical Clearance'} (Single Requests)`;
      }

      let company = r.employee?.division || r.department || 'Expertise Operations';
      if (typeof r.note === 'string') {
        const siteMatch = r.note.match(/\[Site:\s*([^\]]+)\]/);
        if (siteMatch) company = siteMatch[1];
      }
      if (meta?.plant) company = meta.plant;

      const isCompleted = r.status === 'COMPLETED' || Boolean(r.report?.result);
      const fitness: ResolvedOutcome = resolveReportOutcome(r.report);

      const fileUrl = r.report?.fileUrl || undefined;
      const fileName = fileUrl ? fileUrl.split('/').pop() : undefined;

      return {
        id: r.id,
        batchId,
        batchLabel,
        company,
        employeeName: r.employee?.name || 'Employee',
        employeeNo: r.employee?.employeeNo || r.employeeId || '—',
        iqamaId: r.employee?.iqamaId || r.employee?.nationalId || '—',
        department: r.employee?.department || r.department || '—',
        costCenter: extractCostCenterFromRecord(r.note, r.employee, r.department),
        requestedBy: extractRequestedByFromRecord(r),
        testName: r.test?.name || 'Medical Examination',
        testId: r.test?.id || r.testId || '5004955',
        clinicName: r.vendor?.name || 'Unassigned Clinic',
        clinicCode: r.vendor?.code || '—',
        status: isCompleted ? 'COMPLETED' : 'PENDING',
        fitness,
        reportId: r.report?.id,
        testDate: r.report?.testDate ? new Date(r.report.testDate).toISOString().slice(0, 10) : undefined,
        validUntil: r.report?.validUntil ? new Date(r.report.validUntil).toISOString().slice(0, 10) : undefined,
        fileUrl,
        fileName,
        remarks: r.report?.remarks,
        updatedAt: r.report?.testDate || r.updatedAt || r.createdAt || new Date().toISOString()
      };
    });
  }, [requests]);

  // Completed items only (no pending records)
  const completedItems: ReportUpdateItem[] = useMemo(
    () => allItems.filter((item) => item.status === 'COMPLETED'),
    [allItems]
  );

  // Group into BatchGroup[] — only batches that have at least 1 completed report
  const batches: BatchGroup[] = useMemo(() => {
    const totalPerBatch: Record<string, number> = {};
    allItems.forEach((item) => {
      totalPerBatch[item.batchId] = (totalPerBatch[item.batchId] || 0) + 1;
    });

    const map: Record<string, BatchGroup> = {};
    completedItems.forEach((item) => {
      if (!map[item.batchId]) {
        map[item.batchId] = {
          batchId: item.batchId,
          batchLabel: item.batchLabel,
          company: item.company,
          testName: item.testName,
          clinics: [],
          items: [],
          total: totalPerBatch[item.batchId] || 0,
          completed: 0,
          fitCount: 0,
          restrictedCount: 0,
          unfitCount: 0,
          pdfCount: 0,
          latestUpdate: item.updatedAt,
          batchStatus: 'IN_PROGRESS'
        };
      }
      const g = map[item.batchId];
      g.items.push(item);
      g.completed += 1;
      if (item.fitness === 'FIT') g.fitCount += 1;
      if (item.fitness === 'CONDITIONAL') g.restrictedCount += 1;
      if (item.fitness === 'UNFIT') g.unfitCount += 1;
      if (item.fileUrl) g.pdfCount += 1;
      if (item.clinicName && item.clinicName !== 'Unassigned Clinic' && !g.clinics.includes(item.clinicName)) {
        g.clinics.push(item.clinicName);
      }
      if (new Date(item.updatedAt).getTime() > new Date(g.latestUpdate).getTime()) {
        g.latestUpdate = item.updatedAt;
      }
    });

    return Object.values(map)
      .map((g) => ({
        ...g,
        batchStatus: (g.completed >= g.total && g.total > 0 ? 'COMPLETED' : 'IN_PROGRESS') as
          | 'COMPLETED'
          | 'IN_PROGRESS'
          | 'PENDING'
      }))
      .sort((a, b) => {
        if (a.batchStatus !== b.batchStatus) {
          return a.batchStatus === 'COMPLETED' ? -1 : 1;
        }
        return new Date(b.latestUpdate).getTime() - new Date(a.latestUpdate).getTime();
      });
  }, [allItems, completedItems]);

  // Active standalone batch (when opened via /report-updates/:batchId)
  const selectedStandaloneBatch = useMemo(() => {
    if (!activeRouteBatchId) return null;
    return batches.find((b) => b.batchId === activeRouteBatchId) || null;
  }, [batches, activeRouteBatchId]);

  const filteredStandaloneItems = useMemo(() => {
    if (!selectedStandaloneBatch) return [];
    return selectedStandaloneBatch.items.filter((item) => {
      if (detailFitnessFilter !== 'ALL' && item.fitness !== detailFitnessFilter) return false;
      if (detailSearch.trim()) {
        const q = detailSearch.toLowerCase();
        return (
          item.employeeName.toLowerCase().includes(q) ||
          item.employeeNo.toLowerCase().includes(q) ||
          item.iqamaId.toLowerCase().includes(q) ||
          item.department.toLowerCase().includes(q) ||
          item.clinicName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [selectedStandaloneBatch, detailFitnessFilter, detailSearch]);

  // KPI metrics (completed only)
  const kpis = useMemo(() => {
    const completedBatches = batches.filter((b) => b.batchStatus === 'COMPLETED').length;
    const inProgressBatches = batches.filter((b) => b.batchStatus === 'IN_PROGRESS').length;
    const completedReports = completedItems.length;
    const pdfsReady = completedItems.filter((i) => Boolean(i.fileUrl)).length;
    return { completedBatches, inProgressBatches, completedReports, pdfsReady };
  }, [batches, completedItems]);

  // Filtered batches
  const filteredBatches = useMemo(() => {
    return batches.filter((b) => {
      if (batchStatusFilter !== 'ALL' && b.batchStatus !== batchStatusFilter) return false;
      if (batchSearch.trim()) {
        const q = batchSearch.toLowerCase();
        const matchHeader =
          b.batchId.toLowerCase().includes(q) ||
          b.batchLabel.toLowerCase().includes(q) ||
          b.company.toLowerCase().includes(q) ||
          b.testName.toLowerCase().includes(q) ||
          b.clinics.some((c) => c.toLowerCase().includes(q));
        const matchEmp = b.items.some(
          (i) =>
            i.employeeName.toLowerCase().includes(q) ||
            i.employeeNo.toLowerCase().includes(q) ||
            i.iqamaId.toLowerCase().includes(q)
        );
        return matchHeader || matchEmp;
      }
      return true;
    });
  }, [batches, batchStatusFilter, batchSearch]);

  // Filtered single employees (completed only)
  const filteredEmployees = useMemo(() => {
    return completedItems.filter((i) => {
      if (empFitnessFilter !== 'ALL' && i.fitness !== empFitnessFilter) return false;
      if (empBatchFilter !== 'ALL' && i.batchId !== empBatchFilter) return false;
      if (empSearch.trim()) {
        const q = empSearch.toLowerCase();
        return (
          i.employeeName.toLowerCase().includes(q) ||
          i.employeeNo.toLowerCase().includes(q) ||
          i.iqamaId.toLowerCase().includes(q) ||
          i.batchId.toLowerCase().includes(q) ||
          i.testName.toLowerCase().includes(q) ||
          i.clinicName.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [completedItems, empFitnessFilter, empBatchFilter, empSearch]);

  const formatDate = (iso?: string) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return iso;
    }
  };

  const openCertificate = (item: ReportUpdateItem) => {
    setSelectedCertificate({
      certificateNo: item.reportId || `CERT-${item.employeeNo}`,
      requestId: item.id,
      employeeName: item.employeeName,
      employeeNo: item.employeeNo,
      iqamaId: item.iqamaId,
      nationality: 'Saudi / Expatriate',
      division: item.company,
      department: item.department,
      position: 'Workforce Personnel',
      clinicName: item.clinicName,
      clinicCode: item.clinicCode,
      testName: item.testName,
      sapMaterialCode: item.testId,
      result: item.fitness || 'FIT',
      testDate: item.testDate || new Date().toISOString().slice(0, 10),
      validUntil: item.validUntil || '2028-11-30',
      remarks: item.remarks || 'Medical clearance verified by accredited clinic.',
      examiningPhysician: 'Clinic Medical Officer'
    });
  };

  const openReportPdf = (item: ReportUpdateItem) => {
    setSelectedPdfReport({
      id: item.reportId || item.id,
      employeeName: item.employeeName,
      reportName: item.testName,
      iqamaId: item.iqamaId,
      employeeNo: item.employeeNo,
      issueDate: item.testDate,
      expiryDate: item.validUntil,
      clinicName: item.clinicName,
      fileUrl: item.fileUrl
    });
  };

  const handleExportCsv = (customItems?: ReportUpdateItem[], fileNamePrefix?: string) => {
    const sourceItems =
      customItems ||
      (viewMode === 'employee' ? filteredEmployees : filteredBatches.flatMap((b) => b.items));
    const rows = sourceItems.map((i, idx) => [
      String(idx + 1),
      i.employeeNo,
      i.employeeName,
      i.iqamaId,
      i.costCenter,
      i.fitness === 'ABSENT_NOT_ADDRESSED' ? 'Marked Absent (Did Not Attend)' : formatIssueDate(i.testDate),
      i.clinicName,
      i.requestedBy
    ]);
    const header = [...MONTHLY_REPORT_HEADERS];
    const csv = [header, ...rows]
      .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${fileNamePrefix || 'Monthly_Medical_Report'}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderStatusBadge = (fitness: ReportUpdateItem['fitness']) => {
    if (fitness === 'FIT') {
      return (
        <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#e2f5e8] text-[#17803d]">
          Completed
        </span>
      );
    }
    if (fitness === 'UNFIT' || fitness === 'CONDITIONAL') {
      return (
        <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#fde4e1] text-[#b42318]">
          Not Cleared
        </span>
      );
    }
    if (fitness === 'CONSULTATION_NEEDED') {
      return (
        <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-purple-100 text-purple-800">
          Consultation
        </span>
      );
    }
    if (fitness === 'ABSENT_NOT_ADDRESSED') {
      return (
        <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-200/80 text-slate-700">
          Pending / Absent
        </span>
      );
    }
    return (
      <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-semibold bg-[#fff1d6] text-[#a15c00]">
        Pending
      </span>
    );
  };

  const renderFitnessBadge = (fitness: ReportUpdateItem['fitness']) => {
    if (!fitness) return <span className="text-xs text-slate-400">—</span>;
    if (fitness === 'FIT') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[#e2f5e8] text-[#17803d]">
          Fit
        </span>
      );
    }
    if (fitness === 'CONDITIONAL') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[#fff1d6] text-[#a15c00]">
          Restricted
        </span>
      );
    }
    if (fitness === 'CONSULTATION_NEEDED') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-purple-100 text-purple-800">
          Consultation Needed
        </span>
      );
    }
    if (fitness === 'ABSENT_NOT_ADDRESSED') {
      return (
        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-slate-200/80 text-slate-700">
          Absent / Not Addressed
        </span>
      );
    }
    return (
      <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-[11.5px] font-semibold bg-[#fde4e1] text-[#b42318]">
        Unfit
      </span>
    );
  };

  // ========================================================
  // STANDALONE BATCH REPORT PAGE (/report-updates/:batchId)
  // ========================================================
  if (activeRouteBatchId) {
    return (
      <div className="p-4 lg:p-6 max-w-7xl mx-auto space-y-5 text-slate-900">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => navigate('/report-updates')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs shadow-2xs transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">arrow_back</span>
            <span>Back to Report Updates</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs cursor-pointer transition-colors"
            >
              <span className={`material-symbols-outlined text-[16px] ${refreshing ? 'animate-spin' : ''}`}>
                refresh
              </span>
              <span>Refresh</span>
            </button>
            {selectedStandaloneBatch && (
              <>
                <button
                  type="button"
                  onClick={() => setIsBulkDownloadOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-secondary hover:bg-secondary-hover text-white font-semibold text-xs shadow-xs cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]">folder_zip</span>
                  <span>Bulk Download PDFs</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleExportCsv(filteredStandaloneItems, selectedStandaloneBatch.batchId)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary/90 text-white font-semibold text-xs shadow-xs cursor-pointer transition-colors"
                >
                  <span className="material-symbols-outlined text-[16px]">download</span>
                  <span>Export CSV</span>
                </button>
              </>
            )}
          </div>
        </div>

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
            Loading batch report records...
          </div>
        ) : !selectedStandaloneBatch ? (
          <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3">
            <div className="text-base font-bold text-slate-800">Batch "{activeRouteBatchId}" not found</div>
            <p className="text-xs text-slate-500 m-0">No completed report updates found for this batch.</p>
            <button
              type="button"
              onClick={() => navigate('/report-updates')}
              className="px-4 py-2 rounded-lg bg-secondary text-white font-semibold text-xs cursor-pointer"
            >
              Return to Report Updates
            </button>
          </div>
        ) : (
          <>
            <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-md bg-primary text-white">
                      {selectedStandaloneBatch.batchId}
                    </span>
                    <h1 className="text-lg font-bold text-slate-900 m-0">{selectedStandaloneBatch.testName}</h1>
                    <span
                      className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                        selectedStandaloneBatch.batchStatus === 'COMPLETED'
                          ? 'bg-[#e2f5e8] text-[#17803d]'
                          : 'bg-[#e3eefb] text-[#1d5fa8]'
                      }`}
                    >
                      {selectedStandaloneBatch.batchStatus === 'COMPLETED' ? 'Batch Completed' : 'In Progress'}
                    </span>
                  </div>
                  <div className="text-xs text-slate-500 mt-1">
                    {selectedStandaloneBatch.company} · Clinic:{' '}
                    {selectedStandaloneBatch.clinics.join(', ') || 'Unassigned'} · Updated{' '}
                    {formatDate(selectedStandaloneBatch.latestUpdate)}
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg">
                    {selectedStandaloneBatch.completed} / {selectedStandaloneBatch.total} Completed
                  </span>
                  {selectedStandaloneBatch.fitCount > 0 && (
                    <span className="text-[11px] font-semibold bg-[#e2f5e8] text-[#17803d] px-2 py-0.5 rounded-full">
                      Fit: {selectedStandaloneBatch.fitCount}
                    </span>
                  )}
                  {selectedStandaloneBatch.restrictedCount > 0 && (
                    <span className="text-[11px] font-semibold bg-[#fff1d6] text-[#a15c00] px-2 py-0.5 rounded-full">
                      Restricted: {selectedStandaloneBatch.restrictedCount}
                    </span>
                  )}
                  {selectedStandaloneBatch.unfitCount > 0 && (
                    <span className="text-[11px] font-semibold bg-[#fde4e1] text-[#b42318] px-2 py-0.5 rounded-full">
                      Unfit: {selectedStandaloneBatch.unfitCount}
                    </span>
                  )}
                  <span className="text-[11px] font-semibold text-slate-500 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-full">
                    📄 {selectedStandaloneBatch.pdfCount} PDF{selectedStandaloneBatch.pdfCount === 1 ? '' : 's'}
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <input
                  type="text"
                  placeholder="Search employee name, SAP ID, Iqama, department, clinic..."
                  value={detailSearch}
                  onChange={(e) => setDetailSearch(e.target.value)}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-secondary w-full sm:w-80"
                />
                <select
                  value={detailFitnessFilter}
                  onChange={(e) => setDetailFitnessFilter(e.target.value as any)}
                  className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-700 focus:outline-none focus:border-secondary cursor-pointer"
                >
                  <option value="ALL">All Fitness Results</option>
                  <option value="FIT">Fit</option>
                  <option value="CONDITIONAL">Restricted</option>
                  <option value="UNFIT">Unfit</option>
                  <option value="CONSULTATION_NEEDED">Consultation Needed</option>
                  <option value="ABSENT_NOT_ADDRESSED">Absent / Not Addressed</option>
                </select>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                      <th className="py-2.5 px-4">Employee</th>
                      <th className="py-2.5 px-3">SAP ID</th>
                      <th className="py-2.5 px-3">Iqama Number</th>
                      <th className="py-2.5 px-3">Clinic</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Fitness</th>
                      <th className="py-2.5 px-3">Report Date</th>
                      <th className="py-2.5 px-4 text-right">Certificate &amp; Report</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStandaloneItems.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-10 text-center text-slate-500 text-xs">
                          No matching employee records found.
                        </td>
                      </tr>
                    ) : (
                      filteredStandaloneItems.map((item) => (
                        <tr key={item.id} className="hover:bg-[#FFF3EA]/40 transition-colors">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">{item.employeeName}</div>
                            <div className="text-[11px] text-slate-500">{item.department}</div>
                          </td>
                          <td className="py-3 px-3 font-mono font-semibold text-slate-800">{item.employeeNo}</td>
                          <td className="py-3 px-3 font-mono text-slate-600">{item.iqamaId}</td>
                          <td className="py-3 px-3 text-slate-700">{item.clinicName}</td>
                          <td className="py-3 px-3">{renderStatusBadge(item.fitness)}</td>
                          <td className="py-3 px-3">{renderFitnessBadge(item.fitness)}</td>
                          <td className="py-3 px-3 text-slate-600">{formatDate(item.testDate)}</td>
                          <td className="py-3 px-4 text-right">
                            <div className="inline-flex items-center gap-1.5 justify-end">
                              <button
                                type="button"
                                onClick={() => openCertificate(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-[#FFF3EA] text-slate-700 hover:text-secondary font-semibold text-[11.5px] cursor-pointer transition-colors"
                              >
                                <span className="material-symbols-outlined text-[14px]">workspace_premium</span>
                                <span>Certificate</span>
                              </button>
                              {item.fileUrl ? (
                                <button
                                  type="button"
                                  onClick={() => openReportPdf(item)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-secondary hover:bg-secondary-hover text-white font-semibold text-[11.5px] cursor-pointer transition-colors"
                                >
                                  <span className="material-symbols-outlined text-[14px]">picture_as_pdf</span>
                                  <span>Open Report</span>
                                </button>
                              ) : (
                                <span className="text-[11px] text-slate-400 italic px-1">No PDF</span>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {selectedPdfReport && (
          <PdfReportViewerModal
            report={selectedPdfReport}
            onClose={() => setSelectedPdfReport(null)}
          />
        )}

        {selectedCertificate && (
          <CertificateModal
            certificate={selectedCertificate}
            onClose={() => setSelectedCertificate(null)}
          />
        )}

        {selectedStandaloneBatch && (
          <BulkPdfDownloadModal
            isOpen={isBulkDownloadOpen}
            onClose={() => setIsBulkDownloadOpen(false)}
            defaultBatchId={selectedStandaloneBatch.batchId}
            scopedBatchLabel={`${selectedStandaloneBatch.batchId} · ${selectedStandaloneBatch.testName}`}
            scopedEmployees={selectedStandaloneBatch.items.map((item) => ({
              id: item.id,
              employeeNo: item.employeeNo,
              name: item.employeeName,
              iqamaId: item.iqamaId,
              department: item.department
            }))}
          />
        )}
      </div>
    );
  }

  return (
    <div className="p-4 lg:p-6 max-w-7xl mx-auto space-y-5 text-slate-900">
      {/* Header Card */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold text-slate-900 m-0">Report Updates</h1>
            <p className="text-xs text-slate-500 mt-0.5 m-0">
              Live clinic clearance updates for HR &amp; Procurement — view completed batches or individual employee reports
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => loadData(true)}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs cursor-pointer transition-colors"
            >
              <span className={`material-symbols-outlined text-[16px] ${refreshing ? 'animate-spin' : ''}`}>
                refresh
              </span>
              <span>Refresh</span>
            </button>
            <button
              type="button"
              onClick={() => setIsMonthlyReportOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-primary font-semibold text-xs shadow-2xs cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-[16px] text-secondary">table_view</span>
              <span>Monthly Report</span>
            </button>
            <button
              type="button"
              onClick={() => setIsBulkDownloadOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-secondary hover:bg-secondary-hover text-white font-semibold text-xs shadow-xs cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]">folder_zip</span>
              <span>Bulk Download PDFs</span>
            </button>
            <button
              type="button"
              onClick={() => handleExportCsv()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary hover:bg-primary/90 text-white font-semibold text-xs shadow-xs cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]">download</span>
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* 4 Summary KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Completed Batches</div>
            <div className="text-2xl font-bold text-emerald-700 mt-1">{kpis.completedBatches}</div>
          </div>
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">In-Progress Batches</div>
            <div className="text-2xl font-bold text-secondary mt-1">{kpis.inProgressBatches}</div>
          </div>
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Completed Reports</div>
            <div className="text-2xl font-bold text-primary mt-1">{kpis.completedReports}</div>
          </div>
          <div className="bg-slate-50 border border-slate-200/80 rounded-xl p-3.5">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">PDFs Available</div>
            <div className="text-2xl font-bold text-slate-800 mt-1">{kpis.pdfsReady}</div>
          </div>
        </div>

        {/* View Switcher Tabs: Batch-Wise vs Single Employee-Wise */}
        <div className="flex items-center gap-2 flex-wrap pt-3 border-t border-slate-200">
          <button
            type="button"
            onClick={() => setViewMode('batch')}
            className={`inline-flex items-center gap-2 py-2 px-4 rounded-xl text-xs font-semibold cursor-pointer transition-all ${
              viewMode === 'batch'
                ? 'bg-primary text-white shadow-xs'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-primary'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">inventory_2</span>
            <span>Batch-Wise Updates</span>
            <span
              className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                viewMode === 'batch' ? 'bg-secondary text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {batches.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setViewMode('employee')}
            className={`inline-flex items-center gap-2 py-2 px-4 rounded-xl text-xs font-semibold cursor-pointer transition-all ${
              viewMode === 'employee'
                ? 'bg-primary text-white shadow-xs'
                : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-primary'
            }`}
          >
            <span className="material-symbols-outlined text-[18px]">person</span>
            <span>Single Employee-Wise</span>
            <span
              className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                viewMode === 'employee' ? 'bg-secondary text-white' : 'bg-slate-200 text-slate-700'
              }`}
            >
              {completedItems.length}
            </span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
          Loading latest clinic report updates...
        </div>
      ) : viewMode === 'batch' ? (
        /* ========================================================
           TAB 1: BATCH-WISE REPORT UPDATES (Click to Open Page)
           ======================================================== */
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 shadow-2xs">
            <div className="flex items-center gap-1.5 flex-wrap">
              {(
                [
                  { id: 'ALL', label: `All Batches (${batches.length})` },
                  { id: 'COMPLETED', label: `Fully Completed (${kpis.completedBatches})` },
                  { id: 'IN_PROGRESS', label: `Partially Completed (${kpis.inProgressBatches})` }
                ] as const
              ).map((pill) => (
                <button
                  key={pill.id}
                  type="button"
                  onClick={() => setBatchStatusFilter(pill.id)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold cursor-pointer transition-colors border ${
                    batchStatusFilter === pill.id
                      ? 'bg-secondary text-white border-secondary'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {pill.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <input
                type="text"
                placeholder="Search batch ID, test, clinic, or employee..."
                value={batchSearch}
                onChange={(e) => setBatchSearch(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-secondary w-72"
              />
            </div>
          </div>

          {filteredBatches.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-500">
              No batches match the current filters.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredBatches.map((batch) => (
                <div
                  key={batch.batchId}
                  onClick={() => {
                    setDetailSearch('');
                    setDetailFitnessFilter('ALL');
                    navigate(`/report-updates/${encodeURIComponent(batch.batchId)}`);
                  }}
                  className="bg-white border border-slate-200 hover:border-secondary hover:bg-[#FFF3EA]/30 rounded-2xl p-4 shadow-2xs flex flex-col md:flex-row md:items-center justify-between gap-3 cursor-pointer transition-all group"
                >
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-primary/10 text-primary group-hover:bg-primary group-hover:text-white transition-colors">
                        {batch.batchId}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900 group-hover:text-secondary transition-colors m-0">
                        {batch.testName}
                      </h3>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full ${
                          batch.batchStatus === 'COMPLETED'
                            ? 'bg-[#e2f5e8] text-[#17803d]'
                            : 'bg-[#e3eefb] text-[#1d5fa8]'
                        }`}
                      >
                        {batch.batchStatus === 'COMPLETED' ? 'Batch Completed' : 'In Progress'}
                      </span>
                    </div>
                    <div className="text-xs text-slate-500 mt-1">
                      {batch.company} · Clinic: {batch.clinics.join(', ') || 'Unassigned'} · Updated{' '}
                      {formatDate(batch.latestUpdate)}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded-lg">
                      {batch.completed} / {batch.total} Completed
                    </span>
                    {batch.fitCount > 0 && (
                      <span className="text-[11px] font-semibold bg-[#e2f5e8] text-[#17803d] px-2 py-0.5 rounded-full">
                        Fit: {batch.fitCount}
                      </span>
                    )}
                    {batch.restrictedCount > 0 && (
                      <span className="text-[11px] font-semibold bg-[#fff1d6] text-[#a15c00] px-2 py-0.5 rounded-full">
                        Restricted: {batch.restrictedCount}
                      </span>
                    )}
                    {batch.unfitCount > 0 && (
                      <span className="text-[11px] font-semibold bg-[#fde4e1] text-[#b42318] px-2 py-0.5 rounded-full">
                        Unfit: {batch.unfitCount}
                      </span>
                    )}
                    <span className="text-[11px] font-semibold text-slate-500 bg-slate-50 border border-slate-200 px-2 py-0.5 rounded-full">
                      📄 {batch.pdfCount} PDF{batch.pdfCount === 1 ? '' : 's'}
                    </span>
                    <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 group-hover:bg-secondary text-slate-700 group-hover:text-white font-semibold text-xs transition-colors whitespace-nowrap ml-1">
                      <span>Open</span>
                      <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* ========================================================
           TAB 2: SINGLE EMPLOYEE-WISE REPORT UPDATES
           ======================================================== */
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl p-3.5 grid grid-cols-1 sm:grid-cols-3 gap-3 shadow-2xs">
            <input
              type="text"
              placeholder="Search name, SAP ID, Iqama, clinic..."
              value={empSearch}
              onChange={(e) => setEmpSearch(e.target.value)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs text-slate-800 focus:outline-none focus:border-secondary"
            />
            <select
              value={empFitnessFilter}
              onChange={(e) => setEmpFitnessFilter(e.target.value as any)}
              className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:border-secondary cursor-pointer"
            >
              <option value="ALL">All Fitness Results</option>
              <option value="FIT">Fit</option>
              <option value="CONDITIONAL">Restricted</option>
              <option value="UNFIT">Unfit</option>
              <option value="CONSULTATION_NEEDED">Consultation Needed</option>
              <option value="ABSENT_NOT_ADDRESSED">Absent / Not Addressed</option>
            </select>
            <SearchableSelect
              value={empBatchFilter}
              onChange={setEmpBatchFilter}
              searchPlaceholder="Search batch ID or test..."
              options={[
                { value: 'ALL', label: `All Batches (${batches.length})` },
                ...batches.map((b) => ({
                  value: b.batchId,
                  label: `${b.batchId} — ${b.testName} (${b.completed}/${b.total})`
                }))
              ]}
              className="w-full bg-slate-50 border border-slate-200 rounded-lg px-3 py-2 text-xs font-semibold text-slate-700 focus:outline-none focus:border-secondary"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold">
                    <th className="py-2.5 px-4">Employee</th>
                    <th className="py-2.5 px-3">SAP ID</th>
                    <th className="py-2.5 px-3">Iqama Number</th>
                    <th className="py-2.5 px-3">Batch</th>
                    <th className="py-2.5 px-3">Medical Test</th>
                    <th className="py-2.5 px-3">Clinic</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3">Fitness</th>
                    <th className="py-2.5 px-3">Report Date</th>
                    <th className="py-2.5 px-4 text-right">Certificate &amp; Report</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEmployees.length === 0 ? (
                    <tr>
                      <td colSpan={10} className="py-10 text-center text-slate-500 text-sm">
                        No employee report updates found.
                      </td>
                    </tr>
                  ) : (
                    filteredEmployees.map((item) => (
                      <tr key={item.id} className="hover:bg-[#FFF3EA]/40 transition-colors">
                        <td className="py-3 px-4">
                          <div className="font-bold text-slate-900">{item.employeeName}</div>
                          <div className="text-[11px] text-slate-500">{item.department}</div>
                        </td>
                        <td className="py-3 px-3 font-mono font-semibold text-slate-800">{item.employeeNo}</td>
                        <td className="py-3 px-3 font-mono text-slate-600">{item.iqamaId}</td>
                        <td className="py-3 px-3">
                          <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded bg-slate-100 text-primary">
                            {item.batchId}
                          </span>
                        </td>
                        <td className="py-3 px-3 text-slate-700">{item.testName}</td>
                        <td className="py-3 px-3 text-slate-700">{item.clinicName}</td>
                        <td className="py-3 px-3">{renderStatusBadge(item.fitness)}</td>
                        <td className="py-3 px-3">{renderFitnessBadge(item.fitness)}</td>
                        <td className="py-3 px-3 text-slate-600 whitespace-nowrap">{formatDate(item.testDate)}</td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5 justify-end">
                            <button
                              type="button"
                              onClick={() => openCertificate(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 bg-white hover:bg-[#FFF3EA] text-slate-700 hover:text-secondary font-semibold text-[11.5px] cursor-pointer transition-colors"
                            >
                              <span className="material-symbols-outlined text-[14px]">workspace_premium</span>
                              <span>Certificate</span>
                            </button>
                            {item.fileUrl ? (
                              <button
                                type="button"
                                onClick={() => openReportPdf(item)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-secondary hover:bg-secondary-hover text-white font-semibold text-[11.5px] cursor-pointer transition-colors"
                              >
                                <span className="material-symbols-outlined text-[14px]">picture_as_pdf</span>
                                <span>Open Report</span>
                              </button>
                            ) : (
                              <span className="text-[11px] text-slate-400 italic px-1">No PDF</span>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Embedded PDF Report Viewer Modal */}
      {selectedPdfReport && (
        <PdfReportViewerModal
          report={selectedPdfReport}
          onClose={() => setSelectedPdfReport(null)}
        />
      )}

      {/* Official Certificate Modal */}
      {selectedCertificate && (
        <CertificateModal
          certificate={selectedCertificate}
          onClose={() => setSelectedCertificate(null)}
        />
      )}

      {/* Bulk PDF Reports Download Modal */}
      <BulkPdfDownloadModal
        isOpen={isBulkDownloadOpen}
        onClose={() => setIsBulkDownloadOpen(false)}
      />

      {/* Monthly Medical Report Modal */}
      <MonthlyReportModal
        isOpen={isMonthlyReportOpen}
        onClose={() => setIsMonthlyReportOpen(false)}
      />
    </div>
  );
};
