import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import { api } from '../api/client';
import { PdfReportViewerModal } from '../components/certificate/PdfReportViewerModal';
import { SearchableSelect } from '../components/common/SearchableSelect';
import { CostCenterOrProjectField, CostCenterMode } from '../components/common/CostCenterOrProjectField';
import { SlotAssignmentModal } from '../components/slots/SlotAssignmentModal';

export const IntakeView: React.FC = () => {
  const navigate = useNavigate();
  const [mode, setMode] = useState<'single' | 'bulk' | 'batches' | 'prebook'>('single');

  // Slot Assignment Modal State for Pre-Booked Quotas
  const [assigningSlotId, setAssigningSlotId] = useState<string | null>(null);

  // Bulk Upload Batches Tracking State
  const [batches, setBatches] = useState<any[]>([]);
  const [batchesLoading, setBatchesLoading] = useState(false);
  const [customBatchName, setCustomBatchName] = useState('');
  const [expandedBatchIds, setExpandedBatchIds] = useState<Set<string>>(new Set());
  const [selectedPdfReport, setSelectedPdfReport] = useState<any>(null);

  // Pre-Book Capacity Slots State (When employees are not decided yet - e.g. 50 slots)
  const [preBookSlots, setPreBookSlots] = useState<number>(50);
  const [preBookTestId, setPreBookTestId] = useState('5004955');
  const [preBookTitle, setPreBookTitle] = useState('Sadara Medical');
  const [preBookDept, setPreBookDept] = useState('PMTA');
  const [preBookCcMode, setPreBookCcMode] = useState<CostCenterMode>('COST_CENTER');
  const [preBookPlant, setPreBookPlant] = useState('');
  const [availableLocations, setAvailableLocations] = useState<Array<{ id: string; name: string; region?: string }>>([
    { id: 'loc-eastern-ksa', name: 'Eastern Region (KSA — Jubail / Dammam / Khobar)', region: 'Eastern' },
    { id: 'loc-western-ksa', name: 'Western Region (KSA — Yanbu / Jeddah / Rabigh)', region: 'Western' }
  ]);
  const [availableCostCenters, setAvailableCostCenters] = useState<Array<{ code: string; description?: string }>>([]);
  const [preBookLocation, setPreBookLocation] = useState<string>('Eastern Region (KSA — Jubail / Dammam / Khobar)');
  const [preBookNeedBy, setPreBookNeedBy] = useState(() => new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10));
  const [preBookNote, setPreBookNote] = useState('Advance capacity reservation for 50 unassigned workforce');
  const [preBookList, setPreBookList] = useState<any[]>([]);
  const [preBookLoading, setPreBookLoading] = useState(false);
  const [preBookSubmitting, setPreBookSubmitting] = useState(false);
  const [preBookSubmitted, setPreBookSubmitted] = useState(false);
  const [preBookSuccess, setPreBookSuccess] = useState('');

  // Single Request State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [selectedEmployee, setSelectedEmployee] = useState<any>(null);
  const [tests, setTests] = useState<any[]>([]);
  const [selectedTestId, setSelectedTestId] = useState('5004955');
  const [singleCcMode, setSingleCcMode] = useState<CostCenterMode>('COST_CENTER');
  const [clientSite, setClientSite] = useState('');
  const [ksaLocation, setKsaLocation] = useState<string>('');
  const [eligibility, setEligibility] = useState<any>(null);
  const [needByDate, setNeedByDate] = useState('');
  const [note, setNote] = useState('Annual gate pass medical clearance renewal');
  const [submitting, setSubmitting] = useState(false);
  const [singleSubmitted, setSingleSubmitted] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');

  // Duplicate Clearance Warning Modal State
  const [isDuplicateModalOpen, setIsDuplicateModalOpen] = useState(false);
  const [postExpiryDate, setPostExpiryDate] = useState('');
  const [overrideAuthorized, setOverrideAuthorized] = useState(false);
  const [overrideReason, setOverrideReason] = useState('Client site turnaround protocol requirement');

  // Bulk Upload State
  const [bulkText, setBulkText] = useState('');
  const [bulkRows, setBulkRows] = useState<any[]>([]);
  const [bulkCcMode, setBulkCcMode] = useState<CostCenterMode>('COST_CENTER');
  const [bulkCostCenter, setBulkCostCenter] = useState<string>('');
  const [bulkLocation, setBulkLocation] = useState<string>('');
  const [bulkTestId, setBulkTestId] = useState<string>('5004955');
  const [bulkValidating, setBulkValidating] = useState(false);
  const [bulkSubmitting, setBulkSubmitting] = useState(false);
  const [bulkSubmitted, setBulkSubmitted] = useState(false);
  const [bulkSuccess, setBulkSuccess] = useState('');
  const [bulkModeTab, setBulkModeTab] = useState<'upload' | 'paste'>('upload');

  // Excel File Upload State
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [uploadedFileName, setUploadedFileName] = useState('');
  const [uploadedFileSize, setUploadedFileSize] = useState('');
  const [uploadError, setUploadError] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);

  useEffect(() => {
    loadTests();
    loadLocations();
    loadCostCenters();
  }, []);

  const loadCostCenters = async () => {
    try {
      const res = await api.getCostCenters();
      if (Array.isArray(res.data?.costCenters)) {
        setAvailableCostCenters(res.data.costCenters);
      }
    } catch (e) {
      console.error('Failed to load cost centers from DB:', e);
    }
  };

  const loadLocations = async () => {
    try {
      const res = await api.getLocations();
      if (Array.isArray(res.data?.locations) && res.data.locations.length > 0) {
        setAvailableLocations(res.data.locations);
        setPreBookLocation(prev => {
          const exists = res.data.locations.some((l: any) => l.name === prev);
          return exists ? prev : res.data.locations[0].name;
        });
      }
    } catch (e) {
      console.error('Failed to load dynamic locations, using defaults:', e);
    }
  };

  const loadPreBookReservations = async () => {
    try {
      setPreBookLoading(true);
      const res = await api.getSlotQueue();
      if (res.data?.requests) {
        setPreBookList(res.data.requests);
      }
    } catch (e) {
      console.error('Failed to load pre-book reservations:', e);
    } finally {
      setPreBookLoading(false);
    }
  };

  const handlePreBookSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (preBookSubmitting || preBookSubmitted) return;
    if (preBookSlots <= 0) {
      alert('Please enter a valid number of slots (e.g. 50)');
      return;
    }
    if (!preBookPlant.trim()) {
      alert(preBookCcMode === 'COST_CENTER' ? 'Please select a Cost Center from the dropdown.' : 'Please enter a Project ID.');
      return;
    }

    try {
      setPreBookSubmitting(true);
      const matchedTest = tests.find(t => t.id === preBookTestId);
      const ccLabel = preBookCcMode === 'PROJECT_ID' ? 'Project ID' : 'Cost Center';
      const plantDisplay = preBookCcMode === 'PROJECT_ID'
        ? `Project ID: ${preBookPlant.trim()} (${preBookLocation})`
        : `${preBookPlant.trim()} (${preBookLocation})`;
      const res = await api.createSlotRequest({
        title: matchedTest ? matchedTest.name : preBookTitle,
        testId: preBookTestId,
        department: preBookDept,
        plant: plantDisplay,
        requestedSlots: preBookSlots,
        needByDate: preBookNeedBy || undefined,
        note: `[${ccLabel}: ${preBookPlant.trim()}] [Location: ${preBookLocation}] ${preBookNote}`
      });

      setPreBookSubmitted(true);
      setPreBookSuccess(`Successfully submitted pre-booked reservation ${res.data?.slotRequest?.id || 'new'} for ${preBookSlots} workers! Dispatched to Central Medical Team for clinic allocation.`);
      loadPreBookReservations();
    } catch (e: any) {
      alert(`Pre-booking failed: ${e.response?.data?.error || e.message}`);
    } finally {
      setPreBookSubmitting(false);
    }
  };

  const loadBatches = async () => {
    try {
      setBatchesLoading(true);
      const res = await api.getBatches();
      if (res.data?.batches) {
        setBatches(res.data.batches);
      }
    } catch (e) {
      console.error('Failed to load batches:', e);
    } finally {
      setBatchesLoading(false);
    }
  };

  const toggleBatchExpand = (batchId: string) => {
    setExpandedBatchIds(prev => {
      const next = new Set(prev);
      if (next.has(batchId)) {
        next.delete(batchId);
      } else {
        next.add(batchId);
      }
      return next;
    });
  };

  const loadTests = async () => {
    try {
      const res = await api.getTests();
      setTests(res.data.tests);
      if (res.data.tests.length > 0) {
        setSelectedTestId(res.data.tests[0].id);
        setPreBookTestId(res.data.tests[0].id);
        setPreBookTitle(res.data.tests[0].name);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleSearch = async (val: string) => {
    setSearchQuery(val);
    setSingleSubmitted(false);
    if (val.trim().length >= 2) {
      try {
        const res = await api.searchEmployees(val);
        setSearchResults(res.data.employees);
      } catch (e) {
        console.error(e);
      }
    } else {
      setSearchResults([]);
    }
  };

  const handleSelectEmployee = (emp: any) => {
    setSelectedEmployee(emp);
    setSearchResults([]);
    setSingleSubmitted(false);
    setSearchQuery(`${emp.name} (${emp.employeeNo})`);
    checkEligibilityFor(emp.id, selectedTestId);
  };

  const handleSelectBySAP = async (sapId: string) => {
    try {
      const res = await api.getEmployee(sapId);
      if (res.data?.employee) {
        handleSelectEmployee(res.data.employee);
      }
    } catch (e) {
      console.error(e);
    }
  };

  const checkEligibilityFor = async (empId: string, testId: string) => {
    try {
      const res = await api.checkEligibility(empId, testId);
      setEligibility(res.data.eligibility);
      if (res.data?.eligibility?.previousReport?.validUntil) {
        const d = new Date(res.data.eligibility.previousReport.validUntil);
        d.setDate(d.getDate() + 1);
        setPostExpiryDate(d.toISOString().slice(0, 10));
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleTestChange = (tId: string) => {
    setSelectedTestId(tId);
    if (selectedEmployee) {
      checkEligibilityFor(selectedEmployee.id, tId);
    }
  };

  const handleSubmitSingle = async (
    e?: React.FormEvent,
    options?: { override?: boolean; overrideDate?: string; overrideReason?: string }
  ) => {
    if (e) e.preventDefault();
    if (submitting || singleSubmitted || !selectedEmployee || !selectedTestId) return;
    if (!clientSite.trim()) {
      alert(singleCcMode === 'COST_CENTER' ? 'Please select a Cost Center from the dropdown.' : 'Please enter a Project ID.');
      return;
    }
    if (!ksaLocation) {
      alert('Please select the employee KSA Location (Eastern Region or Western Region).');
      return;
    }

    // Block if employee already has an in-process / allocated request
    if (eligibility && eligibility.status === 'IN_PROCESS') {
      setIsDuplicateModalOpen(true);
      return;
    }

    // Check if duplicate exists and not explicitly overridden
    if (eligibility && !eligibility.isEligible && !options?.override) {
      const validUntil = eligibility.previousReport?.validUntil ? new Date(eligibility.previousReport.validUntil) : null;
      const effectiveDate = options?.overrideDate || needByDate;
      const isPostExpiry = Boolean(validUntil && effectiveDate && new Date(effectiveDate) >= validUntil);

      if (!isPostExpiry) {
        // Intercept submission and show Warning Window
        setIsDuplicateModalOpen(true);
        return;
      }
    }

    try {
      setSubmitting(true);
      const empName = selectedEmployee.name;
      const empNo = selectedEmployee.employeeNo;
      const mappedDepartment = selectedEmployee.department || selectedEmployee.division || 'PMTA';
      const finalNeedByDate = options?.overrideDate || needByDate;
      const singleCcTag = singleCcMode === 'PROJECT_ID' ? 'Project ID' : 'Cost Center';
      const finalNote = options?.overrideReason
        ? `[${singleCcTag}: ${clientSite.trim()}] [Location: ${ksaLocation}] [OVERRIDE EXCEPTION: ${options.overrideReason}] ${note}`
        : `[${singleCcTag}: ${clientSite.trim()}] [Location: ${ksaLocation}] ${note}`;

      const res = await api.createRequest({
        employeeId: selectedEmployee.id,
        department: mappedDepartment,
        testId: selectedTestId,
        needByDate: finalNeedByDate || undefined,
        note: finalNote,
        override: Boolean(options?.override || (eligibility && !eligibility.isEligible))
      });
      setSingleSubmitted(true);
      setIsDuplicateModalOpen(false);
      setOverrideAuthorized(false);
      setSuccessMessage(
        `Medical Request #${res.data.request.id} for ${empName} (${empNo}) [${mappedDepartment} • ${ksaLocation}] successfully queued for Central Team clinic triage!`
      );
      // Reset selected employee and search to prevent duplicate submissions
      setSelectedEmployee(null);
      setSearchQuery('');
      setSearchResults([]);
      setEligibility(null);
      setNeedByDate('');
      setKsaLocation('');
      setClientSite('');
    } catch (e: any) {
      if (e.response?.status === 409) {
        setIsDuplicateModalOpen(true);
      } else {
        alert(`Submission failed: ${e.response?.data?.error || e.message}`);
      }
    } finally {
      setSubmitting(false);
    }
  };

  // ==========================================
  // Excel File Parsing & Bulk Validation
  // ==========================================
  const validateParsedRows = async (
    rawRows: Array<{
      employeeNo: string;
      inputName?: string;
      inputIqama?: string;
      inputCostCenterName?: string;
      inputCostCenterNumber?: string;
      testIdOrName?: string;
      needBy?: string;
      rowNote: string;
    }>
  ) => {
    setBulkValidating(true);
    setUploadError('');
    const parsed: any[] = [];

    for (let i = 0; i < rawRows.length; i++) {
      const item = rawRows[i];
      const {
        employeeNo,
        inputName,
        inputIqama,
        inputCostCenterName,
        inputCostCenterNumber,
        testIdOrName,
        needBy,
        rowNote
      } = item;

      // Resolve selected Medical Test Package (from dropdown or optional test override)
      const effectiveTestKey = testIdOrName || bulkTestId || '5004955';
      const matchedTest =
        tests.find(
          (t) =>
            t.id === effectiveTestKey ||
            t.name.toLowerCase().includes(effectiveTestKey.toLowerCase())
        ) || tests[0];

      let employee = null;
      let status = 'INVALID_EMP';
      let message = 'Employee not found in HR master';

      const lookupKey = employeeNo || inputIqama || '';
      if (lookupKey) {
        try {
          let res = await api.searchEmployees(lookupKey);
          if ((!res.data.employees || res.data.employees.length === 0) && inputIqama && inputIqama !== lookupKey) {
            res = await api.searchEmployees(inputIqama);
          }
          if (res.data.employees && res.data.employees.length > 0) {
            employee = res.data.employees[0];
            status = 'READY';
            message = 'Ready for submission';

            // Check eligibility
            const eligRes = await api.checkEligibility(employee.id, matchedTest?.id || bulkTestId || '5004955');
            if (eligRes.data?.eligibility && !eligRes.data.eligibility.isEligible) {
              status = 'DUPLICATE_WARN';
              message = eligRes.data.eligibility.message;
            }
          }
        } catch (e) {
          status = 'ERROR';
          message = 'Validation error';
        }
      }

      parsed.push({
        id: i + 1,
        employeeNo,
        inputName: inputName || '',
        inputIqama: inputIqama || '',
        inputCostCenterName: inputCostCenterName || '',
        inputCostCenterNumber: inputCostCenterNumber || '',
        employee,
        test: matchedTest,
        needBy: needBy || '',
        note: rowNote,
        status,
        message
      });
    }

    setBulkRows(parsed);
    setBulkValidating(false);
  };

  const processExcelFile = async (file: File) => {
    setBulkSubmitted(false);
    const validExtensions = ['.xlsx', '.xls', '.csv'];
    const hasValidExt = validExtensions.some(ext => file.name.toLowerCase().endsWith(ext));
    if (!hasValidExt) {
      setUploadError('Please select a valid Excel spreadsheet (.xlsx, .xls) or .csv file.');
      return;
    }

    setUploadedFileName(file.name);
    setUploadedFileSize(`${(file.size / 1024).toFixed(1)} KB`);
    setUploadError('');

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });

      if (!workbook.SheetNames || workbook.SheetNames.length === 0) {
        setUploadError('The selected Excel workbook contains no worksheets.');
        return;
      }

      const firstSheetName = workbook.SheetNames[0];
      const worksheet = workbook.Sheets[firstSheetName];
      const rawRows: any[][] = XLSX.utils.sheet_to_json(worksheet, { header: 1, raw: false, dateNF: 'yyyy-mm-dd' });

      if (!rawRows || rawRows.length === 0) {
        setUploadError('The selected Excel sheet appears to be empty.');
        return;
      }

      // Check if row 0 has header text
      let startIndex = 0;
      const firstRowStr = rawRows[0].map(c => String(c || '').toLowerCase()).join(' ');
      if (
        firstRowStr.includes('sap') || 
        firstRowStr.includes('iqama') || 
        firstRowStr.includes('test') || 
        firstRowStr.includes('employee') || 
        firstRowStr.includes('badge') ||
        firstRowStr.includes('code') ||
        firstRowStr.includes('name')
      ) {
        startIndex = 1;
      }

      const rowObjects: Array<{
        employeeNo: string;
        inputName: string;
        inputIqama: string;
        inputCostCenterName: string;
        inputCostCenterNumber: string;
        testIdOrName: string;
        needBy: string;
        rowNote: string;
      }> = [];
      for (let i = startIndex; i < rawRows.length; i++) {
        const row = rawRows[i];
        if (!row || row.length === 0) continue;

        const employeeNo = String(row[0] || '').trim();
        const inputName = String(row[1] || '').trim();
        const inputIqama = String(row[2] || '').trim();
        const inputCostCenterName = String(row[3] || '').trim();
        const inputCostCenterNumber = String(row[4] || '').trim();
        const ccNote = [inputCostCenterNumber, inputCostCenterName].filter(Boolean).join(' - ');
        const rowNote = ccNote ? `Cost Center: ${ccNote}` : 'Excel roster batch upload';

        if (employeeNo || inputIqama) {
          rowObjects.push({
            employeeNo,
            inputName,
            inputIqama,
            inputCostCenterName,
            inputCostCenterNumber,
            testIdOrName: bulkTestId || '5004955',
            needBy: '',
            rowNote
          });
        }
      }

      if (rowObjects.length === 0) {
        setUploadError('No valid employee rows found in the sheet. Please ensure column 1 contains SAP IDs.');
        return;
      }

      // Populate text representation for clipboard transparency
      const textRepresentation = rowObjects
        .map((r) => `${r.employeeNo}\t${r.inputName}\t${r.inputIqama}\t${r.inputCostCenterName}\t${r.inputCostCenterNumber}`)
        .join('\n');
      setBulkText(textRepresentation);

      // Trigger automatic validation
      await validateParsedRows(rowObjects);

    } catch (err: any) {
      console.error('Excel parse error:', err);
      setUploadError(`Failed to parse file: ${err.message || 'Corrupted or unsupported Excel structure'}`);
    }
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      processExcelFile(file);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      processExcelFile(file);
    }
  };

  const handleClearUploadedFile = () => {
    setUploadedFileName('');
    setUploadedFileSize('');
    setUploadError('');
    setBulkText('');
    setBulkRows([]);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleDownloadTemplate = () => {
    const templateData = [
      {
        'SAP ID': '11000016',
        NAME: 'Dasan Dewasam',
        IQAMA: '2239993609',
        'COST CENTER NAME': 'Mechanical Maintenance',
        'COST CENTER NUMBER': '0010000402'
      },
      {
        'SAP ID': '11000012',
        NAME: 'Hamza Baglody',
        IQAMA: '2271079853',
        'COST CENTER NAME': 'Accounts Receivable',
        'COST CENTER NUMBER': '0010000103'
      },
      {
        'SAP ID': '11000017',
        NAME: 'Jayakrishnan Akkuthparambil',
        IQAMA: '2396643369',
        'COST CENTER NAME': 'Mechanical Maintenance',
        'COST CENTER NUMBER': '0010000402'
      },
      {
        'SAP ID': '11000008',
        NAME: 'Abdul Aziz Sulaiman',
        IQAMA: '2117017034',
        'COST CENTER NAME': 'Corporate & Operations',
        'COST CENTER NUMBER': '0010000135'
      }
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    ws['!cols'] = [
      { wch: 16 },
      { wch: 28 },
      { wch: 18 },
      { wch: 28 },
      { wch: 22 }
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'ECC Clearance Roster');
    XLSX.writeFile(wb, 'ECC_Medical_Clearance_Roster_Template.xlsx');
  };

  // Bulk Upload Parsing from Clipboard Text
  const handleParseBulk = async () => {
    if (!bulkText.trim()) return;
    setBulkSubmitted(false);

    const lines = bulkText.trim().split('\n');
    const rowObjects = [];

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      const parts = line.split(/[\t,;]+/).map(p => p.trim());
      const employeeNo = parts[0] || '';
      const inputName = parts[1] || '';
      const inputIqama = parts[2] || '';
      const inputCostCenterName = parts[3] || '';
      const inputCostCenterNumber = parts[4] || '';
      const ccNote = [inputCostCenterNumber, inputCostCenterName].filter(Boolean).join(' - ');
      const rowNote = ccNote ? `Cost Center: ${ccNote}` : 'Bulk roster upload';

      if (employeeNo || inputIqama) {
        rowObjects.push({
          employeeNo,
          inputName,
          inputIqama,
          inputCostCenterName,
          inputCostCenterNumber,
          testIdOrName: bulkTestId || '5004955',
          needBy: '',
          rowNote
        });
      }
    }

    await validateParsedRows(rowObjects);
  };

  const handleSubmitBulk = async () => {
    if (bulkSubmitting || bulkSubmitted) return;
    const validRows = bulkRows.filter(r => r.status === 'READY' || r.status === 'DUPLICATE_WARN');
    const hasPerRowCostCenter = validRows.length > 0 && validRows.every(r => Boolean(r.inputCostCenterNumber || r.inputCostCenterName));
    if (!bulkCostCenter.trim() && !hasPerRowCostCenter) {
      alert(
        bulkCcMode === 'PROJECT_ID'
          ? 'Please enter a Project ID (or provide COST CENTER NUMBER in your Excel sheet) before submitting.'
          : 'Please select a Cost Center (or provide COST CENTER NUMBER in your Excel sheet) before submitting.'
      );
      return;
    }
    if (!bulkLocation) {
      alert('Please select the KSA Location (Eastern Region or Western Region) before submitting.');
      return;
    }
    if (validRows.length === 0) {
      alert('No valid rows ready to submit.');
      return;
    }

    try {
      setBulkSubmitting(true);
      const bulkCcTag = bulkCcMode === 'PROJECT_ID' ? 'Project ID' : 'Cost Center';
      const payload = validRows.map(r => {
        const hasRowCc = Boolean(r.inputCostCenterNumber || r.inputCostCenterName);
        const rowCc = hasRowCc
          ? [r.inputCostCenterNumber, r.inputCostCenterName].filter(Boolean).join(' - ')
          : bulkCostCenter.trim();
        const tag = hasRowCc ? 'Cost Center' : bulkCcTag;
        return {
          employeeNo: r.employee ? r.employee.employeeNo : r.employeeNo,
          name: r.employee ? r.employee.name : r.inputName,
          iqamaId: r.employee ? r.employee.iqamaId : r.inputIqama,
          department: r.employee ? (r.employee.department || r.employee.division || 'PMTA') : 'PMTA',
          testId: r.test ? r.test.id : (bulkTestId || '5004955'),
          needByDate: r.needBy || undefined,
          note: `[${tag}: ${rowCc || bulkCostCenter.trim()}] [Location: ${bulkLocation}] ${r.note || 'Bulk roster upload'}`
        };
      });

      const effectiveBatchCc = bulkCostCenter.trim() || validRows[0]?.inputCostCenterNumber || validRows[0]?.inputCostCenterName || '';
      const batchPlantLabel = bulkCostCenter.trim() && bulkCcMode === 'PROJECT_ID'
        ? `Project ID: ${bulkCostCenter.trim()} (${bulkLocation})`
        : (effectiveBatchCc ? `${effectiveBatchCc} (${bulkLocation})` : bulkLocation);
      const res = await api.bulkCreateRequests({
        requests: payload,
        batchName: customBatchName.trim() || undefined,
        fileName: uploadedFileName || undefined,
        plant: batchPlantLabel
      });
      setBulkSubmitted(true);
      setBulkSuccess(`Successfully uploaded and queued ${res.data.count} medical clearance requests (${effectiveBatchCc ? `${effectiveBatchCc} • ` : ''}${bulkLocation}) to Central Team!`);
      setBulkRows([]);
      setBulkText('');
      setBulkCostCenter('');
      setBulkLocation('');
      setUploadedFileName('');
      setUploadedFileSize('');
      setUploadError('');
      setCustomBatchName('');
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    } catch (e: any) {
      alert(`Bulk submission failed: ${e.response?.data?.error || e.message}`);
    } finally {
      setBulkSubmitting(false);
    }
  };

  const selectedTestObj = tests.find(t => t.id === selectedTestId);

  return (
    <div className="p-4 sm:p-6 lg:p-8 max-w-7xl mx-auto space-y-5 bg-[#F3F5F7] min-h-screen">
      {/* 1. Header with 'Reserve slots in advance' Button (Matching Page 1) */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-[22px] font-bold text-[#1B2430] tracking-tight">
            Request medical tests
          </h1>
          <div className="text-xs text-[#5A6472] mt-0.5">
            Add one employee, upload many, or reserve slots in advance
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setMode('prebook');
            loadPreBookReservations();
          }}
          className="px-4 py-2 bg-secondary hover:bg-secondary-hover text-white rounded-lg text-[13px] font-semibold transition-all shadow-xs cursor-pointer min-h-[44px] shrink-0"
        >
          Reserve slots in advance
        </button>
      </div>

      {/* 2. 4 Clean Mode Tabs */}
      <div className="flex items-center gap-2 flex-wrap">
        <button
          type="button"
          onClick={() => setMode('single')}
          className={`px-4 py-2 rounded-lg text-[13px] font-semibold transition-all cursor-pointer min-h-[44px] ${
            mode === 'single'
              ? 'bg-[#0A0F1D] text-white shadow-xs'
              : 'bg-white border border-[#DDE3E9] text-[#1B2430] hover:bg-slate-50'
          }`}
        >
          Single employee
        </button>
        <button
          type="button"
          onClick={() => setMode('bulk')}
          className={`px-4 py-2 rounded-lg text-[13px] font-semibold transition-all cursor-pointer min-h-[44px] ${
            mode === 'bulk'
              ? 'bg-[#0A0F1D] text-white shadow-xs'
              : 'bg-white border border-[#DDE3E9] text-[#1B2430] hover:bg-slate-50'
          }`}
        >
          Bulk Excel / CSV
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('prebook');
            loadPreBookReservations();
          }}
          className={`px-4 py-2 rounded-lg text-[13px] font-semibold transition-all cursor-pointer min-h-[44px] ${
            mode === 'prebook'
              ? 'bg-[#0A0F1D] text-white shadow-xs'
              : 'bg-white border border-[#DDE3E9] text-[#1B2430] hover:bg-slate-50'
          }`}
        >
          Reserve slots
        </button>
        <button
          type="button"
          onClick={() => {
            setMode('batches');
            loadBatches();
          }}
          className={`px-4 py-2 rounded-lg text-[13px] font-semibold transition-all cursor-pointer min-h-[44px] ${
            mode === 'batches'
              ? 'bg-[#0A0F1D] text-white shadow-xs'
              : 'bg-white border border-[#DDE3E9] text-[#1B2430] hover:bg-slate-50'
          }`}
        >
          Batches
        </button>
      </div>

      {successMessage && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs animate-in fade-in duration-200">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-emerald-600 text-[22px]">check_circle</span>
            <div>
              <span className="font-bold block">{successMessage}</span>
              <span className="text-[11px] text-emerald-700">Dispatched to Central Medical Team &bull; Duplicate submissions prevented</span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMode('batches');
                loadBatches();
              }}
              className="px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-900 font-bold text-xs hover:bg-emerald-100/50 transition-colors cursor-pointer"
            >
              View in Batches
            </button>
            <button
              type="button"
              onClick={() => {
                setSuccessMessage('');
                setSingleSubmitted(false);
                setSelectedEmployee(null);
                setSearchQuery('');
                setSearchResults([]);
                setEligibility(null);
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-xs hover:bg-emerald-700 transition-colors cursor-pointer"
            >
              + Submit Another Employee
            </button>
          </div>
        </div>
      )}

      {bulkSuccess && (
        <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs animate-in fade-in duration-200">
          <div className="flex items-center gap-3">
            <span className="material-symbols-outlined text-emerald-600 text-[22px]">done_all</span>
            <div>
              <span className="font-bold block">{bulkSuccess}</span>
              <span className="text-[11px] text-emerald-700">Batch queued to Central Medical Team &bull; Duplicate submissions prevented</span>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setMode('batches');
                loadBatches();
              }}
              className="px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-emerald-900 font-bold text-xs hover:bg-emerald-100/50 transition-colors cursor-pointer"
            >
              View in Batches
            </button>
            <button
              type="button"
              onClick={() => {
                setBulkSuccess('');
                setBulkSubmitted(false);
                setBulkRows([]);
                setBulkText('');
                setUploadedFileName('');
                setUploadedFileSize('');
              }}
              className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold text-xs hover:bg-emerald-700 transition-colors cursor-pointer"
            >
              + Upload Another File
            </button>
          </div>
        </div>
      )}

      {/* Mode 1: Single Employee View (2-Column Grid Matching Client Screenshot) */}
      {mode === 'single' && (
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_1.3fr] gap-5 items-start">
          {/* Card 1: 1. Employee */}
          <div className="bg-white border border-[#DDE3E9] rounded-xl p-5 shadow-2xs">
            <h2 className="text-[15px] font-semibold text-[#1B2430] mb-3.5">
              1. Employee
            </h2>
            <label className="block text-xs font-semibold text-[#5A6472] mb-1.5" htmlFor="emp-search">
              Search by SAP ID or 10-digit Iqama
            </label>
            <div className="relative">
              <input
                id="emp-search"
                type="text"
                value={searchQuery}
                onChange={(e) => handleSearch(e.target.value)}
                placeholder="e.g. 11000016 or 2239993609"
                className="w-full border border-[#C5CED7] bg-white rounded-lg px-3 py-2 text-[13px] text-[#1B2430] min-h-[44px] focus:outline-none focus:border-secondary transition-all"
              />
              {searchResults.length > 0 && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-[#DDE3E9] rounded-xl shadow-xl z-30 max-h-56 overflow-y-auto divide-y divide-[#EEF1F4]">
                  {searchResults.map((emp) => (
                    <button
                      key={emp.id}
                      type="button"
                      onClick={() => handleSelectEmployee(emp)}
                      className="w-full p-2.5 text-left hover:bg-slate-50 flex items-center justify-between text-xs cursor-pointer"
                    >
                      <div>
                        <div className="font-bold text-[#1B2430]">{emp.name}</div>
                        <div className="text-[11px] text-[#5A6472] font-mono">
                          SAP: {emp.employeeNo} &bull; Iqama: {emp.iqamaId || 'GCC Citizen'}
                        </div>
                      </div>
                      <span className="text-[10px] bg-slate-100 text-slate-600 px-2 py-0.5 rounded font-medium">
                        {emp.division}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Verification Box / Empty State */}
            {!selectedEmployee ? (
              <div className="mt-4 border-1.5 border-dashed border-[#C5CED7] rounded-xl p-8 text-center text-xs text-[#5A6472]">
                Select an employee to verify their credentials
              </div>
            ) : (
              <div className="mt-4 border border-[#EEF1F4] rounded-xl p-4 bg-slate-50/70 space-y-3">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-xl bg-primary text-secondary font-display font-extrabold text-sm flex items-center justify-center shrink-0">
                    {selectedEmployee.name ? selectedEmployee.name[0] : 'E'}
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-[#1B2430] leading-tight">
                      {selectedEmployee.name}
                    </h4>
                    <p className="text-xs text-[#5A6472]">{selectedEmployee.position || 'Operations Personnel'}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div className="p-2 rounded-lg bg-white border border-[#DDE3E9]">
                    <span className="text-[10px] text-[#5A6472] uppercase font-semibold block">SAP Badge</span>
                    <span className="font-mono font-bold text-[#1B2430]">{selectedEmployee.employeeNo}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-[#DDE3E9]">
                    <span className="text-[10px] text-[#5A6472] uppercase font-semibold block">Saudi Iqama</span>
                    <span className="font-mono font-bold text-[#1B2430]">{selectedEmployee.iqamaId || '—'}</span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-[#DDE3E9]">
                    <span className="text-[10px] text-[#5A6472] uppercase font-semibold block">Department</span>
                    <span className="font-bold text-[#1B2430] truncate block">
                      {selectedEmployee.department || selectedEmployee.division || '—'}
                    </span>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-[#DDE3E9]">
                    <span className="text-[10px] text-[#5A6472] uppercase font-semibold block">Division / Cost Center</span>
                    <span className="font-mono font-bold text-[#1B2430] truncate block">
                      {selectedEmployee.division || 'PMTA'} &bull; {selectedEmployee.costCenter || '1004'}
                    </span>
                  </div>
                </div>
                <div className="p-2 rounded-lg bg-white border border-[#DDE3E9] text-xs flex items-center justify-between">
                  <span className="text-[#5A6472]">Nationality:</span>
                  <span className="font-bold text-[#1B2430]">{selectedEmployee.nationality || 'Saudi / Expat'} &bull; Active Master</span>
                </div>
              </div>
            )}
          </div>

          {/* Card 2: 2. Test details */}
          <div className="bg-white border border-[#DDE3E9] rounded-xl p-5 shadow-2xs">
            <h2 className="text-[15px] font-semibold text-[#1B2430] mb-3.5">
              2. Test details
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-[1.4fr_1fr] gap-3 items-end">
              <CostCenterOrProjectField
                id="cost-center-input"
                mode={singleCcMode}
                onModeChange={setSingleCcMode}
                value={clientSite}
                onChange={setClientSite}
                costCenters={availableCostCenters}
                labelClassName="text-xs font-semibold text-[#5A6472]"
                inputClassName="w-full border bg-white rounded-lg px-3 py-2 text-[13px] min-h-[44px] focus:outline-none focus:border-secondary shadow-2xs font-semibold"
              />

              <div>
                <label className="block text-xs font-semibold text-[#5A6472] mb-1.5" htmlFor="needby-dt">
                  Need-by date
                </label>
                <input
                  id="needby-dt"
                  type="date"
                  value={needByDate}
                  onChange={(e) => setNeedByDate(e.target.value)}
                  className="w-full border border-[#C5CED7] bg-white rounded-lg px-3 py-2 text-[13px] text-[#1B2430] min-h-[44px] focus:outline-none focus:border-secondary shadow-2xs font-medium"
                />
              </div>
            </div>

            {/* Auto-Mapped Department (from SAP ID) + Required KSA Location */}
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#5A6472] mb-1.5" htmlFor="dept-auto">
                  Department
                </label>
                <input
                  id="dept-auto"
                  type="text"
                  readOnly
                  value={
                    selectedEmployee
                      ? selectedEmployee.department || selectedEmployee.division || 'Unassigned'
                      : ''
                  }
                  placeholder="Auto-populated from SAP ID"
                  className="w-full border border-[#DDE3E9] bg-slate-50 rounded-lg px-3 py-2 text-[13px] font-semibold text-[#1B2430] min-h-[44px] cursor-not-allowed focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#5A6472] mb-1.5" htmlFor="ksa-loc-sel">
                  Location (KSA Region) *
                </label>
                <SearchableSelect
                  id="ksa-loc-sel"
                  value={ksaLocation}
                  onChange={setKsaLocation}
                  placeholder="Select KSA Location..."
                  searchPlaceholder="Search KSA location..."
                  options={availableLocations.map((loc) => ({ value: loc.name, label: loc.name }))}
                  className={`w-full border bg-white rounded-lg px-3 py-2 text-[13px] min-h-[44px] focus:outline-none focus:border-secondary shadow-2xs font-semibold ${
                    !ksaLocation ? 'border-amber-300 text-slate-500' : 'border-[#C5CED7] text-[#1B2430]'
                  }`}
                />
              </div>
            </div>

            {/* Medical test package */}
            <div className="mt-4">
              <label className="block text-xs font-semibold text-[#5A6472] mb-1.5" htmlFor="pkg-sel">
                Medical test package *
              </label>
              <SearchableSelect
                id="pkg-sel"
                value={selectedTestId}
                onChange={handleTestChange}
                searchPlaceholder="Search medical test by code or name..."
                options={tests.map((t) => ({
                  value: t.id,
                  label: `${t.id} — ${t.name} (${t.validityMonths > 0 ? `${t.validityMonths} months validity` : '12 months validity'})`
                }))}
                className="w-full border border-[#C5CED7] bg-white rounded-lg px-3 py-2 text-[13px] font-semibold text-[#1B2430] min-h-[44px] focus:outline-none focus:border-secondary shadow-2xs"
              />
              <div className="mt-1.5 text-xs text-[#5A6472] flex items-center justify-between flex-wrap gap-2">
                <span>SAP material code: <strong className="font-mono text-[#1B2430]">{selectedTestObj?.id || selectedTestId}</strong></span>
                <span>Accredited clinics: <strong className="text-[#1B2430]">{selectedTestObj?.ratedClinics || 'BAK, GAMC'}</strong></span>
              </div>
            </div>

            {/* Purpose and notes */}
            <div className="mt-4">
              <label className="block text-xs font-semibold text-[#5A6472] mb-1.5" htmlFor="purpose-nt">
                Purpose and notes
              </label>
              <textarea
                id="purpose-nt"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full border border-[#C5CED7] bg-white rounded-lg p-3 text-[13px] text-[#1B2430] min-h-[44px] focus:outline-none focus:border-secondary shadow-2xs"
              />
            </div>

            {/* Automated Eligibility Banner */}
            {eligibility && (
              <div className="mt-4">
                {eligibility.isEligible ? (
                  <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 flex items-center gap-2">
                    <span className="material-symbols-outlined text-[18px] text-emerald-600">verified</span>
                    <span><strong>Eligible for Clearance:</strong> {eligibility.message}</span>
                  </div>
                ) : eligibility.status === 'IN_PROCESS' ? (
                  <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-300 text-xs text-rose-900 flex items-start justify-between gap-3 shadow-2xs">
                    <div className="flex items-start gap-2.5">
                      <span className="material-symbols-outlined text-[20px] text-rose-600 shrink-0 mt-0.5">block</span>
                      <div>
                        <div className="font-bold text-rose-900">
                          Already In Process / Allocated ({eligibility.activeRequest?.requestId || 'Active Request'})
                        </div>
                        <div className="text-rose-800 mt-0.5">{eligibility.message}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsDuplicateModalOpen(true)}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs whitespace-nowrap shadow-xs cursor-pointer transition-colors"
                    >
                      View Active Status
                    </button>
                  </div>
                ) : (
                  <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-xs text-amber-900 flex items-start justify-between gap-3 shadow-2xs">
                    <div className="flex items-start gap-2.5">
                      <span className="material-symbols-outlined text-[20px] text-amber-600 shrink-0 mt-0.5">warning</span>
                      <div>
                        <div className="font-bold text-amber-900">Duplicate Warning: Active Certificate On File</div>
                        <div className="text-amber-800 mt-0.5">{eligibility.message}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsDuplicateModalOpen(true)}
                      className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs whitespace-nowrap shadow-xs cursor-pointer transition-colors"
                    >
                      Review Expiry &amp; Options
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Footer Row */}
            <div className="mt-5 pt-4 border-t border-[#EEF1F4] flex items-center justify-between flex-wrap gap-3">
              <span className="text-xs text-[#5A6472]">
                {singleSubmitted
                  ? 'Request submitted successfully! Search or select another employee to submit again.'
                  : !selectedEmployee
                  ? 'Select an employee to enable submit'
                  : !ksaLocation
                  ? 'Select KSA location (Eastern or Western) to enable submit'
                  : 'Ready to submit for triage'}
              </span>
              <button
                type="button"
                disabled={submitting || singleSubmitted || !selectedEmployee || !ksaLocation}
                onClick={handleSubmitSingle}
                className={`px-5 py-2.5 rounded-lg text-[13px] font-semibold transition-all min-h-[44px] ${
                  submitting || singleSubmitted || !selectedEmployee || !ksaLocation
                    ? 'bg-[#E6EBF0] text-[#5A6472] cursor-not-allowed'
                    : 'bg-secondary hover:bg-secondary-hover text-white shadow-xs cursor-pointer'
                }`}
              >
                {submitting ? (
                  <span className="flex items-center gap-2">
                    <span className="h-3.5 w-3.5 border-2 border-slate-400 border-t-slate-700 rounded-full animate-spin"></span>
                    <span>Submitting...</span>
                  </span>
                ) : singleSubmitted ? (
                  <span className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px] text-emerald-600">check_circle</span>
                    <span>Request Submitted</span>
                  </span>
                ) : (
                  'Submit request'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Mode 2: Bulk Upload View */}
      {mode === 'bulk' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm">
            {/* Header & Main Action Buttons */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-slate-100 gap-3 mb-5">
              <div>
                <h3 className="font-display font-bold text-base text-slate-900 flex items-center gap-2">
                  <span className="material-symbols-outlined text-emerald-600 text-[22px]">table_chart</span>
                  <span>Bulk Request Intake (Excel Roster / CSV)</span>
                </h3>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="text-xs font-bold text-slate-700 bg-slate-50 hover:bg-slate-100 px-3 py-2 rounded-xl border border-slate-200 shadow-xs flex items-center gap-1.5 transition-all cursor-pointer"
                  title="Download standard Excel roster template (.xlsx)"
                >
                  <span className="material-symbols-outlined text-[17px] text-emerald-600">download</span>
                  <span>Template (.xlsx)</span>
                </button>

                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs font-bold text-white bg-primary hover:bg-primary-light px-4 py-2 rounded-xl shadow-sm flex items-center gap-1.5 transition-all cursor-pointer"
                  title="Upload .xlsx or .xls file directly"
                >
                  <span className="material-symbols-outlined text-[17px]">upload_file</span>
                  <span>Upload Excel Sheet</span>
                </button>
              </div>
            </div>

            {/* Hidden File Input */}
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleFileInputChange}
              accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
              className="hidden"
            />

            {/* Upload Error Banner */}
            {uploadError && (
              <div className="mb-4 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="material-symbols-outlined text-red-600 text-[20px]">error</span>
                  <span>{uploadError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setUploadError('')}
                  className="text-red-500 hover:text-red-800 font-bold"
                >
                  &times;
                </button>
              </div>
            )}

            {/* Custom Batch Title, Cost Center / Project ID, KSA Location & Medical Test Package */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 mb-4 items-end">
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                  Bulk Batch / Campaign Name (Optional)
                </label>
                <input
                  type="text"
                  value={customBatchName}
                  onChange={(e) => setCustomBatchName(e.target.value)}
                  placeholder="e.g. Turnaround Team Q4..."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none focus:border-secondary transition-all"
                />
              </div>
              <CostCenterOrProjectField
                mode={bulkCcMode}
                onModeChange={setBulkCcMode}
                value={bulkCostCenter}
                onChange={setBulkCostCenter}
                costCenters={availableCostCenters}
                labelClassName="text-[11px] font-bold text-slate-500 uppercase tracking-wider"
                inputClassName="w-full border rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:border-secondary transition-all"
              />
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                  Location (KSA Region) *
                </label>
                <SearchableSelect
                  value={bulkLocation}
                  onChange={setBulkLocation}
                  placeholder="Select KSA Location (Eastern / Western)..."
                  searchPlaceholder="Search KSA location..."
                  options={availableLocations.map((loc) => ({ value: loc.name, label: loc.name }))}
                  className={`w-full border rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:border-secondary transition-all ${
                    !bulkLocation ? 'bg-amber-50/40 border-amber-300 text-slate-500' : 'bg-slate-50 border-slate-200 text-slate-900'
                  }`}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                  Medical Test Package *
                </label>
                <SearchableSelect
                  value={bulkTestId}
                  onChange={(nextTestId) => {
                    setBulkTestId(nextTestId);
                    const matched = tests.find(t => t.id === nextTestId);
                    if (matched && bulkRows.length > 0) {
                      setBulkRows(prev => prev.map(row => ({ ...row, test: matched })));
                    }
                  }}
                  searchPlaceholder="Search medical test by code or name..."
                  options={tests.map((t) => ({
                    value: t.id,
                    label: `${t.id} — ${t.name} (${t.validityMonths > 0 ? `${t.validityMonths}m validity` : 'One-off'})`
                  }))}
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-secondary transition-all"
                />
              </div>
            </div>

            {/* Sub-Tabs: File Upload vs Clipboard Paste */}
            <div className="flex items-center gap-2 mb-4 border-b border-slate-100 pb-2">
              <button
                type="button"
                onClick={() => setBulkModeTab('upload')}
                className={`text-xs font-bold pb-2 px-1 border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${
                  bulkModeTab === 'upload'
                    ? 'border-emerald-600 text-emerald-700'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span className="material-symbols-outlined text-[17px]">attach_file</span>
                <span>Upload Excel File</span>
              </button>

              <button
                type="button"
                onClick={() => setBulkModeTab('paste')}
                className={`text-xs font-bold pb-2 px-1 border-b-2 transition-all flex items-center gap-1.5 cursor-pointer ${
                  bulkModeTab === 'paste'
                    ? 'border-secondary text-secondary'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                <span className="material-symbols-outlined text-[17px]">content_paste</span>
                <span>Paste from Clipboard / Text</span>
              </button>
            </div>

            {/* Expected Column Format Guide */}
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 mb-4 text-xs">
              <div className="flex items-center justify-between mb-1.5">
                <span className="font-bold text-slate-700">Expected Column Order in Excel / CSV:</span>
                <span className="text-[11px] text-slate-400">Header row is detected and skipped automatically</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 font-mono text-[11px] text-slate-600">
                <span className="p-1.5 rounded bg-white border border-slate-200 text-center font-bold">1. SAP ID</span>
                <span className="p-1.5 rounded bg-white border border-slate-200 text-center font-bold">2. NAME</span>
                <span className="p-1.5 rounded bg-white border border-slate-200 text-center font-bold">3. IQAMA</span>
                <span className="p-1.5 rounded bg-white border border-slate-200 text-center font-bold">4. COST CENTER NAME</span>
                <span className="p-1.5 rounded bg-white border border-slate-200 text-center font-bold">5. COST CENTER NUMBER</span>
              </div>
            </div>

            {/* Tab 1: Upload Excel File Dropzone / Active File View */}
            {bulkModeTab === 'upload' && (
              <div>
                {uploadedFileName ? (
                  <div className="p-4 rounded-2xl bg-emerald-50/70 border-2 border-emerald-300 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <div className="flex items-center gap-3.5">
                      <div className="h-12 w-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-sm">
                        <span className="material-symbols-outlined text-[26px]">description</span>
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900">{uploadedFileName}</span>
                          <span className="text-[10px] font-bold uppercase bg-emerald-200 text-emerald-800 px-2 py-0.5 rounded-full">
                            Parsed
                          </span>
                        </div>
                        <div className="text-xs text-slate-500 mt-0.5 flex items-center gap-3">
                          <span>Size: {uploadedFileSize}</span>
                          <span>&bull;</span>
                          <span>{bulkRows.length} rows loaded into batch preview</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="text-xs font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 px-3.5 py-1.5 rounded-xl shadow-xs transition-all cursor-pointer"
                      >
                        Choose Different File
                      </button>
                      <button
                        type="button"
                        onClick={handleClearUploadedFile}
                        className="text-xs font-bold text-red-600 bg-white hover:bg-red-50 border border-red-200 px-3 py-1.5 rounded-xl transition-all cursor-pointer"
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    onClick={() => fileInputRef.current?.click()}
                    className={`border-2 border-dashed rounded-2xl p-8 text-center cursor-pointer transition-all ${
                      isDragOver
                        ? 'border-emerald-500 bg-emerald-50/60'
                        : 'border-slate-300 hover:border-emerald-400 hover:bg-slate-50/60 bg-white'
                    }`}
                  >
                    <div className="mx-auto w-12 h-12 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mb-3">
                      <span className="material-symbols-outlined text-[26px]">upload_file</span>
                    </div>
                    <div className="font-bold text-sm text-slate-800">
                      Click to upload or drag & drop your Excel sheet
                    </div>
                    <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
                      Supports Microsoft Excel spreadsheets (.xlsx, .xls) and CSV roster exports up to 10MB
                    </p>
                    <div className="mt-4">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          fileInputRef.current?.click();
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-bold bg-primary hover:bg-primary-light text-white px-4 py-2 rounded-xl shadow-sm transition-all cursor-pointer"
                      >
                        <span className="material-symbols-outlined text-[17px]">folder_open</span>
                        <span>Browse Excel Files</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Clipboard Paste Area */}
            {bulkModeTab === 'paste' && (
              <div className="space-y-2">
                <textarea
                  rows={5}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder="Paste rows here from Excel... (e.g. 11000016 [TAB] Dasan Dewasam [TAB] 2239993609 [TAB] Mechanical Maintenance [TAB] 0010000402)"
                  className="w-full font-mono bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-900 focus:outline-none focus:border-secondary"
                ></textarea>

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-slate-400">
                    {bulkText.trim().split('\n').filter(Boolean).length} rows detected in paste buffer
                  </span>

                  <button
                    type="button"
                    disabled={bulkValidating || !bulkText.trim()}
                    onClick={handleParseBulk}
                    className="bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs px-5 py-2 rounded-xl transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {bulkValidating ? (
                      <span>Validating against HR Master...</span>
                    ) : (
                      <>
                        <span className="material-symbols-outlined text-[16px]">sync</span>
                        <span>Validate Rows</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            )}

            {/* Validating Progress Banner */}
            {bulkValidating && (
              <div className="mt-4 p-3.5 rounded-xl bg-blue-50 border border-blue-200 text-blue-900 text-xs flex items-center gap-3">
                <span className="h-4 w-4 border-2 border-blue-600/30 border-t-blue-600 rounded-full animate-spin"></span>
                <span className="font-semibold">
                  Validating employee SAP IDs against HR Master and running duplicate certificate checks...
                </span>
              </div>
            )}
          </div>

          {/* Validation Results Table */}
          {bulkRows.length > 0 && (
            <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="font-display font-bold text-sm text-slate-900">
                    Validated Batch Preview ({bulkRows.length} Rows)
                  </h4>
                  <p className="text-xs text-slate-500">Review status before dispatching to Central Team.</p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <div className="w-60">
                    <SearchableSelect
                      ariaLabel="Bulk Location (KSA Region)"
                      value={bulkLocation}
                      onChange={setBulkLocation}
                      placeholder="Location (KSA Region) * — Select..."
                      searchPlaceholder="Search KSA location..."
                      options={availableLocations.map((loc) => ({ value: loc.name, label: loc.name }))}
                      className={`w-full border bg-white rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:border-secondary ${
                        !bulkLocation ? 'border-amber-300 text-slate-500' : 'border-slate-300 text-slate-800'
                      }`}
                    />
                  </div>
                  <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                    {bulkRows.filter(r => r.status === 'READY').length} Ready
                  </span>
                  <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2.5 py-1 rounded-lg border border-amber-200">
                    {bulkRows.filter(r => r.status === 'DUPLICATE_WARN').length} Duplicate Warnings
                  </span>
                  <button
                    type="button"
                    disabled={bulkSubmitting || bulkSubmitted || !bulkLocation || bulkRows.filter(r => r.status === 'READY' || r.status === 'DUPLICATE_WARN').length === 0}
                    onClick={handleSubmitBulk}
                    className={`font-bold text-xs px-6 py-2 rounded-xl shadow-sm transition-all flex items-center gap-2 ${
                      bulkSubmitting || bulkSubmitted || !bulkLocation || bulkRows.filter(r => r.status === 'READY' || r.status === 'DUPLICATE_WARN').length === 0
                        ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                        : 'bg-secondary hover:bg-orange-600 text-white cursor-pointer'
                    }`}
                  >
                    {bulkSubmitting ? (
                      <>
                        <span className="h-3.5 w-3.5 border-2 border-slate-400 border-t-slate-700 rounded-full animate-spin"></span>
                        <span>Uploading Batch...</span>
                      </>
                    ) : bulkSubmitted ? (
                      <>
                        <span className="material-symbols-outlined text-[16px] text-emerald-600">check_circle</span>
                        <span>Batch Submitted</span>
                      </>
                    ) : (
                      'Submit Valid Requests'
                    )}
                  </button>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-y border-slate-200 text-slate-500 uppercase text-[10px] font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">#</th>
                      <th className="py-2.5 px-3">SAP ID</th>
                      <th className="py-2.5 px-3">Matched Employee</th>
                      <th className="py-2.5 px-3">Department</th>
                      <th className="py-2.5 px-3">Location (KSA)</th>
                      <th className="py-2.5 px-3">Test Package</th>
                      <th className="py-2.5 px-3">Need-By</th>
                      <th className="py-2.5 px-3">Status</th>
                      <th className="py-2.5 px-3">Eligibility Check</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {bulkRows.map(row => (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="py-2.5 px-3 font-mono text-slate-400">{row.id}</td>
                        <td className="py-2.5 px-3 font-mono font-bold text-slate-800">{row.employeeNo}</td>
                        <td className="py-2.5 px-3">
                          {row.employee ? (
                            <div>
                              <div className="font-bold text-slate-900">{row.employee.name}</div>
                              <div className="text-[10.5px] text-slate-400">{row.employee.division}</div>
                            </div>
                          ) : (
                            <span className="text-red-500 font-medium">Unknown Employee</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-slate-700">
                          {row.employee ? (row.employee.department || row.employee.division || '—') : '—'}
                        </td>
                        <td className="py-2.5 px-3 text-xs">
                          {bulkLocation ? (
                            <span className="font-semibold text-slate-700">{bulkLocation}</span>
                          ) : (
                            <span className="text-amber-600 italic text-[11px]">Select KSA region</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-semibold text-slate-800">{row.test?.name || 'Default Test'}</div>
                          <div className="text-[10px] text-slate-400 font-mono">Code: {row.test?.id}</div>
                        </td>
                        <td className="py-2.5 px-3 font-mono">{row.needBy || 'Standard'}</td>
                        <td className="py-2.5 px-3">
                          {row.status === 'READY' && (
                            <span className="inline-block px-2 py-0.5 rounded font-bold text-[10px] bg-emerald-100 text-emerald-800">
                              Ready
                            </span>
                          )}
                          {row.status === 'DUPLICATE_WARN' && (
                            <span className="inline-block px-2 py-0.5 rounded font-bold text-[10px] bg-amber-100 text-amber-800">
                              Active Cert Exists
                            </span>
                          )}
                          {row.status === 'INVALID_EMP' && (
                            <span className="inline-block px-2 py-0.5 rounded font-bold text-[10px] bg-red-100 text-red-800">
                              Invalid ID
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[11px] text-slate-500 max-w-xs truncate" title={row.message}>
                          {row.message}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Mode 3: HR Pre-Book Slots (Undecided Workforce Quota) */}
      {mode === 'prebook' && (
        <div className="space-y-6">
          {preBookSuccess && (
            <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center justify-between shadow-sm animate-in fade-in duration-200">
              <div className="flex items-center gap-3">
                <span className="material-symbols-outlined text-emerald-600 text-[22px]">check_circle</span>
                <span className="font-semibold">{preBookSuccess}</span>
              </div>
              <span className="text-emerald-700 font-bold text-[11px]">SENT TO CENTRAL MEDICAL TEAM</span>
            </div>
          )}

          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-5">
            <div>
              <div className="flex items-center gap-2">
                <span className="material-symbols-outlined text-emerald-700 text-[22px]">calendar_month</span>
                <h3 className="font-display font-extrabold text-lg text-slate-900">
                  Pre-Book Capacity Slots (When Employees Are Not Decided Yet)
                </h3>
              </div>
            </div>

            <form onSubmit={handlePreBookSubmit} className="space-y-4 pt-2 border-t border-slate-100">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 tracking-wider mb-1.5">
                    Slots Needed (Headcount) *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="500"
                    value={preBookSlots}
                    onChange={(e) => {
                      setPreBookSlots(Math.max(1, parseInt(e.target.value) || 1));
                      setPreBookSubmitted(false);
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-sm font-bold text-slate-900 focus:outline-none focus:border-secondary focus:bg-white"
                  />
                  <span className="text-[10px] text-slate-400 mt-1 block">e.g. 50 workers for upcoming turnaround</span>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 tracking-wider mb-1.5">
                    Test Protocol / Medical Exam *
                  </label>
                  <SearchableSelect
                    value={preBookTestId}
                    onChange={(tid) => {
                      setPreBookTestId(tid);
                      setPreBookSubmitted(false);
                      const found = tests.find(t => t.id === tid);
                      if (found) setPreBookTitle(found.name);
                    }}
                    searchPlaceholder="Search test protocol..."
                    options={tests.map((t) => ({
                      value: t.id,
                      label: `${t.id} — ${t.name} (${t.validityMonths > 0 ? `${t.validityMonths} Months Validity` : 'One-off/swab'})`
                    }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary focus:bg-white"
                  />
                  {tests.find(t => t.id === preBookTestId) && (
                    <div className="mt-1 text-[11px] text-slate-400 flex items-center justify-between">
                      <span>SAP Material Code: <strong className="text-slate-600 font-mono">{preBookTestId}</strong></span>
                      <span>Accredited Clinics: <strong className="text-slate-600">{tests.find(t => t.id === preBookTestId)?.ratedClinics || 'BAK, GAMC'}</strong></span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 tracking-wider mb-1.5">
                    Department / Division *
                  </label>
                  <SearchableSelect
                    value={preBookDept}
                    onChange={(val) => {
                      setPreBookDept(val);
                      setPreBookSubmitted(false);
                    }}
                    searchPlaceholder="Search department..."
                    options={[
                      { value: 'PMTA', label: 'PMTA' },
                      { value: 'CIVIL', label: 'CIVIL' },
                      { value: 'MAINTENANCE', label: 'MAINTENANCE' },
                      { value: 'LOGISTIC', label: 'LOGISTIC' },
                      { value: 'E&I', label: 'E&I' },
                      { value: 'ISSD', label: 'ISSD' },
                      { value: 'VSD', label: 'VSD' }
                    ]}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary focus:bg-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 tracking-wider mb-1.5">
                    Location (KSA Region) *
                  </label>
                  <SearchableSelect
                    value={preBookLocation}
                    onChange={(val) => {
                      setPreBookLocation(val);
                      setPreBookSubmitted(false);
                    }}
                    searchPlaceholder="Search KSA location..."
                    options={availableLocations.map((loc) => ({ value: loc.name, label: loc.name }))}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold text-slate-800 focus:outline-none focus:border-secondary focus:bg-white"
                  />
                </div>

                <CostCenterOrProjectField
                  mode={preBookCcMode}
                  onModeChange={(m) => {
                    setPreBookCcMode(m);
                    setPreBookSubmitted(false);
                  }}
                  value={preBookPlant}
                  onChange={(val) => {
                    setPreBookPlant(val);
                    setPreBookSubmitted(false);
                  }}
                  costCenters={availableCostCenters}
                  labelClassName="text-[11px] font-bold uppercase text-slate-500 tracking-wider"
                  inputClassName="w-full border rounded-xl px-3.5 py-2.5 text-xs font-semibold focus:outline-none focus:border-secondary focus:bg-white"
                />

                <div>
                  <label className="block text-[11px] font-bold uppercase text-slate-500 tracking-wider mb-1.5">
                    Target Need-By Date
                  </label>
                  <input
                    type="date"
                    value={preBookNeedBy}
                    onChange={(e) => {
                      setPreBookNeedBy(e.target.value);
                      setPreBookSubmitted(false);
                    }}
                    className="w-full bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-800 focus:outline-none focus:border-secondary focus:bg-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold uppercase text-slate-500 tracking-wider mb-1.5">
                  Advance Justification / Notes for Central Medical Team
                </label>
                <textarea
                  rows={2}
                  value={preBookNote}
                  onChange={(e) => {
                    setPreBookNote(e.target.value);
                    setPreBookSubmitted(false);
                  }}
                  placeholder="e.g. Turnaround crew mobilization; final Iqama numbers will be provided once contractor gate pass list is confirmed."
                  className="w-full bg-slate-50 border border-slate-200 rounded-xl p-3 text-xs text-slate-800 focus:outline-none focus:border-secondary focus:bg-white"
                ></textarea>
              </div>

              <div className="flex items-center justify-between pt-2 flex-wrap gap-3">
                <span className="text-xs text-slate-400">
                  {preBookSubmitted
                    ? 'Reservation successfully submitted! Click "+ New Reservation" or edit fields to book another.'
                    : 'Request will be routed to the Central Medical Team queue for clinic assignment.'}
                </span>

                <div className="flex items-center gap-2">
                  {preBookSubmitted && (
                    <button
                      type="button"
                      onClick={() => {
                        setPreBookSubmitted(false);
                        setPreBookSuccess('');
                        setPreBookNote('');
                        setPreBookSlots(50);
                      }}
                      className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs transition-all cursor-pointer flex items-center gap-1.5"
                    >
                      <span className="material-symbols-outlined text-[16px]">add_circle</span>
                      <span>+ New Reservation</span>
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={preBookSubmitting || preBookSubmitted || preBookSlots <= 0}
                    className={`font-bold text-xs px-6 py-2.5 rounded-xl shadow-sm transition-all flex items-center gap-2 ${
                      preBookSubmitting || preBookSubmitted || preBookSlots <= 0
                        ? 'bg-slate-200 text-slate-500 cursor-not-allowed'
                        : 'bg-secondary hover:bg-secondary-hover text-white cursor-pointer'
                    }`}
                  >
                    {preBookSubmitting ? (
                      <>
                        <span className="h-3.5 w-3.5 border-2 border-slate-400 border-t-slate-700 rounded-full animate-spin"></span>
                        <span>Submitting Reservation...</span>
                      </>
                    ) : preBookSubmitted ? (
                      <>
                        <span className="material-symbols-outlined text-[16px] text-emerald-600">check_circle</span>
                        <span>Reservation Submitted</span>
                      </>
                    ) : (
                      <>
                        <span className="material-symbols-outlined text-[16px]">send</span>
                        <span>Submit {preBookSlots}-Slot Request to Central Team</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </form>
          </div>

          {/* Active Pre-Booked Reservations Tracker */}
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-display font-bold text-base text-slate-900">
                  Active Pre-Booked Reservations &amp; Status ({preBookList.length})
                </h4>
              </div>

              <button
                type="button"
                onClick={loadPreBookReservations}
                disabled={preBookLoading}
                className="p-1.5 text-slate-500 hover:text-slate-900 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                title="Refresh Reservations"
              >
                <span className={`material-symbols-outlined text-[18px] ${preBookLoading ? 'animate-spin' : ''}`}>refresh</span>
              </button>
            </div>

            {preBookLoading ? (
              <div className="p-8 text-center text-xs text-slate-400">Loading reservations...</div>
            ) : preBookList.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">No pre-booked reservations found.</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-y border-slate-200 text-slate-500 uppercase text-[10px] font-semibold">
                    <tr>
                      <th className="py-2.5 px-3">Request ID</th>
                      <th className="py-2.5 px-3">Protocol &amp; Dept</th>
                      <th className="py-2.5 px-3">Facility</th>
                      <th className="py-2.5 px-3">Slots Quota</th>
                      <th className="py-2.5 px-3">Workforce Assigned</th>
                      <th className="py-2.5 px-3">Central Team Status</th>
                      <th className="py-2.5 px-3">Clinic Breakdown</th>
                      <th className="py-2.5 px-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {preBookList.map((item) => {
                      const totalAlloc = item.allocatedSlots || 0;
                      const isFull = totalAlloc >= item.requestedSlots;
                      const assigned = item.assignedSlots || 0;
                      const remaining = item.remainingSlots ?? Math.max(0, item.requestedSlots - assigned);
                      const percent = Math.min(100, Math.round((assigned / item.requestedSlots) * 100));

                      return (
                        <tr key={item.id} className="hover:bg-slate-50">
                          <td className="py-2.5 px-3 font-mono font-bold text-slate-900">{item.id}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-bold text-slate-900">{item.title}</div>
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-bold">
                              {item.department}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-slate-600">{item.plant || 'Standard'}</td>
                          <td className="py-2.5 px-3 font-mono font-extrabold text-slate-900">
                            {item.requestedSlots} slots
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="w-36">
                              <div className="flex items-center justify-between text-[11px] font-bold text-slate-800 mb-1">
                                <span>{assigned} / {item.requestedSlots}</span>
                                <span className={remaining === 0 ? 'text-emerald-700' : 'text-orange-600 font-semibold'}>
                                  {remaining === 0 ? 'Full' : `${remaining} left`}
                                </span>
                              </div>
                              <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                                <div
                                  className={`h-full transition-all duration-300 rounded-full ${
                                    remaining === 0 ? 'bg-emerald-600' : 'bg-orange-500'
                                  }`}
                                  style={{ width: `${percent}%` }}
                                ></div>
                              </div>
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            {isFull ? (
                              <span className="inline-block px-2.5 py-1 rounded-md text-[11px] font-bold bg-[#DCFCE7] text-[#166534] border border-emerald-200">
                                Confirmed &amp; Dispatched
                              </span>
                            ) : totalAlloc > 0 ? (
                              <span className="inline-block px-2.5 py-1 rounded-md text-[11px] font-bold bg-[#FEF3C7] text-[#92400E] border border-amber-200">
                                Partially Allocated ({totalAlloc}/{item.requestedSlots})
                              </span>
                            ) : (
                              <span className="inline-block px-2.5 py-1 rounded-md text-[11px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                Awaiting Central Team
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-3">
                            {item.activeAllocations && item.activeAllocations.length > 0 ? (
                              <div className="flex flex-wrap gap-1.5">
                                {item.activeAllocations.map((a: any, idx: number) => (
                                  <span
                                    key={idx}
                                    className="px-2 py-0.5 rounded bg-slate-100 border border-slate-200 text-slate-700 text-[10.5px] font-semibold"
                                  >
                                    {a.vendorName}: <strong className="text-emerald-800">{a.allocatedSlots}</strong>
                                    {a.assignedSlots > 0 && (
                                      <span className="text-[10px] text-orange-600 ml-1">({a.assignedSlots} assigned)</span>
                                    )}
                                  </span>
                                ))}
                              </div>
                            ) : (
                              <span className="text-slate-400 italic text-[11px]">Pending Central clinic triage</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            <button
                              type="button"
                              onClick={() => setAssigningSlotId(item.id)}
                              className="px-3 py-1.5 bg-orange-600 hover:bg-orange-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 ml-auto cursor-pointer"
                              title="Assign employees (one by one or bulk) to this slot quota"
                            >
                              <span className="material-symbols-outlined text-[15px]">group_add</span>
                              <span>Assign Employees</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mode 4: Bulk Uploaded Batches Tracking */}
      {mode === 'batches' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200/90 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-display font-extrabold text-lg text-slate-900">
                  Bulk Uploaded Employee Batches Tracking
                </h3>
              </div>

              <button
                type="button"
                onClick={loadBatches}
                disabled={batchesLoading}
                className="p-1.5 text-slate-500 hover:text-slate-900 bg-slate-50 border border-slate-200 rounded-lg cursor-pointer"
                title="Refresh Batches"
              >
                <span className={`material-symbols-outlined text-[18px] ${batchesLoading ? 'animate-spin' : ''}`}>refresh</span>
              </button>
            </div>

            {batchesLoading ? (
              <div className="p-8 text-center text-xs text-slate-400">Loading bulk batches...</div>
            ) : batches.length === 0 ? (
              <div className="p-8 text-center text-xs text-slate-400">No bulk upload batches found.</div>
            ) : (
              <div className="space-y-3">
                {batches.map((batch) => {
                  const progressPct = batch.totalEmployees > 0 ? Math.round((batch.doneCount / batch.totalEmployees) * 100) : 0;
                  const protocolLabel =
                    batch.protocolType || batch.employees?.[0]?.testName || batch.title || 'Medical Examination';
                  const requestedDateLabel =
                    batch.requestedDate ||
                    (batch.uploadedAt
                      ? new Date(batch.uploadedAt).toLocaleDateString('en-GB', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric'
                        })
                      : '—');

                  return (
                    <div
                      key={batch.id}
                      onClick={() => navigate(`/batches/${encodeURIComponent(batch.id)}`)}
                      className="border border-slate-200 rounded-2xl p-4 hover:border-secondary hover:bg-[#FFF3EA]/30 transition-all bg-white cursor-pointer group"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 select-none">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-bold text-slate-900 group-hover:text-secondary transition-colors">
                              {batch.id}
                            </span>
                            <span className="font-bold text-slate-800">&bull; {batch.title}</span>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                              {batch.plant}
                            </span>
                          </div>
                          <div className="text-xs text-slate-400 flex items-center gap-3 flex-wrap">
                            <span>Protocol: <strong className="text-slate-600">{protocolLabel}</strong></span>
                            <span>Requested: <strong className="text-slate-600">{requestedDateLabel}</strong></span>
                            <span>Total: <strong className="text-slate-800">{batch.totalEmployees} Workers</strong></span>
                          </div>
                        </div>

                        <div className="flex items-center gap-4">
                          <div className="text-right">
                            <div className="text-xs font-bold text-slate-800">
                              {batch.doneCount} of {batch.totalEmployees} Done ({progressPct}%)
                            </div>
                            <div className="w-32 bg-slate-100 h-2 rounded-full overflow-hidden mt-1">
                              <div
                                className="bg-emerald-600 h-full rounded-full transition-all"
                                style={{ width: `${progressPct}%` }}
                              ></div>
                            </div>
                          </div>

                          <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-100 group-hover:bg-secondary text-slate-700 group-hover:text-white font-semibold text-xs transition-colors whitespace-nowrap">
                            <span>Open</span>
                            <span className="material-symbols-outlined text-[15px]">arrow_forward</span>
                          </span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PDF Report Viewer Modal */}
      <PdfReportViewerModal
        report={selectedPdfReport}
        onClose={() => setSelectedPdfReport(null)}
      />

      {/* Duplicate / In-Process Warning Modal (Single Employee Request) */}
      {isDuplicateModalOpen && eligibility && selectedEmployee && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-lg w-full overflow-hidden animate-scaleIn">
            {eligibility.status === 'IN_PROCESS' ? (
              <>
                {/* IN-PROCESS BLOCKED HEADER */}
                <div className="bg-gradient-to-r from-rose-600 to-orange-600 p-5 text-white flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center font-bold">
                      <span className="material-symbols-outlined text-[24px] text-white">block</span>
                    </div>
                    <div>
                      <h3 className="font-bold text-base leading-tight">Employee Request Already In Process</h3>
                      <p className="text-xs text-rose-100 mt-0.5">Duplicate submission blocked while active request is open</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsDuplicateModalOpen(false)}
                    className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
                  >
                    <span className="material-symbols-outlined text-[18px]">close</span>
                  </button>
                </div>

                {/* IN-PROCESS BODY */}
                <div className="p-5 space-y-4 text-xs text-slate-700">
                  <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="flex items-center justify-between">
                      <div className="font-bold text-slate-900 text-sm">{selectedEmployee.name}</div>
                      <span className="px-2 py-0.5 rounded-md bg-rose-100 text-rose-900 font-bold text-[10px] uppercase tracking-wider">
                        In Process Flow
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 mt-2 text-slate-600 text-[11px]">
                      <div><span className="text-slate-400">SAP ID:</span> <strong className="text-slate-800">{selectedEmployee.employeeNo}</strong></div>
                      <div><span className="text-slate-400">Iqama:</span> <strong className="text-slate-800">{selectedEmployee.iqamaId || selectedEmployee.nationalId || '—'}</strong></div>
                      <div><span className="text-slate-400">Department:</span> <strong className="text-slate-800">{selectedEmployee.department || selectedEmployee.division || '—'}</strong></div>
                      <div><span className="text-slate-400">Plant / Site:</span> <strong className="text-slate-800">{selectedEmployee.division || clientSite}</strong></div>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-xl bg-rose-50/70 border border-rose-200 space-y-1.5 text-[11px] text-rose-950">
                    <div className="font-bold text-rose-900 mb-1 flex items-center gap-1.5">
                      <span className="material-symbols-outlined text-[16px] text-rose-600">pending_actions</span>
                      <span>Active Request Details</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-rose-800">Active Request ID:</span>
                      <strong className="font-mono">{eligibility.activeRequest?.requestId || '—'}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-rose-800">Medical Test:</span>
                      <strong>{eligibility.activeRequest?.testName || tests.find(t => t.id === selectedTestId)?.name || 'Medical Examination'}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-rose-800">Workflow Status:</span>
                      <strong className="uppercase">{eligibility.activeRequest?.status || 'IN PROCESS'}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-rose-800">Assigned / Allocated Clinic:</span>
                      <strong>{eligibility.activeRequest?.vendorName || 'Awaiting Central Team Allocation'}</strong>
                    </div>
                    {eligibility.activeRequest?.createdAt && (
                      <div className="flex justify-between border-t border-rose-200/80 pt-1.5">
                        <span className="text-rose-800">Requested On:</span>
                        <strong>{new Date(eligibility.activeRequest.createdAt).toISOString().slice(0, 10)}</strong>
                      </div>
                    )}
                  </div>

                  <div className="text-[11.5px] text-slate-700 leading-relaxed bg-slate-50 p-3 rounded-lg border border-slate-200">
                    <strong>Cannot create a duplicate request:</strong> This employee is already allocated or in process for this medical test. Wait until the current request is completed or cancelled before submitting a new one.
                  </div>
                </div>

                {/* IN-PROCESS FOOTER */}
                <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-end">
                  <button
                    type="button"
                    onClick={() => setIsDuplicateModalOpen(false)}
                    className="px-4 py-2 rounded-lg bg-primary hover:bg-primary/90 text-white font-semibold text-xs shadow-xs transition-colors cursor-pointer"
                  >
                    Understood — Close
                  </button>
                </div>
              </>
            ) : (
              <>
            {/* Modal Header */}
            <div className="bg-gradient-to-r from-amber-500 to-orange-500 p-5 text-white flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-xl bg-white/20 backdrop-blur-md flex items-center justify-center font-bold">
                  <span className="material-symbols-outlined text-[24px] text-white">warning</span>
                </div>
                <div>
                  <h3 className="font-bold text-base leading-tight">Active Medical Clearance Exists</h3>
                  <p className="text-xs text-amber-100 mt-0.5">Duplicate clearance verification &amp; scheduling options</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDuplicateModalOpen(false)}
                className="h-8 w-8 rounded-lg bg-white/10 hover:bg-white/20 flex items-center justify-center text-white transition-colors cursor-pointer"
              >
                <span className="material-symbols-outlined text-[18px]">close</span>
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 space-y-4 text-xs text-slate-700">
              {/* Employee Summary Card */}
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center justify-between">
                  <div className="font-bold text-slate-900 text-sm">{selectedEmployee.name}</div>
                  <span className="px-2 py-0.5 rounded-md bg-amber-100 text-amber-900 font-bold text-[10px] uppercase tracking-wider">
                    Active Clearance Record
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 mt-2 text-slate-600 text-[11px]">
                  <div><span className="text-slate-400">SAP ID:</span> <strong className="text-slate-800">{selectedEmployee.employeeNo}</strong></div>
                  <div><span className="text-slate-400">Iqama:</span> <strong className="text-slate-800">{selectedEmployee.iqamaId || selectedEmployee.nationalId || '—'}</strong></div>
                  <div><span className="text-slate-400">Department:</span> <strong className="text-slate-800">{selectedEmployee.department || '—'}</strong></div>
                  <div><span className="text-slate-400">Plant / Site:</span> <strong className="text-slate-800">{selectedEmployee.division || clientSite}</strong></div>
                </div>
              </div>

              {/* Certificate Details Card */}
              <div className="p-3.5 rounded-xl bg-amber-50/70 border border-amber-200">
                <div className="font-bold text-amber-900 mb-2 flex items-center gap-1.5">
                  <span className="material-symbols-outlined text-[16px] text-amber-600">verified</span>
                  <span>Existing Clearance Certificate On File</span>
                </div>
                <div className="space-y-1.5 text-[11px] text-amber-950">
                  <div className="flex justify-between">
                    <span className="text-amber-800">Medical Test:</span>
                    <strong>{eligibility.previousReport?.testName || tests.find(t => t.id === selectedTestId)?.name || 'Medical Examination'}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-amber-800">Certificate / Report ID:</span>
                    <strong className="font-mono">{eligibility.previousReport?.reportId || 'REP-ACTIVE'}</strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-amber-800">Issuing Clinic:</span>
                    <strong>{eligibility.previousReport?.vendorName || 'Accredited Clinic'}</strong>
                  </div>
                  <div className="flex justify-between border-t border-amber-200/80 pt-1.5">
                    <span className="text-amber-800">Valid Until:</span>
                    <strong className="text-amber-900">
                      {eligibility.previousReport?.validUntil
                        ? new Date(eligibility.previousReport.validUntil).toISOString().slice(0, 10)
                        : '—'}
                    </strong>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-amber-800">Validity Remaining:</span>
                    <strong className="text-emerald-700 bg-emerald-100 px-1.5 py-0.5 rounded text-[10px]">
                      {eligibility.previousReport?.daysRemaining != null
                        ? `${eligibility.previousReport.daysRemaining} days remaining`
                        : 'Active Valid'}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Notice Question */}
              <div className="text-[11.5px] text-slate-700 leading-relaxed bg-amber-50/40 p-3 rounded-lg border border-amber-200/70">
                <p>
                  <strong>This person already has an active clearance certificate on file.</strong> Do you still want to proceed with this test request?
                </p>
                <p className="mt-1 text-slate-500 text-[11px]">
                  In cases where certificate expiry is approaching, requests should be scheduled for dates <strong>on or after the expiry date</strong> to avoid duplicate clinic costs.
                </p>
              </div>

              {/* Option A: Schedule on/after expiry */}
              <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/50 space-y-2">
                <div className="font-bold text-emerald-950 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <span className="material-symbols-outlined text-[16px] text-emerald-600">event_available</span>
                    <span>Option A: Schedule on / after Expiry Date</span>
                  </span>
                  <span className="text-[10px] text-emerald-700 font-semibold bg-emerald-100 px-1.5 py-0.5 rounded">Recommended</span>
                </div>
                <p className="text-[11px] text-emerald-800">
                  Select a mobilization date on or after current expiry (
                  <strong>
                    {eligibility.previousReport?.validUntil
                      ? new Date(eligibility.previousReport.validUntil).toISOString().slice(0, 10)
                      : 'expiry'}
                  </strong>
                  ):
                </p>
                <div className="flex items-center gap-2 pt-1">
                  <input
                    type="date"
                    min={
                      eligibility.previousReport?.validUntil
                        ? new Date(eligibility.previousReport.validUntil).toISOString().slice(0, 10)
                        : undefined
                    }
                    value={postExpiryDate}
                    onChange={(e) => setPostExpiryDate(e.target.value)}
                    className="flex-1 bg-white border border-emerald-300 rounded-lg p-2 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                  <button
                    type="button"
                    disabled={!postExpiryDate || submitting}
                    onClick={() =>
                      handleSubmitSingle(undefined, {
                        override: true,
                        overrideDate: postExpiryDate,
                        overrideReason: 'Scheduled on/after certificate expiry date'
                      })
                    }
                    className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap"
                  >
                    Confirm &amp; Schedule
                  </button>
                </div>
              </div>

              {/* Option B: Immediate Emergency Override */}
              <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2.5">
                <div className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    id="chk-override-intake"
                    checked={overrideAuthorized}
                    onChange={(e) => setOverrideAuthorized(e.target.checked)}
                    className="rounded border-slate-300 text-amber-600 focus:ring-amber-500 mt-0.5 cursor-pointer"
                  />
                  <label htmlFor="chk-override-intake" className="font-semibold text-slate-800 cursor-pointer">
                    Option B: Authorize Early Re-Test (Site / Turnaround Exception)
                  </label>
                </div>
                {overrideAuthorized && (
                  <div className="space-y-2 pt-1 pl-5">
                    <p className="text-[11px] text-slate-600">
                      Specify the justification required by the central medical audit team:
                    </p>
                    <select
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-lg p-2 text-xs text-slate-800 focus:outline-none focus:ring-1 focus:ring-amber-500"
                    >
                      <option value="Client site turnaround protocol requirement">Client site turnaround protocol requirement</option>
                      <option value="Early gate pass audit & safety re-qualification">Early gate pass audit &amp; safety re-qualification</option>
                      <option value="Craft / role transfer requiring new baseline">Craft / role transfer requiring new baseline</option>
                      <option value="Contractual renewal requirement">Contractual renewal requirement</option>
                    </select>
                    <button
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        handleSubmitSingle(undefined, {
                          override: true,
                          overrideReason
                        })
                      }
                      className="w-full py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs shadow-xs transition-colors cursor-pointer"
                    >
                      Authorize Early Re-Test &amp; Submit
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
              <span className="text-[11px] text-slate-500">
                Cancel to maintain candidate's current active certificate.
              </span>
              <button
                type="button"
                onClick={() => setIsDuplicateModalOpen(false)}
                className="px-4 py-2 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-700 font-semibold text-xs shadow-2xs transition-colors cursor-pointer"
              >
                Cancel &amp; Keep Existing Certificate
              </button>
            </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Pre-Booked Slot Workforce Assignment Modal */}
      {assigningSlotId && (
        <SlotAssignmentModal
          slotId={assigningSlotId}
          isOpen={!!assigningSlotId}
          onClose={() => setAssigningSlotId(null)}
          onAssignmentUpdated={loadPreBookReservations}
        />
      )}
    </div>
  );
};
