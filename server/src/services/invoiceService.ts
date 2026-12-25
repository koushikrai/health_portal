import { InvoiceRepository } from '../repositories/invoiceRepository';
import { MasterRepository } from '../repositories/masterRepository';
import { SlotRepository } from '../repositories/slotRepository';

export interface ResolvedCostCenter {
  type: 'PROJECT_ID' | 'COST_CENTER';
  value: string;
}

export interface AuditLineItem {
  requestId: string;
  employeeName: string;
  employeeNo: string;
  testName: string;
  costCenter: string;
  costCenterType: 'PROJECT_ID' | 'COST_CENTER';
  contractRate: number;
  billedRate: number;
  isVariance: boolean;
  varianceSAR: number;
  isCompleted: boolean;
}

function parseNoteForCostCenter(note?: string | null): ResolvedCostCenter | null {
  if (!note || typeof note !== 'string') return null;
  const trimmed = note.trim();

  // Check explicit [Project ID: ...] tag first
  const projMatch = trimmed.match(/\[Project ID:\s*([^\]]+)\]/i);
  if (projMatch?.[1]) {
    return { type: 'PROJECT_ID', value: projMatch[1].trim() };
  }

  // Check explicit [Cost Center: ...] or [Cost Center / Project ID: ...]
  const ccMatch = trimmed.match(/\[Cost Center(?:\s*\/\s*Project ID)?:\s*([^\]]+)\]/i);
  if (ccMatch?.[1]) {
    return { type: 'COST_CENTER', value: ccMatch[1].trim() };
  }

  // Check JSON note metadata
  if (trimmed.startsWith('{')) {
    try {
      const meta = JSON.parse(trimmed);
      if (meta?.projectId) return { type: 'PROJECT_ID', value: String(meta.projectId).trim() };
      if (meta?.costCenter) return { type: 'COST_CENTER', value: String(meta.costCenter).trim() };
      const ccNum = meta?.costCenterNumber ? String(meta.costCenterNumber).trim() : '';
      const ccName = meta?.costCenterName ? String(meta.costCenterName).trim() : '';
      if (ccNum || ccName) {
        return { type: 'COST_CENTER', value: [ccNum, ccName].filter(Boolean).join(' - ') };
      }
      if (meta?.plant) {
        const plantStr = String(meta.plant).trim();
        const pPrefix = plantStr.match(/^Project ID:\s*([^(]+)/i);
        if (pPrefix?.[1]) return { type: 'PROJECT_ID', value: pPrefix[1].trim() };
        return { type: 'COST_CENTER', value: plantStr };
      }
    } catch {
      // ignore non-JSON
    }
  }

  return null;
}

function extractParentSlotId(req: any): string | null {
  const id = String(req?.id || '');
  const mrSlot = id.match(/^(MR-\d{4}-\d{2}-\d+)-\d+$/);
  if (mrSlot?.[1]) return mrSlot[1];
  const srSlot = id.match(/^(SR-\d+)-\d+$/);
  if (srSlot?.[1]) return srSlot[1];
  if (typeof req?.note === 'string' && req.note.trim().startsWith('{')) {
    try {
      const meta = JSON.parse(req.note);
      if (meta?.slotRequestId) return String(meta.slotRequestId);
    } catch {
      // ignore
    }
  }
  return null;
}

function resolveRequestCostCenter(req: any, slotMap: Map<string, any>): ResolvedCostCenter {
  // 1. Direct request note (Single or Bulk request)
  const fromReqNote = parseNoteForCostCenter(req?.note);
  if (fromReqNote) return fromReqNote;

  // 2. Parent SlotRequest note or plant (for slot-allocated workforce)
  const parentSlotId = extractParentSlotId(req);
  if (parentSlotId && slotMap.has(parentSlotId)) {
    const slot = slotMap.get(parentSlotId);
    const fromSlotNote = parseNoteForCostCenter(slot?.note);
    if (fromSlotNote) return fromSlotNote;
    if (slot?.plant) {
      const plantStr = String(slot.plant).trim();
      const projPrefix = plantStr.match(/^Project ID:\s*([^(]+)/i);
      if (projPrefix?.[1]) {
        return { type: 'PROJECT_ID', value: projPrefix[1].trim() };
      }
      return { type: 'COST_CENTER', value: plantStr };
    }
  }

  // 3. Fallback to Employee Master Cost Center
  const empCc = req?.employee?.costCenter ? String(req.employee.costCenter).trim() : '';
  const empCcDesc = req?.employee?.costCenterDesc ? String(req.employee.costCenterDesc).trim() : '';
  if (empCc || empCcDesc) {
    return { type: 'COST_CENTER', value: [empCc, empCcDesc].filter(Boolean).join(' - ') };
  }

  return { type: 'COST_CENTER', value: req?.department || req?.employee?.department || '—' };
}

export class InvoiceService {
  static async enrichInvoicesWithCostCenter(invoices: any[]) {
    const allSlots = await SlotRepository.list().catch(() => []);
    const slotMap = new Map<string, any>();
    allSlots.forEach((s: any) => slotMap.set(s.id, s));

    return invoices.map((inv) => {
      const uniqueMap = new Map<string, ResolvedCostCenter>();
      const items = Array.isArray(inv.lineItems) ? inv.lineItems : [];
      for (const li of items) {
        if (!li?.request) continue;
        const resolved = resolveRequestCostCenter(li.request, slotMap);
        if (resolved.value && resolved.value !== '—') {
          const key = `${resolved.type}:${resolved.value}`;
          if (!uniqueMap.has(key)) uniqueMap.set(key, resolved);
        }
      }
      return {
        ...inv,
        costCenters: Array.from(uniqueMap.values())
      };
    });
  }

  static async auditInvoice(invoiceId: string) {
    const invoice = await InvoiceRepository.findById(invoiceId);

    if (!invoice) {
      throw new Error(`Invoice not found: ${invoiceId}`);
    }

    // Fetch active contract rates & slot metadata via Data Tier
    const [contract, allSlots] = await Promise.all([
      MasterRepository.findLatestContractByVendor(invoice.vendorId),
      SlotRepository.list().catch(() => [])
    ]);

    const slotMap = new Map<string, any>();
    allSlots.forEach((s: any) => slotMap.set(s.id, s));

    const rateMap: Record<string, number> = {};
    if (contract) {
      for (const r of contract.rates) {
        rateMap[r.testId] = Number(r.rate);
      }
    }

    const auditedLines: AuditLineItem[] = [];
    let calculatedSubtotal = 0;
    let totalVariances = 0;

    for (const item of invoice.lineItems) {
      const testId = item.request.testId;
      const expectedRate = rateMap[testId] ?? Number(item.contractRate);
      const actualBilled = Number(item.billedRate);
      const variance = actualBilled - expectedRate;
      const hasVariance = Math.abs(variance) > 0.01;
      const resolvedCc = resolveRequestCostCenter(item.request, slotMap);

      if (hasVariance) totalVariances += 1;
      calculatedSubtotal += actualBilled;

      auditedLines.push({
        requestId: item.requestId,
        employeeName: item.request.employee.name,
        employeeNo: item.request.employee.employeeNo,
        testName: item.request.test.name,
        costCenter: resolvedCc.value,
        costCenterType: resolvedCc.type,
        contractRate: expectedRate,
        billedRate: actualBilled,
        isVariance: hasVariance,
        varianceSAR: variance,
        isCompleted: item.request.status === 'COMPLETED'
      });
    }

    const calculatedVat = Number((calculatedSubtotal * 0.15).toFixed(2));
    const calculatedTotal = Number((calculatedSubtotal + calculatedVat).toFixed(2));

    return {
      invoice,
      auditedLines,
      calculatedSubtotal,
      calculatedVat,
      calculatedTotal,
      hasVariances: totalVariances > 0,
      varianceCount: totalVariances,
      allTestsCompleted: auditedLines.every(l => l.isCompleted)
    };
  }
}
