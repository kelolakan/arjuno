import { put as putBlob } from '@vercel/blob';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import {
  clampStr,
  countUsers,
  createSession,
  createUser,
  deleteDoc,
  deleteSession,
  deleteUser,
  deleteUserSessions,
  ensureDbReady,
  ensureDefaultCoaAndTaxes,
  genId,
  genInvoiceCode,
  getDbInfo,
  getDoc,
  getUserById,
  getUserBySessionToken,
  getUserByUsername,
  hashPassword,
  listDocs,
  listUsers,
  logAudit,
  nowIso,
  putDoc,
  ROLE_DEFAULT_PERMISSIONS,
  toPublicUser,
  updateUser,
  updateUserPassword,
  verifyPassword,
  withTransaction,
  type PublicUser,
} from './db.ts';
import { seedDemoData } from './seed.ts';

const app = express();
app.use(express.json({ limit: '5mb' }));

const SESSION_COOKIE = 'arjunopos_session';

interface AuthedRequest extends Request {
  user?: PublicUser;
  sessionToken?: string;
}

type AsyncRouteHandler = (req: AuthedRequest, res: Response, next: NextFunction) => Promise<void> | void;

function asyncHandler(fn: AsyncRouteHandler) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };
}

function isDemoSeedAllowed(): boolean {
  if (process.env.ALLOW_DEMO_SEED === 'true') return true;
  if (process.env.ALLOW_DEMO_SEED === 'false') return false;
  return !process.env.VERCEL && process.env.NODE_ENV !== 'production';
}

// Lightweight per-IP login rate limiter (max 10 failed attempts / 15 min)
const loginFailures = new Map<string, { count: number; resetAt: number }>();

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) return xff.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function checkLoginRateLimit(ip: string): number {
  const rec = loginFailures.get(ip);
  if (!rec) return 0;
  if (Date.now() > rec.resetAt) {
    loginFailures.delete(ip);
    return 0;
  }
  return rec.count >= 10 ? Math.ceil((rec.resetAt - Date.now()) / 1000) : 0;
}

function recordLoginFailure(ip: string): void {
  const now = Date.now();
  const rec = loginFailures.get(ip);
  if (!rec || now > rec.resetAt) {
    loginFailures.set(ip, { count: 1, resetAt: now + 15 * 60 * 1000 });
  } else {
    rec.count += 1;
  }
}

function clearLoginFailures(ip: string): void {
  loginFailures.delete(ip);
}

function parseCookies(header?: string): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) out[key] = decodeURIComponent(val);
  }
  return out;
}

function setSessionCookie(res: Response, token: string): void {
  const maxAgeSec = 14 * 24 * 60 * 60;
  const secureFlag =
    process.env.VERCEL || (process.env.NODE_ENV === 'production' && process.env.COOKIE_SECURE === 'true')
      ? '; Secure'
      : '';
  res.setHeader(
    'Set-Cookie',
    `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSec}${secureFlag}`
  );
}

function clearSessionCookie(res: Response): void {
  res.setHeader('Set-Cookie', `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
}

function extractToken(req: Request): string {
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE]) return cookies[SESSION_COOKIE];
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7).trim();
  }
  return '';
}

const requireAuth = asyncHandler(async (req: AuthedRequest, res: Response, next: NextFunction) => {
  const token = extractToken(req);
  const user = await getUserBySessionToken(token);
  if (!user) {
    res.status(401).json({ error: 'Sesi tidak valid atau sudah berakhir. Silakan login kembali.' });
    return;
  }
  req.user = user;
  req.sessionToken = token;
  next();
});

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction): void {
  if (!req.user || (req.user.role !== 'admin' && !req.user.isOwner)) {
    res.status(403).json({ error: 'Hanya Admin / Pemilik yang memiliki izin untuk tindakan ini.' });
    return;
  }
  next();
}

async function findAccountByCode(
  code: string
): Promise<(Record<string, unknown> & { id: string; balance: number; code: string }) | null> {
  const accounts = await listDocs<{ code: string; balance: number }>('accounts', 200);
  return (
    (accounts.find((a) => a.code === code) as
      | (Record<string, unknown> & { id: string; balance: number; code: string })
      | undefined) || null
  );
}

async function adjustAccountBalance(code: string, delta: number, floorZero = false): Promise<void> {
  if (!delta) return;
  const acc = await findAccountByCode(code);
  if (!acc) return;
  const nextBal = floorZero ? Math.max(0, (Number(acc.balance) || 0) + delta) : (Number(acc.balance) || 0) + delta;
  await putDoc('accounts', acc.id, { ...acc, balance: Math.round(nextBal) });
}

async function findOpenRegister(): Promise<(Record<string, unknown> & { id: string }) | null> {
  const regs = await listDocs<{ status: string }>('registers', 50);
  return regs.find((r) => r.status === 'open') || null;
}

// --- Health ---
app.get(
  '/api/health',
  asyncHandler(async (_req, res) => {
    await ensureDbReady();
    const dbInfo = getDbInfo();
    res.json({
      ok: true,
      dbDriver: dbInfo.driver,
      blobEnabled: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
      allowDemoSeed: isDemoSeedAllowed(),
    });
  })
);

// --- First-Time Admin Setup Status & Creation ---
app.get(
  '/api/auth/setup-status',
  asyncHandler(async (_req, res) => {
    await ensureDbReady();
    const totalUsers = await countUsers();
    res.json({
      needsSetup: totalUsers === 0,
      allowDemoSeed: isDemoSeedAllowed(),
      dbDriver: getDbInfo().driver,
      blobEnabled: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
    });
  })
);

app.post(
  '/api/auth/setup',
  asyncHandler(async (req, res) => {
    await ensureDbReady();
    const totalUsers = await countUsers();
    if (totalUsers > 0) {
      res.status(403).json({ error: 'Setup awal sudah selesai. Akun admin sudah terdaftar.' });
      return;
    }

    const name = clampStr(req.body?.name, 100);
    const username = clampStr(req.body?.username, 40).toLowerCase();
    const password = String(req.body?.password ?? '');
    const storeName = clampStr(req.body?.storeName, 120);

    if (!name || !username) {
      res.status(400).json({ error: 'Nama lengkap dan username wajib diisi.' });
      return;
    }
    if (!/^[a-z0-9._-]{3,40}$/.test(username)) {
      res.status(400).json({ error: 'Username harus 3-40 karakter (huruf kecil, angka, titik, garis bawah, atau strip).' });
      return;
    }
    if (password.length < 8) {
      res.status(400).json({ error: 'Password admin minimal 8 karakter.' });
      return;
    }

    const row = await createUser({
      id: 'usr_admin',
      username,
      passwordHash: hashPassword(password),
      name,
      role: 'admin',
      branch: 'Prigen (Pusat)',
      permissions: ROLE_DEFAULT_PERMISSIONS.admin,
      active: true,
      isOwner: true,
    });

    if (storeName) {
      const curr = (await getDoc<Record<string, unknown>>('settings', 'main')) || {};
      await putDoc('settings', 'main', { ...curr, ownerId: 'local', storeName });
    }

    const { token } = await createSession(row.id);
    setSessionCookie(res, token);
    const user = toPublicUser(row);
    await logAudit(user, 'SETUP_ADMIN', 'Sistem', user.username, 'Membuat akun pemilik/admin pertama kali');
    res.json({ user });
  })
);

// --- Auth Endpoints ---
app.post(
  '/api/auth/login',
  asyncHandler(async (req, res) => {
    const ip = getClientIp(req);
    const retryAfterSec = checkLoginRateLimit(ip);
    if (retryAfterSec > 0) {
      res.status(429).json({
        error: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${Math.ceil(retryAfterSec / 60)} menit.`,
      });
      return;
    }

    const username = clampStr(req.body?.username, 60).toLowerCase();
    const password = String(req.body?.password ?? '');
    if (!username || !password) {
      res.status(400).json({ error: 'Username dan password wajib diisi.' });
      return;
    }

    const row = await getUserByUsername(username);
    if (!row || !verifyPassword(password, row.password_hash)) {
      recordLoginFailure(ip);
      res.status(401).json({ error: 'Username atau password salah.' });
      return;
    }
    if (Number(row.active) !== 1) {
      res.status(403).json({ error: 'Akun Anda sedang dinonaktifkan. Hubungi Admin.' });
      return;
    }

    clearLoginFailures(ip);
    const { token } = await createSession(row.id);
    setSessionCookie(res, token);
    const user = toPublicUser(row);
    res.json({ user });
  })
);

app.post(
  '/api/auth/logout',
  asyncHandler(async (req: AuthedRequest, res) => {
    const token = extractToken(req);
    if (token) await deleteSession(token);
    clearSessionCookie(res);
    res.json({ ok: true });
  })
);

app.get(
  '/api/auth/me',
  asyncHandler(async (req: AuthedRequest, res) => {
    const token = extractToken(req);
    const user = token ? await getUserBySessionToken(token) : null;
    res.json({ user: user || null });
  })
);

app.post(
  '/api/auth/change-password',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const currentPassword = String(req.body?.currentPassword ?? '');
    const newPassword = String(req.body?.newPassword ?? '');
    if (!currentPassword || newPassword.length < 6) {
      res.status(400).json({ error: 'Password baru minimal 6 karakter.' });
      return;
    }
    const row = await getUserById(req.user!.id);
    if (!row || !verifyPassword(currentPassword, row.password_hash)) {
      res.status(400).json({ error: 'Password saat ini tidak sesuai.' });
      return;
    }
    await updateUserPassword(row.id, hashPassword(newPassword));
    await logAudit(req.user!, 'UBAH_PASSWORD', 'Pengguna', req.user!.username, 'Mengubah password akun sendiri');
    res.json({ ok: true });
  })
);

// --- Store Photo Upload (Vercel Blob in production, inline fallback locally) ---
app.post(
  '/api/upload/store-photo',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const dataUrl = String(req.body?.dataUrl || '').trim();
    if (!dataUrl.startsWith('data:image/')) {
      res.status(400).json({ error: 'Format gambar tidak valid.' });
      return;
    }
    const match = dataUrl.match(/^data:(image\/(?:jpeg|jpg|png|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!match) {
      res.status(400).json({ error: 'Hanya mendukung format JPEG, PNG, atau WebP.' });
      return;
    }
    const contentType = match[1] === 'image/jpg' ? 'image/jpeg' : match[1];
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length > 2 * 1024 * 1024) {
      res.status(400).json({ error: 'Ukuran gambar maksimal 2 MB.' });
      return;
    }

    if (process.env.BLOB_READ_WRITE_TOKEN) {
      const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
      const key = `store-photos/${genId('toko')}.${ext}`;
      const blob = await putBlob(key, buffer, {
        access: 'public',
        contentType,
        addRandomSuffix: true,
      });
      res.json({ url: blob.url, storage: 'vercel-blob' });
      return;
    }

    res.json({ url: dataUrl, storage: 'inline' });
  })
);

// --- Bootstrap (All Data) ---
app.get(
  '/api/bootstrap',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const [
      settings,
      categories,
      units,
      products,
      stockMovements,
      suppliers,
      procurements,
      customers,
      coupons,
      orders,
      registers,
      taxes,
      rawAccounts,
      expenses,
      salesVisits,
      auditLogs,
    ] = await Promise.all([
      getDoc('settings', 'main'),
      listDocs('categories', 200),
      listDocs('units', 200),
      listDocs('products', 1000),
      listDocs('stockMovements', 500),
      listDocs('suppliers', 300),
      listDocs('procurements', 500),
      listDocs('customers', 1000),
      listDocs('coupons', 200),
      listDocs('orders', 1000),
      listDocs('registers', 200),
      listDocs('taxes', 100),
      await listDocs<{ code: string }>('accounts', 200),
      listDocs('expenses', 500),
      listDocs('salesVisits', 500),
      listDocs('auditLogs', 300),
    ]);
    const accounts = rawAccounts.sort((a, b) => a.code.localeCompare(b.code));

    const isAdmin = req.user!.role === 'admin' || req.user!.isOwner;
    const staffRows = isAdmin ? await listUsers() : [];
    const staff = staffRows.map((r) => {
      const pub = toPublicUser(r);
      return {
        id: pub.id,
        ownerId: 'local',
        name: pub.name,
        username: pub.username,
        email: pub.username,
        role: pub.role,
        branch: pub.branch,
        active: pub.active,
        isOwner: pub.isOwner,
        permissions: pub.permissions,
        createdAt: pub.createdAt,
        updatedAt: pub.updatedAt,
      };
    });

    res.json({
      settings,
      categories,
      units,
      products,
      stockMovements,
      suppliers,
      procurements,
      customers,
      coupons,
      orders,
      registers,
      taxes,
      accounts,
      expenses,
      staff,
      salesVisits,
      auditLogs,
      meta: {
        allowDemoSeed: isDemoSeedAllowed(),
        dbDriver: getDbInfo().driver,
        blobEnabled: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
      },
    });
  })
);

// --- Demo Seed ---
app.post(
  '/api/seed',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req: AuthedRequest, res) => {
    if (!isDemoSeedAllowed()) {
      res.status(403).json({ error: 'Fitur Muat Data Contoh dinonaktifkan di environment produksi.' });
      return;
    }
    await seedDemoData(req.user!);
    res.json({ ok: true });
  })
);

// --- Settings ---
app.put('/api/settings', requireAuth, requireAdmin, asyncHandler(async (req: AuthedRequest, res) => {
  const curr: Record<string, unknown> = await getDoc<Record<string, unknown>>('settings', 'main') || {};
  const body = req.body || {};
  const saved = await putDoc('settings', 'main', {
    ownerId: 'local',
    storeName: clampStr(body.storeName ?? curr.storeName ?? 'Kopi Rakyat Indonesia', 120),
    tagline: clampStr(body.tagline ?? curr.tagline ?? '', 160),
    address: clampStr(body.address ?? curr.address ?? '', 240),
    phone: clampStr(body.phone ?? curr.phone ?? '', 32),
    npwp: clampStr(body.npwp ?? curr.npwp ?? '', 40),
    receiptFooter: clampStr(body.receiptFooter ?? curr.receiptFooter ?? '', 240),
    currency: 'IDR',
    defaultTaxRate: Math.min(100, Math.max(0, Number(body.defaultTaxRate ?? curr.defaultTaxRate ?? 11) || 0)),
    taxMode: (body.taxMode ?? curr.taxMode) === 'inclusive' ? 'inclusive' : 'exclusive',
    pointsPerRupiah: Math.max(1000, Number(body.pointsPerRupiah ?? curr.pointsPerRupiah ?? 10000) || 10000),
    demoSeeded: Boolean(body.demoSeeded ?? curr.demoSeeded ?? false),
  });
  await logAudit(req.user!, 'UBAH_PENGATURAN', 'Pengaturan', String(saved.storeName), 'Memperbarui profil & konfigurasi toko');
  res.json(saved);
}));

// --- Categories ---
app.post('/api/categories', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const b = req.body || {};
  const id = b.id || genId('cat');
  const saved = await putDoc('categories', id, {
    ownerId: 'local',
    name: clampStr(b.name, 80),
    description: clampStr(b.description, 200),
  });
  res.json(saved);
}));

app.delete('/api/categories/:id', requireAuth, asyncHandler(async (req, res) => {
  await deleteDoc('categories', String(req.params.id));
  res.json({ ok: true });
}));

// --- Units ---
app.post('/api/units', requireAuth, asyncHandler(async (req, res) => {
  const b = req.body || {};
  const id = b.id || genId('unit');
  const saved = await putDoc('units', id, {
    ownerId: 'local',
    name: clampStr(b.name, 60),
    symbol: clampStr(b.symbol, 20),
    groupName: clampStr(b.groupName || 'Berat Kopi', 60),
    baseGrams: Math.max(1, Number(b.baseGrams) || 1000),
  });
  res.json(saved);
}));

app.delete('/api/units/:id', requireAuth, asyncHandler(async (req, res) => {
  await deleteDoc('units', String(req.params.id));
  res.json({ ok: true });
}));

// --- Products ---
app.post('/api/products', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const b = req.body || {};
  const id = b.id || genId('prd');
  const saved = await putDoc('products', id, {
    ownerId: 'local',
    sku: clampStr(b.sku, 40),
    barcode: clampStr(b.barcode, 40),
    name: clampStr(b.name, 120),
    categoryId: clampStr(b.categoryId, 60),
    categoryName: clampStr(b.categoryName, 80),
    unitId: clampStr(b.unitId, 60),
    unitSymbol: clampStr(b.unitSymbol, 20),
    productType: b.productType === 'bundle' ? 'bundle' : 'single',
    roastLevel: clampStr(b.roastLevel, 40),
    origin: clampStr(b.origin, 80),
    purchasePrice: Math.max(0, Math.round(Number(b.purchasePrice) || 0)),
    retailPrice: Math.max(0, Math.round(Number(b.retailPrice) || 0)),
    wholesalePrice: Math.max(0, Math.round(Number(b.wholesalePrice) || 0)),
    resellerPrice: Math.max(0, Math.round(Number(b.resellerPrice) || 0)),
    stock: Math.max(0, Number(b.stock) || 0),
    minStock: Math.max(0, Number(b.minStock) || 0),
    taxRate: Math.min(100, Math.max(0, Number(b.taxRate) || 0)),
    imageUrl: clampStr(b.imageUrl, 300),
    isQuickProduct: Boolean(b.isQuickProduct),
    bundleNote: clampStr(b.bundleNote, 200),
    active: b.active !== false,
  });
  await logAudit(req.user!, b.id ? 'UBAH_PRODUK' : 'TAMBAH_PRODUK', 'Inventori', String(saved.name), `SKU ${saved.sku}`);
  res.json(saved);
}));

app.delete('/api/products/:id', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const existing = await getDoc<{ name: string }>('products', String(req.params.id));
  await deleteDoc('products', String(req.params.id));
  if (existing) {
    await logAudit(req.user!, 'HAPUS_PRODUK', 'Inventori', existing.name, `Menghapus produk ${existing.name}`);
  }
  res.json({ ok: true });
}));

app.post('/api/products/:id/adjust-stock', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const productId = String(req.params.id);
  const movementType = String(req.body?.movementType || 'adjustment_add');
  const quantity = Math.max(0, Number(req.body?.quantity) || 0);
  const note = clampStr(req.body?.note, 240);
  if (quantity <= 0) {
    res.status(400).json({ error: 'Jumlah penyesuaian harus lebih dari 0.' });
    return;
  }

  const result = await withTransaction(async () => {
    const prod = await getDoc<{ name: string; stock: number; purchasePrice: number }>('products', productId);
    if (!prod) return null;
    const isSub = movementType === 'adjustment_sub' || movementType === 'damaged';
    const delta = isSub ? -quantity : quantity;
    const actualRemoved = isSub ? Math.min(prod.stock, quantity) : 0;
    const nextStock = Math.max(0, prod.stock + delta);
    const updated = await putDoc('products', productId, { ...prod, stock: nextStock });
    const refCode = genInvoiceCode('ADJ');
    await putDoc('stockMovements', genId('smv'), {
      ownerId: 'local',
      productId,
      productName: clampStr(prod.name, 120),
      movementType,
      quantityChange: delta,
      previousStock: prod.stock,
      newStock: nextStock,
      unitCost: prod.purchasePrice,
      note: note || `Penyesuaian stok (${movementType})`,
      referenceCode: refCode,
      performedBy: req.user!.name,
    });

    // If stock is written off due to damage/expiry, record Inventory reduction + Shrinkage Expense for P&L
    if (movementType === 'damaged' && actualRemoved > 0) {
      const lossValue = Math.round(actualRemoved * (Number(prod.purchasePrice) || 0));
      if (lossValue > 0) {
        await adjustAccountBalance('1200', -lossValue, true);
        await adjustAccountBalance('6040', lossValue);
        await putDoc('expenses', genId('jrn'), {
          ownerId: 'local',
          entryType: 'shrinkage',
          referenceCode: refCode,
          debitAccount: '6040 Beban Kerusakan & Expired (Shrinkage)',
          creditAccount: '1200 Persediaan Kopi (Inventory)',
          category: 'Stok Rusak / Expired (Gudang)',
          description: `${prod.name} (${actualRemoved} unit × Rp${(Number(prod.purchasePrice) || 0).toLocaleString('id-ID')})${note ? ` — ${note}` : ''}`,
          amount: lossValue,
          paymentMethod: 'Write-off Stok',
          recordedBy: req.user!.name,
        });
      }
    }

    await logAudit(req.user!, 'SESUAIKAN_STOK', 'Inventori', prod.name, `${delta >= 0 ? '+' : ''}${delta} (${prod.stock} -> ${nextStock})`);
    return updated;
  });

  if (!result) {
    res.status(404).json({ error: 'Produk tidak ditemukan.' });
    return;
  }
  res.json(result);
}));

// --- Suppliers ---
app.post('/api/suppliers', requireAuth, asyncHandler(async (req, res) => {
  const b = req.body || {};
  const id = b.id || genId('sup');
  const saved = await putDoc('suppliers', id, {
    ownerId: 'local',
    name: clampStr(b.name, 120),
    contactPerson: clampStr(b.contactPerson, 80),
    phone: clampStr(b.phone, 32),
    address: clampStr(b.address, 240),
    region: clampStr(b.region, 80),
    totalPurchased: Math.max(0, Number(b.totalPurchased) || 0),
    payableBalance: Math.max(0, Number(b.payableBalance) || 0),
  });
  res.json(saved);
}));

app.delete('/api/suppliers/:id', requireAuth, asyncHandler(async (req, res) => {
  await deleteDoc('suppliers', String(req.params.id));
  res.json({ ok: true });
}));

// --- Procurements ---
app.post('/api/procurements', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const b = req.body || {};
  const items = Array.isArray(b.items) ? b.items : [];
  if (items.length === 0) {
    res.status(400).json({ error: 'Daftar item PO tidak boleh kosong.' });
    return;
  }

  const created = await withTransaction(async () => {
    const id = genId('po');
    const code = genInvoiceCode('PO-PRG');
    const totalCost = items.reduce((s: number, it: { subtotal: number }) => s + (Number(it.subtotal) || 0), 0);
    const paidAmount = Math.min(totalCost, Math.max(0, Math.round(Number(b.paidAmount) || 0)));
    const paymentStatus = paidAmount >= totalCost ? 'paid' : paidAmount > 0 ? 'partial' : 'unpaid';
    const status = b.status === 'received' ? 'received' : b.status === 'draft' ? 'draft' : 'ordered';
    const supplier = await getDoc<{ name: string; totalPurchased: number; payableBalance: number }>('suppliers', String(b.supplierId));
    const supplierName = clampStr(supplier?.name || b.supplierName || 'Supplier', 120);

    const po = await putDoc('procurements', id, {
      ownerId: 'local',
      code,
      supplierId: String(b.supplierId || ''),
      supplierName,
      status,
      paymentStatus,
      items,
      totalCost,
      paidAmount,
      note: clampStr(b.note, 240),
    });

    if (status === 'received') {
      const unpaid = Math.max(0, totalCost - paidAmount);
      for (const it of items) {
        const prod = await getDoc<{ name: string; stock: number; purchasePrice: number }>('products', String(it.productId));
        if (prod) {
          const qty = Math.max(0, Number(it.quantity) || 0);
          const nextStock = prod.stock + qty;
          await putDoc('products', prod.id, {
            ...prod,
            stock: nextStock,
            purchasePrice: Number(it.unitCost) > 0 ? Math.round(Number(it.unitCost)) : prod.purchasePrice,
          });
          await putDoc('stockMovements', genId('smv'), {
            ownerId: 'local',
            productId: prod.id,
            productName: prod.name,
            movementType: 'procurement',
            quantityChange: qty,
            previousStock: prod.stock,
            newStock: nextStock,
            unitCost: Number(it.unitCost) || prod.purchasePrice,
            note: `Penerimaan PO ${code} — ${supplierName}`,
            referenceCode: code,
            performedBy: req.user!.name,
          });
        }
      }
      if (supplier) {
        await putDoc('suppliers', supplier.id, {
          ...supplier,
          totalPurchased: supplier.totalPurchased + totalCost,
          payableBalance: supplier.payableBalance + unpaid,
        });
      }
      await putDoc('expenses', genId('jrn'), {
        ownerId: 'local',
        entryType: 'procurement',
        referenceCode: code,
        debitAccount: '1200 Inventory (Persediaan Kopi)',
        creditAccount: unpaid > 0 ? '2010 Accounts Payable (Hutang Supplier)' : '1020 Bank BCA / QRIS Operasional',
        category: 'Procurement / Pembelian Stok',
        description: `Penerimaan stok ${code} — ${supplierName}`,
        amount: totalCost,
        paymentMethod: unpaid > 0 ? 'Tempo' : 'Transfer Bank',
        recordedBy: req.user!.name,
      });
      await adjustAccountBalance('1200', totalCost);
      if (paidAmount > 0) await adjustAccountBalance('1020', -paidAmount);
      if (unpaid > 0) await adjustAccountBalance('2010', unpaid);
    }

    await logAudit(req.user!, 'BUAT_PO', 'Pembelian', code, `PO ke ${supplierName} senilai Rp${totalCost.toLocaleString('id-ID')}`);
    return po;
  });

  res.json(created);
}));

app.post('/api/procurements/:id/receive', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const poId = String(req.params.id);
  const result = await withTransaction(async () => {
    const po = await getDoc<{
      code: string;
      status: string;
      supplierId: string;
      supplierName: string;
      items: { productId: string; quantity: number; unitCost: number }[];
      totalCost: number;
      paidAmount: number;
    }>('procurements', poId);
    if (!po || po.status === 'received' || po.status === 'cancelled') return null;

    const updated = await putDoc('procurements', poId, { ...po, status: 'received' });
    const unpaid = Math.max(0, po.totalCost - po.paidAmount);

    for (const it of po.items) {
      const prod = await getDoc<{ name: string; stock: number; purchasePrice: number }>('products', it.productId);
      if (prod) {
        const nextStock = prod.stock + it.quantity;
        await putDoc('products', prod.id, {
          ...prod,
          stock: nextStock,
          purchasePrice: it.unitCost > 0 ? Math.round(it.unitCost) : prod.purchasePrice,
        });
        await putDoc('stockMovements', genId('smv'), {
          ownerId: 'local',
          productId: prod.id,
          productName: prod.name,
          movementType: 'procurement',
          quantityChange: it.quantity,
          previousStock: prod.stock,
          newStock: nextStock,
          unitCost: it.unitCost || prod.purchasePrice,
          note: `Penerimaan PO ${po.code} — ${po.supplierName}`,
          referenceCode: po.code,
          performedBy: req.user!.name,
        });
      }
    }

    const supplier = await getDoc<{ totalPurchased: number; payableBalance: number }>('suppliers', po.supplierId);
    if (supplier) {
      await putDoc('suppliers', supplier.id, {
        ...supplier,
        totalPurchased: supplier.totalPurchased + po.totalCost,
        payableBalance: supplier.payableBalance + unpaid,
      });
    }

    await putDoc('expenses', genId('jrn'), {
      ownerId: 'local',
      entryType: 'procurement',
      referenceCode: po.code,
      debitAccount: '1200 Inventory (Persediaan Kopi)',
      creditAccount: unpaid > 0 ? '2010 Accounts Payable (Hutang Supplier)' : '1020 Bank BCA / QRIS Operasional',
      category: 'Procurement / Pembelian Stok',
      description: `Penerimaan stok ${po.code} — ${po.supplierName}`,
      amount: po.totalCost,
      paymentMethod: unpaid > 0 ? 'Tempo' : 'Transfer Bank',
      recordedBy: req.user!.name,
    });
    await adjustAccountBalance('1200', po.totalCost);
    if (po.paidAmount > 0) await adjustAccountBalance('1020', -po.paidAmount);
    if (unpaid > 0) await adjustAccountBalance('2010', unpaid);

    await logAudit(req.user!, 'TERIMA_PO', 'Pembelian', po.code, `Stok diterima dari ${po.supplierName}`);
    return updated;
  });

  if (!result) {
    res.status(400).json({ error: 'PO tidak ditemukan atau tidak bisa diterima.' });
    return;
  }
  res.json(result);
}));

app.post('/api/procurements/:id/pay', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const poId = String(req.params.id);
  const amount = Math.max(0, Math.round(Number(req.body?.amount) || 0));
  if (amount <= 0) {
    res.status(400).json({ error: 'Nominal pembayaran harus lebih dari 0.' });
    return;
  }
  const result = await withTransaction(async () => {
    const po = await getDoc<{
      code: string;
      supplierId: string;
      supplierName: string;
      totalCost: number;
      paidAmount: number;
    }>('procurements', poId);
    if (!po) return null;

    const newPaid = Math.min(po.totalCost, po.paidAmount + amount);
    const actualPay = newPaid - po.paidAmount;
    const paymentStatus = newPaid >= po.totalCost ? 'paid' : 'partial';
    const updated = await putDoc('procurements', poId, { ...po, paidAmount: newPaid, paymentStatus });

    const supplier = await getDoc<{ payableBalance: number }>('suppliers', po.supplierId);
    if (supplier) {
      await putDoc('suppliers', supplier.id, {
        ...supplier,
        payableBalance: Math.max(0, supplier.payableBalance - actualPay),
      });
    }
    await adjustAccountBalance('2010', -actualPay, true);
    await adjustAccountBalance('1020', -actualPay);
    await putDoc('expenses', genId('jrn'), {
      ownerId: 'local',
      entryType: 'debt_payment',
      referenceCode: po.code,
      debitAccount: '2010 Accounts Payable (Hutang Supplier)',
      creditAccount: '1020 Bank BCA / QRIS Operasional',
      category: 'Pelunasan Hutang Supplier',
      description: `Pembayaran PO ${po.code} ke ${po.supplierName}`,
      amount: actualPay,
      paymentMethod: 'Transfer Bank',
      recordedBy: req.user!.name,
    });
    await logAudit(req.user!, 'BAYAR_PO', 'Pembelian', po.code, `Pembayaran Rp${actualPay.toLocaleString('id-ID')}`);
    return updated;
  });

  if (!result) {
    res.status(404).json({ error: 'PO tidak ditemukan.' });
    return;
  }
  res.json(result);
}));

app.post('/api/procurements/:id/cancel', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const poId = String(req.params.id);
  const po = await getDoc<{ code: string; status: string }>('procurements', poId);
  if (!po || po.status === 'received') {
    res.status(400).json({ error: 'PO tidak dapat dibatalkan.' });
    return;
  }
  const updated = await putDoc('procurements', poId, { ...po, status: 'cancelled' });
  await logAudit(req.user!, 'BATAL_PO', 'Pembelian', po.code, 'PO dibatalkan');
  res.json(updated);
}));

// --- Customers ---
app.post('/api/customers', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const b = req.body || {};
  const id = b.id || genId('cus');
  const existing = b.id ? await getDoc<Record<string, unknown>>('customers', String(b.id)) : null;

  const parseCoord = (val: unknown, min: number, max: number): number | null => {
    if (val === null || val === undefined || val === '') return null;
    const n = Number(val);
    if (!Number.isFinite(n) || n < min || n > max) return null;
    return Number(n.toFixed(6));
  };

  const nextLat =
    b.latitude !== undefined ? parseCoord(b.latitude, -90, 90) : (existing?.latitude as number | null) ?? null;
  const nextLng =
    b.longitude !== undefined ? parseCoord(b.longitude, -180, 180) : (existing?.longitude as number | null) ?? null;

  const rawPhoto =
    b.storePhotoUrl !== undefined
      ? String(b.storePhotoUrl || '').trim()
      : String(existing?.storePhotoUrl || '');
  const safePhoto =
    !rawPhoto
      ? ''
      : rawPhoto.startsWith('data:image/') ||
          rawPhoto.startsWith('https://') ||
          rawPhoto.startsWith('http://') ||
          rawPhoto.startsWith('/')
        ? rawPhoto.slice(0, 900_000)
        : '';

  let nextMapsUrl =
    b.mapsUrl !== undefined
      ? clampStr(b.mapsUrl, 500)
      : String(existing?.mapsUrl || '');
  if (!nextMapsUrl && nextLat !== null && nextLng !== null) {
    nextMapsUrl = `https://www.google.com/maps?q=${nextLat},${nextLng}`;
  }

  const locationChanged =
    safePhoto !== String(existing?.storePhotoUrl || '') ||
    nextMapsUrl !== String(existing?.mapsUrl || '') ||
    nextLat !== ((existing?.latitude as number | null) ?? null) ||
    nextLng !== ((existing?.longitude as number | null) ?? null);

  const locationUpdatedAt = locationChanged
    ? nowIso()
    : String(existing?.locationUpdatedAt || '');
  const locationUpdatedBy = locationChanged
    ? req.user!.name
    : String(existing?.locationUpdatedBy || '');

  const saved = await putDoc('customers', id, {
    ownerId: 'local',
    name: clampStr(b.name ?? existing?.name, 120),
    group: ['umum', 'warkop', 'reseller', 'kafe'].includes(b.group)
      ? b.group
      : (existing?.group as string) || 'umum',
    phone: clampStr(b.phone ?? existing?.phone, 32),
    address: clampStr(b.address ?? existing?.address, 240),
    district: clampStr(b.district ?? existing?.district, 60),
    storePhotoUrl: safePhoto,
    mapsUrl: nextMapsUrl,
    latitude: nextLat,
    longitude: nextLng,
    locationUpdatedAt,
    locationUpdatedBy,
    points: Math.max(0, Number(b.points ?? existing?.points) || 0),
    walletBalance: Math.max(0, Number(b.walletBalance ?? existing?.walletBalance) || 0),
    totalSpent: Math.max(0, Number(b.totalSpent ?? existing?.totalSpent) || 0),
    debtBalance: Math.max(0, Number(b.debtBalance ?? existing?.debtBalance) || 0),
  });

  if (locationChanged) {
    await logAudit(
      req.user!,
      existing ? 'UPDATE_LOKASI_TOKO' : 'TAMBAH_PELANGGAN',
      'Pelanggan',
      String(saved.name),
      `Memperbarui foto/lokasi Maps toko${nextLat !== null && nextLng !== null ? ` (${nextLat}, ${nextLng})` : ''}`
    );
  }
  res.json(saved);
}));

app.delete('/api/customers/:id', requireAuth, asyncHandler(async (req, res) => {
  await deleteDoc('customers', String(req.params.id));
  res.json({ ok: true });
}));

app.post('/api/customers/:id/wallet', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const customerId = String(req.params.id);
  const deltaWallet = Math.round(Number(req.body?.deltaWallet) || 0);
  const deltaPoints = Math.round(Number(req.body?.deltaPoints) || 0);
  const note = clampStr(req.body?.note, 200);

  const updated = await withTransaction(async () => {
    const cust = await getDoc<{ name: string; walletBalance: number; points: number }>('customers', customerId);
    if (!cust) return null;
    const saved = await putDoc('customers', customerId, {
      ...cust,
      walletBalance: Math.max(0, cust.walletBalance + deltaWallet),
      points: Math.max(0, cust.points + deltaPoints),
    });
    await logAudit(
      req.user!,
      'UBAH_WALLET_POIN',
      'Pelanggan',
      cust.name,
      `${note} (Wallet ${deltaWallet >= 0 ? '+' : ''}${deltaWallet}, Poin ${deltaPoints >= 0 ? '+' : ''}${deltaPoints})`
    );
    return saved;
  });

  if (!updated) {
    res.status(404).json({ error: 'Pelanggan tidak ditemukan.' });
    return;
  }
  res.json(updated);
}));

// --- Coupons ---
app.post('/api/coupons', requireAuth, asyncHandler(async (req, res) => {
  const b = req.body || {};
  const id = b.id || genId('cpn');
  const saved = await putDoc('coupons', id, {
    ownerId: 'local',
    code: clampStr(String(b.code || '').toUpperCase(), 32),
    name: clampStr(b.name, 100),
    discountType: b.discountType === 'fixed' ? 'fixed' : 'percent',
    value: Math.max(0, Number(b.value) || 0),
    minPurchase: Math.max(0, Number(b.minPurchase) || 0),
    maxDiscount: Math.max(0, Number(b.maxDiscount) || 0),
    usageCount: Math.max(0, Number(b.usageCount) || 0),
    maxUsage: Math.max(1, Number(b.maxUsage) || 100),
    active: b.active !== false,
  });
  res.json(saved);
}));

app.delete('/api/coupons/:id', requireAuth, asyncHandler(async (req, res) => {
  await deleteDoc('coupons', String(req.params.id));
  res.json({ ok: true });
}));

// --- Orders Checkout (Atomic Transaction + Bug Fixes) ---
app.post('/api/orders/checkout', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const input = req.body || {};
  const rawItems = Array.isArray(input.items) ? input.items : [];
  if (rawItems.length === 0) {
    res.status(400).json({ error: 'Keranjang belanja kosong.' });
    return;
  }

  const createdOrder = await withTransaction(async () => {
    const resumeOrderId = input.resumeOrderId ? String(input.resumeOrderId) : null;
    const existingHeld = resumeOrderId ? await getDoc<{ code: string; status: string }>('orders', resumeOrderId) : null;
    const orderId = existingHeld ? existingHeld.id : genId('ord');
    const code = existingHeld ? existingHeld.code : genInvoiceCode('INV-PRG');
    const holdOnly = Boolean(input.holdOnly);

    const orderItems = await Promise.all(
      rawItems.slice(0, 50).map(async (ci: {
        product: { id: string; sku: string; name: string; unitSymbol: string; purchasePrice: number; taxRate: number };
        quantity: number;
        unitPrice: number;
        discount: number;
      }) => {
        const freshProd = await getDoc<{ sku: string; name: string; unitSymbol: string; purchasePrice: number; taxRate: number }>(
          'products',
          ci.product.id
        );
        const purchasePrice = freshProd ? freshProd.purchasePrice : Number(ci.product.purchasePrice) || 0;
        const qty = Math.max(1, Number(ci.quantity) || 1);
        const unitPrice = Math.max(0, Math.round(Number(ci.unitPrice) || 0));
        const discount = Math.max(0, Math.round(Number(ci.discount) || 0));
        return {
          productId: ci.product.id,
          sku: freshProd?.sku || ci.product.sku,
          name: freshProd?.name || ci.product.name,
          unitSymbol: freshProd?.unitSymbol || ci.product.unitSymbol,
          quantity: qty,
          unitPrice,
          purchasePrice,
          discount,
          taxRate: freshProd?.taxRate ?? ci.product.taxRate ?? 0,
          subtotal: Math.max(0, unitPrice * qty - discount),
        };
      })
    );

    const cogsTotal = orderItems.reduce((s: number, it: { purchasePrice: number; quantity: number }) => s + it.purchasePrice * it.quantity, 0);
    const now = nowIso();
    const rawPayments = Array.isArray(input.payments) ? input.payments : [];
    const payments = holdOnly
      ? []
      : rawPayments
          .filter((p: { amount: number }) => Number(p.amount) > 0)
          .slice(0, 5)
          .map((p: { method: string; amount: number; note?: string }) => ({
            method: p.method,
            amount: Math.round(Number(p.amount) || 0),
            note: clampStr(p.note || '', 120),
            paidAt: now,
          }));

    const grandTotal = Math.max(0, Math.round(Number(input.grandTotal) || 0));
    const taxAmount = Math.max(0, Math.round(Number(input.taxAmount) || 0));
    const totalTendered = payments.reduce((s: number, p: { amount: number }) => s + p.amount, 0);
    const nonDebtPaid = payments
      .filter((p: { method: string }) => p.method !== 'Tempo / Piutang')
      .reduce((s: number, p: { amount: number }) => s + p.amount, 0);

    const effectivePaid = holdOnly ? 0 : Math.min(grandTotal, nonDebtPaid);
    const changeAmount = holdOnly ? 0 : Math.max(0, nonDebtPaid - grandTotal);
    const dueAmount = holdOnly ? grandTotal : Math.max(0, grandTotal - effectivePaid);
    const paymentStatus = holdOnly ? 'unpaid' : dueAmount <= 0 ? 'paid' : effectivePaid > 0 ? 'partial' : 'unpaid';
    const status = holdOnly ? 'hold' : 'completed';

    const openReg = await findOpenRegister();
    const customerId = input.customer?.id ? String(input.customer.id) : '';
    const freshCustomer = customerId
      ? await getDoc<{ name: string; address: string; points: number; walletBalance: number; totalSpent: number; debtBalance: number }>(
          'customers',
          customerId
        )
      : null;

    const orderPayload = {
      ownerId: 'local',
      code,
      orderType: input.orderType || 'pickup',
      status,
      paymentStatus,
      customerId,
      customerName: clampStr(freshCustomer?.name || input.customer?.name || 'Pelanggan Umum', 120),
      customerGroup: input.customerGroup || 'umum',
      items: orderItems,
      subtotal: Math.round(Number(input.subtotal) || 0),
      itemDiscountTotal: Math.round(Number(input.itemDiscountTotal) || 0),
      orderDiscount: Math.round(Number(input.orderDiscount) || 0),
      couponCode: clampStr(input.coupon?.code || '', 32),
      couponDiscount: Math.round(Number(input.couponDiscount) || 0),
      taxAmount,
      shippingFee: Math.round(Number(input.shippingFee) || 0),
      grandTotal,
      cogsTotal: Math.round(cogsTotal),
      paidAmount: Math.round(effectivePaid),
      changeAmount: Math.round(changeAmount),
      dueAmount: Math.round(dueAmount),
      refundedAmount: 0,
      payments,
      registerId: openReg?.id || '',
      cashierName: req.user!.name,
      deliveryAddress: clampStr(input.deliveryAddress || freshCustomer?.address || '', 240),
      note: clampStr(
        input.note || (totalTendered > grandTotal ? `Bayar Rp${totalTendered.toLocaleString('id-ID')}` : ''),
        240
      ),
    };

    // Always write full updated payload (fixes held-order resume losing edited items/totals!)
    const savedOrder = await putDoc('orders', orderId, orderPayload);

    if (!holdOnly) {
      // 1. Atomic stock deduction & movements
      for (const item of orderItems) {
        const prod = await getDoc<{ name: string; stock: number; purchasePrice: number }>('products', item.productId);
        if (prod) {
          const nextStock = Math.max(0, prod.stock - item.quantity);
          await putDoc('products', prod.id, { ...prod, stock: nextStock });
          await putDoc('stockMovements', genId('smv'), {
            ownerId: 'local',
            productId: prod.id,
            productName: clampStr(prod.name, 120),
            movementType: 'sale',
            quantityChange: -item.quantity,
            previousStock: prod.stock,
            newStock: nextStock,
            unitCost: prod.purchasePrice,
            note: `Penjualan POS ${code}`,
            referenceCode: code,
            performedBy: req.user!.name,
          });
        }
      }

      // 2. Coupon usage
      if (input.coupon?.id) {
        const freshCpn = await getDoc<{ usageCount: number }>('coupons', String(input.coupon.id));
        if (freshCpn) {
          await putDoc('coupons', freshCpn.id, { ...freshCpn, usageCount: freshCpn.usageCount + 1 });
        }
      }

      // 3. Customer loyalty, wallet, totalSpent & debtBalance
      const walletUsed = payments
        .filter((p: { method: string }) => p.method === 'Deposit Wallet')
        .reduce((s: number, p: { amount: number }) => s + p.amount, 0);

      if (freshCustomer) {
        const settings = await getDoc<{ pointsPerRupiah?: number }>('settings', 'main');
        const pointsDivisor = Math.max(1000, Number(settings?.pointsPerRupiah) || 10000);
        const earnedPoints = Math.floor(grandTotal / pointsDivisor);
        await putDoc('customers', freshCustomer.id, {
          ...freshCustomer,
          points: freshCustomer.points + earnedPoints,
          walletBalance: Math.max(0, freshCustomer.walletBalance - walletUsed),
          totalSpent: freshCustomer.totalSpent + grandTotal,
          debtBalance: freshCustomer.debtBalance + dueAmount,
        });
      }

      // 4. Cash Register (FIX: Deposit Wallet excluded from nonCashReceived!)
      const cashReceived = Math.max(
        0,
        payments
          .filter((p: { method: string }) => p.method === 'Tunai')
          .reduce((s: number, p: { amount: number }) => s + p.amount, 0) - changeAmount
      );
      const nonCashReceived = payments
        .filter((p: { method: string }) => p.method !== 'Tunai' && p.method !== 'Tempo / Piutang' && p.method !== 'Deposit Wallet')
        .reduce((s: number, p: { amount: number }) => s + p.amount, 0);

      if (openReg) {
        const reg = openReg as Record<string, unknown> & {
          id: string;
          openingBalance: number;
          cashSales: number;
          nonCashSales: number;
          cashIn: number;
          cashOut: number;
          movements: unknown[];
        };
        const nextCashSales = (Number(reg.cashSales) || 0) + cashReceived;
        const nextNonCashSales = (Number(reg.nonCashSales) || 0) + nonCashReceived;
        const nextExpected =
          (Number(reg.openingBalance) || 0) + nextCashSales + (Number(reg.cashIn) || 0) - (Number(reg.cashOut) || 0);
        const existingMovs = Array.isArray(reg.movements) ? reg.movements : [];
        const nextMovements = [
          ...existingMovs,
          ...(cashReceived > 0
            ? [{ id: genId('rm'), type: 'sale_cash', amount: cashReceived, note: `Penjualan ${code} (Tunai)`, timestamp: now }]
            : []),
          ...(nonCashReceived > 0
            ? [{ id: genId('rm'), type: 'sale_noncash', amount: nonCashReceived, note: `Penjualan ${code} (Non-Tunai)`, timestamp: now }]
            : []),
        ].slice(-100);

        await putDoc('registers', reg.id, {
          ...reg,
          cashSales: nextCashSales,
          nonCashSales: nextNonCashSales,
          expectedBalance: nextExpected,
          movements: nextMovements,
        });
      }

      // 5. Accounting Journal & COA (FIX: Revenue excludes tax; Deposit Wallet does not inflate Bank)
      const netRevenue = Math.max(0, grandTotal - taxAmount);
      await putDoc('expenses', genId('jrn'), {
        ownerId: 'local',
        entryType: 'sales_revenue',
        referenceCode: code,
        debitAccount:
          dueAmount > 0
            ? '1100 Accounts Receivable (Piutang)'
            : cashReceived >= nonCashReceived
            ? '1010 Cash on Hand (Kas Prigen)'
            : '1020 Bank BCA / QRIS Operasional',
        creditAccount: '4010 Sales Revenue (Penjualan Kopi)',
        category: 'Sales Revenue',
        description: `Penjualan ${code} — ${orderPayload.customerName} (${orderItems.length} item)`,
        amount: netRevenue,
        paymentMethod: payments.map((p: { method: string }) => p.method).join(' + ') || 'Tempo',
        recordedBy: req.user!.name,
      });

      if (cashReceived > 0) await adjustAccountBalance('1010', cashReceived);
      if (nonCashReceived > 0) await adjustAccountBalance('1020', nonCashReceived);
      if (dueAmount > 0) await adjustAccountBalance('1100', dueAmount);
      if (cogsTotal > 0) await adjustAccountBalance('1200', -cogsTotal, true);
      if (netRevenue > 0) await adjustAccountBalance('4010', netRevenue);
      if (cogsTotal > 0) await adjustAccountBalance('5010', cogsTotal);
      if (taxAmount > 0) await adjustAccountBalance('2100', taxAmount);
    }

    await logAudit(
      req.user!,
      holdOnly ? 'HOLD_ORDER' : 'CHECKOUT_POS',
      'Kasir POS',
      code,
      `${holdOnly ? 'Ditahan' : 'Transaksi selesai'} senilai Rp${grandTotal.toLocaleString('id-ID')} (${orderPayload.customerName})`
    );

    return savedOrder;
  });

  res.json(createdOrder);
}));

app.post('/api/orders/:id/payment', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const orderId = String(req.params.id);
  const method = String(req.body?.method || 'Tunai');
  const amount = Math.max(0, Math.round(Number(req.body?.amount) || 0));
  const note = clampStr(req.body?.note || 'Pelunasan piutang', 120);
  if (amount <= 0) {
    res.status(400).json({ error: 'Nominal pembayaran harus lebih dari 0.' });
    return;
  }

  const updated = await withTransaction(async () => {
    const order = await getDoc<{
      code: string;
      customerId: string;
      customerName: string;
      grandTotal: number;
      paidAmount: number;
      dueAmount: number;
      payments: { method: string; amount: number; note: string; paidAt: string }[];
    }>('orders', orderId);
    if (!order || order.dueAmount <= 0) return null;

    const pay = Math.min(order.dueAmount, amount);
    const newPaid = order.paidAmount + pay;
    const newDue = Math.max(0, order.dueAmount - pay);
    const paymentStatus = newDue <= 0 ? 'paid' : 'partial';
    const now = nowIso();
    const nextPayments = [...(order.payments || []), { method, amount: pay, note, paidAt: now }];

    const saved = await putDoc('orders', orderId, {
      ...order,
      paidAmount: newPaid,
      dueAmount: newDue,
      paymentStatus,
      payments: nextPayments,
    });

    if (order.customerId) {
      const cust = await getDoc<{ debtBalance: number }>('customers', order.customerId);
      if (cust) {
        await putDoc('customers', cust.id, { ...cust, debtBalance: Math.max(0, cust.debtBalance - pay) });
      }
    }

    const openReg = await findOpenRegister();
    if (openReg && method === 'Tunai') {
      const reg = openReg as Record<string, unknown> & {
        id: string;
        openingBalance: number;
        cashSales: number;
        cashIn: number;
        cashOut: number;
        movements: unknown[];
      };
      const nextCash = (Number(reg.cashSales) || 0) + pay;
      await putDoc('registers', reg.id, {
        ...reg,
        cashSales: nextCash,
        expectedBalance: (Number(reg.openingBalance) || 0) + nextCash + (Number(reg.cashIn) || 0) - (Number(reg.cashOut) || 0),
        movements: [
          ...(Array.isArray(reg.movements) ? reg.movements : []),
          { id: genId('rm'), type: 'sale_cash', amount: pay, note: `Pelunasan ${order.code}`, timestamp: now },
        ].slice(-100),
      });
    }

    await putDoc('expenses', genId('jrn'), {
      ownerId: 'local',
      entryType: 'debt_payment',
      referenceCode: order.code,
      debitAccount: method === 'Tunai' ? '1010 Cash on Hand (Kas Prigen)' : '1020 Bank BCA / QRIS Operasional',
      creditAccount: '1100 Accounts Receivable (Piutang)',
      category: 'Pelunasan Piutang Pelanggan',
      description: `Cicilan/Pelunasan ${order.code} — ${order.customerName}`,
      amount: pay,
      paymentMethod: method,
      recordedBy: req.user!.name,
    });

    await adjustAccountBalance('1100', -pay, true);
    await adjustAccountBalance(method === 'Tunai' ? '1010' : '1020', pay);

    await logAudit(req.user!, 'PELUNASAN_PIUTANG', 'Pesanan', order.code, `Terima Rp${pay.toLocaleString('id-ID')} (${method})`);
    return saved;
  });

  if (!updated) {
    res.status(400).json({ error: 'Pesanan tidak ditemukan atau sudah lunas.' });
    return;
  }
  res.json(updated);
}));

app.post('/api/orders/:id/refund', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const orderId = String(req.params.id);
  const rawReturnedItems = Array.isArray(req.body?.returnedItems)
    ? (req.body.returnedItems as { productId: string; quantity: number }[]).filter(
        (it) => it && it.productId && Number(it.quantity) > 0
      )
    : [];
  const manualRefundAmount = Math.max(0, Math.round(Number(req.body?.refundAmount) || 0));
  const rawCondition = String(req.body?.returnCondition || '');
  const returnCondition: 'resellable' | 'damaged' =
    rawCondition === 'damaged' || rawCondition === 'resellable'
      ? rawCondition
      : req.body?.restock
        ? 'resellable'
        : 'damaged';
  const reason = clampStr(
    req.body?.reason || (returnCondition === 'damaged' ? 'Retur barang rusak kemasan / expired' : 'Retur barang layak jual'),
    160
  );

  if (rawReturnedItems.length === 0 && manualRefundAmount <= 0) {
    res.status(400).json({ error: 'Pilih minimal 1 item retur atau masukkan nominal refund lebih dari 0.' });
    return;
  }

  const updated = await withTransaction(async () => {
    const order = await getDoc<{
      code: string;
      status: string;
      customerId: string;
      customerName: string;
      grandTotal: number;
      cogsTotal: number;
      paidAmount: number;
      dueAmount: number;
      refundedAmount: number;
      note: string;
      items: {
        productId: string;
        sku: string;
        name: string;
        unitSymbol: string;
        quantity: number;
        returnedQty?: number;
        unitPrice: number;
        purchasePrice: number;
        discount: number;
        taxRate: number;
        subtotal: number;
      }[];
    }>('orders', orderId);
    if (!order || order.status === 'refunded') return null;

    const maxRefundable = Math.max(0, order.grandTotal - order.refundedAmount);
    if (maxRefundable <= 0) return null;

    let computedRefundFromItems = 0;
    let returnedCogs = 0;
    const processedReturns: { productId: string; name: string; quantity: number; purchasePrice: number }[] = [];

    const nextItems = order.items.map((item) => {
      const reqItem = rawReturnedItems.find((r) => r.productId === item.productId);
      if (!reqItem) return item;
      const alreadyReturned = Math.max(0, Number(item.returnedQty) || 0);
      const remainingQty = Math.max(0, item.quantity - alreadyReturned);
      const qtyToReturn = Math.min(remainingQty, Math.max(0, Math.round(Number(reqItem.quantity) || 0)));
      if (qtyToReturn <= 0) return item;

      const unitNet = item.quantity > 0 ? item.subtotal / item.quantity : item.unitPrice;
      const taxMultiplier = 1 + (Number(item.taxRate) || 0) / 100;
      computedRefundFromItems += Math.round(unitNet * qtyToReturn * taxMultiplier);
      returnedCogs += Math.round((Number(item.purchasePrice) || 0) * qtyToReturn);
      processedReturns.push({
        productId: item.productId,
        name: item.name,
        quantity: qtyToReturn,
        purchasePrice: Number(item.purchasePrice) || 0,
      });

      return { ...item, returnedQty: alreadyReturned + qtyToReturn };
    });

    const requestedRefund = manualRefundAmount > 0 ? manualRefundAmount : computedRefundFromItems;
    const actualRefund = Math.min(maxRefundable, Math.max(0, requestedRefund));
    if (actualRefund <= 0) return null;

    // Fallback prorated COGS when refunding by manual amount without item breakdown
    if (processedReturns.length === 0 && order.grandTotal > 0 && order.cogsTotal > 0) {
      const remainingBase = Math.max(1, order.grandTotal - order.refundedAmount);
      const ratio = Math.min(1, actualRefund / remainingBase);
      returnedCogs = Math.round(order.cogsTotal * ratio);
    }
    returnedCogs = Math.min(order.cogsTotal, Math.max(0, returnedCogs));

    const totalRefund = order.refundedAmount + actualRefund;
    const allItemsReturned = nextItems.every((it) => (Number(it.returnedQty) || 0) >= it.quantity);
    const isFull = totalRefund >= order.grandTotal || (processedReturns.length > 0 && allItemsReturned);

    // Reduce remaining dueAmount (Piutang Dagang) FIRST, then refund cash for the paid portion
    const debtReduced = Math.min(order.dueAmount, actualRefund);
    const cashReturned = Math.max(0, actualRefund - debtReduced);
    const nextDue = Math.max(0, order.dueAmount - debtReduced);
    const nextPaymentStatus = nextDue <= 0 ? (order.paidAmount > 0 ? 'paid' : 'unpaid') : 'partial';
    const nextCogsTotal = Math.max(0, order.cogsTotal - returnedCogs);

    const conditionLabel = returnCondition === 'damaged' ? 'Rusak/Expired' : 'Layak Jual';
    const saved = await putDoc('orders', orderId, {
      ...order,
      items: nextItems,
      status: isFull ? 'refunded' : 'partial_refund',
      refundedAmount: totalRefund,
      cogsTotal: nextCogsTotal,
      dueAmount: nextDue,
      paymentStatus: nextPaymentStatus,
      note: clampStr(`${order.note ? order.note + ' | ' : ''}Retur (${conditionLabel}): ${reason}`, 240),
    });

    // Reverse customer debt & totalSpent
    if (order.customerId) {
      const cust = await getDoc<{ debtBalance: number; totalSpent: number }>('customers', order.customerId);
      if (cust) {
        await putDoc('customers', cust.id, {
          ...cust,
          debtBalance: Math.max(0, cust.debtBalance - debtReduced),
          totalSpent: Math.max(0, cust.totalSpent - actualRefund),
        });
      }
    }

    // Handle physical items: resellable -> restock + Inventory debit; damaged/expired -> write-off + Shrinkage Expense
    const itemsToProcess =
      processedReturns.length > 0
        ? processedReturns
        : isFull
          ? order.items.map((it) => ({
              productId: it.productId,
              name: it.name,
              quantity: Math.max(0, it.quantity - (Number(it.returnedQty) || 0)),
              purchasePrice: Number(it.purchasePrice) || 0,
            }))
          : [];

    if (returnCondition === 'resellable') {
      for (const item of itemsToProcess) {
        if (item.quantity <= 0) continue;
        const prod = await getDoc<{ name: string; stock: number; purchasePrice: number }>('products', item.productId);
        if (prod) {
          const nextStock = prod.stock + item.quantity;
          await putDoc('products', prod.id, { ...prod, stock: nextStock });
          await putDoc('stockMovements', genId('smv'), {
            ownerId: 'local',
            productId: prod.id,
            productName: clampStr(prod.name, 120),
            movementType: 'refund',
            quantityChange: item.quantity,
            previousStock: prod.stock,
            newStock: nextStock,
            unitCost: prod.purchasePrice,
            note: `Retur Layak Jual ${order.code}: ${reason}`,
            referenceCode: order.code,
            performedBy: req.user!.name,
          });
        }
      }
      if (returnedCogs > 0) {
        await adjustAccountBalance('1200', returnedCogs);
        await adjustAccountBalance('5010', -returnedCogs, true);
      }
    } else {
      // Damaged / Expired return: do NOT return to sellable stock; record shrinkage loss in P&L
      for (const item of itemsToProcess) {
        if (item.quantity <= 0) continue;
        const prod = await getDoc<{ name: string; stock: number; purchasePrice: number }>('products', item.productId);
        if (prod) {
          await putDoc('stockMovements', genId('smv'), {
            ownerId: 'local',
            productId: prod.id,
            productName: clampStr(prod.name, 120),
            movementType: 'damaged',
            quantityChange: 0,
            previousStock: prod.stock,
            newStock: prod.stock,
            unitCost: item.purchasePrice || prod.purchasePrice,
            note: `Retur Rusak/Expired (${item.quantity} unit tidak masuk stok) ${order.code}: ${reason}`,
            referenceCode: order.code,
            performedBy: req.user!.name,
          });
        }
      }
      if (returnedCogs > 0) {
        await adjustAccountBalance('5010', -returnedCogs, true);
        await adjustAccountBalance('6040', returnedCogs);
        await putDoc('expenses', genId('jrn'), {
          ownerId: 'local',
          entryType: 'shrinkage',
          referenceCode: order.code,
          debitAccount: '6040 Beban Kerusakan & Expired (Shrinkage)',
          creditAccount: '5010 Harga Pokok Penjualan / HPP (COGS)',
          category: 'Retur Rusak / Expired',
          description: `Kerugian HPP retur ${order.code} — ${order.customerName} (${reason})`,
          amount: returnedCogs,
          paymentMethod: debtReduced > 0 ? 'Potong Piutang & Write-off' : 'Refund & Write-off',
          recordedBy: req.user!.name,
        });
      }
    }

    // Reverse Revenue & Receivable / Cash
    await adjustAccountBalance('4010', -actualRefund, true);
    if (debtReduced > 0) await adjustAccountBalance('1100', -debtReduced, true);
    if (cashReturned > 0) {
      await adjustAccountBalance('1010', -cashReturned);
      const openReg = await findOpenRegister();
      if (openReg) {
        const reg = openReg as Record<string, unknown> & {
          id: string;
          openingBalance: number;
          cashSales: number;
          cashIn: number;
          cashOut: number;
          movements: unknown[];
        };
        const nextCashOut = (Number(reg.cashOut) || 0) + cashReturned;
        await putDoc('registers', reg.id, {
          ...reg,
          cashOut: nextCashOut,
          expectedBalance: (Number(reg.openingBalance) || 0) + (Number(reg.cashSales) || 0) + (Number(reg.cashIn) || 0) - nextCashOut,
          movements: [
            ...(Array.isArray(reg.movements) ? reg.movements : []),
            { id: genId('rm'), type: 'cash_out', amount: cashReturned, note: `Refund ${order.code}`, timestamp: nowIso() },
          ].slice(-100),
        });
      }
    }

    await putDoc('expenses', genId('jrn'), {
      ownerId: 'local',
      entryType: 'cash_adjustment',
      referenceCode: order.code,
      debitAccount: '4010 Penjualan Kopi (Sales Revenue)',
      creditAccount: debtReduced > 0 && cashReturned === 0 ? '1100 Piutang Usaha (Accounts Receivable)' : '1010 Kas Operasional (Cash on Hand)',
      category: `Retur Penjualan (${conditionLabel})`,
      description: `Retur ${order.code} — ${order.customerName} (${reason})`,
      amount: actualRefund,
      paymentMethod: cashReturned > 0 ? (debtReduced > 0 ? 'Potong Piutang + Tunai' : 'Tunai') : 'Potong Piutang',
      recordedBy: req.user!.name,
    });

    await logAudit(
      req.user!,
      'REFUND_ORDER',
      'Pesanan',
      order.code,
      `Retur Rp${actualRefund.toLocaleString('id-ID')} [${conditionLabel}] (Potong Piutang Rp${debtReduced.toLocaleString('id-ID')}, HPP Rugi Rp${(returnCondition === 'damaged' ? returnedCogs : 0).toLocaleString('id-ID')})`
    );
    return saved;
  });

  if (!updated) {
    res.status(400).json({ error: 'Pesanan tidak dapat di-refund.' });
    return;
  }
  res.json(updated);
}));

app.delete('/api/orders/:id', requireAuth, asyncHandler(async (req, res) => {
  const order = await getDoc<{ status: string }>('orders', String(req.params.id));
  if (!order || order.status !== 'hold') {
    res.status(400).json({ error: 'Hanya pesanan berstatus Hold yang dapat dihapus.' });
    return;
  }
  await deleteDoc('orders', String(req.params.id));
  res.json({ ok: true });
}));

// --- Cash Registers ---
app.post('/api/registers/open', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const b = req.body || {};
  const openingBalance = Math.max(0, Math.round(Number(b.openingBalance) || 0));
  const saved = await putDoc('registers', genId('reg'), {
    ownerId: 'local',
    name: clampStr(b.name || 'Shift Kasir', 80),
    branch: clampStr(b.branch || req.user!.branch || 'Prigen (Pusat)', 60),
    status: 'open',
    cashierName: req.user!.name,
    openingBalance,
    cashSales: 0,
    nonCashSales: 0,
    cashIn: 0,
    cashOut: 0,
    expectedBalance: openingBalance,
    closingBalance: 0,
    discrepancy: 0,
    note: clampStr(b.note, 240),
    movements: [],
  });
  await logAudit(req.user!, 'BUKA_SHIFT_KASIR', 'Cash Register', String(saved.name), `Modal awal Rp${openingBalance.toLocaleString('id-ID')}`);
  res.json(saved);
}));

app.post('/api/registers/:id/movement', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const regId = String(req.params.id);
  const type = req.body?.type === 'cash_out' ? 'cash_out' : 'cash_in';
  const amount = Math.max(0, Math.round(Number(req.body?.amount) || 0));
  const note = clampStr(req.body?.note, 140);
  if (amount <= 0) {
    res.status(400).json({ error: 'Nominal harus lebih dari 0.' });
    return;
  }

  const updated = await withTransaction(async () => {
    const reg = await getDoc<{
      name: string;
      status: string;
      openingBalance: number;
      cashSales: number;
      cashIn: number;
      cashOut: number;
      movements: unknown[];
    }>('registers', regId);
    if (!reg || reg.status !== 'open') return null;

    const nextCashIn = reg.cashIn + (type === 'cash_in' ? amount : 0);
    const nextCashOut = reg.cashOut + (type === 'cash_out' ? amount : 0);
    const nextExpected = reg.openingBalance + reg.cashSales + nextCashIn - nextCashOut;
    const saved = await putDoc('registers', regId, {
      ...reg,
      cashIn: nextCashIn,
      cashOut: nextCashOut,
      expectedBalance: nextExpected,
      movements: [
        ...(Array.isArray(reg.movements) ? reg.movements : []),
        { id: genId('rm'), type, amount, note, timestamp: nowIso() },
      ].slice(-100),
    });
    await logAudit(req.user!, type === 'cash_in' ? 'CASH_IN' : 'CASH_OUT', 'Cash Register', reg.name, `Rp${amount.toLocaleString('id-ID')} — ${note}`);
    return saved;
  });

  if (!updated) {
    res.status(400).json({ error: 'Shift kasir tidak ditemukan atau sudah ditutup.' });
    return;
  }
  res.json(updated);
}));

app.post('/api/registers/:id/close', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const regId = String(req.params.id);
  const closingBalance = Math.max(0, Math.round(Number(req.body?.closingBalance) || 0));
  const note = clampStr(req.body?.note, 240);

  const updated = await withTransaction(async () => {
    const reg = await getDoc<{
      name: string;
      status: string;
      openingBalance: number;
      cashSales: number;
      cashIn: number;
      cashOut: number;
      note: string;
    }>('registers', regId);
    if (!reg || reg.status !== 'open') return null;

    const expected = reg.openingBalance + reg.cashSales + reg.cashIn - reg.cashOut;
    const discrepancy = closingBalance - expected;
    const saved = await putDoc('registers', regId, {
      ...reg,
      status: 'closed',
      expectedBalance: expected,
      closingBalance,
      discrepancy,
      note: note || reg.note,
    });
    await logAudit(
      req.user!,
      'TUTUP_SHIFT_KASIR',
      'Cash Register',
      reg.name,
      `Saldo fisik Rp${closingBalance.toLocaleString('id-ID')} (Selisih Rp${discrepancy.toLocaleString('id-ID')})`
    );
    return saved;
  });

  if (!updated) {
    res.status(400).json({ error: 'Shift kasir tidak ditemukan atau sudah ditutup.' });
    return;
  }
  res.json(updated);
}));

// --- Taxes & Accounts & Expenses ---
app.post('/api/taxes', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const b = req.body || {};
  const id = b.id || genId('tax');
  const saved = await putDoc('taxes', id, {
    ownerId: 'local',
    name: clampStr(b.name, 80),
    rate: Math.min(100, Math.max(0, Number(b.rate) || 0)),
    taxType: b.taxType === 'inclusive' ? 'inclusive' : 'exclusive',
    active: b.active !== false,
  });
  res.json(saved);
}));

app.delete('/api/taxes/:id', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  await deleteDoc('taxes', String(req.params.id));
  res.json({ ok: true });
}));

app.post(
  '/api/accounts/init-defaults',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req: AuthedRequest, res) => {
    const result = await ensureDefaultCoaAndTaxes();
    await logAudit(
      req.user!,
      'INIT_COA_STANDAR',
      'Akuntansi',
      'Chart of Accounts',
      `Menambahkan ${result.addedAccounts} akun COA standar & ${result.addedTaxes} aturan pajak`
    );
    res.json(result);
  })
);

app.post('/api/accounts', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  const b = req.body || {};
  const id = b.id || genId('acc');
  const saved = await putDoc('accounts', id, {
    ownerId: 'local',
    code: clampStr(b.code, 20),
    name: clampStr(b.name, 100),
    accountType: b.accountType || 'Expense',
    balance: Math.round(Number(b.balance) || 0),
  });
  res.json(saved);
}));

app.delete('/api/accounts/:id', requireAuth, requireAdmin, asyncHandler(async (req, res) => {
  await deleteDoc('accounts', String(req.params.id));
  res.json({ ok: true });
}));

app.post('/api/expenses', requireAuth, asyncHandler(async (req: AuthedRequest, res) => {
  const b = req.body || {};
  const amount = Math.max(0, Math.round(Number(b.amount) || 0));
  if (amount <= 0) {
    res.status(400).json({ error: 'Nominal pengeluaran harus lebih dari 0.' });
    return;
  }

  const saved = await withTransaction(async () => {
    const id = genId('exp');
    const refCode = genInvoiceCode('EXP');
    const debitAccount = clampStr(b.debitAccount, 80);
    const creditAccount = clampStr(b.creditAccount, 80);

    const entry = await putDoc('expenses', id, {
      ownerId: 'local',
      entryType: 'expense',
      referenceCode: refCode,
      debitAccount,
      creditAccount,
      category: clampStr(b.category, 80),
      description: clampStr(b.description, 240),
      amount,
      paymentMethod: clampStr(b.paymentMethod, 40),
      recordedBy: req.user!.name,
    });

    const accounts = await listDocs<{ code: string; balance: number }>('accounts', 200);
    const debitAcc = accounts.find((a) => debitAccount.startsWith(a.code));
    if (debitAcc) await putDoc('accounts', debitAcc.id, { ...debitAcc, balance: debitAcc.balance + amount });
    const creditAcc = accounts.find((a) => creditAccount.startsWith(a.code));
    if (creditAcc) await putDoc('accounts', creditAcc.id, { ...creditAcc, balance: creditAcc.balance - amount });

    await logAudit(req.user!, 'CATAT_EXPENSE', 'Akuntansi', refCode, `${entry.category} senilai Rp${amount.toLocaleString('id-ID')}`);
    return entry;
  });

  res.json(saved);
}));

// --- Staff Management (Username + Password) ---
app.post(
  '/api/staff',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req: AuthedRequest, res) => {
    const b = req.body || {};
    const id = b.id ? String(b.id) : genId('usr');
    const name = clampStr(b.name, 100);
    const rawUsername = clampStr(b.username || b.email, 60).toLowerCase();
    const password = String(b.password ?? '');
    const role: PublicUser['role'] = ['admin', 'manager', 'cashier', 'warehouse', 'sales'].includes(b.role)
      ? b.role
      : 'cashier';
    const branch = clampStr(b.branch || 'Prigen (Pusat)', 60);
    const active = b.active !== false;
    const permissions =
      Array.isArray(b.permissions) && b.permissions.length > 0 ? b.permissions.slice(0, 15) : ROLE_DEFAULT_PERMISSIONS[role];

    if (!name || !rawUsername) {
      res.status(400).json({ error: 'Nama lengkap dan username wajib diisi.' });
      return;
    }
    if (!/^[a-z0-9._-]{3,40}$/.test(rawUsername)) {
      res.status(400).json({ error: 'Username harus 3-40 karakter (huruf kecil, angka, titik, garis bawah, atau strip).' });
      return;
    }

    const existing = await getUserById(id);

    if (existing) {
      if (existing.id === req.user!.id && !active) {
        res.status(400).json({ error: 'Tidak dapat menonaktifkan akun yang sedang dipakai.' });
        return;
      }
      const conflict = await getUserByUsername(rawUsername);
      if (conflict && conflict.id !== id) {
        res.status(409).json({ error: `Username "${rawUsername}" sudah digunakan.` });
        return;
      }
      if (password && password.length < 6) {
        res.status(400).json({ error: 'Password minimal 6 karakter.' });
        return;
      }
      const nextHash = password ? hashPassword(password) : existing.password_hash;
      const savedRow = await updateUser({
        id,
        username: rawUsername,
        passwordHash: nextHash,
        name,
        role,
        branch,
        permissions,
        active,
      });

      if (!active) {
        await deleteUserSessions(id);
      }
      await logAudit(req.user!, 'UBAH_STAF', 'Pengguna', name, `Username: ${rawUsername}, Role: ${role}`);
      res.json(toPublicUser(savedRow));
    } else {
      if (password.length < 6) {
        res.status(400).json({ error: 'Password awal minimal 6 karakter.' });
        return;
      }
      const conflict = await getUserByUsername(rawUsername);
      if (conflict) {
        res.status(409).json({ error: `Username "${rawUsername}" sudah digunakan.` });
        return;
      }
      const savedRow = await createUser({
        id,
        username: rawUsername,
        passwordHash: hashPassword(password),
        name,
        role,
        branch,
        permissions,
        active,
        isOwner: false,
      });

      await logAudit(req.user!, 'TAMBAH_STAF', 'Pengguna', name, `Username: ${rawUsername}, Role: ${role}`);
      res.json(toPublicUser(savedRow));
    }
  })
);

app.delete(
  '/api/staff/:id',
  requireAuth,
  requireAdmin,
  asyncHandler(async (req: AuthedRequest, res) => {
    const targetId = String(req.params.id);
    if (targetId === req.user!.id) {
      res.status(400).json({ error: 'Tidak dapat menghapus akun sendiri.' });
      return;
    }
    const target = await getUserById(targetId);
    if (!target) {
      res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
      return;
    }
    if (Number(target.is_owner) === 1) {
      res.status(400).json({ error: 'Akun pemilik utama tidak dapat dihapus.' });
      return;
    }
    await deleteUser(targetId);
    await logAudit(req.user!, 'HAPUS_STAF', 'Pengguna', target.name, `Menghapus akun ${target.username}`);
    res.json({ ok: true });
  })
);

// --- Sales Visits ---
app.post(
  '/api/sales-visits',
  requireAuth,
  asyncHandler(async (req: AuthedRequest, res) => {
    const b = req.body || {};
    const saved = await putDoc('salesVisits', genId('vis'), {
      ownerId: 'local',
      customerId: String(b.customerId || ''),
      customerName: clampStr(b.customerName, 120),
      district: clampStr(b.district || 'Pasuruan', 60),
      salesName: req.user!.name,
      visitStatus: ['visited', 'ordered', 'collected'].includes(b.visitStatus) ? b.visitStatus : 'visited',
      orderCode: clampStr(b.orderCode || '', 64),
      collectedAmount: Math.max(0, Math.round(Number(b.collectedAmount) || 0)),
      note: clampStr(b.note || '', 240),
    });
    await logAudit(
      req.user!,
      'KUNJUNGAN_SALES',
      'Sales Canvas',
      String(saved.customerName),
      `Status: ${saved.visitStatus}${saved.orderCode ? ` (${saved.orderCode})` : ''}`
    );
    res.json(saved);
  })
);

// --- Serve Built Frontend in Production ---
const distDir = path.resolve(process.cwd(), 'dist');
if (!process.env.VERCEL && fs.existsSync(distDir)) {
  app.use(express.static(distDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/')) return next();
    res.sendFile(path.join(distDir, 'index.html'));
  });
}

// Global error handler
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[API Error]', err);
  res.status(500).json({ error: err instanceof Error ? err.message : 'Terjadi kesalahan pada server.' });
});

if (!process.env.VERCEL) {
  const PORT = Number(process.env.API_PORT || process.env.PORT || 3001);
  ensureDbReady()
    .then(() => {
      const info = getDbInfo();
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`[ArjunoPOS] Server (${info.driver}) berjalan di http://0.0.0.0:${PORT} (${info.target})`);
      });
    })
    .catch((err) => {
      console.error('[ArjunoPOS] Gagal inisialisasi database:', err);
      process.exit(1);
    });
}

export default app;
