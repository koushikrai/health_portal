import prisma from '../prisma';
import { RequestStatus } from '@prisma/client';

export class SettingsRepository {
  static async findById(id: string) {
    return prisma.systemSetting.findUnique({ where: { id } });
  }

  static async create(data: {
    id: string;
    slotExpiryDays: number;
    autoExpireSlots: boolean;
    slotExpiryBasis: string;
    autoArchiveCompleted: boolean;
    updatedBy: string;
  }) {
    return prisma.systemSetting.create({ data });
  }

  static async upsert(
    id: string,
    data: {
      slotExpiryDays: number;
      autoExpireSlots: boolean;
      slotExpiryBasis: string;
      autoArchiveCompleted: boolean;
      updatedBy: string;
    }
  ) {
    return prisma.systemSetting.upsert({
      where: { id },
      update: {
        slotExpiryDays: data.slotExpiryDays,
        autoExpireSlots: data.autoExpireSlots,
        slotExpiryBasis: data.slotExpiryBasis,
        autoArchiveCompleted: data.autoArchiveCompleted,
        updatedBy: data.updatedBy
      },
      create: {
        id,
        slotExpiryDays: data.slotExpiryDays,
        autoExpireSlots: data.autoExpireSlots,
        slotExpiryBasis: data.slotExpiryBasis,
        autoArchiveCompleted: data.autoArchiveCompleted,
        updatedBy: data.updatedBy
      }
    });
  }

  static async getJsonConfig<T>(configId: string): Promise<T | null> {
    const rec = await prisma.systemSetting.findUnique({ where: { id: configId } });
    if (!rec?.slotExpiryBasis) return null;
    try {
      return JSON.parse(rec.slotExpiryBasis) as T;
    } catch {
      return null;
    }
  }

  static async saveJsonConfig(configId: string, value: unknown, updatedBy = 'System Administrator'): Promise<void> {
    const serialized = JSON.stringify(value);
    await prisma.systemSetting.upsert({
      where: { id: configId },
      update: {
        slotExpiryBasis: serialized,
        updatedBy
      },
      create: {
        id: configId,
        slotExpiryDays: 0,
        autoExpireSlots: false,
        slotExpiryBasis: serialized,
        autoArchiveCompleted: false,
        updatedBy
      }
    });
  }

  // Data-tier helpers for Dashboard, Eligibility, and Quota services (eliminating direct Prisma calls outside repositories)
  static async getExecutiveDashboardBundle() {
    const [
      cancelledRequests,
      slotRequests,
      reportsWithDetails,
      activeVendors,
      allMedicalRequests
    ] = await Promise.all([
      prisma.medicalRequest.count({ where: { status: { in: ['CANCELLED', 'REJECTED'] } } }),
      prisma.slotRequest.findMany({ include: { allocations: true }, orderBy: { createdAt: 'desc' } }),
      prisma.medicalReport.findMany({
        select: {
          id: true,
          testDate: true,
          createdAt: true,
          vendorId: true,
          vendor: { select: { id: true, name: true, code: true } },
          request: { select: { id: true, createdAt: true, department: true } }
        }
      }),
      prisma.vendor.findMany({
        where: { isActive: true },
        include: {
          requests: { select: { id: true, status: true, createdAt: true } },
          reports: { select: { id: true, testDate: true, createdAt: true, requestId: true } },
          slots: true
        }
      }),
      prisma.medicalRequest.findMany({
        select: { department: true, status: true }
      })
    ]);

    return {
      cancelledRequests,
      slotRequests,
      reportsWithDetails,
      activeVendors,
      allMedicalRequests
    };
  }

  static async findTestById(testId: string) {
    return prisma.medicalTest.findUnique({ where: { id: testId } });
  }

  static async findActiveRequestForEmployeeTest(employeeId: string, testId: string) {
    return prisma.medicalRequest.findFirst({
      where: {
        employeeId,
        testId,
        status: {
          in: [RequestStatus.WAITING, RequestStatus.SUBMITTED, RequestStatus.SCHEDULED]
        }
      },
      orderBy: { createdAt: 'desc' },
      include: { vendor: true }
    });
  }

  static async findLatestFitReportForEmployeeTest(employeeId: string, testId: string) {
    return prisma.medicalReport.findFirst({
      where: {
        employeeId,
        testId,
        result: 'FIT'
      },
      orderBy: { testDate: 'desc' },
      include: { vendor: true }
    });
  }

  static async findActiveClinicSlotWindow(vendorId: string, now: Date) {
    return prisma.clinicSlot.findFirst({
      where: {
        vendorId,
        startDate: { lte: now },
        endDate: { gte: now }
      },
      orderBy: { createdAt: 'desc' }
    });
  }

  static async countOpenClinicRequests(vendorId: string) {
    return prisma.medicalRequest.count({
      where: {
        vendorId,
        status: { in: ['SUBMITTED', 'SCHEDULED'] }
      }
    });
  }

  static async listActiveVendors() {
    return prisma.vendor.findMany({ where: { isActive: true } });
  }
}
