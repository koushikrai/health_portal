import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { config } from '../config';
import { UserRepository } from '../repositories/userRepository';
import { RbacService, RbacRole } from '../services/rbacService';

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  role: Role;
  vendorId?: string | null;
  impersonatorId?: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const authenticate = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Unauthorized: Authentication bearer token required' });
      return;
    }

    const token = authHeader.split(' ')[1];
    const decoded = jwt.verify(token, config.jwtSecret) as any;

    // Verify user exists and is active in database via Data Tier repository
    const user = await UserRepository.findById(decoded.id);

    if (!user || !user.isActive) {
      res.status(401).json({ error: 'Unauthorized: User account not found or inactive' });
      return;
    }

    // Session revocation check: invalidate tokens issued prior to a password change/reset or account update
    if (decoded.iat && user.updatedAt) {
      const updatedSec = Math.floor(new Date(user.updatedAt).getTime() / 1000);
      if (updatedSec - 2 > Number(decoded.iat)) {
        res.status(401).json({ error: 'Session expired due to account or password update. Please sign in again.' });
        return;
      }
    }

    req.user = {
      id: user.id,
      username: user.username,
      name: user.name,
      role: user.role,
      vendorId: user.vendorId,
      impersonatorId: decoded.impersonatorId || undefined
    };
    next();
  } catch (error) {
    res.status(401).json({ error: 'Unauthorized: Invalid or expired token' });
  }
};

export const requireRole = (allowedRoles: Role[]) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized: Authentication required' });
      return;
    }

    // Role check: ADMIN role or user possessing explicit role in allowed list
    if (req.user.role === Role.ADMIN || allowedRoles.includes(req.user.role)) {
      return next();
    }

    res.status(403).json({
      error: `Forbidden: Role '${req.user.role}' lacks permission for this action.`
    });
  };
};

// Enforces dynamic Admin RBAC matrix toggles at the API layer (in addition to UI sidebar guardrails)
export const requireModuleAccess = (moduleId: string) => {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Unauthorized: Authentication required' });
      return;
    }
    if (req.user.role === Role.ADMIN) {
      return next();
    }
    const { matrix } = RbacService.getMatrix();
    const roleKey = req.user.role as RbacRole;
    if (matrix[moduleId] && matrix[moduleId][roleKey] === false) {
      res.status(403).json({
        error: `Forbidden: Access to module '${moduleId}' is disabled for role '${req.user.role}'.`
      });
      return;
    }
    next();
  };
};
