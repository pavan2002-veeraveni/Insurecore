import { Request, Response } from 'express';
import { PaginationMeta, RoleName } from '@insurecore/shared-types';

export function param(req: Request, key: string): string {
  const value = req.params[key];
  return Array.isArray(value) ? value[0] : value;
}

export function hasAnyRole(userRoles: RoleName[], allowed: RoleName[]): boolean {
  return userRoles.some((r) => allowed.includes(r));
}

export function sendSuccess<T>(
  req: Request,
  res: Response,
  data: T,
  statusCode = 200,
  meta?: PaginationMeta
) {
  return res.status(statusCode).json({
    success: true,
    data,
    ...(meta ? { meta } : {}),
    requestId: req.requestId || 'unknown',
  });
}

export function buildPaginationMeta(page: number, limit: number, total: number): PaginationMeta {
  return {
    page,
    limit,
    total,
    totalPages: Math.max(1, Math.ceil(total / limit)),
  };
}
