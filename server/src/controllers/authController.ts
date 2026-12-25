import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { AuditService } from '../services/auditService';
import { config, safeErrorMessage } from '../config';
import { UserRepository } from '../repositories/userRepository';

export class AuthController {
  static async login(req: Request, res: Response) {
    try {
      const { email, username, password } = req.body;
      const loginIdentifier = String(email || username || '').trim().toLowerCase();
      if (!loginIdentifier || !password) {
        return res.status(400).json({ error: 'Email address and password required' });
      }

      const user = await UserRepository.findByUsername(loginIdentifier);

      if (!user || !user.isActive) {
        return res.status(401).json({ error: 'Invalid credentials or inactive account' });
      }

      const isMatch = await bcrypt.compare(password, user.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ error: 'Invalid credentials' });
      }

      const payload = {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        vendorId: user.vendorId
      };

      const token = jwt.sign(payload, config.jwtSecret, { expiresIn: '12h' });

      await AuditService.log({
        userId: user.id,
        actorName: user.name,
        role: user.role,
        action: 'SIGN_IN',
        entityType: 'User',
        entityId: user.id,
        details: `User ${user.username} signed in as ${user.role}`
      });

      return res.json({
        token,
        user: {
          ...payload,
          vendor: user.vendor
        }
      });
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }

  static async me(req: Request, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Unauthorized' });
      }

      const user = await UserRepository.findById(req.user.id);

      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      return res.json({
        user: {
          id: user.id,
          username: user.username,
          name: user.name,
          role: user.role,
          vendorId: user.vendorId,
          vendor: user.vendor,
          impersonatorId: (req.user as any)?.impersonatorId || null
        }
      });
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }

  static async switchRole(req: Request, res: Response) {
    try {
      if (!config.enableRoleSwitcher) {
        return res.status(403).json({ error: 'Role switching is disabled in this environment' });
      }
      const isAllowed = req.user?.role === 'ADMIN' || !!(req.user as any)?.impersonatorId;
      if (!isAllowed) {
        return res.status(403).json({ error: 'Forbidden: Only administrators can switch roles' });
      }
      const adminId = (req.user as any)?.impersonatorId || req.user!.id;
      // Always verify the underlying admin account is still active and holds ADMIN role
      const verifiedAdmin = await UserRepository.findById(adminId);
      if (!verifiedAdmin || !verifiedAdmin.isActive || verifiedAdmin.role !== Role.ADMIN) {
        return res.status(403).json({ error: 'Forbidden: Active administrator account required' });
      }
      const { targetRole, vendorId } = req.body;

      if (targetRole === 'ADMIN') {
        const adminUser = await UserRepository.findById(adminId);

        if (!adminUser || !adminUser.isActive || adminUser.role !== Role.ADMIN) {
          return res.status(403).json({ error: 'Forbidden: Active administrator account required' });
        }

        const payload = {
          id: adminUser.id,
          username: adminUser.username,
          name: adminUser.name,
          role: adminUser.role,
          vendorId: adminUser.vendorId
        };
        const token = jwt.sign(payload, config.jwtSecret, { expiresIn: '12h' });

        return res.json({
          token,
          user: {
            ...payload,
            vendor: adminUser.vendor
          }
        });
      }

      const user = await UserRepository.findFirstByRole(targetRole as Role, vendorId);

      if (!user || !user.isActive) {
        return res.status(404).json({ error: `No active user found for role ${targetRole}` });
      }

      const payload: any = {
        id: user.id,
        username: user.username,
        name: user.name,
        role: user.role,
        vendorId: user.vendorId,
        impersonatorId: adminId
      };

      // Impersonation token has a safe 2-hour TTL
      const token = jwt.sign(payload, config.jwtSecret, { expiresIn: '2h' });

      await AuditService.log({
        userId: adminId,
        actorName: (req.user as any)?.name || 'Admin',
        role: req.user?.role || Role.ADMIN,
        action: 'ROLE_IMPERSONATE',
        entityType: 'User',
        entityId: user.id,
        details: `Administrator switched role to ${targetRole} (impersonating ${user.username})`
      });

      return res.json({
        token,
        user: {
          ...payload,
          vendor: user.vendor
        }
      });
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }

  static async changePassword(req: Request, res: Response) {
    try {
      if (!req.user) {
        return res.status(401).json({ error: 'Unauthorized' });
      }
      const { currentPassword, newPassword } = req.body;
      if (!currentPassword || !newPassword) {
        return res.status(400).json({ error: 'Current password and new password are required' });
      }
      const pwdStr = String(newPassword);
      if (pwdStr.length < 8 || !/[A-Z]/.test(pwdStr) || !/[a-z]/.test(pwdStr) || !/[0-9!@#$%^&*]/.test(pwdStr)) {
        return res.status(400).json({ error: 'New password must be at least 8 characters and include uppercase, lowercase, and a number or symbol' });
      }

      const user = await UserRepository.findById(req.user.id);
      if (!user || !user.isActive) {
        return res.status(404).json({ error: 'User account not found or inactive' });
      }

      const isMatch = await bcrypt.compare(currentPassword, user.passwordHash);
      if (!isMatch) {
        return res.status(400).json({ error: 'Current password is incorrect' });
      }

      const passwordHash = await bcrypt.hash(pwdStr, 12);
      await UserRepository.update(user.id, { passwordHash });

      await AuditService.log({
        userId: user.id,
        actorName: user.name,
        role: user.role,
        action: 'CHANGE_PASSWORD',
        entityType: 'User',
        entityId: user.id,
        details: `User ${user.username} updated their own password`
      });

      return res.json({ success: true, message: 'Password updated successfully' });
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }

  static async resetPassword(req: Request, res: Response) {
    try {
      const { email, username, currentPassword, newPassword } = req.body;
      const loginIdentifier = String(email || username || '').trim().toLowerCase();
      if (!loginIdentifier || !currentPassword || !newPassword) {
        return res.status(400).json({ error: 'Email address, current password, and new password are required' });
      }
      const pwdStr = String(newPassword);
      if (pwdStr.length < 8 || !/[A-Z]/.test(pwdStr) || !/[a-z]/.test(pwdStr) || !/[0-9!@#$%^&*]/.test(pwdStr)) {
        return res.status(400).json({ error: 'New password must be at least 8 characters and include uppercase, lowercase, and a number or symbol' });
      }

      const user = await UserRepository.findByUsername(loginIdentifier);
      if (!user || !user.isActive) {
        return res.status(401).json({ error: 'Invalid email address or current password' });
      }

      const isMatch = await bcrypt.compare(String(currentPassword), user.passwordHash);
      if (!isMatch) {
        return res.status(401).json({ error: 'Invalid email address or current password' });
      }

      const passwordHash = await bcrypt.hash(pwdStr, 12);
      await UserRepository.update(user.id, { passwordHash });

      await AuditService.log({
        userId: user.id,
        actorName: user.name,
        role: user.role,
        action: 'RESET_PASSWORD',
        entityType: 'User',
        entityId: user.id,
        details: `User ${user.username} reset their password from the login screen`
      });

      return res.json({ success: true, message: 'Password reset successfully. You can now sign in with your new password.' });
    } catch (e: any) {
      return res.status(500).json({ error: safeErrorMessage(e) });
    }
  }
}
