import React, { useState, useEffect, useMemo, useRef } from 'react';
import { api } from '../../api/client';
import { SearchableSelect } from '../common/SearchableSelect';
import { PdfReportViewerModal } from '../certificate/PdfReportViewerModal';
import { CertificateModal } from '../certificate/CertificateModal';
import { BulkPdfDownloadModal } from '../reports/BulkPdfDownloadModal';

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
  fit: '' | 'Fit' | 'Fit with restrictions' | 'Unfit' | 'Consultation Needed' | 'Absent / Not Addressed';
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
  const [setFilter, setSetFilter] = useState<'All' | 'Pending' | 'Completed'>('All');

  // Search Queries
  const [searchQuery, setSearchQuery] = useState('');
  const [candidateSearchQuery, setCandidateSearchQuery] = useState('');

  // Clinics, Tests & Requests Live State
  const [clinics, setClinics] = useState<any[]>([]);
  const [testsList, setTestsList] = useState<any[]>([]);
  const [selectedVendorId, setSelectedVendorId] = useState<string>(vendorId || 'V2');
  const [loading, setLoading] = useState<boolean>(true);
  const [requests, setRequests] = useState<any[]>([]);

  // Modals State
  const [selectedPdfReport, setSelectedPdfReport] = useState<any>(null);
  const [selectedCertificate, setSelectedCertificate] = useState<any>(null);
  const [isBulkDownloadOpen, setIsBulkDownloadOpen] = useState<boolean>(false);
  const [bulkDownloadScope, setBulkDownloadScope] = useState<'global' | 'batch'>('global');

  // Direct Inline Single-Row PDF Upload & Fitness State (No Conduct Modal)
  const [uploadingRowId, setUploadingRowId] = useState<string | null>(null);
  const [savingFitnessRowId, setSavingFitnessRowId] = useState<string | null>(null);
  const [rowFitnessMap, setRowFitnessMap] = useState<
    Record<string, 'FIT' | 'CONDITIONAL' | 'UNFIT' | 'CONSULTATION_NEEDED' | 'ABSENT_NOT_ADDRESSED' | ''>
  >({});
  const [uploadBanner, setUploadBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const singleFileInputRef = useRef<HTMLInputElement>(null);
  const uploadTargetRef = useRef<SetCandidate | null>(null);

  // Bulk PDF Report Upload State (SAP ID Auto-Matching)
  const [isBulkUploadOpen, setIsBulkUploadOpen] = useState<boolean>(false);
  const [selectedPdfFiles, setSelectedPdfFiles] = useState<File[]>([]);
  const [bulkTestId, setBulkTestId] = useState<string>('5004955');
  const [bulkIssueDate, setBulkIssueDate] = useState<string>(new Date().toISOString().slice(0, 10));
  const [bulkValidityMonths, setBulkValidityMonths] = useState<number>(24);
  const [bulkResult, setBulkResult] = useState<
    'FIT' | 'CONDITIONAL' | 'UNFIT' | 'CONSULTATION_NEEDED' | 'ABSENT_NOT_ADDRESSED'
  >('FIT');
  const [uploadingBulk, setUploadingBulk] = useState<boolean>(false);
  const [bulkUploadResult, setBulkUploadResult] = useState<any>(null);
  const bulkFilesInputRef = useRef<HTMLInputElement>(null);
  const bulkFolderInputRef = useRef<HTMLInputElement>(null);

  // 1. Load Master Clinics & Tests on Mount
  useEffect(() => {
    fetchClinics();
  }, []);

  const fetchClinics = async () => {
    try {
      const [clinicsRes, testsRes] = await Promise.all([api.getClinics(), api.getTests()]);
      if (clinicsRes.data?.clinics && Array.isArray(clinicsRes.data.clinics)) {
        setClinics(clinicsRes.data.clinics);
        if (!vendorId && clinicsRes.data.clinics.length > 0) {
          const gamc = clinicsRes.data.clinics.find((c: any) => c.code === 'GAMC' || c.id === 'V2');
          setSelectedVendorId(gamc ? gamc.id : clinicsRes.data.clinics[0].id);
        }
      }
      if (testsRes.data?.tests && Array.isArray(testsRes.data.tests)) {
        setTestsList(testsRes.data.tests);
        if (testsRes.data.tests.length > 0) {
          setBulkTestId(testsRes.data.tests[0].id);
        }
      }
    } catch (e) {
      console.error('Failed to load clinics or tests:', e);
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

      let fitDecision: '' | 'Fit' | 'Fit with restrictions' | 'Unfit' | 'Consultation Needed' | 'Absent / Not Addressed' = '';
      const outcomeMeta = (r.report?.labData as any)?.outcome || '';
      const remStr = String(r.report?.remarks || '');
      if (outcomeMeta === 'CONSULTATION_NEEDED' || remStr.includes('[Outcome: CONSULTATION_NEEDED]')) {
        fitDecision = 'Consultation Needed';
      } else if (outcomeMeta === 'ABSENT_NOT_ADDRESSED' || remStr.includes('[Outcome: ABSENT_NOT_ADDRESSED]')) {
        fitDecision = 'Absent / Not Addressed';
      } else if (r.report?.result === 'FIT') fitDecision = 'Fit';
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

  const showBanner = (type: 'success' | 'error', text: string) => {
    setUploadBanner({ type, text });
    window.setTimeout(() => setUploadBanner(null), 6000);
  };

  // Handle Inline Fitness Selection -> Immediately marks request Completed
  const handleSelectFitness = async (
    candidate: SetCandidate,
    fitValue: 'FIT' | 'CONDITIONAL' | 'UNFIT' | 'CONSULTATION_NEEDED' | 'ABSENT_NOT_ADDRESSED' | ''
  ) => {
    if (!fitValue) return;
    setRowFitnessMap((prev) => ({ ...prev, [candidate.id]: fitValue }));
    setSavingFitnessRowId(candidate.id);
    const fitLabel =
      fitValue === 'CONDITIONAL'
        ? 'Restricted'
        : fitValue === 'UNFIT'
        ? 'Unfit'
        : fitValue === 'CONSULTATION_NEEDED'
        ? 'Consultation Needed'
        : fitValue === 'ABSENT_NOT_ADDRESSED'
        ? 'Absent / Not Addressed'
        : 'Fit';

    try {
      if (candidate.rawRequest?.id) {
        await api.submitReportResult({
          requestId: candidate.rawRequest.id,
          result: fitValue,
          testDate: new Date().toISOString().slice(0, 10),
          doctorName: 'Clinic Medical Officer',
          remarks: `Fitness marked as ${fitLabel} via Clinic Portal`
        });
        await loadClinicData(selectedVendorId, true);
      } else {
        // Fallback for sample/mock rows without DB backing
        candidate.fit =
          fitValue === 'CONDITIONAL'
            ? 'Fit with restrictions'
            : fitValue === 'UNFIT'
            ? 'Unfit'
            : fitValue === 'CONSULTATION_NEEDED'
            ? 'Consultation Needed'
            : fitValue === 'ABSENT_NOT_ADDRESSED'
            ? 'Absent / Not Addressed'
            : 'Fit';
        candidate.done = DEFAULT_TODAY;
      }
      const statusLabel =
        fitValue === 'FIT'
          ? 'Completed'
          : fitValue === 'UNFIT' || fitValue === 'CONDITIONAL'
          ? 'Not Cleared'
          : fitValue === 'CONSULTATION_NEEDED'
          ? 'Consultation'
          : 'Pending / Absent';
      showBanner('success', `Marked ${candidate.name} (SAP ID: ${candidate.eid}) as ${fitLabel} — Status updated to ${statusLabel}.`);
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || err.message || 'Failed to update fitness status.');
    } finally {
      setSavingFitnessRowId(null);
    }
  };

  // Trigger native PDF picker directly for a single row (no conduct modal)
  const triggerSinglePdfUpload = (candidate: SetCandidate) => {
    uploadTargetRef.current = candidate;
    if (singleFileInputRef.current) {
      singleFileInputRef.current.value = '';
      singleFileInputRef.current.click();
    }
  };

  // Handle Single Row PDF File Selected
  const handleSingleFileChange = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    const candidate = uploadTargetRef.current;
    if (!file || !candidate) return;

    if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      showBanner('error', 'Only PDF files are accepted.');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      showBanner('error', 'PDF file exceeds 10 MB limit.');
      return;
    }

    setUploadingRowId(candidate.id);
    try {
      const selectedFit = rowFitnessMap[candidate.id] || 'FIT';
      const formData = new FormData();
      formData.append('files', file);
      formData.append('vendorId', selectedVendorId);
      formData.append('requestId', candidate.id);
      if (candidate.rawRequest?.employeeId) {
        formData.append('employeeId', candidate.rawRequest.employeeId);
      }
      if (candidate.iqama && candidate.iqama !== '—') {
        formData.append('iqamaId', candidate.iqama);
      }
      formData.append('testId', candidate.rawRequest?.testId || bulkTestId);
      formData.append('testDate', new Date().toISOString().slice(0, 10));
      formData.append('validityMonths', String(bulkValidityMonths));
      formData.append('result', selectedFit);

      const res = await api.uploadBatchReports(formData);
      if (res.data?.matchedCount > 0) {
        showBanner('success', `Uploaded "${file.name}" for ${candidate.name} (SAP ID: ${candidate.eid}) and marked Completed.`);
        await loadClinicData(selectedVendorId, true);
      } else {
        const reason = res.data?.unmatched?.[0]?.reason || 'Could not link PDF to candidate.';
        showBanner('error', reason);
      }
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || err.message || 'Failed to upload PDF report.');
    } finally {
      setUploadingRowId(null);
      uploadTargetRef.current = null;
    }
  };

  // Helper: Extract SAP ID / Iqama from filename for live bulk preview
  const extractIdentifierFromFileName = (fileName: string): string => {
    const base = fileName.replace(/\.pdf$/i, '').trim();
    const sapMatch = base.match(/\d{6,9}/);
    const iqamaMatch = base.match(/\d{10}/);
    return sapMatch?.[0] || iqamaMatch?.[0] || base;
  };

  // Match preview for Bulk Upload Modal
  const bulkFilePreviews = useMemo(() => {
    return selectedPdfFiles.map((file) => {
      const extractedId = extractIdentifierFromFileName(file.name);
      const matchedEntry = allEmployees.find(
        (x) =>
          x.e.eid === extractedId ||
          x.e.iqama === extractedId ||
          file.name.includes(x.e.eid)
      );
      return {
        file,
        extractedId,
        matchedCandidate: matchedEntry?.e || null,
        matchedSetId: matchedEntry?.s.id || null
      };
    });
  }, [selectedPdfFiles, allEmployees]);

  // Handle Bulk PDF Upload (Auto-matched by SAP ID / Iqama)
  const handleBulkPdfUpload = async () => {
    if (selectedPdfFiles.length === 0) return;
    setUploadingBulk(true);
    setBulkUploadResult(null);
    try {
      const formData = new FormData();
      selectedPdfFiles.forEach((f) => formData.append('files', f));
      formData.append('vendorId', selectedVendorId);
      formData.append('testId', currentSet?.emps?.[0]?.rawRequest?.testId || bulkTestId);
      formData.append('testDate', bulkIssueDate);
      formData.append('validityMonths', String(bulkValidityMonths));
      formData.append('result', bulkResult);

      const res = await api.uploadBatchReports(formData);
      setBulkUploadResult(res.data);
      await loadClinicData(selectedVendorId, true);
    } catch (err: any) {
      showBanner('error', err?.response?.data?.error || err.message || 'Bulk upload failed.');
    } finally {
      setUploadingBulk(false);
    }
  };

  // Helper: Open Official Certificate Modal for any completed candidate
  const openCertificateFor = (s: RequestSet, e: SetCandidate) => {
    setSelectedCertificate({
      certificateNo: e.rawRequest?.report?.id || `CERT-${e.eid}`,
      requestId: e.id,
      employeeName: e.name,
      employeeNo: e.eid,
      iqamaId: e.iqama,
      nationality: 'Saudi / Expatriate',
      division: s.co,
      department: e.dept,
      position: 'Workforce Specialist',
      clinicName: currentClinic.name,
      clinicCode: currentClinic.code,
      sapVendorNo: currentClinic.id,
      testName: s.type,
      sapMaterialCode: e.rawRequest?.testId || '5004955',
      result: e.fit === 'Unfit' ? 'UNFIT' : e.fit === 'Fit with restrictions' ? 'CONDITIONAL' : 'FIT',
      testDate: e.done || DEFAULT_TODAY,
      validUntil: e.rawRequest?.report?.validUntil
        ? new Date(e.rawRequest.report.validUntil).toISOString().slice(0, 10)
        : '2028-11-30',
      remarks: e.notes || 'Official medical clearance verified.',
      examiningPhysician: 'Dr. Farooq Al-Zahrani, MD'
    });
  };

  // Helper: Open PDF Report Viewer Modal
  const openReportPdfFor = (s: RequestSet, e: SetCandidate) => {
    setSelectedPdfReport({
      id: e.rawRequest?.report?.id || e.id,
      employeeName: e.name,
      reportName: s.type,
      iqamaId: e.iqama,
      employeeNo: e.eid,
      clinicName: currentClinic.name,
      fileUrl: e.pdf?.url
    });
  };

  // Open Bulk Upload Modal
  const openBulkUploadModal = () => {
    setSelectedPdfFiles([]);
    setBulkUploadResult(null);
    if (currentSet?.emps?.[0]?.rawRequest?.testId) {
      setBulkTestId(currentSet.emps[0].rawRequest.testId);
    }
    setIsBulkUploadOpen(true);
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
                  <div className="min-w-[230px]">
                    <SearchableSelect
                      value={selectedVendorId}
                      onChange={setSelectedVendorId}
                      searchPlaceholder="Search medical center..."
                      options={clinics.map((c) => ({
                        value: c.id,
                        label: `${c.code} - ${c.name}`
                      }))}
                      className="w-full text-xs font-semibold bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-secondary"
                    />
                  </div>
                </div>
              )}

              {/* Bulk Upload Reports Button */}
              <button
                type="button"
                onClick={openBulkUploadModal}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-secondary hover:bg-secondary-hover text-white font-semibold text-xs transition-colors cursor-pointer shadow-xs"
              >
                <span className="material-symbols-outlined text-[16px]">upload_file</span>
                <span>Bulk Upload Reports</span>
              </button>

              {/* Bulk Download Reports PDFs Button */}
              <button
                type="button"
                onClick={() => {
                  setBulkDownloadScope('global');
                  setIsBulkDownloadOpen(true);
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-primary/20 bg-primary/5 hover:bg-primary/10 text-primary font-semibold text-xs transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">folder_zip</span>
                <span>Bulk Download PDFs</span>
              </button>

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

        {/* Hidden Single-Row PDF File Picker */}
        <input
          type="file"
          ref={singleFileInputRef}
          accept="application/pdf"
          onChange={handleSingleFileChange}
          className="hidden"
        />

        {/* Inline Upload Feedback Banner */}
        {uploadBanner && (
          <div
            className={`px-4 py-3 rounded-xl border text-xs font-semibold flex items-center justify-between gap-3 shadow-2xs ${
              uploadBanner.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            <div className="flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px]">
                {uploadBanner.type === 'success' ? 'check_circle' : 'error'}
              </span>
              <span>{uploadBanner.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setUploadBanner(null)}
              className="opacity-70 hover:opacity-100 cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]">close</span>
            </button>
          </div>
        )}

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
                          className="flex justify-between items-center gap-2.5 p-2 -mx-2 rounded-lg hover:bg-slate-50 transition-colors"
                        >
                          <div className="min-w-0">
                            <b className="text-[#14232b] text-[14px] block truncate">
                              {e.name}
                            </b>
                            <div className="text-[12px] text-[#62747d] truncate">
                              {s.co} · {e.done ? fmt(e.done) : 'Recent'}
                            </div>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <span
                              className={`text-[11px] py-0.5 px-2 rounded-full font-semibold whitespace-nowrap ${
                                e.fit === 'Fit'
                                  ? 'bg-[#e2f5e8] text-[#17803d]'
                                  : e.fit === 'Fit with restrictions'
                                  ? 'bg-[#fff1d6] text-[#a15c00]'
                                  : 'bg-[#fde4e1] text-[#b42318]'
                              }`}
                            >
                              {fp(e.fit) || 'Completed'}
                            </span>
                            <button
                              type="button"
                              onClick={() => openCertificateFor(s, e)}
                              title="Open Certificate"
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white hover:bg-[#FFF3EA] text-slate-700 hover:text-secondary text-[11px] font-semibold cursor-pointer transition-colors"
                            >
                              <span className="material-symbols-outlined text-[14px]">workspace_premium</span>
                              <span>Cert</span>
                            </button>
                            {e.pdf && (
                              <button
                                type="button"
                                onClick={() => openReportPdfFor(s, e)}
                                title="Open PDF Report"
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-secondary hover:bg-secondary-hover text-white text-[11px] font-semibold cursor-pointer transition-colors"
                              >
                                <span className="material-symbols-outlined text-[14px]">picture_as_pdf</span>
                                <span>Report</span>
                              </button>
                            )}
                          </div>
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
              <div className="flex items-center gap-2 flex-wrap">
                <input
                  type="text"
                  placeholder="Filter candidate by name / SAP ID..."
                  value={candidateSearchQuery}
                  onChange={(e) => setCandidateSearchQuery(e.target.value)}
                  className="bg-white border border-[#e1e7ea] rounded-lg px-3 py-1.5 text-xs text-[#14232b] focus:outline-none focus:border-secondary shadow-2xs w-56"
                />
                <button
                  type="button"
                  onClick={() => {
                    setBulkDownloadScope('batch');
                    setIsBulkDownloadOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-secondary hover:bg-secondary-hover text-white font-semibold text-xs transition-colors cursor-pointer shadow-xs whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[15px]">folder_zip</span>
                  <span>Bulk Download PDFs</span>
                </button>
                <button
                  type="button"
                  onClick={openBulkUploadModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-primary hover:bg-primary/90 text-white font-semibold text-xs transition-colors cursor-pointer shadow-xs whitespace-nowrap"
                >
                  <span className="material-symbols-outlined text-[15px]">folder_open</span>
                  <span>Bulk Upload PDFs</span>
                </button>
              </div>
            </div>

            {/* Filter Tabs */}
            <div className="flex gap-1.5 mb-3.5 flex-wrap">
              {(['All', 'Pending', 'Completed'] as const).map((tab) => (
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

            {/* Candidates Table Card (Direct PDF Report Management - No Conduct Modal) */}
            <div className="bg-white border border-[#e1e7ea] rounded-xl overflow-hidden shadow-2xs">
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-[#e1e7ea] bg-slate-50/50">
                      <th className="py-2.5 px-3 text-xs text-[#62747d] font-semibold">Employee</th>
                      <th className="py-2.5 px-3 text-xs text-[#62747d] font-semibold">SAP ID</th>
                      <th className="py-2.5 px-3 text-xs text-[#62747d] font-semibold">Iqama Number</th>
                      <th className="py-2.5 px-3 text-xs text-[#62747d] font-semibold">Status</th>
                      <th className="py-2.5 px-3 text-xs text-[#62747d] font-semibold">Fitness</th>
                      <th className="py-2.5 px-3 text-xs text-[#62747d] font-semibold">Report PDF</th>
                      <th className="py-2.5 px-3 text-xs text-[#62747d] font-semibold text-right">Action</th>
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
                        const statusKey = st(e);
                        const isUploading = uploadingRowId === e.id;
                        const isSavingFit = savingFitnessRowId === e.id;
                        const currentFitCode:
                          | 'FIT'
                          | 'CONDITIONAL'
                          | 'UNFIT'
                          | 'CONSULTATION_NEEDED'
                          | 'ABSENT_NOT_ADDRESSED'
                          | '' =
                          rowFitnessMap[e.id] ??
                          (e.fit === 'Fit'
                            ? 'FIT'
                            : e.fit === 'Fit with restrictions'
                            ? 'CONDITIONAL'
                            : e.fit === 'Unfit'
                            ? 'UNFIT'
                            : e.fit === 'Consultation Needed'
                            ? 'CONSULTATION_NEEDED'
                            : e.fit === 'Absent / Not Addressed'
                            ? 'ABSENT_NOT_ADDRESSED'
                            : '');
                        const statusBadge =
                          currentFitCode === 'FIT'
                            ? { label: 'Completed', cls: 'bg-[#e2f5e8] text-[#17803d]' }
                            : currentFitCode === 'UNFIT' || currentFitCode === 'CONDITIONAL'
                            ? { label: 'Not Cleared', cls: 'bg-[#fde4e1] text-[#b42318]' }
                            : currentFitCode === 'CONSULTATION_NEEDED'
                            ? { label: 'Consultation', cls: 'bg-purple-100 text-purple-800' }
                            : currentFitCode === 'ABSENT_NOT_ADDRESSED'
                            ? { label: 'Pending / Absent', cls: 'bg-slate-200/80 text-slate-700' }
                            : statusKey === 'Completed'
                            ? { label: 'Completed', cls: 'bg-[#e2f5e8] text-[#17803d]' }
                            : { label: 'Pending', cls: 'bg-[#fff1d6] text-[#a15c00]' };
                        return (
                          <tr
                            key={e.id}
                            className="hover:bg-[#FFF3EA]/40 transition-colors border-b border-[#e1e7ea] last:border-b-0 text-[14px]"
                          >
                            <td className="py-3 px-3">
                              <b className="text-[#14232b] block">{e.name}</b>
                              <div className="text-[12px] text-[#62747d]">{e.dept}</div>
                            </td>
                            <td className="py-3 px-3 text-[#14232b] font-mono text-xs font-semibold">{e.eid}</td>
                            <td className="py-3 px-3 text-[#62747d] font-mono text-xs">{e.iqama}</td>
                            <td className="py-3 px-3">
                              <span
                                className={`text-[12px] py-0.5 px-2.5 rounded-full font-semibold whitespace-nowrap ${statusBadge.cls}`}
                              >
                                {statusBadge.label}
                              </span>
                            </td>
                            <td className="py-3 px-3">
                              <div className="inline-flex items-center gap-1.5">
                                <select
                                  value={currentFitCode}
                                  disabled={isSavingFit || isUploading}
                                  onChange={(ev) =>
                                    handleSelectFitness(
                                      e,
                                      ev.target.value as
                                        | 'FIT'
                                        | 'CONDITIONAL'
                                        | 'UNFIT'
                                        | 'CONSULTATION_NEEDED'
                                        | 'ABSENT_NOT_ADDRESSED'
                                        | ''
                                    )
                                  }
                                  className={`text-xs font-semibold border rounded-lg px-2.5 py-1 focus:outline-none focus:border-secondary cursor-pointer disabled:opacity-60 ${
                                    currentFitCode === 'FIT'
                                      ? 'bg-[#e2f5e8] text-[#17803d] border-[#17803d]/25'
                                      : currentFitCode === 'CONDITIONAL'
                                      ? 'bg-[#fff1d6] text-[#a15c00] border-[#a15c00]/25'
                                      : currentFitCode === 'UNFIT'
                                      ? 'bg-[#fde4e1] text-[#b42318] border-[#b42318]/25'
                                      : currentFitCode === 'CONSULTATION_NEEDED'
                                      ? 'bg-purple-50 text-purple-800 border-purple-200'
                                      : currentFitCode === 'ABSENT_NOT_ADDRESSED'
                                      ? 'bg-slate-100 text-slate-700 border-slate-300'
                                      : 'bg-slate-50 text-slate-600 border-slate-200'
                                  }`}
                                >
                                  <option value="">Select fitness...</option>
                                  <option value="FIT">Fit</option>
                                  <option value="CONDITIONAL">Restricted</option>
                                  <option value="UNFIT">Unfit</option>
                                  <option value="CONSULTATION_NEEDED">Consultation Needed</option>
                                  <option value="ABSENT_NOT_ADDRESSED">Absent / Not Addressed</option>
                                </select>
                                {isSavingFit && (
                                  <span className="h-3.5 w-3.5 border-2 border-secondary/30 border-t-secondary rounded-full animate-spin" />
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              {e.pdf ? (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelectedPdfReport({
                                      id: e.rawRequest?.report?.id || e.id,
                                      employeeName: e.name,
                                      reportName: currentSet.type,
                                      iqamaId: e.iqama,
                                      employeeNo: e.eid,
                                      clinicName: currentClinic.name,
                                      fileUrl: e.pdf?.url
                                    })
                                  }
                                  className="inline-flex items-center gap-1 text-xs font-semibold text-secondary hover:underline cursor-pointer bg-transparent border-0 p-0"
                                >
                                  <span>📄</span>
                                  <span className="truncate max-w-[140px]">{e.pdf.name}</span>
                                </button>
                              ) : (
                                <span className="text-xs text-slate-400 italic">No PDF uploaded</span>
                              )}
                            </td>
                            <td className="py-3 px-3 text-right">
                              <div className="inline-flex items-center gap-1.5 justify-end">
                                <button
                                  type="button"
                                  disabled={isUploading}
                                  onClick={() => triggerSinglePdfUpload(e)}
                                  className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
                                    e.pdf
                                      ? 'border border-slate-200 bg-white hover:bg-slate-50 text-slate-700'
                                      : 'bg-secondary hover:bg-secondary-hover text-white shadow-2xs'
                                  }`}
                                >
                                  {isUploading ? (
                                    <>
                                      <span className="h-3 w-3 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                                      <span>Uploading...</span>
                                    </>
                                  ) : (
                                    <>
                                      <span className="material-symbols-outlined text-[15px]">upload_file</span>
                                      <span>{e.pdf ? 'Replace PDF' : 'Upload PDF'}</span>
                                    </>
                                  )}
                                </button>
                                {e.done && (
                                  <button
                                    type="button"
                                    title="View Certificate"
                                    onClick={() =>
                                      setSelectedCertificate({
                                        certificateNo: e.rawRequest?.report?.id || `CERT-${e.eid}`,
                                        requestId: e.id,
                                        employeeName: e.name,
                                        employeeNo: e.eid,
                                        iqamaId: e.iqama,
                                        nationality: 'Saudi / Expatriate',
                                        division: currentSet.co,
                                        department: e.dept,
                                        position: 'Workforce Specialist',
                                        clinicName: currentClinic.name,
                                        clinicCode: currentClinic.code,
                                        sapVendorNo: currentClinic.id,
                                        testName: currentSet.type,
                                        sapMaterialCode: e.rawRequest?.testId || '5004955',
                                        result: e.fit === 'Unfit' ? 'UNFIT' : 'FIT',
                                        testDate: e.done || DEFAULT_TODAY,
                                        validUntil: '2028-11-30',
                                        remarks: e.notes || 'Official PDF report uploaded and verified.',
                                        examiningPhysician: 'Dr. Farooq Al-Zahrani, MD'
                                      })
                                    }
                                    className="p-1.5 rounded-lg border border-slate-200 bg-white hover:bg-[#FFF3EA] text-slate-600 hover:text-secondary transition-colors cursor-pointer"
                                  >
                                    <span className="material-symbols-outlined text-[16px]">workspace_premium</span>
                                  </button>
                                )}
                              </div>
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
                      <th className="py-2.5 px-3.5 text-xs text-[#62747d] font-semibold">Access</th>
                      <th className="py-2.5 px-3.5 text-xs text-[#62747d] font-semibold text-right">Certificate &amp; Report</th>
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
                      submittedReports.map(({ s, e }) => {
                        const isUploading = uploadingRowId === e.id;
                        return (
                          <tr
                            key={e.id}
                            className="hover:bg-[#FFF3EA]/40 transition-colors border-b border-[#e1e7ea] last:border-b-0 text-[14px]"
                          >
                            <td className="py-3 px-3.5">
                              <b className="text-[#14232b] block">{e.name}</b>
                              <div className="text-[11.5px] text-[#62747d] font-mono">{e.eid}</div>
                            </td>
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
                                {fp(e.fit) || 'Fit'}
                              </span>
                            </td>
                            <td className="py-3 px-3.5 text-xs text-[#17803d] font-semibold whitespace-nowrap">
                              ● Shared
                            </td>
                            <td className="py-3 px-3.5 text-right">
                              <div className="inline-flex items-center gap-1.5 justify-end">
                                <button
                                  type="button"
                                  onClick={() => openCertificateFor(s, e)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-[#FFF3EA] text-slate-700 hover:text-secondary font-semibold text-xs transition-colors cursor-pointer"
                                >
                                  <span className="material-symbols-outlined text-[15px]">workspace_premium</span>
                                  <span>Certificate</span>
                                </button>
                                {e.pdf ? (
                                  <button
                                    type="button"
                                    onClick={() => openReportPdfFor(s, e)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-secondary hover:bg-secondary-hover text-white font-semibold text-xs shadow-2xs transition-colors cursor-pointer"
                                  >
                                    <span className="material-symbols-outlined text-[15px]">picture_as_pdf</span>
                                    <span>Open Report</span>
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    disabled={isUploading}
                                    onClick={() => triggerSinglePdfUpload(e)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-secondary/30 bg-[#FFF3EA] hover:bg-secondary text-[#9A4603] hover:text-white font-semibold text-xs transition-colors cursor-pointer disabled:opacity-50"
                                  >
                                    <span className="material-symbols-outlined text-[15px]">upload_file</span>
                                    <span>{isUploading ? 'Uploading...' : 'Upload PDF'}</span>
                                  </button>
                                )}
                              </div>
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
        </main>
      </div>

      {/* ========================================================
          BULK PDF REPORT UPLOAD MODAL (SAP ID Auto-Matching)
          ======================================================== */}
      {isBulkUploadOpen && (
        <div
          className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs z-50 flex items-center justify-center p-4 overflow-y-auto"
          onClick={(ev) => {
            if (ev.target === ev.currentTarget && !uploadingBulk) setIsBulkUploadOpen(false);
          }}
        >
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-2xl w-full overflow-hidden flex flex-col max-h-[90vh]">
            {/* Modal Header */}
            <div className="bg-primary text-white px-5 py-4 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-secondary/20 text-secondary flex items-center justify-center">
                  <span className="material-symbols-outlined text-[22px]">upload_file</span>
                </div>
                <div>
                  <h3 className="font-bold text-base m-0 leading-tight">Bulk Upload Medical Reports (PDF)</h3>
                  <p className="text-xs text-slate-300 mt-0.5 m-0">
                    Upload multiple PDFs or a folder — reports are automatically matched &amp; assigned by SAP ID
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={uploadingBulk}
                onClick={() => setIsBulkUploadOpen(false)}
                className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs text-slate-700">
              {/* Configuration Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                    Medical Test Protocol
                  </label>
                  <select
                    value={bulkTestId}
                    onChange={(e) => setBulkTestId(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-800 focus:outline-none focus:border-secondary"
                  >
                    {testsList.length > 0 ? (
                      testsList.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.id} — {t.name}
                        </option>
                      ))
                    ) : (
                      <option value="5004955">5004955 — Sadara medical test</option>
                    )}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                    Issue Date
                  </label>
                  <input
                    type="date"
                    value={bulkIssueDate}
                    onChange={(e) => setBulkIssueDate(e.target.value)}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-800 focus:outline-none focus:border-secondary"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-500 uppercase mb-1">
                    Fitness Status
                  </label>
                  <select
                    value={bulkResult}
                    onChange={(e) => setBulkResult(e.target.value as any)}
                    className="w-full bg-white border border-slate-200 rounded-lg px-2.5 py-2 text-xs text-slate-800 focus:outline-none focus:border-secondary"
                  >
                    <option value="FIT">Fit</option>
                    <option value="CONDITIONAL">Fit with restrictions</option>
                    <option value="UNFIT">Unfit</option>
                    <option value="CONSULTATION_NEEDED">Consultation Needed</option>
                    <option value="ABSENT_NOT_ADDRESSED">Absent / Not Addressed</option>
                  </select>
                </div>
              </div>

              {/* Drop / Picker Zone */}
              <div className="border-2 border-dashed border-slate-300 rounded-xl p-5 bg-slate-50/70 text-center space-y-3">
                <div className="text-slate-600">
                  <span className="material-symbols-outlined text-[32px] text-secondary block mb-1">cloud_upload</span>
                  <p className="font-semibold text-slate-800 text-sm m-0">
                    Select PDF reports named with employee SAP ID
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1 m-0">
                    Examples: <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200">11000016.pdf</code>,{' '}
                    <code className="bg-white px-1.5 py-0.5 rounded border border-slate-200">11000015_report.pdf</code>, or Iqama number
                  </p>
                </div>

                {/* Hidden inputs for files & folder */}
                <input
                  type="file"
                  ref={bulkFilesInputRef}
                  accept="application/pdf"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    const picked = Array.from(e.target.files || []).filter((f) =>
                      f.name.toLowerCase().endsWith('.pdf')
                    );
                    if (picked.length > 0) {
                      setSelectedPdfFiles(picked);
                      setBulkUploadResult(null);
                    }
                  }}
                />
                <input
                  type="file"
                  ref={bulkFolderInputRef}
                  accept="application/pdf"
                  multiple
                  {...({ webkitdirectory: '', directory: '' } as any)}
                  className="hidden"
                  onChange={(e) => {
                    const picked = Array.from(e.target.files || []).filter((f) =>
                      f.name.toLowerCase().endsWith('.pdf')
                    );
                    if (picked.length > 0) {
                      setSelectedPdfFiles(picked);
                      setBulkUploadResult(null);
                    }
                  }}
                />

                <div className="flex items-center justify-center gap-2.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => bulkFilesInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-secondary hover:bg-secondary-hover text-white font-semibold text-xs shadow-xs cursor-pointer transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px]">description</span>
                    <span>Select PDF Files</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => bulkFolderInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-800 font-semibold text-xs cursor-pointer transition-colors"
                  >
                    <span className="material-symbols-outlined text-[16px]">folder_open</span>
                    <span>Select Folder</span>
                  </button>
                </div>
              </div>

              {/* Selected Files & SAP ID Auto-Match Preview */}
              {selectedPdfFiles.length > 0 && !bulkUploadResult && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-slate-800 text-xs">
                      Selected Files ({selectedPdfFiles.length}) — SAP ID Match Preview
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedPdfFiles([])}
                      className="text-red-600 hover:underline text-[11px] font-semibold cursor-pointer bg-transparent border-0"
                    >
                      Clear Selection
                    </button>
                  </div>
                  <div className="border border-slate-200 rounded-xl overflow-hidden max-h-52 overflow-y-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-[11px] text-slate-500">
                        <tr>
                          <th className="py-2 px-3">PDF Filename</th>
                          <th className="py-2 px-3">Detected SAP ID</th>
                          <th className="py-2 px-3">Matched Employee</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {bulkFilePreviews.map((item, idx) => (
                          <tr key={idx}>
                            <td className="py-2 px-3 font-medium text-slate-800 truncate max-w-[200px]">
                              📄 {item.file.name}
                            </td>
                            <td className="py-2 px-3 font-mono text-slate-700">{item.extractedId}</td>
                            <td className="py-2 px-3">
                              {item.matchedCandidate ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold text-[11px]">
                                  ✓ {item.matchedCandidate.name} ({item.matchedSetId})
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 font-semibold text-[11px]">
                                  Will match against master DB
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Upload Result Summary */}
              {bulkUploadResult && (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 flex items-center justify-between">
                    <div className="flex items-center gap-2 font-bold">
                      <span className="material-symbols-outlined text-[20px] text-emerald-600">check_circle</span>
                      <span>
                        Matched &amp; Linked: {bulkUploadResult.matchedCount || 0} reports
                        {bulkUploadResult.unmatchedCount > 0
                          ? ` · Unmatched: ${bulkUploadResult.unmatchedCount}`
                          : ''}
                      </span>
                    </div>
                  </div>

                  {bulkUploadResult.matched?.length > 0 && (
                    <div className="border border-emerald-200 rounded-xl overflow-hidden max-h-40 overflow-y-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead className="bg-emerald-50/70 text-[11px] text-emerald-800">
                          <tr>
                            <th className="py-1.5 px-3">Employee</th>
                            <th className="py-1.5 px-3">SAP ID</th>
                            <th className="py-1.5 px-3">Linked File</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-emerald-100">
                          {bulkUploadResult.matched.map((m: any, i: number) => (
                            <tr key={i}>
                              <td className="py-1.5 px-3 font-semibold text-slate-800">{m.employeeName}</td>
                              <td className="py-1.5 px-3 font-mono text-slate-600">{m.employeeNo}</td>
                              <td className="py-1.5 px-3 text-emerald-700">📄 {m.fileName}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {bulkUploadResult.unmatched?.length > 0 && (
                    <div className="border border-red-200 rounded-xl overflow-hidden max-h-36 overflow-y-auto">
                      <div className="bg-red-50 px-3 py-1.5 text-[11px] font-bold text-red-800">
                        Unmatched Files ({bulkUploadResult.unmatched.length})
                      </div>
                      <div className="divide-y divide-red-100 bg-white">
                        {bulkUploadResult.unmatched.map((u: any, i: number) => (
                          <div key={i} className="px-3 py-1.5 text-xs flex justify-between gap-2">
                            <span className="font-medium text-slate-800">{u.fileName}</span>
                            <span className="text-red-600">{u.reason}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2 shrink-0">
              <button
                type="button"
                disabled={uploadingBulk}
                onClick={() => setIsBulkUploadOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 font-semibold text-xs cursor-pointer"
              >
                {bulkUploadResult ? 'Done' : 'Cancel'}
              </button>
              {!bulkUploadResult && (
                <button
                  type="button"
                  disabled={selectedPdfFiles.length === 0 || uploadingBulk}
                  onClick={handleBulkPdfUpload}
                  className="px-4 py-2 rounded-lg bg-secondary hover:bg-secondary-hover text-white font-semibold text-xs shadow-xs cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  {uploadingBulk && (
                    <span className="h-3.5 w-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />
                  )}
                  <span>
                    {uploadingBulk
                      ? 'Uploading & Matching...'
                      : `Upload & Match ${selectedPdfFiles.length} Report${selectedPdfFiles.length === 1 ? '' : 's'}`}
                  </span>
                </button>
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

      {/* Bulk PDF Reports Download Modal (Global or Scoped to Active Request Batch) */}
      <BulkPdfDownloadModal
        isOpen={isBulkDownloadOpen}
        onClose={() => setIsBulkDownloadOpen(false)}
        lockedVendorId={userRole === 'CLINIC' ? (vendorId || selectedVendorId) : undefined}
        defaultBatchId={bulkDownloadScope === 'batch' && currentSet ? currentSet.id : ''}
        scopedBatchLabel={bulkDownloadScope === 'batch' && currentSet ? `${currentSet.co} · ${currentSet.id}` : undefined}
        scopedEmployees={
          bulkDownloadScope === 'batch' && currentSet
            ? currentSet.emps.map((emp) => ({
                id: emp.rawRequest?.employeeId || emp.id,
                employeeNo: emp.eid,
                name: emp.name,
                iqamaId: emp.iqama,
                department: emp.dept
              }))
            : undefined
        }
      />
    </div>
  );
};
