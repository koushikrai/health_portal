import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import { CertificateModal } from '../components/certificate/CertificateModal';
import { PdfReportViewerModal } from '../components/certificate/PdfReportViewerModal';
import { SlotWorkforcePanel } from '../components/slots/SlotAssignmentModal';
import { useInfiniteSlice, InfiniteScrollSentinel } from '../components/common/InfiniteScrollSentinel';

interface RequestsQueueViewProps {
  userRole?: string;
}

interface BatchEmployee {
  id: string; // Request ID e.g. REQ-2026-0104-01
  employeeId: string;
  empNo: string;
  name: string;
  iqamaId?: string;
  dept: string;
  testName?: string;
  cardStatus: string;
  priority?: boolean;
  daysToExpiry?: number | null;
  expiresAt?: string | null;
  status: string; // 'WAITING' | 'SUBMITTED' | 'SCHEDULED' | 'COMPLETED' | 'CANCELLED' | 'REJECTED'
  assignedClinicId?: string | null;
  assignedClinicCode?: string | null;
  assignedClinicName?: string | null;
  hasPdf?: boolean;
  pdfFileUrl?: string | null;
  reportId?: string | null;
  isDone?: boolean;
  isCertified?: boolean;
  requestedDate?: string;
  rawRequest?: any;
}

interface ClearanceBatch {
  id: string; // REQ-2026-0104
  title: string;
  plant: string;
  plantCategory: 'YANPET' | 'SABIC' | 'SADARA' | 'OTHER';
  requestedDate: string;
  protocolType: string;
  subStatus: string;
  totalEmployees: number;
  assignedCount: number;
  unassignedCount: number;
  doneCount: number;
  pendingCount: number;
  isOverdue?: boolean;
  employees: BatchEmployee[];
}

interface SparklineProps {
  color: string;
  gradientId: string;
  linePath: string;
  areaPath: string;
  endX: number;
  endY: number;
}

const Sparkline: React.FC<SparklineProps> = ({
  color,
  gradientId,
  linePath,
  areaPath,
  endX,
  endY,
}) => (
  <div className="w-20 sm:w-24 h-8 shrink-0">
    <svg className="w-full h-full overflow-visible" viewBox="0 0 100 36" preserveAspectRatio="none">
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.25" />
          <stop offset="100%" stopColor={color} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      <path d={areaPath} fill={`url(#${gradientId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={endX} cy={endY} r="2.5" fill={color} />
      <circle cx={endX} cy={endY} r="5" fill={color} fillOpacity="0.25" className="animate-pulse" />
    </svg>
  </div>
);

export const RequestsQueueView: React.FC<RequestsQueueViewProps> = ({ userRole = 'HR' }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Top-level Request Mode Toggle: 'standard' (Normally Requested) vs 'slots' (Booked Slots & Workforce Assignment)
  const [requestMode, setRequestMode] = useState<'standard' | 'slots'>(() =>
    searchParams.get('mode') === 'slots' || searchParams.get('tab') === 'slots' ? 'slots' : 'standard'
  );
  const [slotQueue, setSlotQueue] = useState<any[]>([]);
  const [selectedSlotId, setSelectedSlotId] = useState<string>(() => searchParams.get('slotId') || '');
  const [slotSearch, setSlotSearch] = useState<string>('');
  const [slotStatusFilter, setSlotStatusFilter] = useState<'ALL' | 'PENDING' | 'FULL'>('ALL');

  useEffect(() => {
    const modeParam = searchParams.get('mode') || searchParams.get('tab');
    const slotParam = searchParams.get('slotId');
    if (modeParam === 'slots') setRequestMode('slots');
    else if (modeParam === 'standard') setRequestMode('standard');
    if (slotParam) setSelectedSlotId(slotParam);
  }, [searchParams]);

  const handleSwitchRequestMode = (mode: 'standard' | 'slots') => {
    setRequestMode(mode);
    const nextParams: Record<string, string> = { mode };
    if (mode === 'slots' && (selectedSlotId || slotQueue[0]?.id)) {
      nextParams.slotId = selectedSlotId || slotQueue[0].id;
    }
    setSearchParams(nextParams, { replace: true });
  };

  // Navigation & Filter State
  const [selectedPlant, setSelectedPlant] = useState<'ALL' | 'YANPET' | 'SABIC' | 'SADARA'>('ALL');
  const [selectedBatchId, setSelectedBatchId] = useState<string>('');
  const [batchSearch, setBatchSearch] = useState<string>('');

  // Table Filter & Sorting State
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'UNASSIGNED' | 'ASSIGNED' | 'EXPIRING' | 'WAITING' | 'SUBMITTED' | 'CANCELLED'>('ALL');
  const [clinicFilter, setClinicFilter] = useState<string>('ALL');
  const [employeeSearch, setEmployeeSearch] = useState<string>('');
  type SortField = 'UNASSIGNED_FIRST' | 'RECENT_FIRST' | 'EXPIRING_FIRST' | 'CLINIC' | 'DEPARTMENT' | 'EMP_NO' | 'NAME';
  const [sortField, setSortField] = useState<SortField>('UNASSIGNED_FIRST');
  const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('asc');

  // Allocation & Dispatch Controls
  const [assignCount, setAssignCount] = useState<number>(30);
  const [selectedClinicId, setSelectedClinicId] = useState<string>('V1');
  const [selectedEmployeeIds, setSelectedEmployeeIds] = useState<string[]>([]);
  const [currentPage, setCurrentPage] = useState<number>(1);
  const pageSize = 15;

  // Real Database Data
  const [requests, setRequests] = useState<any[]>([]);
  const [clinics, setClinics] = useState<any[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [toastMessage, setToastMessage] = useState<string>('');

  // Modals
  const [isProtocolSpecsOpen, setIsProtocolSpecsOpen] = useState<boolean>(false);
  const [isAddStaffOpen, setIsAddStaffOpen] = useState<boolean>(false);
  const [isCreateBatchOpen, setIsCreateBatchOpen] = useState<boolean>(false);
  const [selectedCertificate, setSelectedCertificate] = useState<any>(null);
  const [selectedPdfReport, setSelectedPdfReport] = useState<any>(null);
  const [queueSection, setQueueSection] = useState<'bulk' | 'single'>('bulk');
  const [singleSearch, setSingleSearch] = useState('');

  // New staff input state
  const [newStaffName, setNewStaffName] = useState('');
  const [newStaffNo, setNewStaffNo] = useState('');
  const [newStaffDept, setNewStaffDept] = useState('LOGISTIC');

  // New batch input state
  const [newBatchTitle, setNewBatchTitle] = useState('Yanpet Turnaround Q4 Intake');
  const [newBatchPlant, setNewBatchPlant] = useState<'YANPET' | 'SABIC' | 'SADARA' | 'OTHER'>('YANPET');
  const [newBatchTestId, setNewBatchTestId] = useState('5004972');
  const [newBatchEmpNo, setNewBatchEmpNo] = useState('11000018');
  const [newBatchEmpName, setNewBatchEmpName] = useState('Lead Turnaround Technician');

  // Load database data & keep queue synchronized in real time
  useEffect(() => {
    loadData();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        loadData(true);
      }
    }, 10000);
    const onFocusOrVis = () => {
      if (document.visibilityState === 'visible') {
        loadData(true);
      }
    };
    window.addEventListener('focus', onFocusOrVis);
    document.addEventListener('visibilitychange', onFocusOrVis);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', onFocusOrVis);
      document.removeEventListener('visibilitychange', onFocusOrVis);
    };
  }, []);

  const loadData = async (silent = false) => {
    try {
      if (!silent) setLoading(true);
      const [reqRes, clinicRes, slotRes] = await Promise.all([
        api.getRequests(),
        api.getClinics(),
        api.getSlotQueue().catch(() => ({ data: { requests: [] } }))
      ]);
      setRequests(reqRes.data?.requests || []);
      const fetchedSlots = slotRes.data?.requests || [];
      setSlotQueue(fetchedSlots);
      if (!selectedSlotId && fetchedSlots.length > 0) {
        setSelectedSlotId(fetchedSlots[0].id);
      }
      if (clinicRes.data?.clinics && clinicRes.data.clinics.length > 0) {
        setClinics(clinicRes.data.clinics);
        if (!silent) {
          setSelectedClinicId(prev => prev || clinicRes.data.clinics[0].id);
        }
      }
    } catch (e) {
      console.error('Failed to load queue data:', e);
    } finally {
      if (!silent) setLoading(false);
    }
  };

  const clinicList = clinics.length > 0 ? clinics : [
    { id: 'V1', code: 'BAK', name: 'Badr Al Khaleej Polyclinic Co.' },
    { id: 'V2', code: 'GAMC', name: 'Gulf Asian Medical Centre' },
    { id: 'V3', code: 'JMC', name: 'Jubail Medical Center' },
    { id: 'V4', code: 'ARZ', name: 'Arrazi Medical Center' },
    { id: 'V5', code: 'DINA', name: 'Dina Medical Center' }
  ];

  // Parse requests into the 4 Industrial Clearance Batches
  const batches: ClearanceBatch[] = useMemo(() => {
    const batchConfigs = [
      {
        id: 'REQ-2026-0104',
        title: 'Yanpet medical test',
        plant: 'Yanpet Plant',
        plantCategory: 'YANPET' as const,
        requestedDate: '02 Nov 2026',
        protocolType: 'Periodic Clearance',
        subStatus: 'Currently Editing →',
        isOverdue: false
      },
      {
        id: 'REQ-2026-0101',
        title: 'Sadara medical test',
        plant: 'Complex South',
        plantCategory: 'SADARA' as const,
        requestedDate: '28 Oct 2026',
        protocolType: 'Annual Comprehensive',
        subStatus: 'Overdue 2 days',
        isOverdue: true
      },
      {
        id: 'REQ-2026-0102',
        title: 'SABIC medical screening with TSH',
        plant: 'Jubail Site',
        plantCategory: 'SABIC' as const,
        requestedDate: '30 Oct 2026',
        protocolType: 'Endocrine & Fitness Panel',
        subStatus: 'Pending Doctor Review',
        isOverdue: false
      },
      {
        id: 'REQ-2026-0103',
        title: 'General medical fitness',
        plant: 'Logistics Wing',
        plantCategory: 'OTHER' as const,
        requestedDate: '01 Nov 2026',
        protocolType: 'Contractor Onboarding',
        subStatus: 'Standard SLA',
        isOverdue: false
      }
    ];

    // Helper: identify requests originating from Slot Bookings (handled in the dedicated Booked Slots toggle)
    const isSlotBasedRequest = (r: any) => {
      if (r.id?.startsWith('SR-')) return true;
      if (r.note) {
        try {
          const meta = typeof r.note === 'string' ? JSON.parse(r.note) : r.note;
          if (meta?.slotRequestId) return true;
        } catch (_) {}
      }
      return false;
    };

    const standardRequests = requests.filter(r => !isSlotBasedRequest(r));

    // Dynamically include any custom bulk upload batches (excluding SR- slot requests)
    const dynamicConfigs: any[] = [];
    const knownIds = new Set(batchConfigs.map(c => c.id));
    standardRequests.forEach(r => {
      let bId = '';
      let meta: any = null;
      if (r.note) {
        try { meta = typeof r.note === 'string' ? JSON.parse(r.note) : r.note; } catch (_) {}
      }
      if (meta?.batchId && !knownIds.has(meta.batchId)) {
        bId = meta.batchId;
      } else if (r.id.startsWith('BULK-')) {
        const parts = r.id.split('-');
        const autoId = parts.slice(0, 3).join('-');
        if (!knownIds.has(autoId)) bId = autoId;
      }
      if (bId && !knownIds.has(bId)) {
        knownIds.add(bId);
        const plantStr = meta?.plant || r.department || 'ECC Main Facility';
        let plantCategory: 'YANPET' | 'SABIC' | 'SADARA' | 'OTHER' = 'OTHER';
        if (/yanpet/i.test(plantStr)) plantCategory = 'YANPET';
        else if (/sabic/i.test(plantStr)) plantCategory = 'SABIC';
        else if (/sadara/i.test(plantStr)) plantCategory = 'SADARA';

        dynamicConfigs.push({
          id: bId,
          title: meta?.batchName || `Bulk Batch ${bId}`,
          plant: plantStr,
          plantCategory,
          requestedDate: r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Today',
          protocolType: meta?.fileName ? `Upload: ${meta.fileName}` : 'Bulk Roster Intake',
          subStatus: 'Batch Intake',
          isOverdue: false
        });
      }
    });

    const allConfigs = [...batchConfigs, ...dynamicConfigs];

    // Check if there are any unbatched normal individual requests (e.g. from New Request intake)
    const matchedIds = new Set<string>();
    allConfigs.forEach(cfg => {
      standardRequests.forEach(r => {
        if (r.id.startsWith(cfg.id) || (r.note && typeof r.note === 'string' && r.note.includes(cfg.id))) {
          matchedIds.add(r.id);
        }
      });
    });
    const unbatchedSingles = standardRequests.filter(r => !matchedIds.has(r.id));
    if (unbatchedSingles.length > 0) {
      allConfigs.push({
        id: 'REQ-INDIVIDUAL',
        title: 'Individual Clearance Requests',
        plant: 'All Facilities',
        plantCategory: 'OTHER' as const,
        requestedDate: 'Ongoing',
        protocolType: 'Standard Intake',
        subStatus: `${unbatchedSingles.length} Requests`,
        isOverdue: false
      });
    }

    const mapEmployees = (reqList: any[], defaultBatchId: string): BatchEmployee[] => {
      return reqList.map((r, idx) => {
        let meta: any = {};
        if (r.note) {
          try {
            meta = typeof r.note === 'string' ? JSON.parse(r.note) : r.note;
          } catch (_) {}
        }
        const emp = r.employee || {};
        const expiresAtDate = r.report?.expiresAt ? new Date(r.report.expiresAt) : null;
        const daysToExpiry = expiresAtDate ? Math.ceil((expiresAtDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24)) : null;
        const isExpiring = Boolean(meta.priority || (daysToExpiry !== null && daysToExpiry <= 60));
        const hasPdf = Boolean(r.report?.fileUrl);
        const isCertified = Boolean(r.status === 'COMPLETED' && r.report?.id && r.report?.result);
        const isDone = isCertified;

        return {
          id: r.id,
          employeeId: emp.id || r.employeeId,
          empNo: emp.employeeNo || `E102${20 + idx}`,
          name: emp.name || `Employee ${idx + 1}`,
          iqamaId: emp.iqamaId,
          dept: r.department || emp.department || 'LOGISTIC',
          testName: r.test?.name || 'Occupational Medical Test',
          cardStatus: isExpiring
            ? `Expiring ≤60d${expiresAtDate ? ` • ${expiresAtDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}` : ''}`
            : (r.vendor ? r.vendor.name : (r.vendorId ? 'Assigned' : 'No card')),
          priority: Boolean(isExpiring),
          daysToExpiry,
          expiresAt: r.report?.expiresAt || null,
          status: r.status || 'WAITING',
          assignedClinicId: r.vendorId || null,
          assignedClinicCode: r.vendor?.code || null,
          assignedClinicName: r.vendor?.name || null,
          hasPdf,
          pdfFileUrl: r.report?.fileUrl || null,
          reportId: r.report?.id || null,
          isDone,
          isCertified,
          requestedDate: r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Recent',
          rawRequest: r
        };
      });
    };

    const parseDisplayDateMs = (dateStr: string): number => {
      if (!dateStr || dateStr === 'Ongoing' || dateStr === 'Recent') return 0;
      if (dateStr === 'Today') return Date.now();
      const parsed = Date.parse(dateStr);
      return Number.isNaN(parsed) ? 0 : parsed;
    };

    const builtBatches = allConfigs.map(cfg => {
      const bReqs = cfg.id === 'REQ-INDIVIDUAL'
        ? unbatchedSingles
        : standardRequests.filter(r => r.id.startsWith(cfg.id) || (r.note && typeof r.note === 'string' && r.note.includes(cfg.id)));
      const employees = mapEmployees(bReqs, cfg.id);
      const assignedCount = employees.filter(e => Boolean(e.assignedClinicId || e.assignedClinicCode)).length;
      const totalEmployees = employees.length;
      const unassignedCount = totalEmployees - assignedCount;
      const doneCount = employees.filter(e => e.isCertified).length;
      const pendingCount = totalEmployees - doneCount;

      const latestCreatedAt = bReqs.reduce((maxTs, r) => {
        const ts = r.createdAt ? new Date(r.createdAt).getTime() : 0;
        return ts > maxTs ? ts : maxTs;
      }, 0);
      const displayDateTs = parseDisplayDateMs(cfg.requestedDate);
      const latestReq = bReqs[0];
      const effectiveRequestedDate =
        cfg.id === 'REQ-INDIVIDUAL' && latestReq?.createdAt
          ? new Date(latestReq.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
          : cfg.requestedDate;

      return {
        id: cfg.id,
        title: cfg.title,
        plant: cfg.plant,
        plantCategory: cfg.plantCategory,
        requestedDate: effectiveRequestedDate,
        protocolType: cfg.protocolType,
        subStatus: cfg.subStatus,
        isOverdue: cfg.isOverdue,
        totalEmployees,
        assignedCount,
        unassignedCount,
        doneCount,
        pendingCount,
        employees,
        _latestCreatedAt: latestCreatedAt || displayDateTs,
        _displayDateTs: displayDateTs || latestCreatedAt
      };
    });

    // Sort batches so the most recent requests/batches are always on top.
    // Batches created within 60s of each other (e.g. initial DB seed) fall back to their requestedDate descending.
    builtBatches.sort((a, b) => {
      const createdDiff = b._latestCreatedAt - a._latestCreatedAt;
      if (Math.abs(createdDiff) > 60_000) {
        return createdDiff;
      }
      if (b._displayDateTs !== a._displayDateTs) {
        return b._displayDateTs - a._displayDateTs;
      }
      if (createdDiff !== 0) {
        return createdDiff;
      }
      return b.id.localeCompare(a.id, undefined, { numeric: true });
    });

    return builtBatches.map(({ _latestCreatedAt, _displayDateTs, ...batch }) => batch);
  }, [requests]);

  // Single candidate clearance requests (non-batch normal requests)
  const singleRequests: BatchEmployee[] = useMemo(() => {
    const bulkIds = new Set(batches.flatMap(b => b.employees.map(e => e.id)));
    const singles = requests.filter(r => !bulkIds.has(r.id) && !r.id?.startsWith('SR-'));
    return singles.map((r, idx) => {
      let meta: any = {};
      if (r.note) {
        try {
          meta = typeof r.note === 'string' ? JSON.parse(r.note) : r.note;
        } catch (_) {}
      }
      const emp = r.employee || {};
      const expiresAtDate = r.report?.expiresAt ? new Date(r.report.expiresAt) : null;
      const daysToExpiry = expiresAtDate ? Math.ceil((expiresAtDate.getTime() - Date.now()) / (1000 * 60 * 60 * 24)) : null;
      const isExpiring = Boolean(meta.priority || (daysToExpiry !== null && daysToExpiry <= 60));
      const hasPdf = Boolean(r.report?.fileUrl);
      const isCertified = Boolean(r.status === 'COMPLETED' && r.report?.id && r.report?.result);
      const isDone = isCertified;
      return {
        id: r.id,
        employeeId: emp.id || r.employeeId,
        empNo: emp.employeeNo || `E102${20 + idx}`,
        name: emp.name || `Employee ${idx + 1}`,
        iqamaId: emp.iqamaId,
        dept: r.department || emp.department || 'LOGISTIC',
        testName: r.test?.name || 'Occupational Medical Test',
        cardStatus: isExpiring
          ? `Expiring ≤60d${expiresAtDate ? ` • ${expiresAtDate.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}` : ''}`
          : (r.vendor ? r.vendor.name : (r.vendorId ? 'Assigned' : 'No card')),
        priority: Boolean(isExpiring),
        daysToExpiry,
        expiresAt: r.report?.expiresAt || null,
        status: r.status || 'WAITING',
        assignedClinicId: r.vendorId || null,
        assignedClinicCode: r.vendor?.code || null,
        assignedClinicName: r.vendor?.name || null,
        hasPdf,
        pdfFileUrl: r.report?.fileUrl || null,
        reportId: r.report?.id || null,
        isDone,
        isCertified,
        requestedDate: r.createdAt ? new Date(r.createdAt).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : 'Recent',
        rawRequest: r
      };
    });
  }, [requests, batches]);

  const filteredSingleRequests = useMemo(() => {
    let list = singleRequests;
    if (singleSearch.trim()) {
      const q = singleSearch.toLowerCase().trim();
      list = singleRequests.filter(s =>
        s.name.toLowerCase().includes(q) ||
        s.empNo.toLowerCase().includes(q) ||
        (s.iqamaId && s.iqamaId.includes(q)) ||
        s.dept.toLowerCase().includes(q)
      );
    }
    return [...list].sort((a, b) => {
      const aAssigned = Boolean(a.assignedClinicId || a.assignedClinicCode);
      const bAssigned = Boolean(b.assignedClinicId || b.assignedClinicCode);
      if (!aAssigned && bAssigned) return -1;
      if (aAssigned && !bAssigned) return 1;

      if (a.priority && !b.priority) return -1;
      if (!a.priority && b.priority) return 1;

      const aCreated = a.rawRequest?.createdAt ? new Date(a.rawRequest.createdAt).getTime() : 0;
      const bCreated = b.rawRequest?.createdAt ? new Date(b.rawRequest.createdAt).getTime() : 0;
      if (bCreated !== aCreated) return bCreated - aCreated;

      return (a.empNo || '').localeCompare(b.empNo || '');
    });
  }, [singleRequests, singleSearch]);

  // Filter Batches by Plant Selector and Search
  const filteredBatches = useMemo(() => {
    return batches.filter(b => {
      if (selectedPlant !== 'ALL' && b.plantCategory !== selectedPlant) return false;
      if (batchSearch.trim()) {
        const q = batchSearch.toLowerCase().trim();
        return (
          b.id.toLowerCase().includes(q) ||
          b.title.toLowerCase().includes(q) ||
          b.plant.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [batches, selectedPlant, batchSearch]);

  // Active Selected Batch (defaults to newest matching batch on top)
  const activeBatch = useMemo(() => {
    return (
      filteredBatches.find(b => b.id === selectedBatchId) ||
      batches.find(b => b.id === selectedBatchId) ||
      filteredBatches[0] ||
      batches[0]
    );
  }, [batches, filteredBatches, selectedBatchId]);

  // Update assignCount when active batch changes
  useEffect(() => {
    if (activeBatch) {
      setAssignCount(activeBatch.unassignedCount ?? 0);
      setCurrentPage(1);
    }
  }, [activeBatch?.id]);

  // Filtered Pre-Booked Slot Requests for the 'slots' toggle mode (most recent on top)
  const filteredSlotQueue = useMemo(() => {
    const filtered = slotQueue.filter((s: any) => {
      if (selectedPlant !== 'ALL') {
        const plantStr = `${s.plant || ''} ${s.title || ''} ${s.department || ''}`.toLowerCase();
        if (!plantStr.includes(selectedPlant.toLowerCase())) return false;
      }
      if (slotStatusFilter === 'PENDING') {
        if ((s.assignedSlots || 0) >= (s.requestedSlots || 0)) return false;
      } else if (slotStatusFilter === 'FULL') {
        if ((s.assignedSlots || 0) < (s.requestedSlots || 0)) return false;
      }
      if (slotSearch.trim()) {
        const q = slotSearch.trim().toLowerCase();
        return (
          s.id?.toLowerCase().includes(q) ||
          s.title?.toLowerCase().includes(q) ||
          s.department?.toLowerCase().includes(q) ||
          (s.plant && s.plant.toLowerCase().includes(q))
        );
      }
      return true;
    });

    return [...filtered].sort((a: any, b: any) => {
      const aTs = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const bTs = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (bTs !== aTs) return bTs - aTs;
      return String(b.id || '').localeCompare(String(a.id || ''), undefined, { numeric: true });
    });
  }, [slotQueue, selectedPlant, slotStatusFilter, slotSearch]);

  const activeSlotItem = useMemo(() => {
    return slotQueue.find((s: any) => s.id === selectedSlotId) || filteredSlotQueue[0] || slotQueue[0] || null;
  }, [slotQueue, filteredSlotQueue, selectedSlotId]);

  // Infinite scroll refs & slices for Clearance Batches and Booked Slot Quotas sidebars
  const batchListScrollRef = useRef<HTMLDivElement | null>(null);
  const slotListScrollRef = useRef<HTMLDivElement | null>(null);

  const batchListSlice = useInfiniteSlice(filteredBatches, {
    initialCount: 10,
    step: 8,
    resetKey: `${selectedPlant}|${batchSearch}`
  });

  const slotListSlice = useInfiniteSlice(filteredSlotQueue, {
    initialCount: 10,
    step: 8,
    resetKey: `${selectedPlant}|${slotStatusFilter}|${slotSearch}`
  });

  const slotTelemetry = useMemo(() => {
    const totalSlotRequests = slotQueue.length;
    const totalQuotaSlots = slotQueue.reduce((sum: number, s: any) => sum + (s.requestedSlots || 0), 0);
    const totalAllocatedToClinics = slotQueue.reduce((sum: number, s: any) => sum + (s.allocatedSlots || 0), 0);
    const totalWorkforceAssigned = slotQueue.reduce((sum: number, s: any) => sum + (s.assignedSlots || 0), 0);
    const vacantSlots = Math.max(0, totalQuotaSlots - totalWorkforceAssigned);
    const assignedPercent = totalQuotaSlots > 0 ? Math.round((totalWorkforceAssigned / totalQuotaSlots) * 100) : 0;
    return {
      totalSlotRequests,
      totalQuotaSlots,
      totalAllocatedToClinics,
      totalWorkforceAssigned,
      vacantSlots,
      assignedPercent
    };
  }, [slotQueue]);

  // Filter counts for active batch
  const filterCounts = useMemo(() => {
    const employees = activeBatch?.employees || [];
    const total = employees.length;
    const unassigned = employees.filter(e => !e.assignedClinicId && !e.assignedClinicCode && e.status !== 'CANCELLED').length;
    const assigned = employees.filter(e => Boolean(e.assignedClinicId || e.assignedClinicCode) && e.status !== 'CANCELLED').length;
    const waiting = employees.filter(e => e.status === 'WAITING').length;
    const submitted = employees.filter(e => e.status === 'SUBMITTED').length;
    const cancelled = employees.filter(e => e.status === 'CANCELLED').length;
    const expiring = employees.filter(e =>
      Boolean(
        e.priority ||
        (typeof e.daysToExpiry === 'number' && e.daysToExpiry <= 60) ||
        (e.cardStatus && /expir/i.test(e.cardStatus))
      ) && e.status !== 'CANCELLED'
    ).length;

    const clinicCounts: Record<string, number> = {};
    clinicList.forEach(c => {
      clinicCounts[c.id] = employees.filter(e =>
        e.status !== 'CANCELLED' && (
          e.assignedClinicId === c.id ||
          e.assignedClinicCode === c.code ||
          (e.assignedClinicName && e.assignedClinicName.toLowerCase().includes(c.name.toLowerCase()))
        )
      ).length;
    });

    return {
      total,
      unassigned,
      assigned,
      waiting,
      submitted,
      cancelled,
      expiring,
      clinicCounts
    };
  }, [activeBatch?.employees, clinicList]);

  // Filter Reset Handler
  const handleResetFilters = () => {
    setStatusFilter('ALL');
    setClinicFilter('ALL');
    setEmployeeSearch('');
    setSortField('UNASSIGNED_FIRST');
    setSortOrder('asc');
    setCurrentPage(1);
  };

  // Sort Toggle Handler
  const handleSortChange = (field: SortField) => {
    if (sortField === field) {
      setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortOrder('asc');
    }
    setCurrentPage(1);
  };

  // Filtered, Sorted and Paginated Employees for Active Batch
  const processedEmployees = useMemo(() => {
    let list = [...(activeBatch?.employees || [])];

    // 1. Filter by Assignment & Request Status
    if (statusFilter === 'UNASSIGNED') {
      list = list.filter(e => !e.assignedClinicId && !e.assignedClinicCode && e.status !== 'CANCELLED');
    } else if (statusFilter === 'ASSIGNED') {
      list = list.filter(e => Boolean(e.assignedClinicId || e.assignedClinicCode) && e.status !== 'CANCELLED');
    } else if (statusFilter === 'WAITING') {
      list = list.filter(e => e.status === 'WAITING');
    } else if (statusFilter === 'SUBMITTED') {
      list = list.filter(e => e.status === 'SUBMITTED');
    } else if (statusFilter === 'CANCELLED') {
      list = list.filter(e => e.status === 'CANCELLED');
    } else if (statusFilter === 'EXPIRING') {
      list = list.filter(e =>
        Boolean(
          e.priority ||
          (typeof e.daysToExpiry === 'number' && e.daysToExpiry <= 60) ||
          (e.cardStatus && /expir/i.test(e.cardStatus))
        ) && e.status !== 'CANCELLED'
      );
    }

    // 2. Filter by Clinic
    if (clinicFilter !== 'ALL') {
      if (clinicFilter === 'UNASSIGNED') {
        list = list.filter(e => !e.assignedClinicId && !e.assignedClinicCode);
      } else {
        list = list.filter(e =>
          e.assignedClinicId === clinicFilter ||
          e.assignedClinicCode === clinicFilter ||
          (e.assignedClinicName && e.assignedClinicName.toLowerCase().includes(clinicFilter.toLowerCase()))
        );
      }
    }

    // 3. Search Filter
    if (employeeSearch.trim()) {
      const q = employeeSearch.toLowerCase().trim();
      list = list.filter(e =>
        (e.name && e.name.toLowerCase().includes(q)) ||
        (e.empNo && e.empNo.toLowerCase().includes(q)) ||
        (e.iqamaId && e.iqamaId.includes(q)) ||
        (e.dept && e.dept.toLowerCase().includes(q)) ||
        (e.assignedClinicName && e.assignedClinicName.toLowerCase().includes(q)) ||
        (e.assignedClinicCode && e.assignedClinicCode.toLowerCase().includes(q)) ||
        (e.cardStatus && e.cardStatus.toLowerCase().includes(q)) ||
        (e.status && e.status.toLowerCase().includes(q))
      );
    }

    // 4. Sorting
    list.sort((a, b) => {
      let comp = 0;

      if (sortField === 'CLINIC') {
        const aClinic = a.assignedClinicName || a.assignedClinicCode || (a.assignedClinicId ? 'Assigned' : 'ZZZ_Unassigned');
        const bClinic = b.assignedClinicName || b.assignedClinicCode || (b.assignedClinicId ? 'Assigned' : 'ZZZ_Unassigned');
        comp = aClinic.localeCompare(bClinic);
        if (comp === 0) {
          comp = (a.empNo || '').localeCompare(b.empNo || '');
        }
      } else if (sortField === 'DEPARTMENT') {
        comp = (a.dept || '').localeCompare(b.dept || '');
        if (comp === 0) {
          const aAssigned = Boolean(a.assignedClinicId || a.assignedClinicCode);
          const bAssigned = Boolean(b.assignedClinicId || b.assignedClinicCode);
          if (!aAssigned && bAssigned) return -1;
          if (aAssigned && !bAssigned) return 1;
          comp = (a.empNo || '').localeCompare(b.empNo || '');
        }
      } else if (sortField === 'EMP_NO') {
        comp = (a.empNo || '').localeCompare(b.empNo || '');
      } else if (sortField === 'NAME') {
        comp = (a.name || '').localeCompare(b.name || '');
      } else if (sortField === 'EXPIRING_FIRST') {
        const aExp = Boolean(
          a.priority ||
          (typeof a.daysToExpiry === 'number' && a.daysToExpiry <= 60) ||
          (a.cardStatus && /expir/i.test(a.cardStatus))
        );
        const bExp = Boolean(
          b.priority ||
          (typeof b.daysToExpiry === 'number' && b.daysToExpiry <= 60) ||
          (b.cardStatus && /expir/i.test(b.cardStatus))
        );
        if (aExp && !bExp) comp = -1;
        else if (!aExp && bExp) comp = 1;
        else if (aExp && bExp) {
          const aDays = typeof a.daysToExpiry === 'number' ? a.daysToExpiry : 9999;
          const bDays = typeof b.daysToExpiry === 'number' ? b.daysToExpiry : 9999;
          comp = aDays - bDays;
        }
        if (comp === 0) {
          const aAssigned = Boolean(a.assignedClinicId || a.assignedClinicCode);
          const bAssigned = Boolean(b.assignedClinicId || b.assignedClinicCode);
          if (!aAssigned && bAssigned) return -1;
          if (aAssigned && !bAssigned) return 1;
          comp = (a.empNo || '').localeCompare(b.empNo || '');
        }
      } else if (sortField === 'RECENT_FIRST') {
        const aCreated = a.rawRequest?.createdAt ? new Date(a.rawRequest.createdAt).getTime() : 0;
        const bCreated = b.rawRequest?.createdAt ? new Date(b.rawRequest.createdAt).getTime() : 0;
        comp = bCreated - aCreated;
        if (comp === 0) {
          comp = (b.id || '').localeCompare(a.id || '', undefined, { numeric: true });
        }
      } else {
        // UNASSIGNED_FIRST (Default & recommended view — recent requests on top within each tier)
        const aAssigned = Boolean(a.assignedClinicId || a.assignedClinicCode);
        const bAssigned = Boolean(b.assignedClinicId || b.assignedClinicCode);
        if (!aAssigned && bAssigned) return -1;
        if (aAssigned && !bAssigned) return 1;

        const aExpiring = Boolean(
          a.priority ||
          (typeof a.daysToExpiry === 'number' && a.daysToExpiry <= 60) ||
          (a.cardStatus && /expir/i.test(a.cardStatus))
        );
        const bExpiring = Boolean(
          b.priority ||
          (typeof b.daysToExpiry === 'number' && b.daysToExpiry <= 60) ||
          (b.cardStatus && /expir/i.test(b.cardStatus))
        );
        if (aExpiring && !bExpiring) return -1;
        if (!aExpiring && bExpiring) return 1;

        if (aExpiring && bExpiring) {
          const aDays = typeof a.daysToExpiry === 'number' ? a.daysToExpiry : 9999;
          const bDays = typeof b.daysToExpiry === 'number' ? b.daysToExpiry : 9999;
          if (aDays !== bDays) {
            return aDays - bDays;
          }
        }

        const aCreated = a.rawRequest?.createdAt ? new Date(a.rawRequest.createdAt).getTime() : 0;
        const bCreated = b.rawRequest?.createdAt ? new Date(b.rawRequest.createdAt).getTime() : 0;
        if (bCreated !== aCreated) {
          return bCreated - aCreated;
        }

        comp = (a.empNo || '').localeCompare(b.empNo || '');
      }

      return sortOrder === 'desc' ? -comp : comp;
    });

    return list;
  }, [activeBatch?.employees, statusFilter, clinicFilter, employeeSearch, sortField, sortOrder]);

  const totalPages = Math.max(1, Math.ceil(processedEmployees.length / pageSize));
  const displayedEmployees = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return processedEmployees.slice(start, start + pageSize);
  }, [processedEmployees, currentPage, pageSize]);

  // Compute Total Telemetry Metrics
  const telemetry = useMemo(() => {
    const allClearanceEmployees = batches.flatMap(b => b.employees);
    const totalEmployees = batches.reduce((acc, b) => acc + b.totalEmployees, 0);
    const assignedTotal = batches.reduce((acc, b) => acc + b.assignedCount, 0);
    const pendingTotal = totalEmployees - assignedTotal;
    const assignedPercent = totalEmployees > 0 ? Math.round((assignedTotal / totalEmployees) * 100) : 0;

    const deptsSet = new Set(allClearanceEmployees.map(e => e.dept).filter(Boolean));
    const departmentsCount = deptsSet.size || 8;

    // Quotas per center computed strictly from clearance batch employees
    const quotas = {
      bak: allClearanceEmployees.filter(e => e.assignedClinicId === 'V1' || e.assignedClinicCode === 'BAK').length,
      gamc: allClearanceEmployees.filter(e => e.assignedClinicId === 'V2' || e.assignedClinicCode === 'GAMC').length,
      jmc: allClearanceEmployees.filter(e => e.assignedClinicId === 'V3' || e.assignedClinicCode === 'JMC').length,
      arzDina: allClearanceEmployees.filter(e => ['V4', 'V5'].includes(e.assignedClinicId || '') || ['ARZ', 'DINA'].includes(e.assignedClinicCode || '')).length
    };

    return {
      activeBatches: batches.length,
      totalEmployees,
      assignedTotal,
      assignedPercent,
      pendingTotal,
      departmentsCount,
      quotas
    };
  }, [batches]);

  // Toggle selection for a single employee
  const handleToggleSelect = (id: string) => {
    let updated: string[];
    if (selectedEmployeeIds.includes(id)) {
      updated = selectedEmployeeIds.filter(i => i !== id);
    } else {
      updated = [...selectedEmployeeIds, id];
    }
    setSelectedEmployeeIds(updated);
    setAssignCount(updated.length);
  };

  // Toggle select all on current page
  const handleToggleSelectAll = (checked: boolean) => {
    if (checked) {
      const allIds = displayedEmployees.map(e => e.id);
      setSelectedEmployeeIds(allIds);
      setAssignCount(allIds.length);
    } else {
      setSelectedEmployeeIds([]);
      setAssignCount(0);
    }
  };

  // Dedicated Deselect All
  const handleDeselectAll = () => {
    setSelectedEmployeeIds([]);
    setAssignCount(0);
  };

  // Dedicated Select All
  const handleSelectAll = () => {
    const allIds = displayedEmployees.map(e => e.id);
    setSelectedEmployeeIds(allIds);
    setAssignCount(allIds.length);
  };

  // Handle manual input of assign count
  const handleAssignCountChange = (val: number) => {
    const count = Math.max(0, Math.min(val, activeBatch.totalEmployees));
    setAssignCount(count);
    if (count === 0) {
      setSelectedEmployeeIds([]);
    } else {
      setSelectedEmployeeIds(displayedEmployees.slice(0, count).map(e => e.id));
    }
  };

  // Primary Batch Assign to Selected Medical Center
  const handleAssignToCenter = async () => {
    let toAssign = [...selectedEmployeeIds];
    if (toAssign.length === 0) {
      const unassigned = processedEmployees.filter(e => !e.assignedClinicId && !e.assignedClinicCode);
      toAssign = unassigned.slice(0, assignCount || 1).map(e => e.id);
    }
    if (toAssign.length === 0) {
      alert('All employees in this batch are already assigned to medical centers.');
      return;
    }

    const clinic = clinicList.find(c => c.id === selectedClinicId) || clinicList[0];
    try {
      await api.batchAssignRequests(toAssign, clinic.id);
      setToastMessage(`Successfully assigned ${toAssign.length} employees to ${clinic.name}!`);
      setTimeout(() => setToastMessage(''), 5000);
      setSelectedEmployeeIds([]);
      setAssignCount(0);
      await loadData();
    } catch (e: any) {
      alert(`Assignment failed: ${e.response?.data?.error || e.message}`);
    }
  };

  // Auto-Split Batch Across All 5 Accredited Clinics
  const handleAutoSplit = async () => {
    const unassigned = processedEmployees.filter(e => !e.assignedClinicId && !e.assignedClinicCode);
    if (unassigned.length === 0) {
      alert('All employees in this batch are already assigned to medical centers.');
      return;
    }

    try {
      const numClinics = clinicList.length;
      const chunkSize = Math.ceil(unassigned.length / numClinics);

      for (let i = 0; i < numClinics; i++) {
        const chunk = unassigned.slice(i * chunkSize, (i + 1) * chunkSize);
        if (chunk.length > 0) {
          await api.batchAssignRequests(chunk.map(e => e.id), clinicList[i].id);
        }
      }

      setToastMessage(
        `Auto-Split complete: ${unassigned.length} employees evenly allocated across 5 accredited medical centers!`
      );
      setTimeout(() => setToastMessage(''), 5000);
      setSelectedEmployeeIds([]);
      setAssignCount(0);
      await loadData();
    } catch (e: any) {
      alert(`Auto-Split failed: ${e.response?.data?.error || e.message}`);
    }
  };

  // Unassign Employee
  const handleUnassign = async (emp: BatchEmployee) => {
    try {
      await api.updateRequest(emp.id, { vendorId: null });
      setToastMessage(`Candidate ${emp.name} (${emp.empNo}) unassigned.`);
      setTimeout(() => setToastMessage(''), 5000);
      await loadData();
    } catch (e: any) {
      alert(`Unassign failed: ${e.response?.data?.error || e.message}`);
    }
  };

  // Single Employee Action (Assign / Expedite)
  const handleSingleAssign = async (emp: BatchEmployee) => {
    const clinic = clinicList.find(c => c.id === selectedClinicId) || clinicList[0];
    try {
      await api.batchAssignRequests([emp.id], clinic.id);
      setToastMessage(`Candidate ${emp.name} (${emp.empNo}) assigned to ${clinic.name}!`);
      setTimeout(() => setToastMessage(''), 5000);
      await loadData();
    } catch (e: any) {
      alert(`Assign failed: ${e.response?.data?.error || e.message}`);
    }
  };

  // Cancel Request (HR / Requester)
  const handleCancelRequest = async (emp: BatchEmployee) => {
    if (!window.confirm(`Are you sure you want to cancel medical clearance request for ${emp.name} (${emp.empNo})?`)) {
      return;
    }
    try {
      await api.cancelRequest(emp.id);
      setToastMessage(`Request for ${emp.name} was successfully cancelled.`);
      setTimeout(() => setToastMessage(''), 5000);
      await loadData();
    } catch (e: any) {
      alert(`Cancel failed: ${e.response?.data?.error || e.message}`);
    }
  };

  // Reject Request (Central Team)
  const handleRejectRequest = async (emp: BatchEmployee) => {
    const reason = window.prompt(`Enter rejection reason for candidate ${emp.name} (${emp.empNo}):`, 'Incomplete documentation');
    if (reason === null) return;
    try {
      await api.rejectRequest(emp.id, reason);
      setToastMessage(`Request for ${emp.name} has been rejected with reason: "${reason}".`);
      setTimeout(() => setToastMessage(''), 5000);
      await loadData();
    } catch (e: any) {
      alert(`Reject failed: ${e.response?.data?.error || e.message}`);
    }
  };

  // Export Summary to CSV
  const handleExportSummary = () => {
    const rows = [
      ['Batch ID', 'Batch Name', 'Plant', 'Employee ID', 'Employee Name', 'Department', 'Medical Status', 'Assigned Clinic'],
      ...batches.flatMap(b =>
        b.employees.map(e => [
          b.id,
          b.title,
          b.plant,
          e.empNo,
          e.name,
          e.dept,
          e.cardStatus,
          e.assignedClinicName || 'Unassigned'
        ])
      )
    ];

    const csvContent = 'data:text/csv;charset=utf-8,' + rows.map(r => r.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `Clearance_Dispatch_Roster_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-[1780px] mx-auto space-y-5 bg-[#F3F5F7] min-h-screen">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-bold flex items-center justify-between shadow-sm animate-fade-in">
          <div className="flex items-center gap-2">
            <span className="material-symbols-outlined text-emerald-600 text-[20px]">check_circle</span>
            <span>{toastMessage}</span>
          </div>
          <button onClick={() => setToastMessage('')} className="text-emerald-700 hover:text-emerald-900 cursor-pointer">
            <span className="material-symbols-outlined text-[16px]">close</span>
          </button>
        </div>
      )}

      {/* 1. TOP HEADER, REQUEST MODE TOGGLE & PLANT FILTER TABS */}
      <div className="flex flex-col gap-4">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-[22px] font-bold text-[#1B2430] tracking-tight">
              Medical clearance requests
            </h1>
            <div className="text-xs text-[#5A6472] mt-0.5">
              {requestMode === 'standard'
                ? 'Review normally requested batches & individuals, then assign employees to a clinic'
                : 'Assign employees into clinic quotas pre-booked via the Medical Slot Portal'}
            </div>
          </div>

          {/* Industrial Plant Tabs */}
          <div className="flex items-center gap-1.5 flex-wrap">
            {[
              { id: 'ALL', label: 'All plants' },
              { id: 'YANPET', label: 'Yanpet' },
              { id: 'SABIC', label: 'SABIC Jubail' },
              { id: 'SADARA', label: 'Sadara' }
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setSelectedPlant(p.id as any)}
                className={`px-3.5 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer min-h-[40px] ${
                  selectedPlant === p.id
                    ? 'bg-[#0A0F1D] text-white shadow-xs'
                    : 'bg-white border border-[#DDE3E9] text-[#1B2430] hover:bg-slate-50'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        {/* Request Type Toggle: Standard Requests vs Booked Slots & Workforce */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white p-2 rounded-2xl border border-[#DDE3E9] shadow-2xs">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleSwitchRequestMode('standard')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                requestMode === 'standard'
                  ? 'bg-[#0A0F1D] text-white shadow-sm'
                  : 'bg-slate-50 text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/70'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">assignment</span>
              <span>Standard Requests (Normally Requested)</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                requestMode === 'standard'
                  ? 'bg-white/20 text-white'
                  : 'bg-amber-100 text-amber-800'
              }`}>
                {telemetry.pendingTotal} Pending / {telemetry.activeBatches} Batches
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleSwitchRequestMode('slots')}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer ${
                requestMode === 'slots'
                  ? 'bg-secondary text-white shadow-sm'
                  : 'bg-slate-50 text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-slate-200/70'
              }`}
            >
              <span className="material-symbols-outlined text-[18px]">group_add</span>
              <span>Slot Requested (Booked Slots &amp; Workforce)</span>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                requestMode === 'slots'
                  ? 'bg-white/20 text-white'
                  : 'bg-orange-100 text-orange-800'
              }`}>
                {slotTelemetry.vacantSlots} Vacant / {slotTelemetry.totalSlotRequests} Slots
              </span>
            </button>
          </div>

          <div className="flex items-center gap-2 px-2">
            {requestMode === 'slots' && (
              <button
                type="button"
                onClick={() => navigate('/slots')}
                className="text-xs font-bold text-secondary hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">calendar_add_on</span>
                <span>Pre-Book / Split Clinics in Slot Portal</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* 2. 4 TOP KPI SUMMARY CARDS */}
      {requestMode === 'standard' ? (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {/* Card 1: Active batches */}
          <div className="bg-white border border-[#DDE3E9] rounded-xl p-5 shadow-2xs">
            <div className="text-xs text-[#5A6472] font-medium">Active batches</div>
            <div className="text-[28px] font-bold text-[#1B2430] my-1 leading-tight tracking-tight">
              {telemetry.activeBatches}
            </div>
            <div className="text-xs text-[#5A6472]">Yanpet, Sadara, SABIC</div>
          </div>

          {/* Card 2: Employees requested */}
          <div className="bg-white border border-[#DDE3E9] rounded-xl p-5 shadow-2xs">
            <div className="text-xs text-[#5A6472] font-medium">Employees requested</div>
            <div className="text-[28px] font-bold text-[#1B2430] my-1 leading-tight tracking-tight">
              {telemetry.totalEmployees}
            </div>
            <div className="text-xs text-[#5A6472]">across {telemetry.departmentsCount} departments</div>
          </div>

          {/* Card 3: Assigned */}
          <div className="bg-white border border-[#DDE3E9] rounded-xl p-5 shadow-2xs">
            <div className="text-xs text-[#5A6472] font-medium">Assigned</div>
            <div className="text-[28px] font-bold text-[#1B2430] my-1 leading-tight tracking-tight">
              {telemetry.assignedTotal} <span className="text-sm font-semibold text-[#5A6472]">({telemetry.assignedPercent}%)</span>
            </div>
            <div className="text-xs text-[#5A6472]">dispatched to clinics</div>
          </div>

          {/* Card 4: Pending assignment */}
          <div className="bg-white border border-[#DDE3E9] rounded-xl p-5 shadow-2xs">
            <div className="text-xs text-[#5A6472] font-medium">Pending assignment</div>
            <div className="text-[28px] font-bold text-[#B45309] my-1 leading-tight tracking-tight">
              {telemetry.pendingTotal}
            </div>
            <div className="text-xs text-[#5A6472]">awaiting clinic selection</div>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {/* Card 1: Pre-booked slot requests */}
          <div className="bg-white border border-[#DDE3E9] rounded-xl p-5 shadow-2xs">
            <div className="text-xs text-[#5A6472] font-medium">Booked Slot Requests</div>
            <div className="text-[28px] font-bold text-[#1B2430] my-1 leading-tight tracking-tight">
              {slotTelemetry.totalSlotRequests}
            </div>
            <div className="text-xs text-[#5A6472]">Active SR reservations</div>
          </div>

          {/* Card 2: Total quota slots */}
          <div className="bg-white border border-[#DDE3E9] rounded-xl p-5 shadow-2xs">
            <div className="text-xs text-[#5A6472] font-medium">Pre-Booked Quota Capacity</div>
            <div className="text-[28px] font-bold text-[#1B2430] my-1 leading-tight tracking-tight">
              {slotTelemetry.totalQuotaSlots}
            </div>
            <div className="text-xs text-[#5A6472]">{slotTelemetry.totalAllocatedToClinics} split across clinics</div>
          </div>

          {/* Card 3: Workforce Assigned */}
          <div className="bg-white border border-[#DDE3E9] rounded-xl p-5 shadow-2xs">
            <div className="text-xs text-[#5A6472] font-medium">Workforce Assigned</div>
            <div className="text-[28px] font-bold text-emerald-700 my-1 leading-tight tracking-tight">
              {slotTelemetry.totalWorkforceAssigned} <span className="text-sm font-semibold text-[#5A6472]">({slotTelemetry.assignedPercent}%)</span>
            </div>
            <div className="text-xs text-[#5A6472]">dispatched to booked clinic slots</div>
          </div>

          {/* Card 4: Remaining Vacant Slots */}
          <div className="bg-white border border-[#DDE3E9] rounded-xl p-5 shadow-2xs">
            <div className="text-xs text-[#5A6472] font-medium">Vacant Slots Remaining</div>
            <div className="text-[28px] font-bold text-[#B45309] my-1 leading-tight tracking-tight">
              {slotTelemetry.vacantSlots}
            </div>
            <div className="text-xs text-[#5A6472]">ready for employee assignment</div>
          </div>
        </div>
      )}

      {/* 3A. STANDARD REQUESTS — CLICK & OPEN FULL-WIDTH VIEW (No Left Sidebar Block) */}
      {requestMode === 'standard' && !selectedBatchId && (
        <div className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 sm:p-5 space-y-4 w-full">
          {/* Header & Search */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <h2 className="font-display font-extrabold text-sm text-slate-900">
                Clearance Requests
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 font-bold text-xs">
                {filteredBatches.length}
              </span>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <div className="relative">
                <span className="material-symbols-outlined absolute left-2.5 top-2 text-slate-400 text-[16px]">
                  search
                </span>
                <input
                  type="text"
                  placeholder="Search batch ID, title, plant..."
                  value={batchSearch}
                  onChange={(e) => setBatchSearch(e.target.value)}
                  className="bg-slate-50/70 border border-slate-200 rounded-xl pl-8 pr-3 py-1.5 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:border-secondary w-64"
                />
              </div>
              {selectedPlant !== 'ALL' && (
                <button
                  type="button"
                  onClick={() => setSelectedPlant('ALL')}
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                >
                  <span>Clear Filter</span>
                </button>
              )}
            </div>
          </div>

          {/* Full-Width Click-to-Open Batches Table */}
          <div ref={batchListScrollRef} className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-slate-50 border-y border-slate-200 text-[10.5px] uppercase font-bold text-slate-500">
                  <th className="py-2.5 px-3.5">Batch ID</th>
                  <th className="py-2.5 px-3">Request Title &amp; Facility</th>
                  <th className="py-2.5 px-3">Requested</th>
                  <th className="py-2.5 px-3">Protocol</th>
                  <th className="py-2.5 px-3">Assigned / Total</th>
                  <th className="py-2.5 px-3">Status</th>
                  <th className="py-2.5 px-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {batchListSlice.visibleItems.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="py-10 text-center text-slate-400 text-xs">
                      No clearance batches found.
                    </td>
                  </tr>
                ) : (
                  batchListSlice.visibleItems.map((batch) => {
                    const percent =
                      batch.totalEmployees > 0 ? Math.round((batch.assignedCount / batch.totalEmployees) * 100) : 0;
                    return (
                      <tr
                        key={batch.id}
                        onClick={() => setSelectedBatchId(batch.id)}
                        className="hover:bg-[#FFF3EA]/50 cursor-pointer transition-colors group"
                      >
                        <td className="py-3 px-3.5">
                          <span className="font-mono text-[11.5px] font-extrabold text-primary bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                            {batch.id}
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-slate-900 group-hover:text-secondary transition-colors">
                            {batch.title}
                          </div>
                          <div className="text-[11px] text-slate-500">{batch.plant}</div>
                        </td>
                        <td className="py-3 px-3 text-slate-600 whitespace-nowrap">{batch.requestedDate}</td>
                        <td className="py-3 px-3 text-slate-600">{batch.protocolType}</td>
                        <td className="py-3 px-3 min-w-[140px]">
                          <div className="flex items-center justify-between text-[11px] mb-1">
                            <span className="font-mono font-bold text-slate-800">
                              {batch.assignedCount} / {batch.totalEmployees}
                            </span>
                            <span className="text-slate-500">{percent}% assigned</span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-secondary rounded-full transition-all"
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <span
                            className={`text-[10.5px] font-bold px-2 py-0.5 rounded-full border whitespace-nowrap ${
                              batch.assignedCount === batch.totalEmployees
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : batch.assignedCount > 0
                                ? 'bg-amber-50 text-amber-700 border-amber-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            {batch.assignedCount === batch.totalEmployees
                              ? 'Assigned'
                              : batch.assignedCount > 0
                              ? `Assigned (${batch.assignedCount}/${batch.totalEmployees})`
                              : 'Not assigned'}
                          </span>
                        </td>
                        <td className="py-3 px-3.5 text-right">
                          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 group-hover:bg-secondary text-slate-700 group-hover:text-white font-semibold text-xs transition-colors whitespace-nowrap">
                            <span>Open</span>
                            <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
            <InfiniteScrollSentinel
              hasMore={batchListSlice.hasMore}
              onLoadMore={batchListSlice.loadMore}
              visibleCount={batchListSlice.visibleCount}
              totalCount={batchListSlice.totalCount}
              itemLabel="batches"
              scrollRootRef={batchListScrollRef}
            />
          </div>
        </div>
      )}

      {/* 3B. SELECTED BATCH FULL-WIDTH DISPATCH WORKSPACE */}
      {requestMode === 'standard' && selectedBatchId && activeBatch && (
      <div className="w-full space-y-3">
        <div>
          <button
            type="button"
            onClick={() => setSelectedBatchId('')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 font-semibold text-xs shadow-2xs transition-colors cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]">arrow_back</span>
            <span>Back to All Batches</span>
          </button>
        </div>

        {/* FULL-WIDTH SELECTED BATCH WORKSPACE */}
        <div className="w-full bg-white rounded-2xl border border-slate-200/90 shadow-2xs p-4 sm:p-5 space-y-4">
          {/* 1. Selected Batch Header */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-extrabold text-slate-800 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                  {activeBatch.id}
                </span>
                <span className="text-slate-400">&bull;</span>
                <h2 className="font-display font-extrabold text-base text-slate-900">
                  {activeBatch.title}
                </h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                  Action Required
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span className="text-xs text-slate-500">
                  Requested: <span className="font-semibold text-slate-700">{activeBatch.requestedDate}</span> &bull; Total:{' '}
                  <span className="font-bold text-slate-800">{activeBatch.totalEmployees} employees</span> &bull;{' '}
                  <span className="text-rose-600 font-bold">Remaining: {activeBatch.unassignedCount} to allocate</span>
                </span>
                <span className="text-slate-300">&bull;</span>
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10.5px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                  <span className="material-symbols-outlined text-[13px] text-amber-600">hourglass_top</span>
                  <span>{activeBatch.pendingCount} Pending Test Results</span>
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setIsProtocolSpecsOpen(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs border border-slate-200 transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]">description</span>
                <span>Test Protocol Specs</span>
              </button>
              <button
                type="button"
                onClick={() => setIsAddStaffOpen(true)}
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs border border-slate-200 shadow-2xs transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[15px]">person_add</span>
                <span>+ Add Staff</span>
              </button>
            </div>
          </div>

          {/* 2. Batch Allocation Control Bar */}
          <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="font-medium text-slate-600">Number of employees:</span>
                <input
                  type="number"
                  min={0}
                  max={activeBatch.totalEmployees}
                  value={assignCount}
                  onChange={(e) => handleAssignCountChange(Number(e.target.value))}
                  className="w-16 px-2.5 py-1 bg-white border border-slate-300 rounded-lg font-mono font-bold text-slate-800 text-center focus:outline-none focus:border-secondary"
                />
                <button
                  type="button"
                  onClick={handleSelectAll}
                  className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-[11px] cursor-pointer transition-colors"
                >
                  All {activeBatch.totalEmployees}
                </button>
                <button
                  type="button"
                  onClick={handleDeselectAll}
                  className="px-2.5 py-1 rounded-lg bg-slate-200 hover:bg-slate-300 text-slate-700 font-bold text-[11px] cursor-pointer transition-colors flex items-center gap-1"
                  title="Deselect all employees"
                >
                  <span className="material-symbols-outlined text-[13px]">check_box_outline_blank</span>
                  <span>Deselect All</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <span className="font-medium text-slate-600">Medical center:</span>
                <select
                  value={selectedClinicId}
                  onChange={(e) => setSelectedClinicId(e.target.value)}
                  className="px-3 py-1 bg-white border border-slate-300 rounded-lg font-semibold text-slate-800 focus:outline-none focus:border-secondary cursor-pointer"
                >
                  {clinicList.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleAssignToCenter}
                className="flex items-center gap-1.5 px-4 py-1.5 rounded-xl bg-secondary hover:bg-secondary-hover text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[16px]">check</span>
                <span>Assign</span>
              </button>
              <button
                type="button"
                onClick={handleAutoSplit}
                title="Evenly distribute unassigned employees across all 5 accredited clinics"
                className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 font-bold text-xs border border-slate-300 shadow-2xs transition-colors cursor-pointer"
              >
                <span>Auto-Split</span>
              </button>
            </div>
          </div>

          {/* 3. Table Toolbar (Filters, Search & Sorting Controls) */}
          <div className="space-y-2.5 pt-1">
            {/* Row 1: Status Filters Pills & Telemetry */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
              <div className="inline-flex items-center p-0.5 rounded-xl bg-slate-100 border border-slate-200/80">
                <button
                  type="button"
                  onClick={() => { setStatusFilter('ALL'); setCurrentPage(1); }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    statusFilter === 'ALL'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>All</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    statusFilter === 'ALL' ? 'bg-slate-100 text-slate-800' : 'bg-slate-200 text-slate-600'
                  }`}>
                    {filterCounts.total}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => { setStatusFilter('WAITING'); setCurrentPage(1); }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    statusFilter === 'WAITING'
                      ? 'bg-amber-50 text-amber-900 border border-amber-300 shadow-2xs'
                      : 'text-slate-600 hover:text-amber-900'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
                  <span>Waiting Central</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    statusFilter === 'WAITING' ? 'bg-amber-200 text-amber-900' : 'bg-amber-100 text-amber-800'
                  }`}>
                    {filterCounts.waiting}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => { setStatusFilter('SUBMITTED'); setCurrentPage(1); }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    statusFilter === 'SUBMITTED'
                      ? 'bg-blue-50 text-blue-900 border border-blue-300 shadow-2xs'
                      : 'text-slate-600 hover:text-blue-900'
                  }`}
                >
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-500" />
                  <span>Submitted</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    statusFilter === 'SUBMITTED' ? 'bg-blue-200 text-blue-900' : 'bg-blue-100 text-blue-800'
                  }`}>
                    {filterCounts.submitted}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => { setStatusFilter('UNASSIGNED'); setCurrentPage(1); }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    statusFilter === 'UNASSIGNED'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>Unassigned</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    statusFilter === 'UNASSIGNED' ? 'bg-slate-200 text-slate-900' : 'bg-slate-200 text-slate-600'
                  }`}>
                    {filterCounts.unassigned}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => { setStatusFilter('ASSIGNED'); setCurrentPage(1); }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    statusFilter === 'ASSIGNED'
                      ? 'bg-white text-slate-900 shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <span>Assigned</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    statusFilter === 'ASSIGNED' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'
                  }`}>
                    {filterCounts.assigned}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => { setStatusFilter('EXPIRING'); setCurrentPage(1); }}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    statusFilter === 'EXPIRING'
                      ? 'bg-rose-50 text-rose-900 border border-rose-300 shadow-2xs'
                      : 'text-slate-600 hover:text-rose-900'
                  }`}
                >
                  <span>Expiring ≤60d</span>
                  <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-bold ${
                    statusFilter === 'EXPIRING' ? 'bg-rose-200 text-rose-900' : 'bg-rose-100 text-rose-800'
                  }`}>
                    {filterCounts.expiring}
                  </span>
                </button>

                {filterCounts.cancelled > 0 && (
                  <button
                    type="button"
                    onClick={() => { setStatusFilter('CANCELLED'); setCurrentPage(1); }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                      statusFilter === 'CANCELLED'
                        ? 'bg-slate-200 text-slate-900 shadow-2xs'
                        : 'text-slate-500 hover:text-slate-800'
                    }`}
                  >
                    <span>Cancelled</span>
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full font-bold bg-slate-300 text-slate-700">
                      {filterCounts.cancelled}
                    </span>
                  </button>
                )}
              </div>

              {/* Counts & Selection Bar */}
              <div className="flex items-center gap-2 text-slate-500 flex-wrap">
                <span className="text-[11px]">
                  Showing <strong className="text-slate-800">{processedEmployees.length}</strong> of{' '}
                  <strong className="text-slate-800">{activeBatch.totalEmployees}</strong>
                </span>

                {selectedEmployeeIds.length > 0 && (
                  <>
                    <span className="text-slate-300">|</span>
                    <span className="px-2 py-0.5 rounded bg-orange-100 text-orange-950 font-bold text-[11px]">
                      {selectedEmployeeIds.length} Selected
                    </span>
                    <button
                      type="button"
                      onClick={handleDeselectAll}
                      className="text-secondary hover:text-orange-700 text-[11px] font-bold cursor-pointer transition-colors hover:underline"
                    >
                      Deselect All
                    </button>
                  </>
                )}
              </div>
            </div>

            {/* Row 2: Clinic Filter, Instant Search & Sort Options */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/90 text-xs">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[300px]">
                {/* Medical Center / Clinic Filter Dropdown */}
                <div className="flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px] text-slate-400">local_hospital</span>
                  <select
                    value={clinicFilter}
                    onChange={(e) => { setClinicFilter(e.target.value); setCurrentPage(1); }}
                    className="px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary cursor-pointer"
                  >
                    <option value="ALL">All Medical Centers ({filterCounts.total})</option>
                    <option value="UNASSIGNED">Unassigned Only ({filterCounts.unassigned})</option>
                    <optgroup label="Assigned Clinics">
                      {clinicList.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} ({c.code}) — {filterCounts.clinicCounts[c.id] || 0}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                {/* Instant Candidate Search */}
                <div className="relative flex-1 min-w-[170px] max-w-xs">
                  <span className="material-symbols-outlined text-[15px] text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none">
                    search
                  </span>
                  <input
                    type="text"
                    value={employeeSearch}
                    onChange={(e) => { setEmployeeSearch(e.target.value); setCurrentPage(1); }}
                    placeholder="Filter ID, name, dept..."
                    className="w-full pl-8 pr-7 py-1 bg-white border border-slate-300 rounded-lg text-xs text-slate-800 focus:outline-none focus:border-secondary placeholder:text-slate-400"
                  />
                  {employeeSearch && (
                    <button
                      type="button"
                      onClick={() => { setEmployeeSearch(''); setCurrentPage(1); }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-[12px] font-bold cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Clear / Reset Filters Button */}
                {(statusFilter !== 'ALL' || clinicFilter !== 'ALL' || employeeSearch.trim() !== '' || sortField !== 'UNASSIGNED_FIRST' || sortOrder !== 'asc') && (
                  <button
                    type="button"
                    onClick={handleResetFilters}
                    className="flex items-center gap-1 text-[11px] font-bold text-slate-500 hover:text-slate-800 px-2 py-1 rounded bg-white border border-slate-200 transition-colors cursor-pointer"
                    title="Reset all filters and sort order"
                  >
                    <span className="material-symbols-outlined text-[13px]">restart_alt</span>
                    <span>Reset</span>
                  </button>
                )}
              </div>

              {/* Sort By Dropdown & Direction Toggle */}
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-medium text-slate-500">Sort by:</span>
                <select
                  value={sortField}
                  onChange={(e) => { setSortField(e.target.value as any); setCurrentPage(1); }}
                  className="px-2.5 py-1 bg-white border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary cursor-pointer"
                >
                  <option value="UNASSIGNED_FIRST">Unassigned First (Recommended)</option>
                  <option value="RECENT_FIRST">Newest Requested First</option>
                  <option value="EXPIRING_FIRST">Expiring Cards First</option>
                  <option value="CLINIC">Assigned Medical Center</option>
                  <option value="DEPARTMENT">Department</option>
                  <option value="EMP_NO">Employee ID</option>
                  <option value="NAME">Employee Name</option>
                </select>

                <button
                  type="button"
                  onClick={() => setSortOrder(prev => (prev === 'asc' ? 'desc' : 'asc'))}
                  className="p-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 text-xs font-bold transition-colors cursor-pointer flex items-center justify-center w-7 h-7"
                  title={`Toggle sort direction (current: ${sortOrder === 'asc' ? 'Ascending' : 'Descending'})`}
                >
                  {sortOrder === 'asc' ? '▲' : '▼'}
                </button>
              </div>
            </div>
          </div>

          {/* 4. High-Density Employee Table */}
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/90 border-b border-slate-200 text-slate-500 uppercase text-[10px] font-bold tracking-wider">
                <tr>
                  <th className="py-2 px-2 w-7">
                    <input
                      type="checkbox"
                      checked={
                        displayedEmployees.length > 0 &&
                        displayedEmployees.every((e) => selectedEmployeeIds.includes(e.id))
                      }
                      onChange={(e) => handleToggleSelectAll(e.target.checked)}
                      className="rounded text-secondary focus:ring-secondary cursor-pointer"
                    />
                  </th>
                  <th className="py-2 px-1.5 w-7 text-center">#</th>
                  <th
                    onClick={() => handleSortChange('EMP_NO')}
                    className="py-2 px-2 cursor-pointer hover:text-slate-800 transition-colors select-none whitespace-nowrap"
                    title="Click to sort by Employee ID"
                  >
                    <div className="flex items-center gap-1">
                      <span>Employee ID</span>
                      {sortField === 'EMP_NO' && (
                        <span className="text-[11px] text-secondary font-bold">
                          {sortOrder === 'asc' ? '▲' : '▼'}
                        </span>
                      )}
                    </div>
                  </th>
                  <th
                    onClick={() => handleSortChange('NAME')}
                    className="py-2 px-2 cursor-pointer hover:text-slate-800 transition-colors select-none whitespace-nowrap"
                    title="Click to sort by Employee Name"
                  >
                    <div className="flex items-center gap-1">
                      <span>Employee Name</span>
                      {sortField === 'NAME' && (
                        <span className="text-[11px] text-secondary font-bold">
                          {sortOrder === 'asc' ? '▲' : '▼'}
                        </span>
                      )}
                    </div>
                  </th>
                  <th
                    onClick={() => handleSortChange('DEPARTMENT')}
                    className="py-2 px-2 cursor-pointer hover:text-slate-800 transition-colors select-none whitespace-nowrap"
                    title="Click to sort by Department"
                  >
                    <div className="flex items-center gap-1">
                      <span>Department</span>
                      {sortField === 'DEPARTMENT' && (
                        <span className="text-[11px] text-secondary font-bold">
                          {sortOrder === 'asc' ? '▲' : '▼'}
                        </span>
                      )}
                    </div>
                  </th>
                  <th
                    onClick={() => handleSortChange('EXPIRING_FIRST')}
                    className="py-2 px-2 cursor-pointer hover:text-slate-800 transition-colors select-none whitespace-nowrap"
                    title="Click to sort by Medical Card Status / Expiry"
                  >
                    <div className="flex items-center gap-1">
                      <span>Card Status</span>
                      {sortField === 'EXPIRING_FIRST' && (
                        <span className="text-[11px] text-secondary font-bold">
                          {sortOrder === 'asc' ? '▲' : '▼'}
                        </span>
                      )}
                    </div>
                  </th>
                  <th className="py-2 px-2 whitespace-nowrap">Workflow Status</th>
                  <th
                    onClick={() => handleSortChange('CLINIC')}
                    className="py-2 px-2 cursor-pointer hover:text-slate-800 transition-colors select-none whitespace-nowrap"
                    title="Click to sort by Medical Center / Clinic"
                  >
                    <div className="flex items-center gap-1">
                      <span>Assigned Clinic</span>
                      {sortField === 'CLINIC' && (
                        <span className="text-[11px] text-secondary font-bold">
                          {sortOrder === 'asc' ? '▲' : '▼'}
                        </span>
                      )}
                    </div>
                  </th>
                  <th className="py-2 px-2 text-right whitespace-nowrap">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {displayedEmployees.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-slate-400">
                      <div className="flex flex-col items-center justify-center gap-2">
                        <span className="material-symbols-outlined text-4xl text-slate-300">filter_alt_off</span>
                        <p className="font-semibold text-slate-700 text-sm">No employees match the current filters</p>
                        <p className="text-xs text-slate-400">Try changing your medical center or status filter</p>
                        <button
                          type="button"
                          onClick={handleResetFilters}
                          className="mt-2 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-xs font-bold transition-colors cursor-pointer"
                        >
                          Reset All Filters
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  displayedEmployees.map((emp, idx) => {
                  const isChecked = selectedEmployeeIds.includes(emp.id);
                  const rowNumber = (currentPage - 1) * pageSize + idx + 1;

                  return (
                    <tr
                      key={emp.id}
                      className={`hover:bg-slate-50/80 transition-colors ${
                        emp.priority ? 'bg-amber-50/40' : isChecked ? 'bg-orange-50/20' : ''
                      }`}
                    >
                      <td className="py-2 px-2">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => handleToggleSelect(emp.id)}
                          className="rounded text-secondary focus:ring-secondary cursor-pointer"
                        />
                      </td>

                      <td className="py-2 px-1.5 text-slate-400 font-mono text-[11px] text-center">
                        {rowNumber}
                      </td>

                      <td className="py-2 px-2 font-mono font-bold text-slate-800 whitespace-nowrap">
                        {emp.empNo}
                      </td>

                      <td className="py-2 px-2">
                        <div className="flex items-center gap-1.5 whitespace-nowrap">
                          <span className="font-bold text-slate-900">{emp.name}</span>
                          {emp.priority && (
                            <span className="text-[9px] font-extrabold uppercase px-1.5 py-0.2 rounded bg-amber-200/80 text-amber-900 border border-amber-300">
                              Priority
                            </span>
                          )}
                        </div>
                      </td>

                      <td className="py-2 px-2 whitespace-nowrap">
                        <span className="font-mono text-[11px] font-bold text-slate-700">
                          {emp.dept}
                        </span>
                      </td>

                      <td className="py-2 px-2 whitespace-nowrap">
                        {emp.priority ? (
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
                            <span>&Delta;</span>
                            <span>{emp.cardStatus}</span>
                          </span>
                        ) : (!emp.assignedClinicId && !emp.assignedClinicCode) ? (
                          <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold px-2 py-0.5 rounded bg-amber-50/70 text-amber-800 border border-amber-200">
                            <span>{emp.cardStatus && emp.cardStatus !== 'No card' ? emp.cardStatus : 'Unassigned'}</span>
                          </span>
                        ) : (
                          <span className="text-slate-400 text-xs">
                            {emp.cardStatus}
                          </span>
                        )}
                      </td>

                      {/* Workflow & Report Status */}
                      <td className="py-2 px-2 whitespace-nowrap">
                        <div className="flex items-center gap-1.5 flex-nowrap">
                          {/* Workflow Request Status Badge */}
                          {emp.status === 'CANCELLED' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-500 border border-slate-300">
                              <span className="material-symbols-outlined text-[12px] text-slate-400">cancel</span>
                              <span>CANCELLED</span>
                            </span>
                          ) : emp.status === 'REJECTED' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200">
                              <span className="material-symbols-outlined text-[12px] text-rose-500">block</span>
                              <span>REJECTED</span>
                            </span>
                          ) : emp.status === 'SUBMITTED' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-blue-500"></span>
                              <span>SUBMITTED</span>
                            </span>
                          ) : emp.status === 'WAITING' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200" title="WAITING_CENTRAL">
                              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                              <span>WAITING CENTRAL</span>
                            </span>
                          ) : emp.status === 'SCHEDULED' ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-sky-500"></span>
                              <span>SCHEDULED</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
                              <span>{emp.status || 'COMPLETED'}</span>
                            </span>
                          )}

                          {/* Medical Result Badge */}
                          {emp.isCertified ? (
                            <div className="flex items-center gap-1">
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                <span className="material-symbols-outlined text-[12px] text-emerald-600">verified</span>
                                <span>Fit</span>
                              </span>
                              {emp.pdfFileUrl && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedPdfReport({
                                      id: emp.reportId || emp.id,
                                      employeeName: emp.name,
                                      reportName: emp.testName || 'Medical Clearance Report',
                                      iqamaId: emp.iqamaId || emp.empNo,
                                      clinicName: emp.assignedClinicName || 'Accredited Medical Center',
                                      fileUrl: emp.pdfFileUrl
                                    });
                                  }}
                                  className="p-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                                  title="View PDF Report"
                                >
                                  <span className="material-symbols-outlined text-[13px] text-red-500">picture_as_pdf</span>
                                </button>
                              )}
                            </div>
                          ) : emp.hasPdf ? (
                            <div className="flex items-center gap-1">
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-50 text-sky-700 border border-sky-200">
                                <span className="material-symbols-outlined text-[12px] text-sky-600">pending_actions</span>
                                <span>PDF Ready</span>
                              </span>
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedPdfReport({
                                    id: emp.reportId || emp.id,
                                    employeeName: emp.name,
                                    reportName: emp.testName || 'Medical Clearance Report',
                                    iqamaId: emp.iqamaId || emp.empNo,
                                    clinicName: emp.assignedClinicName || 'Accredited Medical Center',
                                    fileUrl: emp.pdfFileUrl
                                  });
                                }}
                                className="p-0.5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 transition-colors cursor-pointer"
                                title="View PDF Report"
                              >
                                <span className="material-symbols-outlined text-[13px] text-red-500">picture_as_pdf</span>
                              </button>
                            </div>
                          ) : null}
                        </div>
                      </td>

                      {/* 8. Assigned Clinic */}
                      <td className="py-2 px-2 whitespace-nowrap">
                        {(emp.assignedClinicId || emp.assignedClinicCode) ? (
                          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100/90 border border-slate-200 text-xs font-semibold text-slate-800">
                            <span className="font-mono font-bold text-[10.5px] bg-white px-1.5 py-0.2 rounded border border-slate-200 text-slate-900 shadow-2xs">
                              {emp.assignedClinicCode || 'ARZ'}
                            </span>
                            <span className="text-slate-700 truncate max-w-[100px]" title={emp.assignedClinicName || undefined}>
                              {emp.assignedClinicName?.replace(/ (Polyclinic|Medical Center|Medical Centre|Co\.).*/i, '') || 'Assigned'}
                            </span>
                            {emp.status !== 'CANCELLED' && emp.status !== 'REJECTED' && (
                              <button
                                type="button"
                                onClick={() => handleUnassign(emp)}
                                title="Unassign clinic"
                                className="text-slate-400 hover:text-rose-600 transition-colors ml-0.5 cursor-pointer text-xs p-0.5"
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        ) : emp.status !== 'CANCELLED' && emp.status !== 'REJECTED' ? (
                          emp.priority ? (
                            <button
                              type="button"
                              onClick={() => handleSingleAssign(emp)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 text-xs font-bold transition-all cursor-pointer shadow-2xs"
                            >
                              <span className="material-symbols-outlined text-[13px]">bolt</span>
                              <span>Expedite</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleSingleAssign(emp)}
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-white hover:bg-orange-50 text-secondary hover:text-orange-700 border border-orange-200 text-xs font-bold transition-all cursor-pointer shadow-2xs"
                            >
                              <span className="material-symbols-outlined text-[13px]">add</span>
                              <span>Assign</span>
                            </button>
                          )
                        ) : (
                          <span className="text-slate-300 text-xs font-mono">—</span>
                        )}
                      </td>

                      {/* 9. Actions */}
                      <td className="py-2 px-2 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-1">
                          {emp.isCertified && emp.reportId && (
                            <button
                              type="button"
                              onClick={async () => {
                                if (emp.reportId) {
                                  try {
                                    const res = await api.getCertificate(emp.reportId);
                                    setSelectedCertificate(res.data.certificate);
                                  } catch (e: any) {
                                    alert(`Could not fetch certificate: ${e?.message}`);
                                  }
                                }
                              }}
                              title="View Official Certificate"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold transition-colors cursor-pointer shadow-2xs"
                            >
                              <span className="material-symbols-outlined text-[13px] text-emerald-600">verified</span>
                              <span>Certificate</span>
                            </button>
                          )}

                          {emp.status === 'CANCELLED' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold text-slate-400 bg-slate-50 border border-slate-200">
                              Cancelled
                            </span>
                          ) : emp.status === 'REJECTED' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold text-rose-500 bg-rose-50 border border-rose-200">
                              Rejected
                            </span>
                          ) : emp.status === 'COMPLETED' ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold text-emerald-600 bg-emerald-50 border border-emerald-200">
                              Cleared
                            </span>
                          ) : (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleCancelRequest(emp)}
                                title="Cancel medical clearance request"
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border border-slate-200 bg-white hover:bg-rose-50 hover:border-rose-200 text-slate-600 hover:text-rose-700 text-[11px] font-semibold transition-all cursor-pointer shadow-2xs"
                              >
                                <span className="material-symbols-outlined text-[12px] text-slate-400">cancel</span>
                                <span>Cancel Request</span>
                              </button>

                              {(userRole === 'CENTRAL' || userRole === 'ADMIN') && (
                                <button
                                  type="button"
                                  onClick={() => handleRejectRequest(emp)}
                                  title="Reject Request with reason"
                                  className="inline-flex items-center px-2 py-0.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-800 text-[11px] font-semibold transition-all cursor-pointer shadow-2xs"
                                >
                                  Reject
                                </button>
                              )}
                            </div>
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

          {/* 5. Table Footer (Showing & Pagination) */}
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 text-xs pt-1 border-t border-slate-100 text-slate-500">
            <div>
              Showing <strong className="text-slate-800">{displayedEmployees.length}</strong> of{' '}
              <strong className="text-slate-800">{processedEmployees.length}</strong>
              {processedEmployees.length !== activeBatch.totalEmployees && (
                <span className="text-slate-400"> (filtered from {activeBatch.totalEmployees})</span>
              )}{' '}
              candidates &bull;{' '}
              <span className="font-bold text-slate-800">
                {selectedEmployeeIds.length} selected for dispatch
              </span>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setCurrentPage(p => p - 1)}
                className={`px-2.5 py-1 rounded-lg border font-semibold transition-colors ${
                  currentPage <= 1
                    ? 'text-slate-300 border-slate-200 cursor-not-allowed'
                    : 'text-slate-700 border-slate-300 hover:bg-slate-100 cursor-pointer'
                }`}
              >
                Previous
              </button>

              {Array.from({ length: totalPages }).map((_, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setCurrentPage(i + 1)}
                  className={`h-7 w-7 rounded-lg font-bold text-xs transition-colors cursor-pointer ${
                    currentPage === i + 1
                      ? 'bg-secondary text-white shadow-2xs'
                      : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  {i + 1}
                </button>
              ))}

              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setCurrentPage(p => p + 1)}
                className={`px-2.5 py-1 rounded-lg border font-semibold transition-colors ${
                  currentPage >= totalPages
                    ? 'text-slate-300 border-slate-200 cursor-not-allowed'
                    : 'text-slate-700 border-slate-300 hover:bg-slate-100 cursor-pointer'
                }`}
              >
                Next
              </button>
            </div>
          </div>
        </div>
      </div>
      )}

      {requestMode === 'standard' && !activeBatch && (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-sm">
          <div className="w-12 h-12 rounded-2xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <span className="material-symbols-outlined text-[26px]">inbox</span>
          </div>
          <h3 className="font-display font-bold text-slate-900 text-base">No Standard Request Batches Found</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto mt-1.5">
            All normally requested items are cleared or filtered out. Switch to <span className="font-semibold text-indigo-700">Slot Requested</span> to assign employees to booked clinic slots, or adjust the plant filter above.
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => handleSwitchRequestMode('slots')}
              className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition-colors cursor-pointer"
            >
              Open Slot Requested Queue
            </button>
          </div>
        </div>
      )}

      {/* SLOT REQUESTED MODE: BOOKED SLOTS & WORKFORCE ASSIGNMENT */}
      {requestMode === 'slots' && (
        <div className="flex flex-col lg:flex-row gap-4 items-start w-full">
          {/* Left Panel: Booked Slot Quotas List */}
          <div className="w-full lg:w-[310px] xl:w-[330px] shrink-0 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col">
            <div className="p-4 border-b border-slate-100 bg-slate-50/70 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-display font-extrabold text-sm text-slate-900">
                    Booked Slot Quotas ({filteredSlotQueue.length})
                  </h2>
                  <p className="text-[11px] text-slate-500">Select a slot quota to assign employees</p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate('/slots')}
                  className="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-[11px] font-bold hover:bg-indigo-100 transition-colors shrink-0 cursor-pointer"
                >
                  + Pre-Book Slot
                </button>
              </div>

              <div className="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200">
                {[
                  { id: 'ALL', label: 'All' },
                  { id: 'PENDING', label: 'Needs Workforce' },
                  { id: 'FULL', label: 'Completed' }
                ].map(pill => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setSlotStatusFilter(pill.id as 'ALL' | 'PENDING' | 'FULL')}
                    className={`flex-1 py-1 px-2 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                      slotStatusFilter === pill.id
                        ? 'bg-indigo-600 text-white shadow-xs'
                        : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>

              <div className="relative">
                <span className="material-symbols-outlined text-[16px] text-slate-400 absolute left-3 top-1/2 -translate-y-1/2">search</span>
                <input
                  type="text"
                  value={slotSearch}
                  onChange={e => setSlotSearch(e.target.value)}
                  placeholder="Search SR ID, protocol, clinic..."
                  className="w-full pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-400"
                />
              </div>
            </div>

            <div ref={slotListScrollRef} className="divide-y divide-slate-100 max-h-[680px] overflow-y-auto">
              {filteredSlotQueue.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-500 space-y-2">
                  <p className="font-semibold text-slate-700">No booked slot quotas match this filter.</p>
                  <p>Pre-book and split slots across clinics in the Slot Portal first.</p>
                </div>
              ) : (
                <>
                  {slotListSlice.visibleItems.map((s: any) => {
                  const isSelected = activeSlotItem?.id === s.id;
                  const pct = s.requestedSlots > 0 ? Math.min(100, Math.round((s.assignedSlots / s.requestedSlots) * 100)) : 0;
                  const hasSplit = Array.isArray(s.activeAllocations) && s.activeAllocations.length > 0;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedSlotId(s.id)}
                      className={`w-full text-left p-3.5 transition-all cursor-pointer border-l-4 ${
                        isSelected
                          ? 'bg-indigo-50/70 border-l-indigo-600'
                          : 'bg-white hover:bg-slate-50 border-l-transparent'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <span className="font-mono text-[11px] font-bold text-indigo-700 bg-indigo-50 border border-indigo-100 px-1.5 py-0.5 rounded">
                          {s.id}
                        </span>
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          s.remainingSlots === 0 && s.allocatedSlots > 0
                            ? 'bg-emerald-100 text-emerald-700'
                            : hasSplit
                              ? 'bg-amber-100 text-amber-800'
                              : 'bg-rose-100 text-rose-700'
                        }`}>
                          {!hasSplit
                            ? 'Needs Clinic Split'
                            : s.remainingSlots === 0
                              ? 'Fully Assigned'
                              : `${s.remainingSlots} Unassigned`}
                        </span>
                      </div>

                      <div className="font-bold text-xs text-slate-900 line-clamp-1">{s.title}</div>
                      <div className="text-[11px] text-slate-500 mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <span>{s.plant || 'General'}</span>
                        <span>&bull;</span>
                        <span>{s.department}</span>
                        {s.needByDate && (
                          <>
                            <span>&bull;</span>
                            <span>Due {s.needByDate}</span>
                          </>
                        )}
                      </div>

                      {hasSplit && (
                        <div className="flex flex-wrap gap-1 mt-2">
                          {s.activeAllocations.map((c: any) => (
                            <span
                              key={c.vendorId}
                              className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200"
                            >
                              {c.vendorCode}: {c.assignedSlots}/{c.allocatedSlots}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="mt-2.5 space-y-1">
                        <div className="flex justify-between text-[10px] font-semibold text-slate-600">
                          <span>Workforce Assigned</span>
                          <span>{s.assignedSlots} / {s.requestedSlots}</span>
                        </div>
                        <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                          <div
                            className={`h-full rounded-full transition-all ${
                              pct >= 100 ? 'bg-emerald-500' : 'bg-indigo-600'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    </button>
                  );
                })}
                  <InfiniteScrollSentinel
                    hasMore={slotListSlice.hasMore}
                    onLoadMore={slotListSlice.loadMore}
                    visibleCount={slotListSlice.visibleCount}
                    totalCount={slotListSlice.totalCount}
                    itemLabel="slots"
                    scrollRootRef={slotListScrollRef}
                  />
                </>
              )}
            </div>
          </div>

          {/* Right Panel: Inline SlotWorkforcePanel */}
          <div className="flex-1 min-w-0 w-full">
            {activeSlotItem ? (
              <SlotWorkforcePanel
                slotId={activeSlotItem.id}
                inline={true}
                isActive={true}
                onAssignmentUpdated={loadData}
                onGoToSlotPortal={() => navigate('/slots')}
              />
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-sm">
                <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-3">
                  <span className="material-symbols-outlined text-[26px]">event_available</span>
                </div>
                <h3 className="font-display font-bold text-slate-900 text-base">No Booked Slot Quota Selected</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto mt-1.5">
                  Pre-book bulk slots and split them evenly among clinics in the Slot Portal, then come here to assign employees to each clinic's reserved quota.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('/slots')}
                  className="mt-4 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-700 transition-colors cursor-pointer"
                >
                  Go to Slot Portal
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL 1: TEST PROTOCOL SPECS */}
      {isProtocolSpecsOpen && activeBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full p-6 space-y-4">
            <div className="flex items-start justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[22px] text-secondary">verified</span>
                <h3 className="font-display font-extrabold text-base text-slate-900">
                  {activeBatch.title} &bull; Specifications
                </h3>
              </div>
              <button
                onClick={() => setIsProtocolSpecsOpen(false)}
                className="text-slate-400 hover:text-slate-600"
              >
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-600">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <p className="font-bold text-slate-900 mb-1">Standard Occupational Clearance Protocol</p>
                <p className="text-slate-500 leading-relaxed">
                  Compliant with Saudi Ministry of Health (MOH) and CCHI standards for petrochemical site access.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg border border-slate-200 bg-white">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Fasting Requirement</span>
                  <span className="font-bold text-slate-800">8 - 10 Hours Prior</span>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200 bg-white">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Validity Period</span>
                  <span className="font-bold text-emerald-700">2 Years (730 Days)</span>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200 bg-white">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Gate Pass Synchronization</span>
                  <span className="font-bold text-slate-800">RFID Enabled</span>
                </div>
                <div className="p-2.5 rounded-lg border border-slate-200 bg-white">
                  <span className="text-[10px] text-slate-400 uppercase font-bold block">Target SLA</span>
                  <span className="font-bold text-slate-800">48 Hours Intake</span>
                </div>
              </div>

              <div className="pt-2 text-[11px] text-slate-400">
                Test protocol material code: <span className="font-mono font-bold text-slate-700">#5004972</span>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={() => setIsProtocolSpecsOpen(false)}
                className="px-4 py-2 rounded-xl bg-secondary hover:bg-secondary-hover text-white font-bold text-xs cursor-pointer shadow-xs transition-colors"
              >
                Close Specifications
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 2: ADD STAFF TO BATCH */}
      {isAddStaffOpen && activeBatch && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-start justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px] text-secondary">person_add</span>
                <h3 className="font-display font-extrabold text-sm text-slate-900">
                  Add Staff to {activeBatch.id}
                </h3>
              </div>
              <button onClick={() => setIsAddStaffOpen(false)} className="text-slate-400 hover:text-slate-600">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">Employee Name</label>
                <input
                  type="text"
                  placeholder="e.g. Abdullah Al-Mansoor"
                  value={newStaffName}
                  onChange={(e) => setNewStaffName(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Employee ID / SAP #</label>
                <input
                  type="text"
                  placeholder="e.g. E10255"
                  value={newStaffNo}
                  onChange={(e) => setNewStaffNo(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs font-mono font-semibold text-slate-800 focus:outline-none focus:border-secondary"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Department</label>
                <select
                  value={newStaffDept}
                  onChange={(e) => setNewStaffDept(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary"
                >
                  <option value="LOGISTIC">LOGISTIC</option>
                  <option value="ISSD">ISSD</option>
                  <option value="PMTA">PMTA</option>
                  <option value="PSD">PSD</option>
                  <option value="VSD">VSD</option>
                  <option value="HERD">HERD</option>
                  <option value="E&I">E&I</option>
                  <option value="CIVIL">CIVIL</option>
                  <option value="MAINTENANCE">MAINTENANCE</option>
                </select>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setIsAddStaffOpen(false)}
                className="px-3.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 font-bold text-xs"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  if (!newStaffName || !newStaffNo) {
                    alert('Please enter employee name and employee ID.');
                    return;
                  }
                  try {
                    await api.createRequest({
                      employeeId: newStaffNo,
                      employeeName: newStaffName,
                      department: newStaffDept,
                      testId: activeBatch.id === 'REQ-2026-0104' ? '5004972' :
                              activeBatch.id === 'REQ-2026-0101' ? '5004955' :
                              activeBatch.id === 'REQ-2026-0102' ? '5004959' : '5004965',
                      batchId: activeBatch.id,
                      note: JSON.stringify({ batchId: activeBatch.id, cardStatus: 'No card', priority: false })
                    });
                    setToastMessage(`Added ${newStaffName} (${newStaffNo}) to ${activeBatch.id}!`);
                    setIsAddStaffOpen(false);
                    setNewStaffName('');
                    setNewStaffNo('');
                    await loadData();
                  } catch (e: any) {
                    alert(`Failed to add staff: ${e?.message}`);
                  }
                }}
                className="px-4 py-1.5 rounded-lg bg-secondary hover:bg-secondary-hover text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
              >
                Add Worker
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL 3: CREATE NEW CLEARANCE BATCH */}
      {isCreateBatchOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full p-5 space-y-4">
            <div className="flex items-start justify-between pb-2 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-[20px] text-secondary">playlist_add</span>
                <h3 className="font-display font-extrabold text-sm text-slate-900">
                  New Clearance Batch
                </h3>
              </div>
              <button onClick={() => setIsCreateBatchOpen(false)} className="text-slate-400 hover:text-slate-600">
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-700 font-bold mb-1">Batch Title</label>
                <input
                  type="text"
                  value={newBatchTitle}
                  onChange={(e) => setNewBatchTitle(e.target.value)}
                  placeholder="e.g. Yanpet Turnaround Q4 Intake"
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary"
                />
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Industrial Plant / Facility</label>
                <select
                  value={newBatchPlant}
                  onChange={(e) => setNewBatchPlant(e.target.value as any)}
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary"
                >
                  <option value="YANPET">Yanpet Petrochemical</option>
                  <option value="SABIC">SABIC Jubail Site</option>
                  <option value="SADARA">Sadara Complex South</option>
                  <option value="OTHER">Logistics & Supply Hub</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-700 font-bold mb-1">Medical Protocol Type</label>
                <select
                  value={newBatchTestId}
                  onChange={(e) => setNewBatchTestId(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 p-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary"
                >
                  <option value="5004972">Yanpet medical test (Material #5004972)</option>
                  <option value="5004959">SABIC medical screening with TSH (#5004959)</option>
                  <option value="5004955">Sadara medical test (#5004955)</option>
                  <option value="5004965">General medical fitness (#5004965)</option>
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Lead Employee Badge</label>
                  <input
                    type="text"
                    value={newBatchEmpNo}
                    onChange={(e) => setNewBatchEmpNo(e.target.value)}
                    placeholder="e.g. 11000018"
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs font-mono font-semibold text-slate-800 focus:outline-none focus:border-secondary"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-bold mb-1">Lead Employee Name</label>
                  <input
                    type="text"
                    value={newBatchEmpName}
                    onChange={(e) => setNewBatchEmpName(e.target.value)}
                    placeholder="Full Name"
                    className="w-full rounded-lg border border-slate-300 p-2 text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary"
                  />
                </div>
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                onClick={() => setIsCreateBatchOpen(false)}
                className="px-3.5 py-1.5 rounded-lg bg-slate-100 text-slate-700 font-bold text-xs"
              >
                Cancel
              </button>
              <button
                onClick={async () => {
                  const batchId = `REQ-2026-${Math.floor(1000 + Math.random() * 9000)}`;
                  const plantNameMap: Record<string, string> = {
                    YANPET: 'Yanpet Plant',
                    SABIC: 'Jubail Site',
                    SADARA: 'Complex South',
                    OTHER: 'Logistics Wing'
                  };
                  try {
                    await api.createRequest({
                      employeeNo: newBatchEmpNo.trim() || `E${Math.floor(10000 + Math.random() * 89999)}`,
                      name: newBatchEmpName.trim() || 'Batch Lead Personnel',
                      department: newBatchPlant === 'OTHER' ? 'LOGISTIC' : 'PMTA',
                      testId: newBatchTestId,
                      note: JSON.stringify({
                        batchId,
                        batchName: newBatchTitle.trim() || `Clearance Batch ${batchId}`,
                        plant: plantNameMap[newBatchPlant] || 'Main Facility',
                        plantCategory: newBatchPlant
                      })
                    });
                    await loadData();
                    setSelectedBatchId(batchId);
                    setToastMessage(`Batch ${batchId} (${newBatchTitle}) created and persisted to database!`);
                    setIsCreateBatchOpen(false);
                  } catch (e: any) {
                    setToastMessage(e?.response?.data?.error || 'Failed to create batch on server');
                  }
                }}
                className="px-4 py-1.5 rounded-lg bg-secondary hover:bg-secondary-hover text-white font-bold text-xs shadow-xs cursor-pointer transition-colors"
              >
                Create Batch
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CERTIFICATE MODAL */}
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
    </div>
  );
};
