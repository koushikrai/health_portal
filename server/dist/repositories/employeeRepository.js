"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.EmployeeRepository = void 0;
const prisma_1 = __importDefault(require("../prisma"));
class EmployeeRepository {
    static async findByIdOrBadge(identifier) {
        return prisma_1.default.employee.findFirst({
            where: {
                OR: [
                    { id: identifier },
                    { employeeNo: identifier },
                    { iqamaId: identifier }
                ]
            },
            include: {
                requests: {
                    include: { test: true, vendor: true, report: true },
                    orderBy: { createdAt: 'desc' }
                },
                reports: {
                    include: { test: true, vendor: true },
                    orderBy: { testDate: 'desc' }
                }
            }
        });
    }
    static async search(query, limit = 50, offset = 0) {
        const trimmed = (query || '').trim();
        const safeLimit = Math.min(Math.max(limit || 50, 1), 100);
        return prisma_1.default.employee.findMany({
            where: trimmed ? {
                OR: [
                    { name: { contains: trimmed, mode: 'insensitive' } },
                    { employeeNo: { contains: trimmed, mode: 'insensitive' } },
                    { iqamaId: { contains: trimmed, mode: 'insensitive' } },
                    { department: { contains: trimmed, mode: 'insensitive' } },
                    { position: { contains: trimmed, mode: 'insensitive' } }
                ]
            } : undefined,
            select: {
                id: true,
                employeeNo: true,
                name: true,
                iqamaId: true,
                department: true,
                division: true,
                position: true,
                costCenter: true,
                nationality: true,
                status: true
            },
            take: safeLimit,
            skip: Math.max(offset || 0, 0),
            orderBy: { employeeNo: 'asc' }
        });
    }
    static async create(data) {
        return prisma_1.default.employee.create({
            data: {
                id: data.id,
                employeeNo: data.employeeNo,
                name: data.name,
                department: data.department || 'LOGISTIC',
                division: data.division,
                iqamaId: data.iqamaId,
                status: data.status || 'Active'
            }
        });
    }
    static async findById(id) {
        return prisma_1.default.employee.findUnique({
            where: { id },
            include: {
                _count: {
                    select: { requests: true, reports: true }
                }
            }
        });
    }
    static async findByEmployeeNo(employeeNo) {
        return prisma_1.default.employee.findUnique({
            where: { employeeNo }
        });
    }
    static async listAll(params) {
        const trimmed = (params.search || '').trim();
        const limit = params.limit || 50;
        const offset = params.offset || 0;
        const baseFilter = {};
        if (params.department && params.department !== 'ALL') {
            baseFilter.department = params.department;
        }
        if (params.status && params.status !== 'ALL') {
            baseFilter.status = params.status;
        }
        const deptRowsPromise = prisma_1.default.employee.findMany({
            where: { department: { not: null } },
            distinct: ['department'],
            select: { department: true },
            orderBy: { department: 'asc' }
        });
        let employees = [];
        let total = 0;
        if (!trimmed) {
            const [rows, count] = await Promise.all([
                prisma_1.default.employee.findMany({
                    where: baseFilter,
                    include: { _count: { select: { requests: true, reports: true } } },
                    orderBy: { employeeNo: 'asc' },
                    take: limit,
                    skip: offset
                }),
                prisma_1.default.employee.count({ where: baseFilter })
            ]);
            employees = rows;
            total = count;
        }
        else {
            // Tier 1: Direct identity matches (SAP ID, Employee Name, Iqama ID) always appear first
            const primaryOr = [
                { employeeNo: { contains: trimmed, mode: 'insensitive' } },
                { name: { contains: trimmed, mode: 'insensitive' } },
                { iqamaId: { contains: trimmed, mode: 'insensitive' } }
            ];
            // Tier 2: Secondary attribute matches (Department, Division, Position, Cost Center)
            const secondaryOr = [
                { department: { contains: trimmed, mode: 'insensitive' } },
                { position: { contains: trimmed, mode: 'insensitive' } },
                { division: { contains: trimmed, mode: 'insensitive' } },
                { costCenter: { contains: trimmed, mode: 'insensitive' } }
            ];
            const primaryWhere = { AND: [baseFilter, { OR: primaryOr }] };
            const secondaryWhere = {
                AND: [baseFilter, { OR: secondaryOr }, { NOT: { OR: primaryOr } }]
            };
            const [primaryCount, secondaryCount] = await Promise.all([
                prisma_1.default.employee.count({ where: primaryWhere }),
                prisma_1.default.employee.count({ where: secondaryWhere })
            ]);
            total = primaryCount + secondaryCount;
            if (offset < primaryCount) {
                const primaryTake = Math.min(limit, primaryCount - offset);
                const primaryRows = await prisma_1.default.employee.findMany({
                    where: primaryWhere,
                    include: { _count: { select: { requests: true, reports: true } } },
                    orderBy: { employeeNo: 'asc' },
                    take: primaryTake,
                    skip: offset
                });
                // Sort exact / startsWith matches to the very top of the page
                const lower = trimmed.toLowerCase();
                primaryRows.sort((a, b) => {
                    const score = (e) => {
                        const empNo = (e.employeeNo || '').toLowerCase();
                        const name = (e.name || '').toLowerCase();
                        const iqama = (e.iqamaId || '').toLowerCase();
                        if (empNo === lower || iqama === lower || name === lower)
                            return 0;
                        if (empNo.startsWith(lower) || name.startsWith(lower) || iqama.startsWith(lower))
                            return 1;
                        return 2;
                    };
                    return score(a) - score(b);
                });
                employees = [...primaryRows];
                const remaining = limit - primaryRows.length;
                if (remaining > 0 && secondaryCount > 0) {
                    const secondaryRows = await prisma_1.default.employee.findMany({
                        where: secondaryWhere,
                        include: { _count: { select: { requests: true, reports: true } } },
                        orderBy: { employeeNo: 'asc' },
                        take: remaining,
                        skip: 0
                    });
                    employees.push(...secondaryRows);
                }
            }
            else if (secondaryCount > 0) {
                const secondaryOffset = offset - primaryCount;
                employees = await prisma_1.default.employee.findMany({
                    where: secondaryWhere,
                    include: { _count: { select: { requests: true, reports: true } } },
                    orderBy: { employeeNo: 'asc' },
                    take: limit,
                    skip: secondaryOffset
                });
            }
        }
        const deptRows = await deptRowsPromise;
        const departments = deptRows
            .map(d => d.department)
            .filter((d) => Boolean(d && d.trim()));
        return { employees, total, departments };
    }
    static async createFull(data) {
        return prisma_1.default.employee.create({
            data: {
                employeeNo: data.employeeNo.trim(),
                name: data.name.trim(),
                iqamaId: data.iqamaId ? data.iqamaId.trim() : null,
                department: data.department ? data.department.trim() : null,
                division: data.division ? data.division.trim() : null,
                position: data.position ? data.position.trim() : null,
                jobDesc: data.jobDesc ? data.jobDesc.trim() : null,
                employeeGroup: data.employeeGroup ? data.employeeGroup.trim() : null,
                nationality: data.nationality ? data.nationality.trim() : null,
                gender: data.gender ? data.gender.trim() : null,
                costCenter: data.costCenter ? data.costCenter.trim() : null,
                costCenterDesc: data.costCenterDesc ? data.costCenterDesc.trim() : null,
                status: data.status || 'Active',
                joiningDate: data.joiningDate ?? null
            }
        });
    }
    static async update(id, data) {
        const updateData = {};
        if (data.employeeNo !== undefined)
            updateData.employeeNo = data.employeeNo.trim();
        if (data.name !== undefined)
            updateData.name = data.name.trim();
        if (data.iqamaId !== undefined)
            updateData.iqamaId = data.iqamaId ? data.iqamaId.trim() : null;
        if (data.department !== undefined)
            updateData.department = data.department ? data.department.trim() : null;
        if (data.division !== undefined)
            updateData.division = data.division ? data.division.trim() : null;
        if (data.position !== undefined)
            updateData.position = data.position ? data.position.trim() : null;
        if (data.jobDesc !== undefined)
            updateData.jobDesc = data.jobDesc ? data.jobDesc.trim() : null;
        if (data.employeeGroup !== undefined)
            updateData.employeeGroup = data.employeeGroup ? data.employeeGroup.trim() : null;
        if (data.nationality !== undefined)
            updateData.nationality = data.nationality ? data.nationality.trim() : null;
        if (data.gender !== undefined)
            updateData.gender = data.gender ? data.gender.trim() : null;
        if (data.costCenter !== undefined)
            updateData.costCenter = data.costCenter ? data.costCenter.trim() : null;
        if (data.costCenterDesc !== undefined)
            updateData.costCenterDesc = data.costCenterDesc ? data.costCenterDesc.trim() : null;
        if (data.status !== undefined)
            updateData.status = data.status;
        if (data.joiningDate !== undefined)
            updateData.joiningDate = data.joiningDate;
        return prisma_1.default.employee.update({
            where: { id },
            data: updateData
        });
    }
    static async upsertByEmployeeNo(data) {
        const empNo = data.employeeNo.trim();
        const existing = await prisma_1.default.employee.findUnique({ where: { employeeNo: empNo } });
        if (existing) {
            const updated = await prisma_1.default.employee.update({
                where: { id: existing.id },
                data: {
                    name: data.name.trim() || existing.name,
                    iqamaId: data.iqamaId !== undefined && data.iqamaId !== null && data.iqamaId !== '' ? data.iqamaId.trim() : existing.iqamaId,
                    department: data.department !== undefined && data.department !== null && data.department !== '' ? data.department.trim() : existing.department,
                    division: data.division !== undefined && data.division !== null && data.division !== '' ? data.division.trim() : existing.division,
                    position: data.position !== undefined && data.position !== null && data.position !== '' ? data.position.trim() : existing.position,
                    jobDesc: data.jobDesc !== undefined && data.jobDesc !== null && data.jobDesc !== '' ? data.jobDesc.trim() : existing.jobDesc,
                    employeeGroup: data.employeeGroup !== undefined && data.employeeGroup !== null && data.employeeGroup !== '' ? data.employeeGroup.trim() : existing.employeeGroup,
                    nationality: data.nationality !== undefined && data.nationality !== null && data.nationality !== '' ? data.nationality.trim() : existing.nationality,
                    gender: data.gender !== undefined && data.gender !== null && data.gender !== '' ? data.gender.trim() : existing.gender,
                    costCenter: data.costCenter !== undefined && data.costCenter !== null && data.costCenter !== '' ? data.costCenter.trim() : existing.costCenter,
                    costCenterDesc: data.costCenterDesc !== undefined && data.costCenterDesc !== null && data.costCenterDesc !== '' ? data.costCenterDesc.trim() : existing.costCenterDesc,
                    status: data.status || existing.status
                }
            });
            return { employee: updated, mode: 'updated' };
        }
        const created = await this.createFull(data);
        return { employee: created, mode: 'created' };
    }
    static async deleteOrDeactivate(id) {
        const existing = await prisma_1.default.employee.findUnique({
            where: { id },
            include: {
                _count: { select: { requests: true, reports: true } }
            }
        });
        if (!existing)
            return null;
        if (existing._count.requests > 0 || existing._count.reports > 0) {
            const updated = await prisma_1.default.employee.update({
                where: { id },
                data: { status: 'Inactive' }
            });
            return { mode: 'deactivated', employee: updated };
        }
        await prisma_1.default.employee.delete({ where: { id } });
        return { mode: 'deleted', employee: existing };
    }
    static async countAll() {
        return prisma_1.default.employee.count();
    }
    static async countActive() {
        return prisma_1.default.employee.count({ where: { status: 'Active' } });
    }
    static async getActiveDepartmentCountsAndCleared(now) {
        const [deptCounts, clearedReports] = await Promise.all([
            prisma_1.default.employee.groupBy({
                by: ['department'],
                where: { status: 'Active' },
                _count: { id: true }
            }),
            prisma_1.default.medicalReport.findMany({
                where: { result: 'FIT', validUntil: { gte: now } },
                select: {
                    employeeId: true,
                    employee: { select: { department: true } }
                }
            })
        ]);
        return { deptCounts, clearedReports };
    }
    static async listWorkforceClearanceRoster() {
        const withActivity = await prisma_1.default.employee.findMany({
            where: {
                OR: [
                    { requests: { some: {} } },
                    { reports: { some: {} } }
                ]
            },
            include: {
                reports: {
                    include: {
                        test: true,
                        vendor: true
                    },
                    orderBy: { testDate: 'desc' }
                },
                requests: {
                    include: {
                        test: true,
                        vendor: true,
                        report: true
                    },
                    orderBy: { createdAt: 'desc' }
                }
            },
            orderBy: { employeeNo: 'asc' },
            take: 250
        });
        if (withActivity.length >= 70) {
            return withActivity;
        }
        const existingIds = new Set(withActivity.map(e => e.id));
        const additional = await prisma_1.default.employee.findMany({
            where: {
                id: { notIn: Array.from(existingIds) }
            },
            include: {
                reports: {
                    include: { test: true, vendor: true },
                    orderBy: { testDate: 'desc' }
                },
                requests: {
                    include: { test: true, vendor: true, report: true },
                    orderBy: { createdAt: 'desc' }
                }
            },
            orderBy: { employeeNo: 'asc' },
            take: 100 - withActivity.length
        });
        return [...withActivity, ...additional];
    }
}
exports.EmployeeRepository = EmployeeRepository;
