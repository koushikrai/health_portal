import { Request, Response } from 'express';
import { ReportResult, RequestStatus } from '@prisma/client';
import { AuditService } from '../services/auditService';
import { StorageService } from '../services/storageService';
import { ReportRepository } from '../repositories/reportRepository';
import { RequestRepository } from '../repositories/requestRepository';
import { EmployeeRepository } from '../repositories/employeeRepository';
import { VendorRepository } from '../repositories/vendorRepository';
import { MasterRepository } from '../repositories/masterRepository';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { safeErrorMessage } from '../config';
import { buildZipBuffer, ZipEntry } from '../utils/zipBuilder';

// Disk storage for uploaded PDF reports
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const dir = path.join(__dirname, '../../uploads/reports');
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    cb(null, dir);
  },
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() === '.pdf' ? '.pdf' : '.pdf';
    const base = path.basename(file.originalname, path.extname(file.originalname)).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 60);
    const rand = crypto.randomUUID().slice(0, 8);
    cb(null, `${base}_${Date.now()}_${rand}${ext}`);
  }
});

export const uploadReportsMulter = multer({
  storage,
  limits: { fileSize: 50 * 1024 * 1024 }, // 50MB per file
  fileFilter: (req, file, cb) => {
    const isPdfExt = file.originalname.toLowerCase().endsWith('.pdf');
    const isPdfMime = file.mimetype === 'application/pdf' || file.mimetype === 'application/x-pdf';
    if (isPdfExt && (isPdfMime || !file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are supported'));
    }
  }
});

export function hasPdfMagicBytes(filePath: string): boolean {
  try {
    const buffer = Buffer.alloc(4);
    const fd = fs.openSync(filePath, 'r');
    fs.readSync(fd, buffer, 0, 4, 0);
    fs.closeSync(fd);
    return buffer.toString('utf-8') === '%PDF';
  } catch {
    return false;
  }
}

export class ReportsController {
  static async list(req: Request, res: Response) {
    try {
      const { search, result } = req.query;
      const effectiveVendorId = req.user?.role === 'CLINIC'
        ? (req.user.vendorId || '__NO_VENDOR__')
        : (req.query.vendorId as string);

      const reports = await ReportRepository.list({
        result: result as string,
        vendorId: effectiveVendorId,
        search: search as string
      });

      return res.json({ reports });
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }

  static async submitResult(req: Request, res: Response) {
    try {
      const { requestId, result, testDate, remarks, fileUrl, doctorName } = req.body;
      if (!requestId || !result) {
        return res.status(400).json({ error: 'requestId and result required' });
      }

      const request = await RequestRepository.findById(requestId);

      if (!request) return res.status(404).json({ error: 'Request not found' });
      if (!request.vendorId) return res.status(400).json({ error: 'Request must be assigned to a clinic vendor before result entry' });

      // Guardrail: Ensure clinic account can only submit for its own clinic
      if (req.user?.role === 'CLINIC' && request.vendorId !== req.user.vendorId) {
        return res.status(403).json({ error: 'Forbidden: Cannot submit medical report for another clinic' });
      }

      const tDate = testDate ? new Date(testDate) : new Date();
      
      // Calculate validity expiration date
      let validUntil: Date | null = null;
      if (request.test.validityMonths > 0) {
        validUntil = new Date(tDate);
        validUntil.setMonth(validUntil.getMonth() + request.test.validityMonths);
      }

      const repCount = await ReportRepository.count();

      let parsedLabData: any = null;
      let parsedValidityTerm: string | null = null;
      let cleanNotes = remarks || '';

      if (typeof remarks === 'string' && remarks.startsWith('{')) {
        try {
          const parsed = JSON.parse(remarks);
          parsedLabData = parsed.labData || null;
          parsedValidityTerm = parsed.validityTerm || null;
          cleanNotes = parsed.notes || '';
        } catch (_) {}
      } else if (typeof remarks === 'object' && remarks !== null) {
        parsedLabData = remarks.labData || null;
        parsedValidityTerm = remarks.validityTerm || null;
        cleanNotes = remarks.notes || '';
      }

      // Map extended clinic outcomes to PostgreSQL ReportResult enum + preserve exact outcome in labData & remarks
      let dbResult: ReportResult = ReportResult.FIT;
      let outcomeTag = '';
      if (result === 'UNFIT') {
        dbResult = ReportResult.UNFIT;
      } else if (result === 'CONDITIONAL' || result === 'FIT_WITH_RESTRICTION') {
        dbResult = ReportResult.CONDITIONAL;
      } else if (result === 'CONSULTATION_NEEDED') {
        dbResult = ReportResult.CONDITIONAL;
        outcomeTag = 'CONSULTATION_NEEDED';
      } else if (result === 'ABSENT_NOT_ADDRESSED') {
        dbResult = ReportResult.PENDING;
        outcomeTag = 'ABSENT_NOT_ADDRESSED';
      } else if (result === 'PENDING') {
        dbResult = ReportResult.PENDING;
      } else {
        dbResult = ReportResult.FIT;
      }

      const mergedLabData = outcomeTag
        ? { ...(parsedLabData && typeof parsedLabData === 'object' ? parsedLabData : {}), outcome: outcomeTag }
        : parsedLabData;

      const baseRemarks = doctorName
        ? `[Examining Physician: ${doctorName}] ${cleanNotes}`
        : cleanNotes;
      const formattedRemarks = outcomeTag
        ? `[Outcome: ${outcomeTag}] ${baseRemarks}`.trim()
        : baseRemarks;

      // Upsert Report — never allow arbitrary client-supplied fileUrl to point to other clinics' files on disk
      const existingReport = await ReportRepository.findByRequestId(requestId);
      const repId = existingReport?.id || `REP-${String(repCount + 81).padStart(4, '0')}`;
      const safeFileUrl = existingReport?.fileUrl || '';

      const report = await ReportRepository.upsert(
        requestId,
        {
          id: repId,
          requestId,
          employeeId: request.employeeId,
          testId: request.testId,
          vendorId: request.vendorId,
          result: dbResult,
          testDate: tDate,
          validUntil,
          remarks: formattedRemarks,
          labData: mergedLabData,
          validityTerm: parsedValidityTerm,
          fileUrl: safeFileUrl
        },
        {
          result: dbResult,
          testDate: tDate,
          validUntil,
          remarks: formattedRemarks,
          labData: mergedLabData,
          validityTerm: parsedValidityTerm,
          fileUrl: safeFileUrl
        }
      );

      // Update Request status to COMPLETED
      await RequestRepository.update(requestId, { status: RequestStatus.COMPLETED });

      await AuditService.log({
        userId: req.user?.id,
        actorName: req.user?.name || 'Clinic',
        role: req.user?.role || 'CLINIC',
        action: 'SUBMIT_REPORT',
        entityType: 'MedicalReport',
        entityId: report.id,
        details: `Submitted test result ${result} for ${request.employee.name} (${request.test.name}). Certificate ${report.id} generated.`
      });

      return res.status(201).json({ report });
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }

  static async getCertificate(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const report = await ReportRepository.findByIdOrRequestId(id);

      if (!report) return res.status(404).json({ error: 'Medical report not found' });

      // Guardrail: Clinic user can only view reports issued by their assigned clinic
      if (req.user?.role === 'CLINIC' && report.vendorId !== req.user.vendorId) {
        return res.status(403).json({ error: 'Forbidden: Cannot view certificate issued by another clinic' });
      }

      let physician = 'Dr. Tariq Al-Ghamdi, MD (Occupational Medicine)';
      let cleanRemarks = report.remarks || 'Clinically fit for deployment.';
      if (report.remarks && report.remarks.includes('[Examining Physician:')) {
        const match = report.remarks.match(/\[Examining Physician:\s*([^\]]+)\]/);
        if (match && match[1]) {
          physician = match[1].trim();
          cleanRemarks = report.remarks.replace(/\[Examining Physician:[^\]]+\]\s*/, '').trim() || 'Clinically fit for deployment.';
        }
      }

      // Build official certificate metadata
      const cert = {
        certificateNo: report.id,
        requestId: report.requestId,
        employeeName: report.employee.name,
        employeeNo: report.employee.employeeNo,
        iqamaId: report.employee.iqamaId,
        nationality: report.employee.nationality || 'SAUDI ARABIA',
        division: report.employee.division,
        department: report.employee.department,
        position: report.employee.position,
        clinicName: report.vendor.name,
        clinicCode: report.vendor.code,
        sapVendorNo: report.vendor.sapVendorNo,
        testName: report.test.name,
        sapMaterialCode: report.test.id,
        result: report.result,
        testDate: report.testDate,
        validUntil: report.validUntil,
        remarks: cleanRemarks,
        examiningPhysician: physician,
        qrVerificationCode: `https://ecc.medclear.sa/verify/${report.id}`,
        fileUrl: report.fileUrl
      };

      return res.json({ certificate: cert });
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }

  static async downloadReportFile(req: Request, res: Response) {
    try {
      const { id } = req.params;
      const report = await ReportRepository.findByIdOrRequestId(id);

      if (!report || !report.fileUrl) {
        return res.status(404).json({ error: 'Report file not found' });
      }

      // Clinic user can only download their own clinic's report
      if (req.user?.role === 'CLINIC' && report.vendorId !== req.user.vendorId) {
        return res.status(403).json({ error: 'Forbidden: Access to report restricted' });
      }

      // Strip leading slash or baseUrl to get filename
      const filename = path.basename(report.fileUrl);
      if (!StorageService.fileExists(filename)) {
        return res.status(404).json({ error: 'Physical PDF file not found on disk' });
      }

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
      const fileStream = StorageService.createReadStream(filename);
      return fileStream.pipe(res);
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }

  static async bulkDownloadPdf(req: Request, res: Response) {
    try {
      const { vendorId, department, dateFrom, dateTo, result, search, batchId, employeeIds } = req.query;

      // Strict clinic isolation: CLINIC users can only bulk-download their own clinic's reports
      const effectiveVendorId =
        req.user?.role === 'CLINIC'
          ? (req.user.vendorId || '__NO_VENDOR__')
          : (vendorId && vendorId !== 'ALL' ? String(vendorId) : undefined);

      const reports = await ReportRepository.list({
        vendorId: effectiveVendorId,
        result: result && result !== 'ALL' ? String(result) : undefined,
        search: search ? String(search).trim() : undefined
      });

      const deptFilter = department && department !== 'ALL' ? String(department).trim().toLowerCase() : '';
      const batchFilter = batchId && batchId !== 'ALL' ? String(batchId).trim().toLowerCase() : '';
      const selectedEmployeeSet = new Set(
        employeeIds
          ? String(employeeIds)
              .split(',')
              .map((s) => s.trim().toLowerCase())
              .filter(Boolean)
          : []
      );
      const fromTs = dateFrom ? new Date(`${String(dateFrom)}T00:00:00.000Z`).getTime() : null;
      const toTs = dateTo ? new Date(`${String(dateTo)}T23:59:59.999Z`).getTime() : null;

      const entries: ZipEntry[] = [];
      const usedNames = new Set<string>();
      const MAX_FILES = 300;

      for (const rep of reports) {
        if (entries.length >= MAX_FILES) break;
        if (!rep.fileUrl) continue;

        if (selectedEmployeeSet.size > 0) {
          const empIdMatch = rep.employeeId && selectedEmployeeSet.has(rep.employeeId.toLowerCase());
          const empNoMatch = rep.employee?.employeeNo && selectedEmployeeSet.has(rep.employee.employeeNo.toLowerCase());
          if (!empIdMatch && !empNoMatch) continue;
        }

        if (deptFilter) {
          const empDept = (rep.employee?.department || rep.request?.department || rep.employee?.division || '').toLowerCase();
          if (!empDept.includes(deptFilter)) continue;
        }

        if (batchFilter) {
          const reqId = (rep.requestId || '').toLowerCase();
          const noteStr = typeof rep.request?.note === 'string' ? rep.request.note.toLowerCase() : '';
          if (!reqId.includes(batchFilter) && !noteStr.includes(batchFilter)) continue;
        }

        if (fromTs !== null || toTs !== null) {
          const repDate = rep.testDate ? new Date(rep.testDate).getTime() : null;
          if (!repDate) continue;
          if (fromTs !== null && repDate < fromTs) continue;
          if (toTs !== null && repDate > toTs) continue;
        }

        const diskFilename = path.basename(rep.fileUrl);
        if (!StorageService.fileExists(diskFilename)) continue;

        const fullPath = StorageService.getFilePath(diskFilename);
        const fileData = fs.readFileSync(fullPath);

        const safeSap = (rep.employee?.employeeNo || 'EMP').replace(/[^a-zA-Z0-9_-]/g, '');
        const safeName = (rep.employee?.name || 'Employee').replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 40);
        const safeRepId = (rep.id || 'REP').replace(/[^a-zA-Z0-9_-]/g, '');
        let entryName = `${safeSap}_${safeName}_${safeRepId}.pdf`;
        let dupCounter = 1;
        while (usedNames.has(entryName)) {
          entryName = `${safeSap}_${safeName}_${safeRepId}_${dupCounter}.pdf`;
          dupCounter++;
        }
        usedNames.add(entryName);

        entries.push({ name: entryName, data: fileData });
      }

      if (entries.length === 0) {
        return res.status(404).json({
          error: 'No uploaded PDF reports found matching your selected filters.'
        });
      }

      const zipBuffer = buildZipBuffer(entries);
      const stamp = new Date().toISOString().slice(0, 10);
      const zipFilename = `Medical_Reports_${stamp}.zip`;

      await AuditService.log({
        userId: req.user?.id,
        actorName: req.user?.name || 'User',
        role: req.user?.role || 'HR',
        action: 'BULK_DOWNLOAD_REPORTS',
        entityType: 'MedicalReport',
        entityId: 'BULK_ZIP',
        details: `Downloaded ${entries.length} PDF report(s) as ${zipFilename} (clinic=${effectiveVendorId || 'ALL'}, dept=${department || 'ALL'}, from=${dateFrom || 'any'}, to=${dateTo || 'any'})`
      });

      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${zipFilename}"`);
      res.setHeader('X-PDF-Count', String(entries.length));
      return res.send(zipBuffer);
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }

  static async bulkUploadPdf(req: Request, res: Response) {
    try {
      const files = (req.files as Express.Multer.File[]) || [];
      if (files.length === 0) {
        return res.status(400).json({ error: 'No PDF files uploaded. Please upload a folder or select PDF files.' });
      }

      const { vendorId, testId, testDate, validityMonths, result: reqResult } = req.body;
      if (req.user?.role === 'CLINIC' && !req.user.vendorId) {
        return res.status(403).json({ error: 'Forbidden: Clinic account is not linked to an accredited medical center.' });
      }
      const clinicVendorId = req.user?.role === 'CLINIC' ? req.user.vendorId! : (vendorId || '');
      if (!clinicVendorId) {
        return res.status(400).json({ error: 'vendorId is required for bulk PDF upload.' });
      }
      const issueDate = testDate ? new Date(testDate) : new Date();
      const months = Number(validityMonths || 24);
      const effectiveResult: ReportResult =
        reqResult === 'UNFIT'
          ? ReportResult.UNFIT
          : reqResult === 'CONDITIONAL'
          ? ReportResult.CONDITIONAL
          : ReportResult.FIT;

      let validUntil = new Date(issueDate);
      validUntil.setMonth(validUntil.getMonth() + months);

      // Verify or resolve MedicalTest
      let targetTestId = testId;
      if (!targetTestId) {
        const firstTest = await MasterRepository.findFirstTestWithValidity();
        targetTestId = firstTest?.id || '5004972';
      }

      // Verify vendor exists
      const vendorRecord = await VendorRepository.findById(clinicVendorId);
      const clinicName = vendorRecord?.name || 'Accredited Medical Center';

      const matched: any[] = [];
      const unmatched: any[] = [];

      for (const file of files) {
        // Enforce %PDF magic bytes check on physical file
        if (!hasPdfMagicBytes(file.path)) {
          try {
            if (fs.existsSync(file.path)) {
              fs.unlinkSync(file.path);
            }
          } catch (_) {}

          if (files.length === 1) {
            return res.status(400).json({ error: 'Uploaded file signature is corrupt or invalid: expected %PDF magic header.' });
          }

          unmatched.push({
            fileName: file.originalname,
            extractedIqama: '',
            reason: 'File rejected: Header signature does not match valid %PDF structure.'
          });
          continue;
        }

        let request: any = null;
        let employee: any = null;
        let iqamaCandidate = (req.body.iqamaId && files.length === 1) ? String(req.body.iqamaId).trim() : '';

        // Direct candidate match if single upload passes explicit requestId
        if (req.body.requestId && files.length === 1) {
          request = await RequestRepository.findById(String(req.body.requestId));
          if (request) {
            // Clinic isolation guardrail: prevent cross-clinic report overwrite (IDOR)
            if (req.user?.role === 'CLINIC' && request.vendorId && request.vendorId !== clinicVendorId) {
              try {
                if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
              } catch (_) {}
              return res.status(403).json({ error: 'Forbidden: Cannot upload medical report for another clinic\'s request.' });
            }
            employee = request.employee;
            if (!iqamaCandidate) iqamaCandidate = employee.iqamaId || employee.employeeNo;
          }
        }

        // Otherwise extract candidate SAP ID or Iqama number from filename
        if (!employee) {
          const ext = path.extname(file.originalname);
          const baseName = path.basename(file.originalname, ext).trim();
          const tenDigitMatch = baseName.match(/\d{10}/);
          const sapDigitMatch = baseName.match(/\d{6,9}/);

          const candidateIdentifiers: string[] = [];
          if (iqamaCandidate) candidateIdentifiers.push(iqamaCandidate);
          if (baseName) candidateIdentifiers.push(baseName);
          if (sapDigitMatch && !candidateIdentifiers.includes(sapDigitMatch[0])) {
            candidateIdentifiers.push(sapDigitMatch[0]);
          }
          if (tenDigitMatch && !candidateIdentifiers.includes(tenDigitMatch[0])) {
            candidateIdentifiers.push(tenDigitMatch[0]);
          }

          for (const candidateId of candidateIdentifiers) {
            employee = await EmployeeRepository.findByIdOrBadge(candidateId);
            if (employee) {
              iqamaCandidate = candidateId;
              break;
            }
          }

          if (!employee) {
            const displayId = sapDigitMatch?.[0] || tenDigitMatch?.[0] || baseName;
            unmatched.push({
              fileName: file.originalname,
              extractedIqama: displayId,
              reason: `No employee registered with SAP ID or Iqama "${displayId}"`
            });
            continue;
          }
        }

        // Find or create a MedicalRequest for this employee if not already identified
        if (!request) {
          const activeCandidate = await RequestRepository.findLatestActiveForEmployee(employee.id);
          // For CLINIC role, only attach to a request belonging to this clinic (never hijack another clinic's request)
          if (activeCandidate && (req.user?.role !== 'CLINIC' || !activeCandidate.vendorId || activeCandidate.vendorId === clinicVendorId)) {
            request = activeCandidate;
          }

          if (!request) {
            const latestCandidate = await RequestRepository.findLatestForEmployee(employee.id);
            if (latestCandidate && (req.user?.role !== 'CLINIC' || !latestCandidate.vendorId || latestCandidate.vendorId === clinicVendorId)) {
              request = latestCandidate;
            }
          }

          if (!request) {
            if (req.user?.role === 'CLINIC') {
              try {
                if (fs.existsSync(file.path)) fs.unlinkSync(file.path);
              } catch (_) {}
              unmatched.push({
                fileName: file.originalname,
                extractedIqama: iqamaCandidate || employee.employeeNo,
                reason: `No medical request assigned to your clinic for ${employee.name} (${employee.employeeNo})`
              });
              continue;
            }
            const nextReqId = await RequestRepository.getNextRequestId();
            request = await RequestRepository.create({
              id: nextReqId,
              employeeId: employee.id,
              testId: targetTestId,
              vendorId: clinicVendorId,
              status: RequestStatus.COMPLETED
            });
          }
        }

        const effectiveTestId = request.testId || targetTestId;
        const repId = `REP-${Date.now().toString().slice(-6)}${String(matched.length + 1).padStart(2, '0')}`;
        const relativeUrl = `/uploads/reports/${file.filename}`;

        // Upsert MedicalReport via Data Tier
        const report = await ReportRepository.upsert(
          request.id,
          {
            id: repId,
            requestId: request.id,
            employeeId: employee.id,
            vendorId: clinicVendorId,
            testId: effectiveTestId,
            testDate: issueDate,
            validUntil,
            fileUrl: relativeUrl,
            result: effectiveResult,
            remarks: `Official PDF Certificate Uploaded [SAP ID: ${employee.employeeNo || iqamaCandidate}]`
          },
          {
            vendorId: clinicVendorId,
            testId: effectiveTestId,
            testDate: issueDate,
            validUntil,
            fileUrl: relativeUrl,
            result: effectiveResult,
            remarks: `Official PDF Certificate Uploaded [SAP ID: ${employee.employeeNo || iqamaCandidate}]`
          }
        );

        // Mark request as completed
        await RequestRepository.update(request.id, { status: RequestStatus.COMPLETED });

        matched.push({
          reportId: report.id,
          employeeName: employee.name,
          employeeNo: employee.employeeNo,
          iqamaId: employee.iqamaId || iqamaCandidate,
          reportName: report.test.name,
          issueDate: report.testDate.toISOString().slice(0, 10),
          expiryDate: report.validUntil ? report.validUntil.toISOString().slice(0, 10) : null,
          clinicName: report.vendor.name,
          fileUrl: relativeUrl,
          fileName: file.originalname
        });
      }

      await AuditService.log({
        userId: req.user?.id,
        actorName: req.user?.name || 'Clinic',
        role: req.user?.role || 'CLINIC',
        action: 'BULK_UPLOAD_PDF',
        entityType: 'MedicalReport',
        entityId: clinicVendorId,
        details: `Bulk uploaded ${files.length} PDFs: ${matched.length} matched and recorded, ${unmatched.length} unmatched.`
      });

      return res.json({
        success: true,
        totalFiles: files.length,
        matchedCount: matched.length,
        unmatchedCount: unmatched.length,
        clinicName,
        matched,
        unmatched
      });
    } catch (e: any) {
      console.error('Bulk upload error:', e);
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }

  static async getWorkforceClearance(req: Request, res: Response) {
    try {
      const search = (req.query.search as string || '').toLowerCase().trim();
      const department = req.query.department as string;
      const statusFilter = req.query.status as string;
      const batchFilter = req.query.batchId as string;

      const employees = await EmployeeRepository.listWorkforceClearanceRoster();

      const now = new Date();

      const shortNameMap: Record<string, string> = {
        '5004956': 'Iqama',
        '5004970': 'Pre-employment,',
        '5004985': 'Pre-employment,',
        '5004959': 'SABIC',
        '5004972': 'Yanpet',
        '5004958': "Ma'aden",
        '5004966': 'Driving',
        '5004979': 'Hadeed',
        '5004963': 'Saipem',
        '5004973': 'Yansab',
        '5004978': 'Amiral',
        '5004974': 'Bahrain',
        '5004975': 'CPP',
        '5004977': 'SAFCO',
        '5004981': 'SATORP',
        '5004984': 'Food',
        '5004955': 'Sadara',
        '5004961': 'Aramco',
        '5004964': 'PetroKemya',
        '5004976': 'Sharq'
      };

      const formatDisplayDate = (d?: Date | null) => {
        if (!d) return '—';
        const dateObj = new Date(d);
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const day = String(dateObj.getDate()).padStart(2, '0');
        const month = months[dateObj.getMonth()];
        const year = dateObj.getFullYear();
        return `${day} ${month} ${year}`;
      };

      // Map each employee with their cards, batch metadata, and compliance status
      const allRows = employees.map(emp => {
        // Resolve batch metadata from employee's requests
        let employeeBatchId = 'BATCH-CORE';
        let employeeBatchName = 'Enterprise Workforce Roster';
        let employeePlant = emp.division || emp.department || 'Main Complex';
        let employeeAssignedClinic: string | null = null;
        let employeeProtocol = 'Periodic Clearance';
        let employeeRequestedDate = '02 Nov 2026';
        let employeeRequestStatus = 'COMPLETED';

        for (const req of emp.requests) {
          let meta: any = {};
          if (req.note) {
            try {
              meta = typeof req.note === 'string' ? JSON.parse(req.note) : req.note;
            } catch (_) {}
          }
          let b = meta.batchId || meta.slotRequestId;
          if (!b) {
            if (req.id.startsWith('REQ-2026-0104')) b = 'REQ-2026-0104';
            else if (req.id.startsWith('REQ-2026-0101')) b = 'REQ-2026-0101';
            else if (req.id.startsWith('REQ-2026-0102')) b = 'REQ-2026-0102';
            else if (req.id.startsWith('REQ-2026-0103')) b = 'REQ-2026-0103';
            else if (req.id.startsWith('SR-')) b = req.id.split('-').slice(0, 2).join('-');
            else if (/^MR-\d{4}-\d{2}-\d+/.test(req.id)) b = req.id.split('-').slice(0, 4).join('-');
            else if (req.id.startsWith('MR-')) b = req.id.split('-').slice(0, 2).join('-');
            else if (req.id.startsWith('BULK-')) b = req.id.split('-').slice(0, 3).join('-');
          }
          if (b && b !== 'BATCH-2026-CLEARANCE-ROSTER') {
            employeeBatchId = b;
            employeeBatchName = meta.slotTitle || meta.batchName || (
              b === 'REQ-2026-0104' ? 'Yanpet medical test' :
              b === 'REQ-2026-0101' ? 'Sadara medical test' :
              b === 'REQ-2026-0102' ? 'SABIC medical screening with TSH' :
              b === 'REQ-2026-0103' ? 'General medical fitness' :
              (meta.fileName ? `Bulk Upload: ${meta.fileName}` : `Batch ${b}`)
            );
            employeePlant = meta.plant || (
              b === 'REQ-2026-0104' ? 'Yanpet Plant' :
              b === 'REQ-2026-0101' ? 'Complex South' :
              b === 'REQ-2026-0102' ? 'Jubail Site' :
              b === 'REQ-2026-0103' ? 'Logistics Wing' :
              (b.startsWith('SR-') ? 'Sadara Complex (Jubail)' : 'Main Industrial Complex')
            );
            employeeProtocol = meta.protocolType || (
              b === 'REQ-2026-0104' ? 'Periodic Clearance' :
              b === 'REQ-2026-0101' ? 'Annual Comprehensive' :
              b === 'REQ-2026-0102' ? 'Endocrine & Fitness Panel' :
              b === 'REQ-2026-0103' ? 'Contractor Onboarding' :
              (b.startsWith('SR-') ? 'Pre-Booked Quota Clearance' : 'Roster Clearance')
            );
            if (req.vendor?.name) {
              employeeAssignedClinic = req.vendor.name;
            } else if (b === 'REQ-2026-0104') {
              employeeAssignedClinic = 'Badr Al Khaleej Polyclinic Co.';
            } else if (b === 'REQ-2026-0101') {
              employeeAssignedClinic = 'Badr Al Khaleej Polyclinic Co.';
            } else if (b === 'REQ-2026-0102') {
              employeeAssignedClinic = 'Gulf Asian Medical Centre';
            } else if (b === 'REQ-2026-0103') {
              employeeAssignedClinic = 'Dina Medical Center';
            }
            if (req.createdAt) {
              employeeRequestedDate = formatDisplayDate(req.createdAt);
            }
            employeeRequestStatus = req.status;
            break;
          }
        }

        let cards = emp.reports.map(rep => {
          const validUntil = rep.validUntil ? new Date(rep.validUntil) : null;
          let daysLeft = 0;
          let cardStatus: 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' = 'VALID';

          if (validUntil) {
            const diffMs = validUntil.getTime() - now.getTime();
            daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
            if (daysLeft < 0) {
              cardStatus = 'EXPIRED';
            } else if (daysLeft <= 60) {
              cardStatus = 'EXPIRING_SOON';
            } else {
              cardStatus = 'VALID';
            }
          }

          const shortName = shortNameMap[rep.testId] || rep.test.name.split(' ')[0];

          return {
            id: rep.id,
            testId: rep.testId,
            name: rep.test.name,
            shortName,
            validity: `${rep.test.validityMonths || 12} months`,
            issued: formatDisplayDate(rep.testDate),
            validUntil: formatDisplayDate(rep.validUntil),
            daysLeft,
            status: cardStatus,
            clinicName: rep.vendor?.name || employeeAssignedClinic || 'Accredited Medical Center',
            fileUrl: rep.fileUrl,
            result: rep.result
          };
        });

        // If no certified reports exist yet, indicate real pending status without synthetic dates
        if (cards.length === 0 && emp.requests.length > 0) {
          const primaryReq = emp.requests[0];
          const shortName = shortNameMap[primaryReq.testId] || (primaryReq.test?.name ? primaryReq.test.name.split(' ')[0] : 'Fitness');
          cards.push({
            id: primaryReq.id,
            testId: primaryReq.testId,
            name: primaryReq.test?.name || 'Occupational Medical Examination',
            shortName,
            validity: `${primaryReq.test?.validityMonths || 12} months`,
            issued: primaryReq.apptDate ? formatDisplayDate(primaryReq.apptDate) : 'Not Examined',
            validUntil: 'Pending Clinic Examination',
            daysLeft: 0,
            status: 'EXPIRING_SOON',
            clinicName: primaryReq.vendor?.name || employeeAssignedClinic || 'Pending Assignment',
            fileUrl: primaryReq.report?.fileUrl || '',
            result: primaryReq.report?.result || 'PENDING'
          });
        }

        let overall: 'VALID' | 'EXPIRING_SOON' | 'EXPIRED' = 'VALID';
        if (cards.some(c => c.status === 'EXPIRED')) {
          overall = 'EXPIRED';
        } else if (cards.some(c => c.status === 'EXPIRING_SOON')) {
          overall = 'EXPIRING_SOON';
        }

        return {
          id: emp.employeeNo,
          employeeId: emp.id,
          name: emp.name,
          dept: emp.department || 'LOGISTIC',
          iqamaId: emp.iqamaId,
          batchId: employeeBatchId,
          batchName: employeeBatchName,
          plant: employeePlant,
          protocolType: employeeProtocol,
          requestedDate: employeeRequestedDate,
          assignedClinic: employeeAssignedClinic || 'Accredited Medical Center',
          requestStatus: employeeRequestStatus,
          medicalCards: cards,
          overall
        };
      });

      // Use all active clearance roster rows directly
      const candidateMasterRows = allRows;

      // Assemble list of all Batches
      const batchDefs = [
        {
          id: 'REQ-2026-0104',
          name: 'Yanpet medical test',
          plant: 'Yanpet Plant',
          protocolType: 'Periodic Clearance',
          requestedDate: '02 Nov 2026',
          assignedClinic: 'Badr Al Khaleej Polyclinic Co.'
        },
        {
          id: 'REQ-2026-0101',
          name: 'Sadara medical test',
          plant: 'Complex South',
          protocolType: 'Annual Comprehensive',
          requestedDate: '28 Oct 2026',
          assignedClinic: 'Badr Al Khaleej Polyclinic Co.'
        },
        {
          id: 'REQ-2026-0102',
          name: 'SABIC medical screening with TSH',
          plant: 'Jubail Site',
          protocolType: 'Endocrine & Fitness Panel',
          requestedDate: '30 Oct 2026',
          assignedClinic: 'Gulf Asian Medical Centre'
        },
        {
          id: 'REQ-2026-0103',
          name: 'General medical fitness',
          plant: 'Logistics Wing',
          protocolType: 'Contractor Onboarding',
          requestedDate: '01 Nov 2026',
          assignedClinic: 'Dina Medical Center'
        }
      ];

      // Add dynamic bulk batches
      const seenBatchIds = new Set(batchDefs.map(b => b.id));
      allRows.forEach(r => {
        if (r.batchId && (r.batchId.startsWith('BULK-') || !seenBatchIds.has(r.batchId))) {
          if (!seenBatchIds.has(r.batchId) && r.batchId !== 'BATCH-CORE') {
            seenBatchIds.add(r.batchId);
            batchDefs.push({
              id: r.batchId,
              name: r.batchName,
              plant: r.plant,
              protocolType: r.protocolType || 'Bulk Intake Batch',
              requestedDate: r.requestedDate || 'Recent',
              assignedClinic: r.assignedClinic || 'Accredited Medical Center'
            });
          }
        }
      });

      // Compute statistics for each batch
      const batches = batchDefs.map(b => {
        const batchEmployees = allRows.filter(r => r.batchId === b.id);
        const total = batchEmployees.length;
        const valid = batchEmployees.filter(r => r.overall === 'VALID').length;
        const expiringSoon = batchEmployees.filter(r => r.overall === 'EXPIRING_SOON').length;
        const expired = batchEmployees.filter(r => r.overall === 'EXPIRED').length;
        // Done count: employees who have completed medical cards with valid fitness
        const done = valid;
        const pending = total - done;
        const completionRate = total > 0 ? Math.round((done / total) * 100) : 0;

        return {
          id: b.id,
          name: b.name,
          plant: b.plant,
          protocolType: b.protocolType,
          requestedDate: b.requestedDate,
          assignedClinic: b.assignedClinic,
          totalEmployees: total,
          doneCount: done,
          pendingCount: pending,
          validCount: valid,
          expiringSoonCount: expiringSoon,
          expiredCount: expired,
          completionRate,
          employees: batchEmployees
        };
      });

      // Determine effective rows based on batchId parameter
      let effectiveRows = candidateMasterRows;
      if (batchFilter && batchFilter !== 'ALL') {
        const batchSpecific = allRows.filter(r => r.batchId === batchFilter);
        effectiveRows = batchSpecific.length > 0 ? batchSpecific : candidateMasterRows;
      }

      const kpis = {
        totalEmployees: effectiveRows.length,
        allCardsValid: effectiveRows.filter(r => r.overall === 'VALID').length,
        expiringWithin60: effectiveRows.filter(r => r.overall === 'EXPIRING_SOON').length,
        hasExpiredCard: effectiveRows.filter(r => r.overall === 'EXPIRED').length
      };

      const departments = Array.from(new Set(allRows.map(r => r.dept).filter(Boolean)));

      let filtered = effectiveRows;
      if (search) {
        filtered = filtered.filter(r =>
          r.name.toLowerCase().includes(search) ||
          r.id.toLowerCase().includes(search) ||
          (r.iqamaId && r.iqamaId.includes(search)) ||
          (r.batchName && r.batchName.toLowerCase().includes(search)) ||
          (r.batchId && r.batchId.toLowerCase().includes(search))
        );
      }
      if (department && department !== 'ALL') {
        filtered = filtered.filter(r => r.dept === department);
      }
      if (statusFilter && statusFilter !== 'ALL') {
        filtered = filtered.filter(r => r.overall === statusFilter);
      }

      return res.json({
        kpis,
        departments,
        batches,
        employees: filtered,
        totalShown: filtered.length
      });
    } catch (e: any) {
      console.error('Workforce clearance error:', e);
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }
}
