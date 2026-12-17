import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db } from '../data/database.ts';
import type { PublicUser, UserRecord, UserRole } from '../domain/types.ts';

export interface AuthenticatedRequest extends Request {
  user?: PublicUser;
  tokenHash?: string;
}

const SESSION_COOKIE_NAME = 'teastock_session';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

// Simple in-memory login rate limiter (max 8 failed attempts per 10 minutes per key)
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

export function checkLoginRateLimit(key: string): { allowed: boolean; retryAfterSec?: number } {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    return { allowed: true };
  }
  if (entry.count >= 8) {
    return { allowed: false, retryAfterSec: Math.ceil((entry.resetAt - now) / 1000) };
  }
  return { allowed: true };
}

export function recordFailedLogin(key: string): void {
  const now = Date.now();
  const entry = loginAttempts.get(key);
  if (!entry || entry.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + 10 * 60_000 });
  } else {
    entry.count += 1;
  }
}

export function clearFailedLogin(key: string): void {
  loginAttempts.delete(key);
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return crypto.timingSafeEqual(keyBuf, derivedBuf);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function toPublicUser(user: UserRecord): PublicUser {
  return {
    id: user.id,
    username: user.username,
    full_name: user.full_name,
    role: user.role,
    default_block_code: user.default_block_code,
    organization_name: user.organization_name,
    is_demo_account: Boolean(user.is_demo_account),
    created_at: user.created_at,
  };
}

export function createSession(userId: string): string {
  const store = db.getSnapshot();
  const now = Date.now();
  store.sessions = store.sessions.filter((s) => new Date(s.expires_at).getTime() > now);

  const rawToken = crypto.randomBytes(32).toString('hex');
  const tokenHash = hashToken(rawToken);
  store.sessions.push({
    token_hash: tokenHash,
    user_id: userId,
    expires_at: new Date(now + SESSION_TTL_MS).toISOString(),
    created_at: new Date(now).toISOString(),
  });
  db.commit();
  return rawToken;
}

export function setSessionCookie(res: Response, rawToken: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; Max-Age=${maxAgeSec}; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

export function clearSessionCookie(res: Response): void {
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE_NAME}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=None; Partitioned`
  );
}

function extractCookieToken(req: Request): string | null {
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return null;
  const pairs = cookieHeader.split(';');
  for (const pair of pairs) {
    const idx = pair.indexOf('=');
    if (idx === -1) continue;
    const key = pair.slice(0, idx).trim();
    if (key === SESSION_COOKIE_NAME) {
      return decodeURIComponent(pair.slice(idx + 1).trim());
    }
  }
  return null;
}

export function revokeSession(tokenHash: string): void {
  const store = db.getSnapshot();
  store.sessions = store.sessions.filter((s) => s.token_hash !== tokenHash);
  db.commit();
}

export function isDemoLoginEnabled(): boolean {
  return process.env.NODE_ENV !== 'production' || process.env.ALLOW_DEMO_LOGIN === 'true';
}

export function getOrProvisionDemoUser(role: UserRole): UserRecord {
  const store = db.getSnapshot();
  const demoRoleConfig: Record<UserRole, { id: string; username: string; full_name: string; org: string; block: string | null }> = {
    super_admin: {
      id: 'usr-demo-super_admin',
      username: 'demo.admin',
      full_name: 'Bapak Direktur (Super Admin)',
      org: 'Kantor Pusat TeaStock AI',
      block: null,
    },
    mandor: {
      id: 'usr-demo-mandor',
      username: 'demo.mandor',
      full_name: 'Pak Asep (Mandor Kebun)',
      org: 'Kelompok Tani Puncak Malabar',
      block: 'BLK-A1',
    },
    warehouse_admin: {
      id: 'usr-demo-warehouse_admin',
      username: 'demo.gudang',
      full_name: 'Ibu Eni (Admin Gudang Malabar)',
      org: 'Gudang Pabrik Malabar Utama',
      block: null,
    },
    umkm_partner: {
      id: 'usr-demo-umkm_partner',
      username: 'demo.umkm',
      full_name: 'Teh Ibu Dewi (Mitra Kedai & UMKM)',
      org: 'Kedai Teh Tarik Sedap Rasa',
      block: null,
    },
  };

  const cfg = demoRoleConfig[role] || demoRoleConfig.super_admin;
  const existing = store.users.find((u) => u.username === cfg.username && u.role === role);
  if (existing) {
    existing.id = cfg.id;
    existing.full_name = cfg.full_name;
    existing.organization_name = cfg.org;
    existing.default_block_code = cfg.block;
    db.commit();
    return existing;
  }

  const sandboxSecret = crypto.randomBytes(24).toString('hex');
  const created: UserRecord = {
    id: cfg.id,
    username: cfg.username,
    full_name: cfg.full_name,
    role,
    default_block_code: cfg.block,
    organization_name: cfg.org,
    password_hash: hashPassword(sandboxSecret),
    is_demo_account: true,
    created_at: new Date().toISOString(),
  };
  store.users.push(created);
  db.commit();
  return created;
}

export function getOrProvisionDemoAdmin(): UserRecord {
  return getOrProvisionDemoUser('super_admin');
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  let rawToken: string | null = null;
  let usedCookie = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice('Bearer '.length).trim();
  } else {
    rawToken = extractCookieToken(req);
    usedCookie = Boolean(rawToken);
  }

  if (!rawToken) {
    res.status(401).json({ error: 'Sesi login diperlukan. Silakan masuk terlebih dahulu.' });
    return;
  }

  // CSRF check for mutating cookie-authenticated requests
  if (usedCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const hasCustomHeader = req.headers['x-requested-with'] === 'TeaStockApp';
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
    const originMatches = origin ? origin.includes(host.split(',')[0].trim()) : false;
    if (!hasCustomHeader && !originMatches) {
      res.status(403).json({ error: 'Permintaan lintas sumber ditolak.' });
      return;
    }
  }

  const tokenHash = hashToken(rawToken);
  const store = db.getSnapshot();
  const session = store.sessions.find((s) => s.token_hash === tokenHash);

  if (!session || new Date(session.expires_at).getTime() <= Date.now()) {
    res.status(401).json({ error: 'Sesi Anda telah berakhir. Silakan masuk kembali.' });
    return;
  }

  const user = store.users.find((u) => u.id === session.user_id);
  if (!user) {
    res.status(401).json({ error: 'Akun pengguna tidak ditemukan.' });
    return;
  }

  req.user = toPublicUser(user);
  req.tokenHash = tokenHash;
  next();
}

export function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthenticatedRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    if (!allowedRoles.includes(req.user.role)) {
      res.status(403).json({
        error: 'Akses ditolak: peran akun Anda tidak memiliki izin untuk tindakan ini.',
      });
      return;
    }
    next();
  };
}
