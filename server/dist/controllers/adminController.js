"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AdminController = void 0;
const bcryptjs_1 = __importDefault(require("bcryptjs"));
const client_1 = require("@prisma/client");
const auditService_1 = require("../services/auditService");
const settingsService_1 = require("../services/settingsService");
const locationService_1 = require("../services/locationService");
const userRepository_1 = require("../repositories/userRepository");
const employeeRepository_1 = require("../repositories/employeeRepository");
const vendorRepository_1 = require("../repositories/vendorRepository");
const requestRepository_1 = require("../repositories/requestRepository");
const reportRepository_1 = require("../repositories/reportRepository");
const invoiceRepository_1 = require("../repositories/invoiceRepository");
const slotRepository_1 = require("../repositories/slotRepository");
const masterRepository_1 = require("../repositories/masterRepository");
class AdminController {
    // ==========================================
    // 1. Users Management
    // ==========================================
    static async listUsers(req, res) {
        try {
            const users = await userRepository_1.UserRepository.listAllWithCounts();
            // Sanitize password hashes
            const sanitized = users.map(u => ({
                id: u.id,
                username: u.username,
                name: u.name,
                role: u.role,
                vendorId: u.vendorId,
                vendor: u.vendor,
                isActive: u.isActive,
                createdAt: u.createdAt,
                updatedAt: u.updatedAt,
                requestsCount: u._count.requests,
                auditLogsCount: u._count.auditLogs
            }));
            return res.json({ users: sanitized });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    static async createUser(req, res) {
        try {
            const { username, name, role, password, vendorId, isActive } = req.body;
            if (!username || !name || !role || !password) {
                return res.status(400).json({ error: 'Username, name, role, and password are required' });
            }
            // Check if username taken
            const existing = await userRepository_1.UserRepository.findByUsername(username);
            if (existing) {
                return res.status(400).json({ error: `Username '${username}' is already in use` });
            }
            // If CLINIC role, vendorId is recommended
            if (role === client_1.Role.CLINIC && !vendorId) {
                return res.status(400).json({ error: 'Clinic role must be linked to an accredited medical center (vendorId)' });
            }
            const passwordHash = await bcryptjs_1.default.hash(password, 10);
            const user = await userRepository_1.UserRepository.create({
                username,
                name: name.trim(),
                role: role,
                passwordHash,
                vendorId: vendorId || null,
                isActive: isActive !== undefined ? Boolean(isActive) : true
            });
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: 'CREATE_USER',
                entityType: 'User',
                entityId: user.id,
                details: `Admin created user '${user.username}' with role '${user.role}'${user.vendor ? ` (Clinic: ${user.vendor.name})` : ''}`
            });
            return res.status(201).json({
                user: {
                    id: user.id,
                    username: user.username,
                    name: user.name,
                    role: user.role,
                    vendorId: user.vendorId,
                    vendor: user.vendor,
                    isActive: user.isActive,
                    createdAt: user.createdAt
                }
            });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    static async updateUser(req, res) {
        try {
            const { id } = req.params;
            const { name, role, vendorId, isActive, password } = req.body;
            const user = await userRepository_1.UserRepository.findById(id);
            if (!user) {
                return res.status(404).json({ error: 'User not found' });
            }
            const updateData = {};
            if (name !== undefined)
                updateData.name = name.trim();
            if (role !== undefined)
                updateData.role = role;
            if (vendorId !== undefined)
                updateData.vendorId = vendorId || null;
            if (isActive !== undefined)
                updateData.isActive = Boolean(isActive);
            if (password && password.trim()) {
                updateData.passwordHash = await bcryptjs_1.default.hash(password.trim(), 10);
            }
            const updated = await userRepository_1.UserRepository.update(id, updateData);
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: 'UPDATE_USER',
                entityType: 'User',
                entityId: id,
                details: `Admin updated user '${updated.username}' (Role: ${updated.role}, Active: ${updated.isActive})`
            });
            return res.json({
                user: {
                    id: updated.id,
                    username: updated.username,
                    name: updated.name,
                    role: updated.role,
                    vendorId: updated.vendorId,
                    vendor: updated.vendor,
                    isActive: updated.isActive,
                    updatedAt: updated.updatedAt
                }
            });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    static async deleteUser(req, res) {
        try {
            const { id } = req.params;
            if (req.user?.id === id) {
                return res.status(400).json({ error: 'Cannot delete your own active administrator account' });
            }
            const user = await userRepository_1.UserRepository.findById(id);
            if (!user) {
                return res.status(404).json({ error: 'User not found' });
            }
            // Check if user has associated records
            const hasRequests = await requestRepository_1.RequestRepository.count({ createdById: id });
            if (hasRequests > 0) {
                // Deactivate instead of hard delete to preserve audit integrity
                await userRepository_1.UserRepository.update(id, { isActive: false });
                await auditService_1.AuditService.log({
                    userId: req.user?.id,
                    actorName: req.user?.name || 'Administrator',
                    role: client_1.Role.ADMIN,
                    action: 'DEACTIVATE_USER',
                    entityType: 'User',
                    entityId: id,
                    details: `Deactivated user '${user.username}' with ${hasRequests} historical clearance requests`
                });
                return res.json({ message: `User '${user.username}' deactivated (historical records preserved)` });
            }
            await userRepository_1.UserRepository.delete(id);
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: 'DELETE_USER',
                entityType: 'User',
                entityId: id,
                details: `Permanently removed user account '${user.username}'`
            });
            return res.json({ message: `User '${user.username}' permanently deleted` });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    // ==========================================
    // 2. Clinics & Vendors Management
    // ==========================================
    static async createClinic(req, res) {
        try {
            const { code, name, sapVendorNo, crNumber, vatNumber, tier, saudization, notes, contractNo: customContractNo, paymentTerms, invoicingType } = req.body;
            if (!code || !name) {
                return res.status(400).json({ error: 'Clinic code and name are required' });
            }
            const cleanCode = code.toUpperCase().trim();
            const existingVendor = await vendorRepository_1.VendorRepository.findByCode(cleanCode);
            if (existingVendor) {
                return res.status(400).json({ error: `Provider code '${cleanCode}' is already registered.` });
            }
            // Autogenerate sequential ID if needed (e.g. V6, V7)
            const existingVendors = await vendorRepository_1.VendorRepository.listAllIds();
            let maxV = 5;
            existingVendors.forEach(v => {
                const m = v.id.match(/^V(\d+)$/);
                if (m) {
                    const num = parseInt(m[1], 10);
                    if (num > maxV)
                        maxV = num;
                }
            });
            const id = `V${maxV + 1}`;
            const clinic = await vendorRepository_1.VendorRepository.create({
                id,
                code: cleanCode,
                name: name.trim(),
                sapVendorNo: sapVendorNo || null,
                crNumber: crNumber || null,
                vatNumber: vatNumber || null,
                tier: tier || 'Tier 1 Primary',
                saudization: saudization ? Number(saudization) : 40.0,
                notes: notes || 'Accredited Medical Center',
                isActive: true
            });
            // Automatically create an active contract with sequential SAP outline agreement number
            const existingContractsCount = await masterRepository_1.MasterRepository.countContracts();
            const contractNo = customContractNo ? String(customContractNo).trim() : `462000${String(existingContractsCount + 1001).padStart(4, '0')}`;
            const contract = await masterRepository_1.MasterRepository.createContract({
                vendorId: clinic.id,
                contractNo,
                startDate: new Date(),
                endDate: new Date(new Date().setFullYear(new Date().getFullYear() + 1)),
                invoicingType: invoicingType || 'Ariba portal',
                paymentTerms: paymentTerms ? Number(paymentTerms) : 30,
                notes: ['Contract generated via Medical Provider Registry']
            });
            // Attach benchmark rate schedule for primary standard tests
            const benchmarkRates = [
                { testId: '5004955', rate: 185.0 }, // Sadara Medical
                { testId: '5004959', rate: 110.0 }, // SABIC Screening
                { testId: '5004961', rate: 40.0 }, // Aramco driver
                { testId: '5004956', rate: 50.0 }, // Iqama medical
                { testId: '5004966', rate: 35.0 } // Driving licence
            ];
            for (const br of benchmarkRates) {
                try {
                    const testExists = await masterRepository_1.MasterRepository.findTestById(br.testId);
                    if (testExists) {
                        await masterRepository_1.MasterRepository.createContractRate({
                            contractId: contract.id,
                            testId: br.testId,
                            rate: br.rate,
                            includesVat: false
                        });
                    }
                }
                catch (_) {
                    // Ignore rate insert error if already exists
                }
            }
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Medical Administrator',
                role: req.user?.role || client_1.Role.ADMIN,
                action: 'CREATE_CLINIC',
                entityType: 'Vendor',
                entityId: clinic.id,
                details: `Onboarded new accredited clinic '${clinic.name}' (${clinic.code}) with SAP Vendor #${clinic.sapVendorNo || 'N/A'}`
            });
            return res.status(201).json({
                success: true,
                clinic,
                message: `Successfully onboarded ${clinic.name} (${clinic.code}) with Contract #${contractNo}!`
            });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    static async updateClinic(req, res) {
        try {
            const { id } = req.params;
            const { name, sapVendorNo, crNumber, vatNumber, tier, saudization, status, notes, isActive } = req.body;
            const clinic = await vendorRepository_1.VendorRepository.update(id, {
                name: name !== undefined ? name.trim() : undefined,
                sapVendorNo: sapVendorNo !== undefined ? sapVendorNo : undefined,
                crNumber: crNumber !== undefined ? crNumber : undefined,
                vatNumber: vatNumber !== undefined ? vatNumber : undefined,
                tier: tier !== undefined ? tier : undefined,
                saudization: saudization !== undefined ? Number(saudization) : undefined,
                status: status !== undefined ? status : undefined,
                notes: notes !== undefined ? notes : undefined,
                isActive: isActive !== undefined ? Boolean(isActive) : undefined
            });
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: 'UPDATE_CLINIC',
                entityType: 'Vendor',
                entityId: id,
                details: `Updated clinic '${clinic.name}' (${clinic.code})`
            });
            return res.json({ clinic });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    static async deleteClinic(req, res) {
        try {
            const { id } = req.params;
            const clinic = await vendorRepository_1.VendorRepository.findById(id);
            if (!clinic)
                return res.status(404).json({ error: 'Clinic not found' });
            // Clean up relations & delete clinic through Data Tier repository
            await vendorRepository_1.VendorRepository.delete(id);
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: req.user?.role || client_1.Role.ADMIN,
                action: 'DELETE_CLINIC',
                entityType: 'Vendor',
                entityId: id,
                details: `Deleted accredited clinic '${clinic.name}' (${clinic.code})`
            });
            return res.json({ success: true, message: `Successfully removed clinic ${clinic.name}` });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    // ==========================================
    // 3. Contracts & Rate Cards
    // ==========================================
    static async createContract(req, res) {
        try {
            const { vendorId, contractNo, quoteNo, startDate, endDate, invoicingType, paymentTerms, notes } = req.body;
            if (!vendorId || !contractNo) {
                return res.status(400).json({ error: 'vendorId and contractNo are required' });
            }
            const contract = await masterRepository_1.MasterRepository.createContract({
                vendorId,
                contractNo: String(contractNo).trim(),
                quoteNo: quoteNo ? String(quoteNo).trim() : null,
                startDate: startDate ? new Date(startDate) : new Date(),
                endDate: endDate ? new Date(endDate) : new Date(new Date().setFullYear(new Date().getFullYear() + 1)),
                invoicingType: invoicingType || 'Ariba portal',
                paymentTerms: paymentTerms ? Number(paymentTerms) : 30,
                notes: Array.isArray(notes) ? notes : notes ? [notes] : []
            }, true);
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: 'CREATE_CONTRACT',
                entityType: 'Contract',
                entityId: contract.id,
                details: `Created SAP Contract #${contract.contractNo} for clinic ${contract.vendor?.name || vendorId}`
            });
            return res.status(201).json({ contract });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    static async addContractRate(req, res) {
        try {
            const { contractId, testId, rate, includesVat } = req.body;
            if (!contractId || !testId || rate === undefined) {
                return res.status(400).json({ error: 'contractId, testId, and rate are required' });
            }
            const contractRate = await masterRepository_1.MasterRepository.upsertContractRate(contractId, testId, Number(rate), Boolean(includesVat));
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: 'SET_CONTRACT_RATE',
                entityType: 'ContractRate',
                entityId: contractRate.id,
                details: `Configured rate SAR ${rate} for test ${contractRate.test.name} under contract ${contractId}`
            });
            return res.status(201).json({ contractRate });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    static async deleteContractRate(req, res) {
        try {
            const { id } = req.params;
            await masterRepository_1.MasterRepository.deleteContractRate(id);
            return res.json({ message: 'Rate card entry removed' });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    // ==========================================
    // 4. System Overview & Stats
    // ==========================================
    static async getSystemOverview(req, res) {
        try {
            const [totalUsers, activeUsers, totalClinics, activeClinics, totalContracts, totalRates, totalRequests, totalReports, totalInvoices, roleStats] = await Promise.all([
                userRepository_1.UserRepository.count(),
                userRepository_1.UserRepository.count({ isActive: true }),
                vendorRepository_1.VendorRepository.count(),
                vendorRepository_1.VendorRepository.count({ isActive: true }),
                masterRepository_1.MasterRepository.countContracts(),
                masterRepository_1.MasterRepository.countContractRates(),
                requestRepository_1.RequestRepository.count(),
                reportRepository_1.ReportRepository.count(),
                invoiceRepository_1.InvoiceRepository.count(),
                userRepository_1.UserRepository.groupByRole()
            ]);
            const roleBreakdown = {};
            roleStats.forEach(r => {
                roleBreakdown[r.role] = r._count.id;
            });
            return res.json({
                totalUsers,
                activeUsers,
                totalClinics,
                activeClinics,
                totalContracts,
                totalRates,
                totalRequests,
                totalReports,
                totalInvoices,
                roleBreakdown
            });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    // ==========================================
    // 5. System Settings & Slot Expiry Governance
    // ==========================================
    static async getSettings(req, res) {
        try {
            const settings = await settingsService_1.SettingsService.getSettings();
            const expiryDays = settings.slotExpiryDays || 7;
            // Query all slot requests via Data Tier to assess active vs expired status
            const slotRequests = await slotRepository_1.SlotRepository.list();
            const now = new Date();
            const slotsWithExpiry = slotRequests.map(sr => {
                const createdDate = new Date(sr.createdAt);
                const ageMs = now.getTime() - createdDate.getTime();
                const ageDays = Math.floor(ageMs / (1000 * 60 * 60 * 24));
                const isExpired = sr.status === 'EXPIRED' || (settings.autoExpireSlots && ageDays >= expiryDays);
                const daysRemaining = Math.max(0, expiryDays - ageDays);
                return {
                    id: sr.id,
                    title: sr.title,
                    testName: sr.test?.name || sr.title,
                    department: sr.department,
                    plant: sr.plant,
                    requestedSlots: sr.requestedSlots,
                    allocatedSlots: sr.allocatedSlots,
                    status: isExpired ? 'EXPIRED' : sr.status,
                    createdAt: sr.createdAt,
                    ageDays,
                    daysRemaining,
                    isExpired,
                    autoDisappearDate: new Date(createdDate.getTime() + expiryDays * 86400000).toISOString()
                };
            });
            const totalSlots = slotsWithExpiry.length;
            const expiredSlots = slotsWithExpiry.filter(s => s.isExpired).length;
            const activeSlots = totalSlots - expiredSlots;
            return res.json({
                settings,
                stats: {
                    totalSlots,
                    activeSlots,
                    expiredSlots,
                    slotExpiryDays: expiryDays
                },
                slots: slotsWithExpiry
            });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    static async updateSettings(req, res) {
        try {
            const { slotExpiryDays, autoExpireSlots, slotExpiryBasis, autoArchiveCompleted } = req.body;
            const updated = await settingsService_1.SettingsService.updateSettings({
                slotExpiryDays: slotExpiryDays !== undefined ? Number(slotExpiryDays) : undefined,
                autoExpireSlots: autoExpireSlots !== undefined ? Boolean(autoExpireSlots) : undefined,
                slotExpiryBasis: slotExpiryBasis !== undefined ? slotExpiryBasis : undefined,
                autoArchiveCompleted: autoArchiveCompleted !== undefined ? Boolean(autoArchiveCompleted) : undefined
            }, req.user?.name || 'Administrator');
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: 'UPDATE_SYSTEM_SETTINGS',
                entityType: 'SystemConfig',
                entityId: 'SLOT_EXPIRY_CONFIG',
                details: `Configured slot auto-disappearance window to ${updated.slotExpiryDays} days (Auto-expire: ${updated.autoExpireSlots})`
            });
            return res.json({ settings: updated });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    static async expireSlot(req, res) {
        try {
            const { id } = req.params;
            const slotRequest = await slotRepository_1.SlotRepository.findById(id);
            if (!slotRequest) {
                return res.status(404).json({ error: 'Slot request not found' });
            }
            await slotRepository_1.SlotRepository.update(id, { status: 'EXPIRED' });
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: 'EXPIRE_SLOT_REQUEST',
                entityType: 'SlotRequest',
                entityId: id,
                details: `Admin manually expired slot request '${id}', causing it to disappear from active allocation queue`
            });
            return res.json({ message: `Slot request '${id}' marked as EXPIRED (disappeared from queue)` });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    static async restoreSlot(req, res) {
        try {
            const { id } = req.params;
            const slotRequest = await slotRepository_1.SlotRepository.findById(id);
            if (!slotRequest) {
                return res.status(404).json({ error: 'Slot request not found' });
            }
            const settings = await settingsService_1.SettingsService.getSettings();
            const updated = await slotRepository_1.SlotRepository.update(id, {
                status: 'PENDING',
                createdAt: new Date()
            });
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: 'RESTORE_SLOT_REQUEST',
                entityType: 'SlotRequest',
                entityId: id,
                details: `Admin restored slot request '${id}', resetting its lifecycle for ${settings.slotExpiryDays} days`
            });
            return res.json({
                message: `Slot request '${id}' restored to active queue for ${settings.slotExpiryDays} days`,
                slotRequest: updated
            });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    // ==========================================
    // 6. Dynamic Locations Management (KSA Regions & Sites)
    // ==========================================
    static async listLocations(req, res) {
        try {
            const locations = locationService_1.LocationService.listLocations(true);
            return res.json({ locations });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    static async createLocation(req, res) {
        try {
            const { name, region, code } = req.body;
            if (!name || !String(name).trim()) {
                return res.status(400).json({ error: 'Location name is required' });
            }
            const location = locationService_1.LocationService.createLocation({
                name: String(name).trim(),
                region: region ? String(region).trim() : 'Eastern',
                code: code ? String(code).trim() : undefined
            });
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: 'CREATE_LOCATION',
                entityType: 'Location',
                entityId: location.id,
                details: `Added dynamic KSA location '${location.name}' (${location.region})`
            });
            return res.status(201).json({ location, message: `Location "${location.name}" added successfully` });
        }
        catch (e) {
            return res.status(400).json({ error: e.message });
        }
    }
    static async updateLocation(req, res) {
        try {
            const { id } = req.params;
            const { name, region, code, isActive } = req.body;
            const location = locationService_1.LocationService.updateLocation(id, {
                name: name !== undefined ? String(name) : undefined,
                region: region !== undefined ? String(region) : undefined,
                code: code !== undefined ? String(code) : undefined,
                isActive: isActive !== undefined ? Boolean(isActive) : undefined
            });
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: 'UPDATE_LOCATION',
                entityType: 'Location',
                entityId: location.id,
                details: `Updated dynamic KSA location '${location.name}' (${location.region})`
            });
            return res.json({ location, message: `Location "${location.name}" updated` });
        }
        catch (e) {
            return res.status(400).json({ error: e.message });
        }
    }
    static async deleteLocation(req, res) {
        try {
            const { id } = req.params;
            const removed = locationService_1.LocationService.deleteLocation(id);
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: 'DELETE_LOCATION',
                entityType: 'Location',
                entityId: id,
                details: `Removed dynamic KSA location '${removed.name}'`
            });
            return res.json({ success: true, message: `Location "${removed.name}" removed` });
        }
        catch (e) {
            return res.status(404).json({ error: e.message });
        }
    }
    // ==========================================
    // 7. Employee Master Management (Single & Bulk Excel/CSV)
    // ==========================================
    static async listEmployees(req, res) {
        try {
            const search = req.query.q ? String(req.query.q) : '';
            const department = req.query.department ? String(req.query.department) : 'ALL';
            const status = req.query.status ? String(req.query.status) : 'ALL';
            const limit = Math.min(Number(req.query.limit) || 50, 500);
            const offset = Math.max(Number(req.query.offset) || 0, 0);
            const data = await employeeRepository_1.EmployeeRepository.listAll({ search, department, status, limit, offset });
            return res.json(data);
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    static async createEmployee(req, res) {
        try {
            const { employeeNo, name, iqamaId, department, division, position, jobDesc, employeeGroup, nationality, gender, costCenter, costCenterDesc, status } = req.body;
            if (!employeeNo || !String(employeeNo).trim()) {
                return res.status(400).json({ error: 'SAP ID (employeeNo) is required' });
            }
            if (!name || !String(name).trim()) {
                return res.status(400).json({ error: 'Employee full name is required' });
            }
            const existing = await employeeRepository_1.EmployeeRepository.findByEmployeeNo(String(employeeNo).trim());
            if (existing) {
                return res.status(409).json({
                    error: `An employee with SAP ID "${String(employeeNo).trim()}" already exists (${existing.name})`
                });
            }
            const employee = await employeeRepository_1.EmployeeRepository.createFull({
                employeeNo: String(employeeNo).trim(),
                name: String(name).trim(),
                iqamaId: iqamaId ? String(iqamaId).trim() : null,
                department: department ? String(department).trim() : null,
                division: division ? String(division).trim() : null,
                position: position ? String(position).trim() : null,
                jobDesc: jobDesc ? String(jobDesc).trim() : null,
                employeeGroup: employeeGroup ? String(employeeGroup).trim() : null,
                nationality: nationality ? String(nationality).trim() : null,
                gender: gender ? String(gender).trim() : null,
                costCenter: costCenter ? String(costCenter).trim() : null,
                costCenterDesc: costCenterDesc ? String(costCenterDesc).trim() : null,
                status: status ? String(status).trim() : 'Active'
            });
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: 'CREATE_EMPLOYEE',
                entityType: 'Employee',
                entityId: employee.id,
                details: `Added employee ${employee.name} (SAP ID: ${employee.employeeNo}, Dept: ${employee.department || 'N/A'})`
            });
            return res.status(201).json({
                employee,
                message: `Employee ${employee.name} (${employee.employeeNo}) added to master database`
            });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    static async updateEmployee(req, res) {
        try {
            const { id } = req.params;
            const existing = await employeeRepository_1.EmployeeRepository.findById(id);
            if (!existing) {
                return res.status(404).json({ error: 'Employee not found' });
            }
            const { employeeNo, name, iqamaId, department, division, position, jobDesc, employeeGroup, nationality, gender, costCenter, costCenterDesc, status } = req.body;
            if (employeeNo && String(employeeNo).trim() !== existing.employeeNo) {
                const conflict = await employeeRepository_1.EmployeeRepository.findByEmployeeNo(String(employeeNo).trim());
                if (conflict && conflict.id !== id) {
                    return res.status(409).json({
                        error: `SAP ID "${String(employeeNo).trim()}" is already assigned to ${conflict.name}`
                    });
                }
            }
            const employee = await employeeRepository_1.EmployeeRepository.update(id, {
                employeeNo: employeeNo !== undefined ? String(employeeNo) : undefined,
                name: name !== undefined ? String(name) : undefined,
                iqamaId: iqamaId !== undefined ? (iqamaId ? String(iqamaId) : null) : undefined,
                department: department !== undefined ? (department ? String(department) : null) : undefined,
                division: division !== undefined ? (division ? String(division) : null) : undefined,
                position: position !== undefined ? (position ? String(position) : null) : undefined,
                jobDesc: jobDesc !== undefined ? (jobDesc ? String(jobDesc) : null) : undefined,
                employeeGroup: employeeGroup !== undefined ? (employeeGroup ? String(employeeGroup) : null) : undefined,
                nationality: nationality !== undefined ? (nationality ? String(nationality) : null) : undefined,
                gender: gender !== undefined ? (gender ? String(gender) : null) : undefined,
                costCenter: costCenter !== undefined ? (costCenter ? String(costCenter) : null) : undefined,
                costCenterDesc: costCenterDesc !== undefined ? (costCenterDesc ? String(costCenterDesc) : null) : undefined,
                status: status !== undefined ? String(status) : undefined
            });
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: 'UPDATE_EMPLOYEE',
                entityType: 'Employee',
                entityId: employee.id,
                details: `Updated employee master record ${employee.name} (SAP ID: ${employee.employeeNo})`
            });
            return res.json({
                employee,
                message: `Employee ${employee.name} (${employee.employeeNo}) updated`
            });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    static async deleteEmployee(req, res) {
        try {
            const { id } = req.params;
            const result = await employeeRepository_1.EmployeeRepository.deleteOrDeactivate(id);
            if (!result) {
                return res.status(404).json({ error: 'Employee not found' });
            }
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: result.mode === 'deleted' ? 'DELETE_EMPLOYEE' : 'DEACTIVATE_EMPLOYEE',
                entityType: 'Employee',
                entityId: id,
                details: result.mode === 'deleted'
                    ? `Permanently removed employee ${result.employee.name} (${result.employee.employeeNo})`
                    : `Deactivated employee ${result.employee.name} (${result.employee.employeeNo}) because linked medical records exist`
            });
            return res.json({
                success: true,
                mode: result.mode,
                message: result.mode === 'deleted'
                    ? `Employee ${result.employee.name} (${result.employee.employeeNo}) removed from database`
                    : `Employee ${result.employee.name} has medical history and was set to Inactive`
            });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
    static async bulkImportEmployees(req, res) {
        try {
            const { employees } = req.body;
            if (!Array.isArray(employees) || employees.length === 0) {
                return res.status(400).json({ error: 'An array of employees is required for bulk import' });
            }
            let createdCount = 0;
            let updatedCount = 0;
            const skipped = [];
            for (let i = 0; i < employees.length; i++) {
                const row = employees[i] || {};
                const empNo = String(row.employeeNo || '').trim();
                const name = String(row.name || '').trim();
                if (!empNo) {
                    skipped.push({ row: i + 1, reason: 'Missing SAP ID (employeeNo)' });
                    continue;
                }
                if (!name) {
                    skipped.push({ row: i + 1, employeeNo: empNo, reason: 'Missing Employee Name' });
                    continue;
                }
                try {
                    const result = await employeeRepository_1.EmployeeRepository.upsertByEmployeeNo({
                        employeeNo: empNo,
                        name,
                        iqamaId: row.iqamaId ? String(row.iqamaId).trim() : null,
                        department: row.department ? String(row.department).trim() : null,
                        division: row.division ? String(row.division).trim() : null,
                        position: row.position ? String(row.position).trim() : null,
                        jobDesc: row.jobDesc ? String(row.jobDesc).trim() : null,
                        employeeGroup: row.employeeGroup ? String(row.employeeGroup).trim() : null,
                        nationality: row.nationality ? String(row.nationality).trim() : null,
                        gender: row.gender ? String(row.gender).trim() : null,
                        costCenter: row.costCenter ? String(row.costCenter).trim() : null,
                        costCenterDesc: row.costCenterDesc ? String(row.costCenterDesc).trim() : null,
                        status: row.status ? String(row.status).trim() : 'Active'
                    });
                    if (result.mode === 'created')
                        createdCount++;
                    else
                        updatedCount++;
                }
                catch (err) {
                    skipped.push({ row: i + 1, employeeNo: empNo, reason: err.message || 'Database error' });
                }
            }
            await auditService_1.AuditService.log({
                userId: req.user?.id,
                actorName: req.user?.name || 'Administrator',
                role: client_1.Role.ADMIN,
                action: 'BULK_IMPORT_EMPLOYEES',
                entityType: 'Employee',
                entityId: 'BULK',
                details: `Bulk employee import completed: ${createdCount} created, ${updatedCount} updated, ${skipped.length} skipped`
            });
            return res.status(201).json({
                success: true,
                createdCount,
                updatedCount,
                skippedCount: skipped.length,
                skipped,
                message: `Imported ${createdCount} new and updated ${updatedCount} existing employees${skipped.length ? ` (${skipped.length} skipped)` : ''}`
            });
        }
        catch (e) {
            return res.status(500).json({ error: e.message });
        }
    }
}
exports.AdminController = AdminController;
