import { Request, Response } from 'express';
import { MasterRepository } from '../repositories/masterRepository';
import { LocationService } from '../services/locationService';
import { RbacService } from '../services/rbacService';
import { safeErrorMessage } from '../config';

export class MastersController {
  static async getRbacMatrix(req: Request, res: Response) {
    try {
      const rbac = RbacService.getMatrix();
      return res.json(rbac);
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }

  static async getLocations(req: Request, res: Response) {
    try {
      const locations = LocationService.listLocations(false);
      return res.json({ locations });
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }
  static async getDepartments(req: Request, res: Response) {
    try {
      const departments = await MasterRepository.getDepartments();
      return res.json({ departments });
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }

  static async getCostCenters(req: Request, res: Response) {
    try {
      const costCenters = await MasterRepository.getCostCenters();
      return res.json({ costCenters });
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }

  static async getTests(req: Request, res: Response) {
    try {
      const tests = await MasterRepository.getTestsWithRates('id');
      return res.json({ tests });
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }

  static async getClinics(req: Request, res: Response) {
    try {
      const clinics = await MasterRepository.getClinicsWithContractsAndLatestSlot();
      return res.json({ clinics });
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }

  static async getRates(req: Request, res: Response) {
    try {
      const rates = await MasterRepository.getRatesWithContractAndTest();
      return res.json({ rates });
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }
}
