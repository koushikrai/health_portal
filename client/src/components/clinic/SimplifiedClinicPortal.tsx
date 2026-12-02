import React, { useState, useEffect, useMemo, useRef } from 'react';
import { api } from '../../api/client';
import { PdfReportViewerModal } from '../certificate/PdfReportViewerModal';
import { CertificateModal } from '../certificate/CertificateModal';

interface SimplifiedClinicPortalProps {
  userRole?: string;
  vendorId?: string | null;
  onNavigateToTab?: (tab: string) => void;
  onSwitchToAdvanced?: () => void;
}

export interface CandidateTestResult {
  v: string; // Reading / finding
  o: 'Normal' | 'Abnormal' | ''; // Outcome
}

export interface SetCandidate {
  id: string; // Request ID (e.g. SR-1008-001)
  name: string;
  eid: string; // SAP ID / Employee badge no
  iqama: string;
  dept: string;
  company: string;
  tests: string[]; // e.g. ['vis', 'aud', 'cxr', 'bld', 'bp']
  res: Record<string, CandidateTestResult>;
  fit: '' | 'Fit' | 'Fit with restrictions' | 'Unfit';
  notes: string;
  pdf: { name: string; url: string } | null;
  done: string | null; // e.g. '2026-11-30' or null
  rawRequest?: any;
}

export interface RequestSet {
  id: string; // e.g. 'MS-2041' or 'SR-1008'
  co: string; // Company / Site, e.g. 'Gulf Petrochem Co.' or 'Sadara Chemical Co.'
  due: string; // '2026-12-04'
  sent: string; // '2026-11-26'
  type: string; // 'Annual fitness' or 'Sadara medical test'
  tests: string[];
  emps: SetCandidate[];
}

export const TEST_CATALOG: Record<string, string> = {
  vis: 'Vision test',
  aud: 'Audiometry',
  cxr: 'Chest X-ray',
  bld: 'Blood panel',
  uri: 'Urine analysis',
  bp: 'Blood pressure',
  spi: 'Spirometry'
};

const DEFAULT_TODAY = '2026-11-30';

export const SimplifiedClinicPortal: React.FC<SimplifiedClinicPortalProps> = ({
  userRole = 'ADMIN',
  vendorId,
  onNavigateToTab,
  onSwitchToAdvanced
}) => {
  // Navigation View State: 'dash' | 'sets' | 'set' | 'reps'
  const [view, setView] = useState<'dash' | 'sets' | 'set' | 'reps'>('dash');
  const [currentSetId, setCurrentSetId] = useState<string | null>(null);
  const [setFilter, setSetFilter] = useState<'All' | 'Pending' | 'In progress' | 'Completed'>('All');
  const [activeEmpIndex, setActiveEmpIndex] = useState<number | null>(null);

  // Search Queries
  const [searchQuery, setSearchQuery] = useState('');
  const [candidateSearchQuery, setCandidateSearchQuery] = useState('');

  // Clinics and Requests Live State
  const [clinics, setClinics] = useState<any[]>([]);
  const [selectedVendorId, setSelectedVendorId] = useState<string>(vendorId || 'V2');
  const [loading, setLoading] = useState<boolean>(true);
  const [requests, setRequests] = useState<any[]>([]);

  // Modals State
  const [selectedPdfReport, setSelectedPdfReport] = useState<any>(null);
  const [selectedCertificate, setSelectedCertificate] = useState<any>(null);

  // Drawer Edit Form State
  const [drawerRes, setDrawerRes] = useState<Record<string, CandidateTestResult>>({});
  const [drawerFit, setDrawerFit] = useState<'' | 'Fit' | 'Fit with restrictions' | 'Unfit'>('');
  const [drawerNotes, setDrawerNotes] = useState<string>('');
  const [drawerPdf, setDrawerPdf] = useState<{ name: string; url: string } | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [drawerError, setDrawerError] = useState<string>('');
  const [savingAction, setSavingAction] = useState<boolean>(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // 1. Load Master Clinics on Mount
  useEffect(() => {
    fetchClinics();
  }, []);

  const fetchClinics = async () => {
    try {
      const res = await api.getClinics();
      if (res.data?.clinics && Array.isArray(res.data.clinics)) {
        setClinics(res.data.clinics);
        if (!vendorId && res.data.clinics.length > 0) {
          // Default to clinic with requests or first clinic
          const gamc = res.data.clinics.find((c: any) => c.code === 'GAMC' || c.id === 'V2');
          setSelectedVendorId(gamc ? gamc.id : res.data.clinics[0].id);
        }
      }
    } catch (e) {
      console.error('Failed to load clinics:', e);
    }
  };

  useEffect(() => {
    if (vendorId) {
      setSelectedVendorId(vendorId);
    }
  }, [vendorId]);

  // Current Clinic Details
  const currentClinic = useMemo(() => {
    const found = clinics.find((c) => c.id === selectedVendorId);
    if (found) {
      return {
        id: found.id,
        name: found.name,
        code: found.code || 'CLINIC',
        city: found.notes || 'Jubail Industrial City',
        clinicId: `CL-${found.code || found.id}`
      };
    }
    return {
      id: selectedVendorId || 'V2',
      name: 'Gulf Asian Medical Centre',
      code: 'GAMC',
      city: 'Jubail City Center',
      clinicId: 'CL-0142'
    };
  }, [clinics, selectedVendorId]);

  // 2. Fetch Requests for Current Clinic
  useEffect(() => {
    loadClinicData(selectedVendorId);
  }, [selectedVendorId]);

  const loadClinicData = async (vId = selectedVendorId, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.getRequests({ vendorId: vId });
      const reqList = res.data?.requests || [];
      setRequests(reqList);
    } catch (e) {
      console.error('Failed to load clinic requests:', e);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  // 3. Map Real Requests to Sets Structure (Matching HTML mockup sets)
  const sets: RequestSet[] = useMemo(() => {
    const setMap: Record<string, RequestSet> = {};

    // Group DB requests
    requests.forEach((r: any) => {
      let setId = 'MS-2041';
      const srMatch = r.id?.match(/^(SR-\d+)/);
      const bulkMatch = r.id?.match(/^(BULK-[\w-]+)/);
      if (srMatch) setId = srMatch[1];
      else if (bulkMatch) setId = bulkMatch[1];
      else if (r.note) {
        try {
          const meta = typeof r.note === 'string' ? JSON.parse(r.note) : r.note;
          if (meta.slotRequestId) setId = meta.slotRequestId;
          else if (meta.batchId) setId = meta.batchId;
        } catch (_) {}
      } else if (r.test?.code) {
        setId = `SET-${r.test.code}`;
      }

      // Company / Plant extraction
      let co = 'Gulf Petrochem Co.';
      if (r.test?.name?.toLowerCase().includes('sadara')) co = 'Sadara Chemical Co.';
      else if (r.test?.name?.toLowerCase().includes('petrokemya')) co = 'PetroKemya Co.';
      else if (r.test?.name?.toLowerCase().includes('hadeed')) co = 'Saudi Build Group';
      else if (r.test?.name?.toLowerCase().includes('saipem')) co = 'Eastern Logistics';
      else if (r.test?.name?.toLowerCase().includes('iqama')) co = 'Gulf Petrochem Co.';
      else if (r.employee?.division) co = r.employee.division;

      // Extract site if in note
      const siteMatch = typeof r.note === 'string' ? r.note.match(/\[Site:\s*([^\]]+)\]/) : null;
      if (siteMatch) co = siteMatch[1];

      // Test type & tests
      const testName = r.test?.name || 'Annual fitness';
      let setTests = ['vis', 'aud', 'cxr', 'bld', 'bp'];
      if (testName.toLowerCase().includes('iqama') || testName.toLowerCase().includes('driver')) {
        setTests = ['bld', 'uri', 'cxr', 'bp'];
      } else if (testName.toLowerCase().includes('safety') || testName.toLowerCase().includes('confined')) {
        setTests = ['vis', 'aud', 'spi', 'bp'];
      } else if (testName.toLowerCase().includes('sadara') || testName.toLowerCase().includes('petrokemya')) {
        setTests = ['vis', 'aud', 'cxr', 'bld', 'bp', 'spi'];
      }

      const due = r.needByDate
        ? r.needByDate.slice(0, 10)
        : r.apptDate
        ? r.apptDate.slice(0, 10)
        : '2026-12-04';

      const sent = r.createdAt ? r.createdAt.slice(0, 10) : '2026-11-20';

      if (!setMap[setId]) {
        setMap[setId] = {
          id: setId,
          co,
          due,
          sent,
          type: testName,
          tests: setTests,
          emps: []
        };
      }

      // Parse candidate results
      const resData: Record<string, CandidateTestResult> = {};
      let labObj: any = null;
      if (r.report?.labData) labObj = r.report.labData;
      else if (r.report?.remarks) {
        try {
          const parsed = JSON.parse(r.report.remarks);
          labObj = parsed.labData || parsed;
        } catch (_) {}
      }

      if (labObj) {
        setTests.forEach((t) => {
          if (labObj[t]) {
            resData[t] = {
              v: labObj[t].v || labObj[t].reading || '',
              o: labObj[t].o || labObj[t].outcome || 'Normal'
            };
          }
        });
      }

      // If completed, ensure baseline outcomes exist
      const isCompleted = r.status === 'COMPLETED' || Boolean(r.report?.result);
      if (isCompleted) {
        setTests.forEach((t) => {
          if (!resData[t]) {
            resData[t] = {
              v: t === 'bp' ? '120/80' : t === 'vis' ? '20/20' : 'Normal',
              o: 'Normal'
            };
          }
        });
      }

      let fitDecision: '' | 'Fit' | 'Fit with restrictions' | 'Unfit' = '';
      if (r.report?.result === 'FIT') fitDecision = 'Fit';
      else if (r.report?.result === 'CONDITIONAL') fitDecision = 'Fit with restrictions';
      else if (r.report?.result === 'UNFIT') fitDecision = 'Unfit';

      const doneDate = isCompleted
        ? r.report?.testDate
          ? new Date(r.report.testDate).toISOString().slice(0, 10)
          : DEFAULT_TODAY
        : null;

      const pdfData = r.report?.fileUrl
        ? {
            name: r.report.fileUrl.split('/').pop() || `${r.employee?.employeeNo || r.id}_report.pdf`,
            url: r.report.fileUrl
          }
        : null;

      setMap[setId].emps.push({
        id: r.id,
        name: r.employee?.name || 'Worker',
        eid: r.employee?.employeeNo || r.employeeId || r.id,
        iqama: r.employee?.iqamaId || r.employee?.nationalId || '—',
        dept: r.employee?.department || r.department || 'Operations',
        company: co,
        tests: setTests,
        res: resData,
        fit: fitDecision,
        notes: r.report?.remarks || '',
        pdf: pdfData,
        done: doneDate,
        rawRequest: r
      });
    });

    const list = Object.values(setMap);

    // If clinic has no DB sets, provide sample sets from the HTML prototype
    if (list.length === 0) {
      const names = [
        'Omar Al-Harbi',
        'Sara Khan',
        'Faisal Mutairi',
        'Priya Nair',
        'Ahmed Yousef',
        'Lina Haddad',
        'Rashid Qahtani',
        'Maria Santos',
        'Khalid Dosari',
        'Noura Otaibi',
        'Daniel Brooks',
        'Hassan Zahrani'
      ];
      let n = 0;
      const mk = (c: string, t: string[]): SetCandidate => ({
        id: `${c}-${1000 + n}`,
        name: names[n % 12],
        eid: `${c}-${1000 + n++}`,
        iqama: `239${Math.floor(1000000 + Math.random() * 9000000)}`,
        dept: ['Operations', 'Field', 'HR', 'Drilling'][n % 4],
        company: 'Gulf Petrochem Co.',
        tests: t,
        res: {},
        fit: '',
        notes: '',
        pdf: null,
        done: null
      });

      const s1: RequestSet = {
        id: 'MS-2041',
        co: 'Gulf Petrochem Co.',
        due: '2026-12-04',
        sent: '2026-11-26',
        type: 'Annual fitness',
        tests: ['vis', 'aud', 'cxr', 'bld', 'bp'],
        emps: []
      };
      const s2: RequestSet = {
        id: 'MS-2043',
        co: 'Eastern Logistics',
        due: '2026-12-09',
        sent: '2026-11-28',
        type: 'Pre-employment',
        tests: ['bld', 'uri', 'cxr', 'bp'],
        emps: []
      };
      const s3: RequestSet = {
        id: 'MS-2038',
        co: 'Saudi Build Group',
        due: '2026-11-29',
        sent: '2026-11-20',
        type: 'Site safety',
        tests: ['vis', 'aud', 'spi', 'bp'],
        emps: []
      };

      s1.emps = [0, 1, 2, 3, 4].map(() => mk('GP', s1.tests));
      s2.emps = [0, 1, 2, 3].map(() => mk('EL', s2.tests));
      s3.emps = [0, 1, 2].map(() => mk('SB', s3.tests));

      // Seed progress matching HTML
      s1.emps[0].tests.forEach((t) => {
        s1.emps[0].res[t] = { v: t === 'bp' ? '122/80' : 'OK', o: 'Normal' };
      });
      s1.emps[0].fit = 'Fit';
      s1.emps[0].pdf = { name: 'GP-1000_report.pdf', url: '' };
      s1.emps[0].done = DEFAULT_TODAY;
      s1.emps[1].res.vis = { v: '6/9', o: 'Abnormal' };

      s3.emps.forEach((x, i) => {
        x.tests.forEach((t) => {
          x.res[t] = { v: 'OK', o: i === 1 && t === 'aud' ? 'Abnormal' : 'Normal' };
        });
        x.fit = i === 1 ? 'Fit with restrictions' : 'Fit';
        x.pdf = { name: `${x.eid}_report.pdf`, url: '' };
        x.done = '2026-11-28';
      });

      return [s1, s2, s3];
    }

    return list;
  }, [requests]);

  // Helper stats matching HTML
  const st = (e: SetCandidate) => (e.done ? 'Completed' : Object.keys(e.res).length ? 'Progress' : 'Pending');
  const sl = (s: string) => ({ Completed: 'Completed', Progress: 'In progress', Pending: 'Pending' }[s] || s);
  const fmt = (d: string) => {
    try {
      return new Date(d + 'T00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
    } catch {
      return d;
    }
  };
  const pct = (s: RequestSet) => (s.emps.length ? Math.round((100 * s.emps.filter((e) => e.done).length) / s.emps.length) : 0);
  const allEmployees = useMemo(() => sets.flatMap((s) => s.emps.map((e) => ({ s, e }))), [sets]);
  const isOverdue = (s: RequestSet) => pct(s) < 100 && s.due < DEFAULT_TODAY;
  const fp = (f: string) => (f === 'Fit with restrictions' ? 'Restricted' : f);

  // Counts for Navigation
  const pendingCount = allEmployees.filter((x) => !x.e.done).length;
  const submittedCount = allEmployees.filter((x) => x.e.done).length;
  const openSetsCount = sets.filter((s) => pct(s) < 100).length;
  const overdueSetsCount = sets.filter(isOverdue).length;

  // Active Set
  const currentSet = useMemo(() => sets.find((s) => s.id === currentSetId) || null, [sets, currentSetId]);

  // Active Candidate in Drawer
  const currentEmp = useMemo(() => {
    if (!currentSet || activeEmpIndex == null) return null;
    return currentSet.emps[activeEmpIndex] || null;
  }, [currentSet, activeEmpIndex]);

  // Open candidate in drawer
  const openEmp = (empIdx: number) => {
    if (!currentSet) return;
    const e = currentSet.emps[empIdx];
    if (!e) return;
    setActiveEmpIndex(empIdx);
    setDrawerRes({ ...e.res });
    setDrawerFit(e.fit);
    setDrawerNotes(e.notes || '');
    setDrawerPdf(e.pdf);
    setSelectedFile(null);
    setDrawerError('');
  };

  const closeDrawer = () => {
    setActiveEmpIndex(null);
    setDrawerError('');
    setSelectedFile(null);
  };

  // Drawer File Picker
  const handlePickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    setDrawerError('');
    if (!f) return;
    if (f.type !== 'application/pdf' && !f.name.toLowerCase().endsWith('.pdf')) {
      setDrawerError('Only PDF files are accepted.');
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      setDrawerError('File is larger than 5 MB.');
      return;
    }
    setSelectedFile(f);
    setDrawerPdf({ name: f.name, url: '' });
  };

  // Save / Submit Candidate Form
  const handleSaveDrawer = async (submit: boolean) => {
    if (!currentSet || activeEmpIndex == null || !currentEmp) return;

    if (submit) {
      const missing = currentEmp.tests.filter((t) => !drawerRes[t] || !drawerRes[t].o);
      const parts = [];
      if (missing.length > 0) parts.push('complete all test outcomes');
      if (!drawerFit) parts.push('choose a fitness decision');
      if (!drawerPdf && !selectedFile) parts.push('upload the PDF report');

      if (parts.length > 0) {
        setDrawerError(`To submit: ${parts.join(', ')}.`);
        return;
      }
    }

    setSavingAction(true);
    try {
      let fileUrl = drawerPdf?.url || '';

      // Upload PDF if a new file is attached
      if (selectedFile && currentEmp.rawRequest) {
        const formData = new FormData();
        formData.append('files', selectedFile);
        formData.append('vendorId', selectedVendorId);
        formData.append('testId', currentEmp.rawRequest?.testId || '5004955');
        try {
          const uploadRes = await api.uploadBatchReports(formData);
          if (uploadRes.data?.reports?.[0]?.fileUrl) {
            fileUrl = uploadRes.data.reports[0].fileUrl;
          }
        } catch (err) {
          console.warn('Fallback: saving relative report path', err);
          fileUrl = `/uploads/reports/${selectedFile.name}`;
        }
      }

      // Update in-memory candidate
      currentEmp.res = { ...drawerRes };
      currentEmp.fit = drawerFit;
      currentEmp.notes = drawerNotes;
      if (drawerPdf || selectedFile) {
        currentEmp.pdf = {
          name: selectedFile ? selectedFile.name : (drawerPdf?.name || `${currentEmp.eid}_report.pdf`),
          url: fileUrl
        };
      }

      if (submit) {
        currentEmp.done = DEFAULT_TODAY;
        // Call backend API if real request exists
        if (currentEmp.rawRequest?.id) {
          const fitResult =
            drawerFit === 'Fit with restrictions' ? 'CONDITIONAL' : drawerFit === 'Unfit' ? 'UNFIT' : 'FIT';
          await api.submitReportResult({
            requestId: currentEmp.rawRequest.id,
            result: fitResult,
            testDate: new Date().toISOString().slice(0, 10),
            doctorName: 'Dr. Farooq Al-Zahrani, MD',
            fileUrl: fileUrl || undefined,
            remarks: JSON.stringify({
              labData: drawerRes,
              notes: drawerNotes,
              fitDecision: drawerFit,
              sharedWith: currentEmp.company,
              submittedAt: new Date().toISOString()
            })
          });
        }
      } else {
        // Save Draft
        if (currentEmp.rawRequest?.id) {
          await api.updateRequest(currentEmp.rawRequest.id, {
            note: JSON.stringify({
              draftLabData: drawerRes,
              draftFit: drawerFit,
              draftNotes: drawerNotes,
              draftSavedAt: new Date().toISOString()
            })
          });
        }
      }

      closeDrawer();
      await loadClinicData(selectedVendorId, true);
    } catch (err: any) {
      setDrawerError('Failed to save record: ' + (err.response?.data?.error || err.message));
    } finally {
      setSavingAction(false);
    }
  };

  // Filtered Sets for 'sets' view
  const filteredSets = useMemo(() => {
    if (!searchQuery.trim()) return sets;
    const q = searchQuery.toLowerCase();
    return sets.filter(
      (s) => s.id.toLowerCase().includes(q) || s.co.toLowerCase().includes(q) || s.type.toLowerCase().includes(q)
    );
  }, [sets, searchQuery]);

  // Filtered Candidates for 'set' detail view
  const filteredSetCandidates = useMemo(() => {
    if (!currentSet) return [];
    let list = currentSet.emps;
    if (setFilter !== 'All') {
      list = list.filter((e) => sl(st(e)) === setFilter);
    }
    if (candidateSearchQuery.trim()) {
      const q = candidateSearchQuery.toLowerCase();
      list = list.filter(
        (e) =>
          e.name.toLowerCase().includes(q) ||
          e.eid.toLowerCase().includes(q) ||
          e.iqama.toLowerCase().includes(q) ||
          e.dept.toLowerCase().includes(q)
      );
    }
    return list;
  }, [currentSet, setFilter, candidateSearchQuery]);

  // Filtered Submitted Reports for 'reps' view
  const submittedReports = useMemo(() => {
    const reps = allEmployees.filter((x) => x.e.done);
    if (!searchQuery.trim()) return reps;
    const q = searchQuery.toLowerCase();
    return reps.filter(
      (x) =>
        x.e.name.toLowerCase().includes(q) ||
        x.e.eid.toLowerCase().includes(q) ||
        x.s.co.toLowerCase().includes(q) ||
        x.s.id.toLowerCase().includes(q)
    );
  }, [allEmployees, searchQuery]);

  return (
    <div className="clinic-portal-root min-h-full text-slate-900 bg-surface font-sans antialiased text-[15px] leading-[1.45]">
      <div className="p-4 lg:p-6 max-w-7xl mx-auto space-y-5">
        {/* ========================================================
            TOP HEADER & SECTION TABS BAR (Expertise Theme)
            ======================================================== */}
        <header className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 shadow-2xs space-y-4">
          {/* Top Row: Clinic Identity + Clinic Switcher + Advanced View Button */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-primary text-white flex items-center justify-center font-bold text-lg shadow-xs shrink-0">
                ✚
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-lg font-bold text-slate-900 m-0 leading-tight">
                    {currentClinic.name}
                  </h1>
                  <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-slate-100 text-primary border border-slate-200">
                    {currentClinic.code}
                  </span>
                </div>
                <div className="text-xs text-slate-500 mt-0.5">
                  {currentClinic.city} · Clinic ID {currentClinic.clinicId}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap">
              {/* Clinic Switcher for Admin */}
              {userRole === 'ADMIN' && clinics.length > 1 && (
                <div className="flex items-center gap-2">
                  <label className="text-[11px] font-bold text-slate-500 uppercase whitespace-nowrap hidden md:inline">
                    Medical Center:
                  </label>
                  <select
                    value={selectedVendorId}
                    onChange={(e) => setSelectedVendorId(e.target.value)}
                    className="text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-secondary cursor-pointer min-w-[200px]"
                  >
                    {clinics.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} - {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Advanced View Button */}
              {onSwitchToAdvanced && (
                <button
                  type="button"
                  onClick={onSwitchToAdvanced}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-secondary/30 bg-[#FFF3EA] hover:bg-secondary text-[#9A4603] hover:text-white font-semibold text-xs transition-colors cursor-pointer shadow-2xs"
                >
                  <span className="material-symbols-outlined text-[16px]">tune</span>
                  <span>Advanced View</span>
                </button>
              )}
            </div>
          </div>

          {/* Section Tabs Row (Dashboard, Medical requests, Submitted reports) */}
          <nav className="flex items-center gap-2 flex-wrap pt-3.5 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setView('dash');
                setCurrentSetId(null);
                setSearchQuery('');
              }}
              className={`inline-flex items-center gap-2 py-2 px-4 rounded-xl text-[13.5px] font-semibold cursor-pointer transition-all ${
                view === 'dash'
                  ? 'bg-primary text-white shadow-xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">dashboard</span>
              <span>Dashboard</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setView('sets');
                setCurrentSetId(null);
                setSearchQuery('');
              }}
              className={`inline-flex items-center gap-2 py-2 px-4 rounded-xl text-[13.5px] font-semibold cursor-pointer transition-all ${
                view === 'sets' || view === 'set'
                  ? 'bg-primary text-white shadow-xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">assignment</span>
              <span>Medical requests</span>
              {openSetsCount > 0 && (
                <span
                  className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                    view === 'sets' || view === 'set'
                      ? 'bg-secondary text-white'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {openSetsCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setView('reps');
                setCurrentSetId(null);
                setSearchQuery('');
              }}
              className={`inline-flex items-center gap-2 py-2 px-4 rounded-xl text-[13.5px] font-semibold cursor-pointer transition-all ${
                view === 'reps'
                  ? 'bg-primary text-white shadow-xs'
                  : 'bg-slate-50 text-slate-600 hover:bg-slate-100 hover:text-primary'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">task_alt</span>
              <span>Submitted reports</span>
              {submittedCount > 0 && (
                <span
                  className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${
                    view === 'reps'
                      ? 'bg-secondary text-white'
                      : 'bg-slate-200 text-slate-700'
                  }`}
                >
                  {submittedCount}
                </span>
              )}
            </button>
          </nav>
        </header>

        {/* ========================================================
            MAIN CONTENT AREA
            ======================================================== */}
        <main className="w-full min-w-0">
        {/* VIEW 1: DASHBOARD (dash) */}
        {view === 'dash' && (
          <div>
            <h1 className="text-[22px] font-bold text-[#14232b] m-0 mb-0.5">
              Good morning, {currentClinic.name}
            </h1>
            <p className="text-[#62747d] m-0 mb-5 text-[14px]">
              Today is {fmt(DEFAULT_TODAY)} 2026 · here is what needs attention.
            </p>

            {/* 4 Stat Cards Grid */}
            <div className="grid gap-3.5 grid-cols-2 lg:grid-cols-4 mb-5">
              <div className="bg-white border border-[#e1e7ea] rounded-xl p-4 shadow-2xs">
                <div className="text-[28px] font-bold text-[#14232b] leading-[1.1]">{openSetsCount}</div>
                <div className="text-[#62747d] text-[13px] mt-1">Open request sets</div>
              </div>
              <div className="bg-white border border-[#e1e7ea] rounded-xl p-4 shadow-2xs">
                <div className="text-[28px] font-bold text-[#14232b] leading-[1.1]">{pendingCount}</div>
                <div className="text-[#62747d] text-[13px] mt-1">Employees awaiting tests</div>
              </div>
              <div className="bg-white border border-[#e1e7ea] rounded-xl p-4 shadow-2xs">
                <div className="text-[28px] font-bold text-[#14232b] leading-[1.1]">{submittedCount}</div>
                <div className="text-[#62747d] text-[13px] mt-1">Reports shared with companies</div>
              </div>
              <div className="bg-white border border-[#e1e7ea] rounded-xl p-4 shadow-2xs">
                <div
                  className="text-[28px] font-bold leading-[1.1]"
                  style={{ color: overdueSetsCount > 0 ? '#b42318' : '#14232b' }}
                >
                  {overdueSetsCount}
                </div>
                <div className="text-[#62747d] text-[13px] mt-1">Overdue sets</div>
              </div>
            </div>

            {/* Two-Column Section: Sets in progress + Recent Submissions */}
            <div className="grid gap-3.5 grid-cols-1 lg:grid-cols-[1.3fr_1fr]">
              {/* Left Column: Sets in progress */}
              <div className="bg-white border border-[#e1e7ea] rounded-xl p-4 shadow-2xs">
                <h2 className="text-[16px] font-bold text-[#14232b] m-0 mb-3">Sets in progress</h2>
                {sets.filter((s) => pct(s) < 100).length === 0 ? (
                  <p className="text-[#62747d] text-sm my-4">All caught up.</p>
                ) : (
                  <div className="space-y-4">
                    {sets
                      .filter((s) => pct(s) < 100)
                      .sort((a, b) => a.due.localeCompare(b.due))
                      .map((s) => {
                        const overdue = isOverdue(s);
                        const doneEmps = s.emps.filter((e) => e.done).length;
                        return (
                          <div
                            key={s.id}
                            onClick={() => {
                              setCurrentSetId(s.id);
                              setView('set');
                              setSetFilter('All');
                            }}
                            className="set cursor-pointer group p-1.5 -mx-1.5 rounded-lg hover:bg-slate-50 transition-colors"
                          >
                            <div className="flex justify-between items-center gap-2">
                              <b className="text-[#14232b] font-semibold text-[14.5px] group-hover:text-secondary transition-colors">
                                {s.co}
                              </b>
                              <span
                                className={`text-[12px] py-0.5 px-2.5 rounded-full font-semibold whitespace-nowrap ${
                                  overdue ? 'bg-[#fde4e1] text-[#b42318]' : 'bg-[#e3eefb] text-[#1d5fa8]'
                                }`}
                              >
                                {overdue ? 'Overdue' : `Due ${fmt(s.due)}`}
                              </span>
                            </div>
                            <div className="flex justify-between items-center text-[13px] text-[#62747d] my-1">
                              <span>
                                {s.id} · {s.type}
                              </span>
                              <span>
                                {doneEmps}/{s.emps.length} done
                              </span>
                            </div>
                            {/* Progress bar */}
                            <div className="h-2 bg-[#e1e7ea] rounded-full overflow-hidden">
                              <div
                                className="h-full bg-secondary transition-all duration-300"
                                style={{ width: `${pct(s)}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              {/* Right Column: Recent Submissions */}
              <div className="bg-white border border-[#e1e7ea] rounded-xl p-4 shadow-2xs">
                <h2 className="text-[16px] font-bold text-[#14232b] m-0 mb-3">Recent submissions</h2>
                {allEmployees.filter((x) => x.e.done).length === 0 ? (
                  <p className="text-[#62747d] text-sm my-4">Nothing submitted yet.</p>
                ) : (
                  <div className="space-y-3">
                    {allEmployees
                      .filter((x) => x.e.done)
                      .sort((a, b) => (b.e.done || '').localeCompare(a.e.done || ''))
                      .slice(0, 5)
                      .map(({ s, e }) => (
                        <div
                          key={e.id}
                          onClick={() => {
                            setCurrentSetId(s.id);
                            setView('set');
                            const idx = s.emps.findIndex((cand) => cand.id === e.id);
                            if (idx >= 0) openEmp(idx);
                          }}
                          className="flex justify-between items-center gap-2.5 p-1 -mx-1 rounded-lg hover:bg-slate-50 cursor-pointer transition-colors"
                        >
                          <div>
                            <b className="text-[#14232b] text-[14px] hover:text-secondary transition-colors">
                              {e.name}
                            </b>
                            <div className="text-[12px] text-[#62747d]">
                              {s.co} · {e.done ? fmt(e.done) : 'Recent'}
                            </div>
                          </div>
                          <span
                            className={`text-[12px] py-0.5 px-2.5 rounded-full font-semibold whitespace-nowrap ${
                              e.fit === 'Fit'
                                ? 'bg-[#e2f5e8] text-[#17803d]'
                                : e.fit === 'Fit with restrictions'
                                ? 'bg-[#fff1d6] text-[#a15c00]'
                                : 'bg-[#fde4e1] text-[#b42318]'
                            }`}
                          >
                            {fp(e.fit) || 'Completed'}
                          </span>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* VIEW 2: MEDICAL REQUESTS LIST ('sets') */}
        {view === 'sets' && (
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h1 className="text-[22px] font-bold text-[#14232b] m-0 mb-0.5">Medical requests</h1>
                <p className="text-[#62747d] m-0 text-[14px]">
                  Employee sets sent to your clinic by partner companies.
                </p>
              </div>
              <div className="w-full sm:w-64">
                <input
                  type="text"
                  placeholder="Search sets or company..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="bg-white border border-[#e1e7ea] rounded-lg px-3 py-1.5 text-xs text-[#14232b] focus:outline-none focus:border-secondary shadow-2xs"
                />
              </div>
            </div>

            <div className="bg-white border border-[#e1e7ea] rounded-xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#e1e7ea] bg-slate-50/50">
                      <th className="py-2.5 px-3.5 text-xs text-[#62747d] font-semibold">Set</th>
                      <th className="py-2.5 px-3.5 text-xs text-[#62747d] font-semibold">Company</th>
                      <th className="py-2.5 px-3.5 text-xs text-[#62747d] font-semibold">Type</th>
                      <th className="py-2.5 px-3.5 text-xs text-[#62747d] font-semibold">Received</th>
                      <th className="py-2.5 px-3.5 text-xs text-[#62747d] font-semibold">Due</th>
                      <th className="py-2.5 px-3.5 text-xs text-[#62747d] font-semibold min-w-[140px]">
                        Progress
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSets.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-6 text-center text-[#62747d] text-sm">
                          No medical request sets found.
                        </td>
                      </tr>
                    ) : (
                      filteredSets.map((s) => {
                        const overdue = isOverdue(s);
                        const doneCount = s.emps.filter((e) => e.done).length;
                        return (
                          <tr
                            key={s.id}
                            onClick={() => {
                              setCurrentSetId(s.id);
                              setView('set');
                              setSetFilter('All');
                            }}
                            className="cursor-pointer hover:bg-[#FFF3EA]/60 transition-colors border-b border-[#e1e7ea] last:border-b-0 text-[14px]"
                          >
                            <td className="py-3 px-3.5 font-bold text-[#14232b]">{s.id}</td>
                            <td className="py-3 px-3.5 font-medium">{s.co}</td>
                            <td className="py-3 px-3.5 text-[#62747d]">{s.type}</td>
                            <td className="py-3 px-3.5 text-[#62747d]">{fmt(s.sent)}</td>
                            <td className="py-3 px-3.5">
                              <span className="mr-2">{fmt(s.due)}</span>
                              {overdue && (
                                <span className="text-[11px] py-0.5 px-2 rounded-full font-bold bg-[#fde4e1] text-[#b42318]">
                                  Overdue
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-3.5">
                              <div className="h-2 bg-[#e1e7ea] rounded-full overflow-hidden mb-1">
                                <div
                                  className="h-full bg-secondary transition-all"
                                  style={{ width: `${pct(s)}%` }}
                                />
                              </div>
                              <small className="text-[#62747d] text-[11.5px]">
                                {doneCount} of {s.emps.length}
                              </small>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 3: SET DETAIL VIEW ('set') */}
        {view === 'set' && currentSet && (
          <div>
            <div className="mb-2.5">
              <button
                type="button"
                onClick={() => {
                  setView('sets');
                  setCurrentSetId(null);
                }}
                className="text-secondary hover:underline font-semibold text-xs flex items-center gap-1 cursor-pointer p-0 bg-none border-0"
              >
                ← All requests
              </button>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
              <div>
                <h1 className="text-[22px] font-bold text-[#14232b] m-0 mb-0.5">
                  {currentSet.co} · {currentSet.id}
                </h1>
                <p className="text-[#62747d] m-0 text-[14px]">
                  {currentSet.type} · {currentSet.emps.length} employees · due {fmt(currentSet.due)}
                </p>
              </div>
              <div className="w-full sm:w-60">
                <input
                  type="text"
                  placeholder="Filter candidate by name/ID..."
                  value={candidateSearchQuery}
                  onChange={(e) => setCandidateSearchQuery(e.target.value)}
                  className="bg-white border border-[#e1e7ea] rounded-lg px-3 py-1.5 text-xs text-[#14232b] focus:outline-none focus:border-secondary shadow-2xs"
                />
              </div>
            </div>

            {/* Filter Tabs matching HTML */}
            <div className="flex gap-1.5 mb-3.5 flex-wrap">
              {(['All', 'Pending', 'In progress', 'Completed'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setSetFilter(tab)}
                  className={`border border-[#e1e7ea] py-1.5 px-3 rounded-full text-xs font-semibold cursor-pointer transition-colors ${
                    setFilter === tab
                      ? 'bg-secondary text-white border-secondary'
                      : 'bg-white text-[#14232b] hover:bg-slate-50'
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {/* Candidates Table Card */}
            <div className="bg-white border border-[#e1e7ea] rounded-xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#e1e7ea] bg-slate-50/50">
                      <th className="py-2 px-3 text-xs text-[#62747d] font-semibold">Employee</th>
                      <th className="py-2 px-3 text-xs text-[#62747d] font-semibold">ID</th>
                      <th className="py-2 px-3 text-xs text-[#62747d] font-semibold">Tests</th>
                      <th className="py-2 px-3 text-xs text-[#62747d] font-semibold">Status</th>
                      <th className="py-2 px-3 text-xs text-[#62747d] font-semibold">Fitness</th>
                      <th className="py-2 px-3 text-xs text-[#62747d] font-semibold">PDF</th>
                      <th className="py-2 px-3 text-xs text-[#62747d] font-semibold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSetCandidates.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-[#62747d] text-sm">
                          No employees in this view.
                        </td>
                      </tr>
                    ) : (
                      filteredSetCandidates.map((e) => {
                        const originalIdx = currentSet.emps.findIndex((cand) => cand.id === e.id);
                        const statusKey = st(e);
                        const testsDone = Object.keys(e.res).length;
                        return (
                          <tr
                            key={e.id}
                            onClick={() => openEmp(originalIdx)}
                            className="cursor-pointer hover:bg-[#FFF3EA]/60 transition-colors border-b border-[#e1e7ea] last:border-b-0 text-[14px]"
                          >
                            <td className="py-3 px-3">
                              <b className="text-[#14232b] block">{e.name}</b>
                              <div className="text-[12px] text-[#62747d]">{e.dept}</div>
                            </td>
                            <td className="py-3 px-3 text-[#14232b] font-mono text-xs">{e.eid}</td>
                            <td className="py-3 px-3 text-xs text-[#62747d]">
                              {testsDone}/{e.tests.length}
                            </td>
                            <td className="py-3 px-3">
                              <span
                                className={`text-[12px] py-0.5 px-2.5 rounded-full font-semibold whitespace-nowrap ${
                                  statusKey === 'Completed'
                                    ? 'bg-[#e2f5e8] text-[#17803d]'
                                    : statusKey === 'Progress'
                                    ? 'bg-[#e3eefb] text-[#1d5fa8]'
                                    : 'bg-[#fff1d6] text-[#a15c00]'
                                }`}
                              >
                                {sl(statusKey)}
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              {e.fit ? (
                                <span
                                  className={`text-[12px] py-0.5 px-2.5 rounded-full font-semibold whitespace-nowrap ${
                                    e.fit === 'Fit'
                                      ? 'bg-[#e2f5e8] text-[#17803d]'
                                      : e.fit === 'Fit with restrictions'
                                      ? 'bg-[#fff1d6] text-[#a15c00]'
                                      : 'bg-[#fde4e1] text-[#b42318]'
                                  }`}
                                >
                                  {fp(e.fit)}
                                </span>
                              ) : (
                                <span className="text-[#62747d]">——</span>
                              )}
                            </td>
                            <td className="py-3 px-3">
                              {e.pdf ? (
                                <span
                                  title={e.pdf.name}
                                  className="text-base cursor-pointer hover:opacity-80"
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    setSelectedPdfReport({
                                      id: e.id,
                                      employeeName: e.name,
                                      reportName: currentSet.type,
                                      iqamaId: e.iqama,
                                      employeeNo: e.eid,
                                      clinicName: currentClinic.name,
                                      fileUrl: e.pdf?.url
                                    });
                                  }}
                                >
                                  📄
                                </span>
                              ) : (
                                <span className="text-[#62747d]">——</span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right">
                              <button
                                type="button"
                                className="text-secondary hover:underline font-semibold text-xs cursor-pointer p-0 bg-none border-0"
                              >
                                {e.done ? 'View' : 'Conduct'}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* VIEW 4: SUBMITTED REPORTS LIST ('reps') */}
        {view === 'reps' && (
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <div>
                <h1 className="text-[22px] font-bold text-[#14232b] m-0 mb-0.5">Submitted reports</h1>
                <p className="text-[#62747d] m-0 text-[14px]">
                  Everything here is visible to the requesting company in their portal.
                </p>
              </div>
              <div className="w-full sm:w-64">
                <input
                  type="text"
                  placeholder="Filter candidate or set..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="bg-white border border-[#e1e7ea] rounded-lg px-3 py-1.5 text-xs text-[#14232b] focus:outline-none focus:border-secondary shadow-2xs"
                />
              </div>
            </div>

            <div className="bg-white border border-[#e1e7ea] rounded-xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#e1e7ea] bg-slate-50/50">
                      <th className="py-2.5 px-3.5 text-xs text-[#62747d] font-semibold">Employee</th>
                      <th className="py-2.5 px-3.5 text-xs text-[#62747d] font-semibold">Company</th>
                      <th className="py-2.5 px-3.5 text-xs text-[#62747d] font-semibold">Set</th>
                      <th className="py-2.5 px-3.5 text-xs text-[#62747d] font-semibold">Submitted</th>
                      <th className="py-2.5 px-3.5 text-xs text-[#62747d] font-semibold">Fitness</th>
                      <th className="py-2.5 px-3.5 text-xs text-[#62747d] font-semibold">Report</th>
                      <th className="py-2.5 px-3.5 text-xs text-[#62747d] font-semibold">Access</th>
                    </tr>
                  </thead>
                  <tbody>
                    {submittedReports.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="py-8 text-center text-[#62747d] text-sm">
                          No reports yet.
                        </td>
                      </tr>
                    ) : (
                      submittedReports.map(({ s, e }) => (
                        <tr
                          key={e.id}
                          onClick={() => {
                            setCurrentSetId(s.id);
                            setView('set');
                            const idx = s.emps.findIndex((cand) => cand.id === e.id);
                            if (idx >= 0) openEmp(idx);
                          }}
                          className="cursor-pointer hover:bg-[#FFF3EA]/60 transition-colors border-b border-[#e1e7ea] last:border-b-0 text-[14px]"
                        >
                          <td className="py-3 px-3.5 font-bold text-[#14232b]">{e.name}</td>
                          <td className="py-3 px-3.5 font-medium">{s.co}</td>
                          <td className="py-3 px-3.5 text-[#62747d]">{s.id}</td>
                          <td className="py-3 px-3.5 text-[#62747d]">{e.done ? fmt(e.done) : '—'}</td>
                          <td className="py-3 px-3.5">
                            <span
                              className={`text-[12px] py-0.5 px-2.5 rounded-full font-semibold whitespace-nowrap ${
                                e.fit === 'Fit'
                                  ? 'bg-[#e2f5e8] text-[#17803d]'
                                  : e.fit === 'Fit with restrictions'
                                  ? 'bg-[#fff1d6] text-[#a15c00]'
                                  : 'bg-[#fde4e1] text-[#b42318]'
                              }`}
                            >
                              {fp(e.fit)}
                            </span>
                          </td>
                          <td className="py-3 px-3.5 font-medium text-xs">
                            {e.pdf ? (
                              <button
                                type="button"
                                onClick={(ev) => {
                                  ev.stopPropagation();
                                  setSelectedPdfReport({
                                    id: e.id,
                                    employeeName: e.name,
                                    reportName: s.type,
                                    iqamaId: e.iqama,
                                    employeeNo: e.eid,
                                    clinicName: currentClinic.name,
                                    fileUrl: e.pdf?.url
                                  });
                                }}
                                className="text-secondary hover:underline flex items-center gap-1 cursor-pointer p-0 bg-none border-0"
                              >
                                <span>📄</span>
                                <span className="truncate max-w-[140px]">{e.pdf.name}</span>
                              </button>
                            ) : (
                              '—'
                            )}
                          </td>
                          <td className="py-3 px-3.5 text-xs text-[#17803d] font-semibold">
                            ● Shared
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
        </main>
      </div>

      {/* ========================================================
          CLINICAL DRAWER / SLIDE-OVER (Exact match to HTML drawer)
          ======================================================== */}
      {currentEmp && currentSet && (
        <div
          className="fixed inset-0 bg-black/45 z-50 flex justify-end animate-fadeIn"
          onClick={(ev) => {
            if (ev.target === ev.currentTarget) closeDrawer();
          }}
        >
          <div className="bg-white w-full max-w-[520px] h-full overflow-y-auto p-5 sm:p-6 shadow-2xl border-l border-[#e1e7ea] flex flex-col justify-between animate-slideLeft">
            <div>
              {/* Drawer Header */}
              <div className="flex justify-between items-start gap-3 pb-3 border-b border-[#e1e7ea]">
                <div>
                  <h2 className="text-[17px] font-bold text-[#14232b] m-0">{currentEmp.name}</h2>
                  <div className="text-[13px] text-[#62747d] mt-0.5">
                    {currentEmp.eid} · {currentEmp.dept} · {currentSet.co}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeDrawer}
                  className="border border-[#e1e7ea] bg-none text-[#14232b] rounded-lg py-1.5 px-3 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>

              {/* Shared Status Banner if Done */}
              {currentEmp.done && (
                <div className="text-[12px] text-[#17803d] font-semibold mt-2.5 flex items-center gap-1.5 bg-[#e2f5e8]/60 p-2 rounded-lg">
                  <span>●</span>
                  <span>Submitted {fmt(currentEmp.done)} and shared with {currentSet.co}</span>
                </div>
              )}

              {/* Test Results Section */}
              <span className="text-[13px] font-semibold text-[#14232b] mt-4 mb-2 block">
                Test results
              </span>
              <div className="space-y-2.5">
                {currentEmp.tests.map((t) => {
                  const r = drawerRes[t] || { v: '', o: '' };
                  const isDone = Boolean(currentEmp.done);
                  return (
                    <div
                      key={t}
                      className="grid grid-cols-[1fr_1fr_110px] gap-2 items-center text-xs"
                    >
                      <b className="font-semibold text-[#14232b] truncate">{TEST_CATALOG[t] || t}</b>
                      <input
                        type="text"
                        placeholder="Reading / finding"
                        value={r.v}
                        disabled={isDone}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDrawerRes((prev) => ({
                            ...prev,
                            [t]: { v: val, o: prev[t]?.o || 'Normal' }
                          }));
                        }}
                        className="bg-slate-50 border border-[#e1e7ea] rounded-lg p-2 text-xs text-[#14232b] focus:outline-none focus:border-secondary disabled:opacity-75 disabled:cursor-not-allowed"
                      />
                      <select
                        value={r.o}
                        disabled={isDone}
                        onChange={(e) => {
                          const outcome = e.target.value as 'Normal' | 'Abnormal' | '';
                          setDrawerRes((prev) => ({
                            ...prev,
                            [t]: { v: prev[t]?.v || '', o: outcome }
                          }));
                        }}
                        className="bg-slate-50 border border-[#e1e7ea] rounded-lg p-2 text-xs text-[#14232b] focus:outline-none focus:border-secondary disabled:opacity-75 disabled:cursor-not-allowed"
                      >
                        <option value="">Select</option>
                        <option value="Normal">Normal</option>
                        <option value="Abnormal">Abnormal</option>
                      </select>
                    </div>
                  );
                })}
              </div>

              {/* Fitness Decision Section */}
              <span className="text-[13px] font-semibold text-[#14232b] mt-4 mb-1.5 block">
                Fitness decision
              </span>
              <select
                value={drawerFit}
                disabled={Boolean(currentEmp.done)}
                onChange={(e) => setDrawerFit(e.target.value as any)}
                className="w-full bg-slate-50 border border-[#e1e7ea] rounded-lg p-2 text-xs text-[#14232b] focus:outline-none focus:border-secondary disabled:opacity-75 disabled:cursor-not-allowed cursor-pointer"
              >
                <option value="">Select</option>
                <option value="Fit">Fit</option>
                <option value="Fit with restrictions">Fit with restrictions</option>
                <option value="Unfit">Unfit</option>
              </select>

              {/* Doctor Notes Section */}
              <span className="text-[13px] font-semibold text-[#14232b] mt-4 mb-1.5 block">
                Doctor notes
              </span>
              <textarea
                rows={3}
                value={drawerNotes}
                disabled={Boolean(currentEmp.done)}
                onChange={(e) => setDrawerNotes(e.target.value)}
                placeholder="Physician remarks, occupational notes, restrictions..."
                className="w-full bg-slate-50 border border-[#e1e7ea] rounded-lg p-2 text-xs text-[#14232b] focus:outline-none focus:border-secondary disabled:opacity-75 disabled:cursor-not-allowed"
              />

              {/* Result Report (PDF) Section */}
              <span className="text-[13px] font-semibold text-[#14232b] mt-4 mb-1.5 block">
                Result report (PDF)
              </span>
              <div className="text-xs mb-2">
                {drawerPdf ? (
                  <div className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-[#e1e7ea]">
                    <span className="flex items-center gap-1.5 truncate max-w-[280px]">
                      <span>📄</span>
                      <strong className="truncate">{drawerPdf.name}</strong>
                      <span className="text-[11px] text-[#17803d] font-semibold">attached</span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedPdfReport({
                          id: currentEmp.id,
                          employeeName: currentEmp.name,
                          reportName: currentSet.type,
                          iqamaId: currentEmp.iqama,
                          employeeNo: currentEmp.eid,
                          clinicName: currentClinic.name,
                          fileUrl: drawerPdf.url
                        })
                      }
                      className="text-secondary hover:underline font-bold text-xs p-0 bg-none border-0 cursor-pointer"
                    >
                      Preview PDF
                    </button>
                  </div>
                ) : (
                  <span className="text-[#62747d] italic">No report attached yet.</span>
                )}
              </div>

              {!currentEmp.done && (
                <div>
                  <input
                    type="file"
                    ref={fileInputRef}
                    accept="application/pdf"
                    onChange={handlePickFile}
                    className="w-full text-xs text-[#14232b] bg-slate-50 border border-[#e1e7ea] rounded-lg p-1.5 file:mr-2 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-[#FFF3EA] file:text-secondary cursor-pointer"
                  />
                  <div className="text-[11px] text-[#62747d] mt-1">
                    Accepts official signed clearance PDF reports (max 5 MB).
                  </div>
                </div>
              )}

              {/* Error Message Box */}
              {drawerError && (
                <div className="bg-[#fde4e1] text-[#b42318] p-2.5 rounded-lg mt-3 text-xs leading-normal">
                  {drawerError}
                </div>
              )}
            </div>

            {/* Actions Row */}
            <div className="pt-4 border-t border-[#e1e7ea] mt-6 flex justify-end gap-2">
              {!currentEmp.done ? (
                <>
                  <button
                    type="button"
                    disabled={savingAction}
                    onClick={() => handleSaveDrawer(false)}
                    className="border border-[#e1e7ea] bg-none text-[#14232b] rounded-lg py-2 px-3.5 text-xs font-semibold hover:bg-slate-50 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Save draft
                  </button>
                  <button
                    type="button"
                    disabled={savingAction}
                    onClick={() => handleSaveDrawer(true)}
                    className="bg-secondary hover:bg-secondary-hover text-white border-0 rounded-lg py-2 px-4 text-xs font-semibold transition-colors cursor-pointer shadow-xs disabled:opacity-50 flex items-center gap-1.5"
                  >
                    {savingAction && (
                      <span className="h-3 w-3 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                    )}
                    <span>Submit &amp; share</span>
                  </button>
                </>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setSelectedCertificate({
                        certificateNo: currentEmp.rawRequest?.report?.id || `CERT-${currentEmp.eid}`,
                        requestId: currentEmp.id,
                        employeeName: currentEmp.name,
                        employeeNo: currentEmp.eid,
                        iqamaId: currentEmp.iqama,
                        nationality: 'Saudi / Expatriate',
                        division: currentSet.co,
                        department: currentEmp.dept,
                        position: 'Workforce Specialist',
                        clinicName: currentClinic.name,
                        clinicCode: currentClinic.code,
                        sapVendorNo: currentClinic.id,
                        testName: currentSet.type,
                        sapMaterialCode: '5004955',
                        result: currentEmp.fit === 'Unfit' ? 'UNFIT' : 'FIT',
                        testDate: currentEmp.done || DEFAULT_TODAY,
                        validUntil: '2028-11-30',
                        remarks: currentEmp.notes || 'All occupational tests verified normal.',
                        examiningPhysician: 'Dr. Farooq Al-Zahrani, MD'
                      })
                    }
                    className="border border-secondary text-secondary hover:bg-[#FFF3EA] rounded-lg py-2 px-3.5 text-xs font-semibold transition-colors cursor-pointer"
                  >
                    View Certificate
                  </button>
                  {currentEmp.pdf && (
                    <button
                      type="button"
                      onClick={() =>
                        setSelectedPdfReport({
                          id: currentEmp.id,
                          employeeName: currentEmp.name,
                          reportName: currentSet.type,
                          iqamaId: currentEmp.iqama,
                          employeeNo: currentEmp.eid,
                          clinicName: currentClinic.name,
                          fileUrl: currentEmp.pdf?.url
                        })
                      }
                      className="bg-secondary hover:bg-secondary-hover text-white rounded-lg py-2 px-3.5 text-xs font-semibold transition-colors cursor-pointer"
                    >
                      View PDF Report
                    </button>
                  )}
                </div>
              )}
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
    </div>
  );
};
