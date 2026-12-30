import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync as SqliteDatabaseSync } from 'node:sqlite';
import { Pool, type PoolClient } from '@neondatabase/serverless';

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

export const STANDARD_COA_ACCOUNTS = [
  { id: 'acc_1010', code: '1010', name: 'Kas Operasional (Cash on Hand)', accountType: 'Asset', balance: 0 },
  { id: 'acc_1020', code: '1020', name: 'Bank / QRIS Operasional', accountType: 'Asset', balance: 0 },
  { id: 'acc_1100', code: '1100', name: 'Piutang Usaha (Accounts Receivable)', accountType: 'Asset', balance: 0 },
  { id: 'acc_1200', code: '1200', name: 'Persediaan Kopi (Inventory)', accountType: 'Asset', balance: 0 },
  { id: 'acc_2010', code: '2010', name: 'Hutang Supplier (Accounts Payable)', accountType: 'Liability', balance: 0 },
  { id: 'acc_2100', code: '2100', name: 'PPN Keluaran (Tax Payable)', accountType: 'Liability', balance: 0 },
  { id: 'acc_3010', code: '3010', name: 'Modal Pemilik (Owner Equity)', accountType: 'Equity', balance: 0 },
  { id: 'acc_4010', code: '4010', name: 'Penjualan Kopi (Sales Revenue)', accountType: 'Revenue', balance: 0 },
  { id: 'acc_5010', code: '5010', name: 'Harga Pokok Penjualan / HPP (COGS)', accountType: 'COGS', balance: 0 },
  { id: 'acc_6010', code: '6010', name: 'Beban Operasional (Roastery, Listrik & Umum)', accountType: 'Expense', balance: 0 },
  { id: 'acc_6020', code: '6020', name: 'Beban Pengiriman & Logistik', accountType: 'Expense', balance: 0 },
  { id: 'acc_6030', code: '6030', name: 'Beban Gaji & Komisi Sales', accountType: 'Expense', balance: 0 },
  { id: 'acc_6040', code: '6040', name: 'Beban Kerusakan & Expired (Shrinkage)', accountType: 'Expense', balance: 0 },
] as const;

export const STANDARD_TAX_RULES = [
  { id: 'tax_ppn11', name: 'PPN 11%', rate: 11, taxType: 'exclusive', active: true },
  { id: 'tax_zero', name: 'Bebas Pajak / UMKM (0%)', rate: 0, taxType: 'exclusive', active: true },
] as const;

const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
const IS_POSTGRES = Boolean(DATABASE_URL);

const DB_PATH = process.env.DB_PATH
  ? path.resolve(process.env.DB_PATH)
  : process.env.VERCEL
    ? path.join('/tmp', 'arjunopos.db')
    : path.resolve(process.cwd(), 'data', 'arjunopos.db');

let pgPool: Pool | null = null;
let sqliteDb: SqliteDatabaseSync | null = null;
const txStorage = new AsyncLocalStorage<PoolClient>();
let sqliteTxDepth = 0;
let initPromise: Promise<void> | null = null;

function getPgPool(): Pool {
  if (!pgPool) {
    pgPool = new Pool({ connectionString: DATABASE_URL });
  }
  return pgPool;
}

async function getSqliteDb(): Promise<SqliteDatabaseSync> {
  if (!sqliteDb) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    const { DatabaseSync } = await import('node:sqlite');
    sqliteDb = new DatabaseSync(DB_PATH);
  }
  return sqliteDb;
}

function toPgPlaceholders(sql: string): string {
  let i = 0;
  return sql.replace(/\?/g, () => `$${++i}`);
}

async function queryAll<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  await ensureDbReady();
  if (IS_POSTGRES) {
    const client = txStorage.getStore();
    const runner = client || getPgPool();
    const res = await runner.query(toPgPlaceholders(sql), params);
    return res.rows as T[];
  }
  const db = await getSqliteDb();
  return db.prepare(sql).all(...(params as never[])) as T[];
}

async function queryOne<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T | undefined> {
  const rows = await queryAll<T>(sql, params);
  return rows[0];
}

async function execute(sql: string, params: unknown[] = []): Promise<number> {
  await ensureDbReady();
  if (IS_POSTGRES) {
    const client = txStorage.getStore();
    const runner = client || getPgPool();
    const res = await runner.query(toPgPlaceholders(sql), params);
    return res.rowCount ?? 0;
  }
  const db = await getSqliteDb();
  const res = db.prepare(sql).run(...(params as never[]));
  return Number(res.changes || 0);
}

async function initSchema(): Promise<void> {
  if (IS_POSTGRES) {
    const pool = getPgPool();
    await pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE,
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

      CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (LOWER(username));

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
  } else {
    const db = await getSqliteDb();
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
  }

  // Optional env-based initial admin (only if explicitly provided; never hardcode passwords)
  const envUser = (process.env.ADMIN_USERNAME || '').trim().toLowerCase();
  const envPass = process.env.ADMIN_PASSWORD || '';
  if (envUser && envPass) {
    const cnt = await countUsersRaw();
    if (cnt === 0) {
      const now = nowIso();
      await runRaw(
        `INSERT INTO users (id, username, password_hash, name, role, branch, permissions, active, is_owner, created_at, updated_at)
         VALUES (?, ?, ?, ?, 'admin', 'Prigen (Pusat)', ?, 1, 1, ?, ?)`,
        [
          'usr_admin',
          envUser,
          hashPassword(envPass),
          'Pemilik / Admin',
          JSON.stringify(ROLE_DEFAULT_PERMISSIONS.admin),
          now,
          now,
        ]
      );
      console.log(`[ArjunoPOS] Akun admin awal dibuat dari environment variable (username: "${envUser}").`);
    }
  }

  // Ensure default store settings document exists
  const existingSettings = await getDocRaw('settings', 'main');
  if (!existingSettings) {
    const now = nowIso();
    const defaultSettings = {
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
    };
    await runRaw(
      `INSERT INTO documents (collection, id, data, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(collection, id) DO NOTHING`,
      ['settings', 'main', JSON.stringify(defaultSettings), now, now]
    );
  }

  // Ensure standard Chart of Accounts (balance = 0) exists on clean production DB
  const accCount = await countDocsRaw('accounts');
  const nowCoa = nowIso();
  if (accCount === 0) {
    for (const acc of STANDARD_COA_ACCOUNTS) {
      await runRaw(
        `INSERT INTO documents (collection, id, data, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(collection, id) DO NOTHING`,
        [
          'accounts',
          acc.id,
          JSON.stringify({
            ownerId: 'local',
            code: acc.code,
            name: acc.name,
            accountType: acc.accountType,
            balance: acc.balance,
          }),
          nowCoa,
          nowCoa,
        ]
      );
    }
  } else {
    // Ensure 6040 (Shrinkage / Kerusakan & Expired) exists on existing production DBs too
    const has6040 = await getDocRaw('accounts', 'acc_6040');
    if (!has6040) {
      const acc6040 = STANDARD_COA_ACCOUNTS.find((a) => a.id === 'acc_6040')!;
      await runRaw(
        `INSERT INTO documents (collection, id, data, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(collection, id) DO NOTHING`,
        [
          'accounts',
          acc6040.id,
          JSON.stringify({
            ownerId: 'local',
            code: acc6040.code,
            name: acc6040.name,
            accountType: acc6040.accountType,
            balance: 0,
          }),
          nowCoa,
          nowCoa,
        ]
      );
    }
  }

  // Ensure standard tax rules exist on clean production DB
  const taxCount = await countDocsRaw('taxes');
  if (taxCount === 0) {
    const now = nowIso();
    for (const tax of STANDARD_TAX_RULES) {
      await runRaw(
        `INSERT INTO documents (collection, id, data, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(collection, id) DO NOTHING`,
        [
          'taxes',
          tax.id,
          JSON.stringify({
            ownerId: 'local',
            name: tax.name,
            rate: tax.rate,
            taxType: tax.taxType,
            active: tax.active,
          }),
          now,
          now,
        ]
      );
    }
  }
}

async function countDocsRaw(collection: string): Promise<number> {
  if (IS_POSTGRES) {
    const res = await getPgPool().query('SELECT COUNT(*)::int AS cnt FROM documents WHERE collection = $1', [collection]);
    return Number(res.rows[0]?.cnt || 0);
  }
  const db = await getSqliteDb();
  const row = db.prepare('SELECT COUNT(*) as cnt FROM documents WHERE collection = ?').get(collection) as { cnt: number };
  return Number(row?.cnt || 0);
}

export async function ensureDefaultCoaAndTaxes(): Promise<{ addedAccounts: number; addedTaxes: number }> {
  const existingAccounts = await listDocs<{ code: string }>('accounts', 200);
  const existingCodes = new Set(existingAccounts.map((a) => a.code));
  let addedAccounts = 0;
  for (const acc of STANDARD_COA_ACCOUNTS) {
    if (!existingCodes.has(acc.code)) {
      await putDoc('accounts', acc.id, {
        ownerId: 'local',
        code: acc.code,
        name: acc.name,
        accountType: acc.accountType,
        balance: acc.balance,
      });
      addedAccounts++;
    }
  }

  const existingTaxes = await listDocs<{ name: string }>('taxes', 100);
  const existingTaxIds = new Set(existingTaxes.map((t) => t.id));
  let addedTaxes = 0;
  for (const tax of STANDARD_TAX_RULES) {
    if (!existingTaxIds.has(tax.id)) {
      await putDoc('taxes', tax.id, {
        ownerId: 'local',
        name: tax.name,
        rate: tax.rate,
        taxType: tax.taxType,
        active: tax.active,
      });
      addedTaxes++;
    }
  }

  return { addedAccounts, addedTaxes };
}

async function countUsersRaw(): Promise<number> {
  if (IS_POSTGRES) {
    const res = await getPgPool().query('SELECT COUNT(*)::int AS cnt FROM users');
    return Number(res.rows[0]?.cnt || 0);
  }
  const db = await getSqliteDb();
  const row = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  return Number(row?.cnt || 0);
}

async function getDocRaw(collection: string, id: string): Promise<boolean> {
  if (IS_POSTGRES) {
    const res = await getPgPool().query('SELECT 1 FROM documents WHERE collection = $1 AND id = $2', [collection, id]);
    return res.rows.length > 0;
  }
  const db = await getSqliteDb();
  const row = db.prepare('SELECT 1 FROM documents WHERE collection = ? AND id = ?').get(collection, id);
  return Boolean(row);
}

async function runRaw(sql: string, params: unknown[]): Promise<void> {
  if (IS_POSTGRES) {
    await getPgPool().query(toPgPlaceholders(sql), params);
    return;
  }
  const db = await getSqliteDb();
  db.prepare(sql).run(...(params as never[]));
}

export function ensureDbReady(): Promise<void> {
  if (!initPromise) {
    initPromise = initSchema().catch((err) => {
      initPromise = null;
      throw err;
    });
  }
  return initPromise;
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
    active: Number(row.active) === 1,
    isOwner: Number(row.is_owner) === 1,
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

export async function withTransaction<T>(fn: () => Promise<T>): Promise<T> {
  await ensureDbReady();
  if (IS_POSTGRES) {
    // Support nested calls by reusing active client
    if (txStorage.getStore()) {
      return fn();
    }
    const client = await getPgPool().connect();
    try {
      await client.query('BEGIN');
      const result = await txStorage.run(client, fn);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      try {
        await client.query('ROLLBACK');
      } catch {}
      throw err;
    } finally {
      client.release();
    }
  }

  const db = await getSqliteDb();
  const isOuter = sqliteTxDepth === 0;
  if (isOuter) db.exec('BEGIN IMMEDIATE');
  sqliteTxDepth++;
  try {
    const result = await fn();
    sqliteTxDepth--;
    if (isOuter) db.exec('COMMIT');
    return result;
  } catch (err) {
    sqliteTxDepth--;
    if (isOuter) {
      try {
        db.exec('ROLLBACK');
      } catch {}
    }
    throw err;
  }
}

export async function getDoc<T extends Record<string, unknown>>(
  collection: string,
  id: string
): Promise<(T & { id: string; createdAt: string; updatedAt: string }) | null> {
  const row = await queryOne<{ id: string; data: string; created_at: string; updated_at: string }>(
    'SELECT id, data, created_at, updated_at FROM documents WHERE collection = ? AND id = ?',
    [collection, id]
  );
  if (!row) return null;
  const parsed = JSON.parse(row.data) as T;
  return { ...parsed, id: row.id, createdAt: row.created_at, updatedAt: row.updated_at };
}

export async function listDocs<T extends Record<string, unknown>>(
  collection: string,
  limit = 1000
): Promise<(T & { id: string; createdAt: string; updatedAt: string })[]> {
  const rows = await queryAll<{ id: string; data: string; created_at: string; updated_at: string }>(
    'SELECT id, data, created_at, updated_at FROM documents WHERE collection = ? ORDER BY created_at DESC LIMIT ?',
    [collection, limit]
  );
  return rows.map((row) => ({
    ...(JSON.parse(row.data) as T),
    id: row.id,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }));
}

export async function putDoc<T extends Record<string, unknown>>(
  collection: string,
  id: string,
  data: T,
  createdAtOverride?: string
): Promise<T & { id: string; createdAt: string; updatedAt: string }> {
  const existing = await queryOne<{ created_at: string }>(
    'SELECT created_at FROM documents WHERE collection = ? AND id = ?',
    [collection, id]
  );
  const now = nowIso();
  const createdAt = existing?.created_at || createdAtOverride || now;
  const cleanData: Record<string, unknown> = { ...data };
  delete cleanData.id;
  delete cleanData.createdAt;
  delete cleanData.updatedAt;

  await execute(
    `INSERT INTO documents (collection, id, data, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(collection, id) DO UPDATE SET
       data = excluded.data,
       updated_at = excluded.updated_at`,
    [collection, id, JSON.stringify(cleanData), createdAt, now]
  );

  return { ...(cleanData as T), id, createdAt, updatedAt: now };
}

export async function deleteDoc(collection: string, id: string): Promise<boolean> {
  const changes = await execute('DELETE FROM documents WHERE collection = ? AND id = ?', [collection, id]);
  return changes > 0;
}

// --- User & Session Helpers ---
export async function countUsers(): Promise<number> {
  const row = await queryOne<{ cnt: number | string }>('SELECT COUNT(*) as cnt FROM users');
  return Number(row?.cnt || 0);
}

export async function getUserByUsername(username: string): Promise<UserRow | undefined> {
  return queryOne<UserRow>('SELECT * FROM users WHERE LOWER(username) = LOWER(?)', [username.trim()]);
}

export async function getUserById(id: string): Promise<UserRow | undefined> {
  return queryOne<UserRow>('SELECT * FROM users WHERE id = ?', [id]);
}

export async function listUsers(): Promise<UserRow[]> {
  return queryAll<UserRow>('SELECT * FROM users ORDER BY is_owner DESC, created_at ASC');
}

export async function createUser(input: {
  id: string;
  username: string;
  passwordHash: string;
  name: string;
  role: PublicUser['role'];
  branch: string;
  permissions: string[];
  active: boolean;
  isOwner: boolean;
}): Promise<UserRow> {
  const now = nowIso();
  await execute(
    `INSERT INTO users (id, username, password_hash, name, role, branch, permissions, active, is_owner, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      input.id,
      input.username.trim().toLowerCase(),
      input.passwordHash,
      input.name,
      input.role,
      input.branch,
      JSON.stringify(input.permissions),
      input.active ? 1 : 0,
      input.isOwner ? 1 : 0,
      now,
      now,
    ]
  );
  const row = await getUserById(input.id);
  if (!row) throw new Error('Gagal membuat akun pengguna.');
  return row;
}

export async function updateUser(input: {
  id: string;
  username: string;
  passwordHash: string;
  name: string;
  role: PublicUser['role'];
  branch: string;
  permissions: string[];
  active: boolean;
}): Promise<UserRow> {
  const now = nowIso();
  await execute(
    `UPDATE users
     SET username = ?, password_hash = ?, name = ?, role = ?, branch = ?, permissions = ?, active = ?, updated_at = ?
     WHERE id = ?`,
    [
      input.username.trim().toLowerCase(),
      input.passwordHash,
      input.name,
      input.role,
      input.branch,
      JSON.stringify(input.permissions),
      input.active ? 1 : 0,
      now,
      input.id,
    ]
  );
  const row = await getUserById(input.id);
  if (!row) throw new Error('Pengguna tidak ditemukan.');
  return row;
}

export async function updateUserPassword(id: string, passwordHash: string): Promise<void> {
  await execute('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?', [passwordHash, nowIso(), id]);
}

export async function deleteUser(id: string): Promise<void> {
  await execute('DELETE FROM users WHERE id = ?', [id]);
}

export async function deleteUserSessions(userId: string): Promise<void> {
  await execute('DELETE FROM sessions WHERE user_id = ?', [userId]);
}

export async function createSession(userId: string): Promise<{ token: string; expiresAt: string }> {
  const token = crypto.randomBytes(32).toString('hex');
  const createdAt = nowIso();
  const expiresAt = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();
  await execute('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)', [
    token,
    userId,
    expiresAt,
    createdAt,
  ]);
  return { token, expiresAt };
}

export async function getUserBySessionToken(token: string): Promise<PublicUser | null> {
  if (!token) return null;
  const row = await queryOne<UserRow>(
    `SELECT u.*
     FROM sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.token = ? AND s.expires_at > ? AND u.active = 1`,
    [token, nowIso()]
  );
  if (!row) return null;
  return toPublicUser(row);
}

export async function deleteSession(token: string): Promise<void> {
  await execute('DELETE FROM sessions WHERE token = ?', [token]);
}

export async function logAudit(
  actor: PublicUser,
  action: string,
  moduleName: string,
  targetName: string,
  details: string
): Promise<void> {
  await putDoc('auditLogs', genId('aud'), {
    ownerId: 'local',
    action: clampStr(action, 60),
    module: clampStr(moduleName, 40),
    targetName: clampStr(targetName, 120),
    details: clampStr(details, 240),
    actorName: clampStr(actor.name || actor.username, 80),
    actorRole: actor.role,
  });
}

export function getDbInfo(): { driver: 'postgres' | 'sqlite'; target: string } {
  if (IS_POSTGRES) {
    return { driver: 'postgres', target: 'Neon Postgres (DATABASE_URL)' };
  }
  return { driver: 'sqlite', target: DB_PATH };
}
