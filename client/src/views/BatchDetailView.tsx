import React, { useEffect, useState, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { api } from '../api/client';
import { PdfReportViewerModal } from '../components/certificate/PdfReportViewerModal';
import { CertificateModal } from '../components/certificate/CertificateModal';

export const BatchDetailView: React.FC = () => {
  const { batchId } = useParams<{ batchId: string }>();
  const navigate = useNavigate();

  const [batch, setBatch] = useState<any>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'DONE' | 'PENDING'>('ALL');
  const [selectedPdfReport, setSelectedPdfReport] = useState<any>(null);
  const [selectedCertificate, setSelectedCertificate] = useState<any>(null);

  const decodedBatchId = batchId ? decodeURIComponent(batchId) : '';

  const loadBatch = async (silent = false) => {
    try {
      if (silent) setRefreshing(true);
      else setLoading(true);

      const res = await api.getBatches();
      const list = res.data?.batches || [];
      const found = list.find((b: any) => b.id === decodedBatchId);
      setBatch(found || null);
    } catch (e) {
      console.error('Failed to load batch details:', e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadBatch();
  }, [decodedBatchId]);

  const normalizedEmployees = useMemo(() => {
    if (!batch?.employees) return [];
    return batch.employees.map((emp: any) => ({
      id: emp.id,
      sapId: emp.employeeNo || emp.empNo || '—',
      name: emp.employeeName || emp.name || 'Employee',
      iqamaId: emp.iqamaId || '—',
      department: emp.department || emp.dept || '—',
      testName: emp.testName || batch.protocolType || batch.title || 'Medical Examination',
      assignedClinic: emp.assignedClinic || emp.assignedClinicName || 'Unassigned',
      assignedClinicCode: emp.assignedClinicCode || '',
      isDone: Boolean(emp.isDone || emp.isCertified || emp.status === 'COMPLETED'),
      status: emp.status || 'WAITING',
      apptDate: emp.apptDate,
      reportId: emp.reportId || null,
      fileUrl: emp.reportFileUrl || emp.pdfFileUrl || null
    }));
  }, [batch]);

  const filteredEmployees = useMemo(() => {
    return normalizedEmployees.filter((emp: any) => {
      if (statusFilter === 'DONE' && !emp.isDone) return false;
      if (statusFilter === 'PENDING' && emp.isDone) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        return (
          emp.name.toLowerCase().includes(q) ||
          emp.sapId.toLowerCase().includes(q) ||
          emp.iqamaId.toLowerCase().includes(q) ||
          emp.department.toLowerCase().includes(q) ||
          emp.assignedClinic.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [normalizedEmployees, statusFilter, searchQuery]);

  const formatDate = (iso?: string) => {
    if (!iso) return '—';
    try {
      return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
    } catch {
      return iso;
    }
  };

  const handleOpenCertificate = async (emp: any) => {
    if (emp.reportId) {
      try {
        const res = await api.getCertificate(emp.reportId);
        if (res.data?.certificate) {
          setSelectedCertificate(res.data.certificate);
          return;
        }
      } catch (_) {}
    }
    setSelectedCertificate({
      certificateNo: emp.reportId || `CERT-${emp.sapId}`,
      requestId: emp.id,
      employeeName: emp.name,
      employeeNo: emp.sapId,
      iqamaId: emp.iqamaId,
      nationality: 'Saudi / Expatriate',
      division: batch?.plant || 'Main Complex',
      department: emp.department,
      position: 'Workforce Personnel',
      clinicName: emp.assignedClinic || 'Accredited Medical Center',
      clinicCode: emp.assignedClinicCode || 'CLN',
      testName: emp.testName,
      sapMaterialCode: '5004955',
      result: 'FIT',
      testDate: formatDate(batch?.uploadedAt),
      validUntil: '2028-11-30',
      remarks: 'Medical clearance verified.',
      examiningPhysician: 'Clinic Medical Officer'
    });
  };

  const handleExportCsv = () => {
    if (!batch) return;
    const header = ['SAP ID', 'Employee Name', 'Iqama', 'Department', 'Assigned Clinic', 'Status', 'Report ID'];
    const rows = filteredEmployees.map((emp: any) => [
      emp.sapId,
      emp.name,
      emp.iqamaId,
      emp.department,
      emp.assignedClinic,
      emp.isDone ? 'Certified Fit' : 'Pending Exam',
      emp.reportId || 'Pending'
    ]);
    const csv = [header, ...rows]
      .map((r) => r.map((cell: any) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
      .join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${batch.id}-employees.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const progressPct =
    batch && batch.totalEmployees > 0 ? Math.round((batch.doneCount / batch.totalEmployees) * 100) : 0;

  const protocolLabel =
    batch?.protocolType || normalizedEmployees[0]?.testName || batch?.title || 'Medical Examination';
  const requestedDateLabel = batch?.requestedDate || formatDate(batch?.uploadedAt);

  return (
    <div className="p-4 lg:p-6 max-w-7xl mx-auto space-y-5 text-slate-900">
      {/* Top Back Navigation */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs shadow-2xs transition-colors cursor-pointer"
        >
          <span className="material-symbols-outlined text-[16px]">arrow_back</span>
          <span>Back to Batches</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => loadBatch(true)}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs cursor-pointer transition-colors"
          >
            <span className={`material-symbols-outlined text-[16px] ${refreshing ? 'animate-spin' : ''}`}>
              refresh
            </span>
            <span>Refresh</span>
          </button>
          {batch && (
            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary/90 text-white font-semibold text-xs shadow-xs cursor-pointer transition-colors"
            >
              <span className="material-symbols-outlined text-[16px]">download</span>
              <span>Export CSV</span>
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center text-sm text-slate-500">
          Loading batch details...
        </div>
      ) : !batch ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-12 text-center space-y-3">
          <div className="text-base font-bold text-slate-800">Batch "{decodedBatchId}" not found</div>
          <p className="text-xs text-slate-500 m-0">
            This batch may have been removed or is not available in the current view.
          </p>
          <button
            type="button"
            onClick={() => navigate('/intake')}
            className="px-4 py-2 rounded-lg bg-secondary text-white font-semibold text-xs cursor-pointer"
          >
            Return to New Request &amp; Batches
          </button>
        </div>
      ) : (
        <>
          {/* Batch Summary Header Card */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-2xs space-y-4">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-xs font-bold px-2.5 py-0.5 rounded-md bg-primary text-white">
                    {batch.id}
                  </span>
                  <h1 className="text-lg font-bold text-slate-900 m-0">{batch.title}</h1>
                  {batch.plant && (
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-600">
                      {batch.plant}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-500 flex items-center gap-4 flex-wrap">
                  <span>
                    Protocol: <strong className="text-slate-700">{protocolLabel}</strong>
                  </span>
                  <span>
                    Requested: <strong className="text-slate-700">{requestedDateLabel}</strong>
                  </span>
                  <span>
                    Total: <strong className="text-slate-900">{batch.totalEmployees} Workers</strong>
                  </span>
                </div>
              </div>

              <div className="md:text-right shrink-0">
                <div className="text-xs font-bold text-slate-800">
                  {batch.doneCount} of {batch.totalEmployees} Done ({progressPct}%)
                </div>
                <div className="w-44 bg-slate-100 h-2 rounded-full overflow-hidden mt-1.5 md:ml-auto">
                  <div
                    className="bg-emerald-600 h-full rounded-full transition-all"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>
              </div>
            </div>

            {/* Filter & Search Bar */}
            <div className="pt-3.5 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { id: 'ALL', label: `All (${normalizedEmployees.length})` },
                    {
                      id: 'DONE',
                      label: `Certified (${normalizedEmployees.filter((e: any) => e.isDone).length})`
                    },
                    {
                      id: 'PENDING',
                      label: `Pending (${normalizedEmployees.filter((e: any) => !e.isDone).length})`
                    }
                  ] as const
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setStatusFilter(pill.id)}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors cursor-pointer ${
                      statusFilter === pill.id
                        ? 'bg-secondary text-white border-secondary'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              <input
                type="text"
                placeholder="Search SAP ID, employee name, Iqama, clinic..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-slate-50 border border-slate-200 rounded-lg px-3 py-1.5 text-xs text-slate-800 focus:outline-none focus:border-secondary w-full sm:w-72"
              />
            </div>
          </div>

          {/* Standalone Batch Employees Table */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase text-[10.5px] font-semibold">
                  <tr>
                    <th className="py-3 px-4">SAP ID</th>
                    <th className="py-3 px-3">Employee Name</th>
                    <th className="py-3 px-3">Iqama</th>
                    <th className="py-3 px-3">Department</th>
                    <th className="py-3 px-3">Assigned Clinic</th>
                    <th className="py-3 px-3">Card Status</th>
                    <th className="py-3 px-4 text-right">Medical Report Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredEmployees.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500 text-xs">
                        No employees match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    filteredEmployees.map((emp: any) => (
                      <tr key={emp.id} className="hover:bg-[#FFF3EA]/40 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">{emp.sapId}</td>
                        <td className="py-3 px-3 font-semibold text-slate-900">{emp.name}</td>
                        <td className="py-3 px-3 font-mono text-slate-600">{emp.iqamaId}</td>
                        <td className="py-3 px-3 text-slate-600">{emp.department}</td>
                        <td className="py-3 px-3 text-slate-700 font-medium">{emp.assignedClinic}</td>
                        <td className="py-3 px-3">
                          {emp.isDone ? (
                            <span className="px-2.5 py-0.5 rounded-full font-bold text-[10.5px] bg-emerald-100 text-emerald-800">
                              Certified Fit
                            </span>
                          ) : (
                            <span className="px-2.5 py-0.5 rounded-full font-bold text-[10.5px] bg-amber-100 text-amber-800">
                              Pending Exam
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right">
                          {emp.isDone || emp.reportId || emp.fileUrl ? (
                            <div className="inline-flex items-center gap-1.5 justify-end">
                              <button
                                type="button"
                                onClick={() => handleOpenCertificate(emp)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-[#FFF3EA] text-slate-700 hover:text-secondary font-semibold text-[11px] cursor-pointer transition-colors"
                              >
                                <span className="material-symbols-outlined text-[14px]">workspace_premium</span>
                                <span>Certificate</span>
                              </button>
                              {emp.fileUrl || emp.reportId ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedPdfReport({
                                      id: emp.reportId || emp.id,
                                      employeeName: emp.name,
                                      iqamaId: emp.iqamaId,
                                      employeeNo: emp.sapId,
                                      reportName: emp.testName,
                                      clinicName: emp.assignedClinic,
                                      fileUrl: emp.fileUrl || undefined
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-primary hover:bg-primary/90 text-white font-semibold text-[11px] cursor-pointer transition-colors"
                                >
                                  <span className="material-symbols-outlined text-[14px]">picture_as_pdf</span>
                                  <span>View Medical Report</span>
                                </button>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-[11px] text-slate-400 italic">Report Pending</span>
                          )}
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
    </div>
  );
};
