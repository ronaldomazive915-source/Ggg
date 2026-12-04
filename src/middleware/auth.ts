import { NextFunction, Request, Response } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { getOrCreateUser } from '../db/users.ts';
import { ADMIN_SESSION_COOKIE, verifyAdminBearerToken } from '../server/adminAuth.ts';

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
  dbUser?: {
    id: number;
    uid: string;
    email: string;
    displayName: string | null;
    role: string;
  };
}

function parseCookieToken(req: Request, cookieName: string): string | null {
  const rawCookie = req.headers.cookie;
  if (!rawCookie) return null;
  const parts = rawCookie.split(';');
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key !== cookieName) continue;
    const rawVal = part.slice(idx + 1).trim();
    if (!rawVal) return null;
    try {
      return decodeURIComponent(rawVal);
    } catch {
      return rawVal;
    }
  }
  return null;
}

function resolveIncomingToken(req: Request): {
  bearerToken: string | null;
  cookieToken: string | null;
} {
  const authHeader = req.headers.authorization;
  const bearerToken =
    authHeader && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim() || null
      : null;
  const cookieToken = parseCookieToken(req, ADMIN_SESSION_COOKIE);
  return { bearerToken, cookieToken };
}

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
) => {
  const { bearerToken, cookieToken } = resolveIncomingToken(req);

  if (bearerToken && bearerToken.startsWith('vga.')) {
    const adminSession = await verifyAdminBearerToken(bearerToken);
    if (adminSession) {
      try {
        req.dbUser = await getOrCreateUser(
          adminSession.uid,
          adminSession.email,
          'Administrador VagaPlay'
        );
      } catch {
        // Ignore optional error
      }
      return next();
    }
  }

  if (bearerToken && !bearerToken.startsWith('vga.')) {
    try {
      const decodedToken = await adminAuth.verifyIdToken(bearerToken);
      req.user = decodedToken;
      req.dbUser = await getOrCreateUser(
        decodedToken.uid,
        decodedToken.email || '',
        decodedToken.name
      );
      return next();
    } catch {
      // Fallback to persistent admin session cookie if bearer expired
    }
  }

  if (cookieToken) {
    const cookieAdminSession = await verifyAdminBearerToken(cookieToken);
    if (cookieAdminSession) {
      try {
        req.dbUser = await getOrCreateUser(
          cookieAdminSession.uid,
          cookieAdminSession.email,
          'Administrador VagaPlay'
        );
      } catch {
        // Ignore optional error
      }
    }
  }

  next();
};

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const { bearerToken, cookieToken } = resolveIncomingToken(req);
  if (!bearerToken && !cookieToken) {
    return res.status(401).json({ error: 'Não autorizado: Token ausente' });
  }

  if (bearerToken && bearerToken.startsWith('vga.')) {
    const adminSession = await verifyAdminBearerToken(bearerToken);
    if (adminSession) {
      try {
        req.dbUser = await getOrCreateUser(
          adminSession.uid,
          adminSession.email,
          'Administrador VagaPlay'
        );
        return next();
      } catch (error) {
        console.error('Error loading admin session user:', error);
        return res.status(500).json({ error: 'Erro ao validar sessão administrativa' });
      }
    }
  }

  if (bearerToken && !bearerToken.startsWith('vga.')) {
    try {
      const decodedToken = await adminAuth.verifyIdToken(bearerToken);
      req.user = decodedToken;
      req.dbUser = await getOrCreateUser(
        decodedToken.uid,
        decodedToken.email || '',
        decodedToken.name
      );
      return next();
    } catch (error) {
      if (!cookieToken) {
        console.error('Error verifying Firebase ID token:', error);
        return res.status(401).json({ error: 'Não autorizado: Token inválido' });
      }
    }
  }

  if (cookieToken) {
    const cookieAdminSession = await verifyAdminBearerToken(cookieToken);
    if (cookieAdminSession) {
      try {
        req.dbUser = await getOrCreateUser(
          cookieAdminSession.uid,
          cookieAdminSession.email,
          'Administrador VagaPlay'
        );
        return next();
      } catch (error) {
        console.error('Error loading cookie admin session:', error);
        return res.status(500).json({ error: 'Erro ao validar sessão administrativa' });
      }
    }
  }

  return res.status(401).json({ error: 'Não autorizado: Sessão inválida ou expirada' });
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  await requireAuth(req, res, () => {
    if (!req.dbUser || req.dbUser.role !== 'admin') {
      return res
        .status(403)
        .json({ error: 'Acesso restrito a administradores do VagaPlay' });
    }
    next();
  });
};
