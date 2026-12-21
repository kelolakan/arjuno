import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export interface UserRow {
  id: string;
  username: string;
  password_hash: string;
  name: string;
  role: 'admin' | 'manager' | 'cashier' | 'warehouse' | 'sales';
  branch: string;
  permissions: string;
  active: number;
  is_owner: number;
  created_at: string;
  updated_at: string;
}

export interface PublicUser {
  id: string;
  username: string;
  name: string;
  role: 'admin' | 'manager' | 'cashier' | 'warehouse' | 'sales';
  branch: string;
  permissions: string[];
  active: boolean;
  isOwner: boolean;
  createdAt: string;
  updatedAt: string;
}

export const ROLE_DEFAULT_PERMISSIONS: Record<PublicUser['role'], string[]> = {
  admin: [
    'dashboard',
    'pos',
    'sales',
    'orders',
    'inventory',
    'procurement',
    'customers',
    'register',
    'accounting',
    'reports',
    'settings',
  ],
  manager: ['dashboard', 'pos', 'sales', 'orders', 'inventory', 'procurement', 'customers', 'register', 'reports'],
  cashier: ['pos', 'orders', 'customers', 'register'],
  warehouse: ['inventory', 'procurement'],
  sales: ['sales', 'customers', 'orders'],
};

const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : process.env.VERCEL
    ? path.join('/tmp', 'arjunopos.db')
    : path.resolve(process.cwd(), 'data', 'arjunopos.db');

fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  PRAGMA busy_timeout = 5000;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    name TEXT NOT NULL,
    role TEXT NOT NULL,
    branch TEXT NOT NULL DEFAULT 'Prigen (Pusat)',
    permissions TEXT NOT NULL DEFAULT '[]',
    active INTEGER NOT NULL DEFAULT 1,
    is_owner INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

  CREATE TABLE IF NOT EXISTS documents (
    collection TEXT NOT NULL,
    id TEXT NOT NULL,
    data TEXT NOT NULL,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (collection, id)
  );

  CREATE INDEX IF NOT EXISTS idx_documents_col_created ON documents(collection, created_at DESC);
`);

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function toPublicUser(row: UserRow): PublicUser {
  let perms: string[] = [];
  try {
    const parsed = JSON.parse(row.permissions);
    if (Array.isArray(parsed)) perms = parsed;
  } catch {
    perms = ROLE_DEFAULT_PERMISSIONS[row.role] || [];
  }
  return {
    id: row.id,
    username: row.username,
    name: row.name,
    role: row.role,
    branch: row.branch,
    permissions: perms,
    active: row.active === 1,
    isOwner: row.is_owner === 1,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function genId(prefix: string): string {
  const clean = prefix.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 16) || 'doc';
  const rand = crypto.randomBytes(4).toString('hex');
  return `${clean}_${Date.now().toString(36)}_${rand}`;
}

export function genInvoiceCode(prefix = 'INV-PRG'): string {
  const now = new Date();
  const yy = String(now.getFullYear()).slice(-2);
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const rand = String(Math.floor(1000 + Math.random() * 9000));
  return `${prefix}-${yy}${mm}${dd}-${rand}`;
}

export function clampStr(val: unknown, maxLen: number): string {
  return String(val ?? '').trim().slice(0, maxLen);
}

export function withTransaction<T>(fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}

export function getDoc<T extends Record<string, unknown>>(collection: string, id: string): (T & { id: string; createdAt: string; updatedAt: string }) | null {
  const row = db
    .prepare('SELECT id, data, created_at, updated_at FROM documents WHERE collection = ? AND id = ?')
    .get(collection, id) as { id: string; data: string; created_at: string; updated_at: string } | undefined;
  if (!row) return null;
  const parsed = JSON.parse(row.data) as T;
  return { ...parsed, id: row.id, createdAt: row.created_at, updatedAt: row.updated_at };
}

export function listDocs<T extends Record<string, unknown>>(
  collection: string,
  limit = 1000
): (T & { id: string; createdAt: string; updatedAt: string })[] {
  const rows = db
    .prepare('SELECT id, data, created_at, updated_at FROM documents WHERE collection = ? ORDER BY created_at DESC LIMIT ?')
    .all(collection, limit) as { id: string; data: string; created_at: string; updated_at: string }[];
  return rows.map((row) => ({
    ...(JSON.parse(row.data) as T),
    id: row.id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export function putDoc<T extends Record<string, unknown>>(
  collection: string,
  id: string,
  data: T,
  createdAtOverride?: string
): T & { id: string; createdAt: string; updatedAt: string } {
  const existing = db
    .prepare('SELECT created_at FROM documents WHERE collection = ? AND id = ?')
    .get(collection, id) as { created_at: string } | undefined;
  const now = nowIso();
  const createdAt = existing?.created_at || createdAtOverride || now;
  const cleanData: Record<string, unknown> = { ...data };
  delete cleanData.id;
  delete cleanData.createdAt;
  delete cleanData.updatedAt;

  db.prepare(
    `INSERT INTO documents (collection, id, data, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(collection, id) DO UPDATE SET
       data = excluded.data,
       updated_at = excluded.updated_at`
  ).run(collection, id, JSON.stringify(cleanData), createdAt, now);

  return { ...(cleanData as T), id, createdAt, updatedAt: now };
}

export function deleteDoc(collection: string, id: string): boolean {
  const res = db.prepare('DELETE FROM documents WHERE collection = ? AND id = ?').run(collection, id);
  return Number(res.changes) > 0;
}

export function createSession(userId: string): { token: string; expiresAt: string } {
  const token = crypto.randomBytes(32).toString('hex');
  const createdAt = nowIso();
  // 14 days session lifetime
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  db.prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)').run(
    token,
    userId,
    expiresAt,
    createdAt
  );
  return { token, expiresAt };
}

export function getUserBySessionToken(token: string): PublicUser | null {
  if (!token) return null;
  const row = db
    .prepare(
      `SELECT u.*
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = ? AND s.expires_at > ? AND u.active = 1`
    )
    .get(token, nowIso()) as UserRow | undefined;
  if (!row) return null;
  return toPublicUser(row);
}

export function deleteSession(token: string): void {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

export function logAudit(
  actor: PublicUser,
  action: string,
  moduleName: string,
  targetName: string,
  details: string
): void {
  putDoc('auditLogs', genId('aud'), {
    ownerId: 'local',
    action: clampStr(action, 60),
    module: clampStr(moduleName, 40),
    targetName: clampStr(targetName, 120),
    details: clampStr(details, 240),
    actorName: clampStr(actor.name || actor.username, 80),
    actorRole: actor.role,
  });
}

// Bootstrap initial admin account & default settings if DB is empty
export function ensureInitialAdmin(): void {
  const countRow = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (countRow.cnt === 0) {
    const username = (process.env.ADMIN_USERNAME || 'admin').trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD || 'admin123';
    const now = nowIso();
    db.prepare(
      `INSERT INTO users (id, username, password_hash, name, role, branch, permissions, active, is_owner, created_at, updated_at)
       VALUES (?, ?, ?, ?, 'admin', 'Prigen (Pusat)', ?, 1, 1, ?, ?)`
    ).run(
      'usr_admin',
      username,
      hashPassword(password),
      'Pemilik / Admin',
      JSON.stringify(ROLE_DEFAULT_PERMISSIONS.admin),
      now,
      now
    );
    console.log(`[ArjunoPOS] Akun admin awal dibuat -> username: "${username}", password: "${password}"`);
  }

  const existingSettings = getDoc('settings', 'main');
  if (!existingSettings) {
    putDoc('settings', 'main', {
      ownerId: 'local',
      storeName: 'Kopi Rakyat Indonesia',
      tagline: 'Distributor & Roastery Kopi Bubuk Pasuruan',
      address: 'Jl. Raya Prigen - Pandaan No. 48, Kec. Prigen, Kab. Pasuruan',
      phone: '0812-3456-7890',
      npwp: '',
      receiptFooter: 'Terima kasih telah bermitra dengan kami.',
      currency: 'IDR',
      defaultTaxRate: 11,
      taxMode: 'exclusive',
      pointsPerRupiah: 10000,
      demoSeeded: false,
    });
  }
}

export function getDbPath(): string {
  return DB_PATH;
}
