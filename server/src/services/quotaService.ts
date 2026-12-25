import { SettingsRepository } from '../repositories/settingsRepository';

export class QuotaService {
  static async getClinicCapacity(vendorId: string) {
    const now = new Date();
    
    // Find active slot window via Data Tier
    const activeSlot = await SettingsRepository.findActiveClinicSlotWindow(vendorId, now);

    const totalCapacity = activeSlot ? activeSlot.totalCapacity : 50;

    // Count open/scheduled requests assigned to this clinic via Data Tier
    const assignedCount = await SettingsRepository.countOpenClinicRequests(vendorId);

    const availableSlots = Math.max(0, totalCapacity - assignedCount);

    return {
      vendorId,
      totalCapacity,
      assignedCount,
      availableSlots,
      utilizationPercent: totalCapacity > 0 ? Math.round((assignedCount / totalCapacity) * 100) : 0,
      hasCapacity: availableSlots > 0
    };
  }

  static async getAllClinicsCapacity() {
    const clinics = await SettingsRepository.listActiveVendors();

    const capacities = await Promise.all(
      clinics.map(c => this.getClinicCapacity(c.id))
    );

    return capacities;
  }
}
