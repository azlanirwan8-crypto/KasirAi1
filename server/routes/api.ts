import crypto from 'node:crypto';
import { Router } from 'express';
import { db } from '../data/database.ts';
import type {
  BatchSplitAllocation,
  BatchSplitValueAllocation,
  BatchStatus,
  OrderStatus,
  PlantationBlock,
  RoleFinanceSummary,
  StockStatusReason,
  TeaGrade,
  UserRole,
} from '../domain/types.ts';
import { inspectTeaLeafPhoto } from '../services/aiInspectionService.ts';
import {
  checkLoginRateLimit,
  clearFailedLogin,
  clearSessionCookie,
  createSession,
  getOrProvisionDemoAdmin,
  getOrProvisionDemoUser,
  hashPassword,
  isDemoLoginEnabled,
  recordFailedLogin,
  requireAuth,
  requireRole,
  revokeSession,
  setSessionCookie,
  toPublicUser,
  verifyPassword,
  type AuthenticatedRequest,
} from '../services/authService.ts';
import {
  allocateLotsFEFO,
  buildStockRecommendations,
  computeDerivedStockReason,
  createLotForItem,
  defaultExplanationForReason,
  findRawInventoryForGrade,
} from '../services/stockService.ts';

export const apiRouter = Router();

const VALID_ROLES: UserRole[] = ['mandor', 'warehouse_admin', 'umkm_partner', 'super_admin'];
const PUBLIC_REGISTER_ROLES: UserRole[] = ['mandor', 'warehouse_admin', 'umkm_partner'];
const VALID_GRADES: TeaGrade[] = ['grade_a_peko', 'grade_b_young', 'grade_c_mature'];
const VALID_STOCK_REASONS: StockStatusReason[] = [
  'available',
  'low_stock',
  'awaiting_harvest',
  'in_processing',
  'packaging_out',
  'sold_out',
];

const ORDER_ALLOWED_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['approved', 'cancelled'],
  approved: ['dispatched', 'cancelled'],
  dispatched: ['completed'],
  completed: [],
  cancelled: [],
};

function getWibDateKey(isoString?: string | null): string {
  const date = isoString ? new Date(isoString) : new Date();
  if (Number.isNaN(date.getTime())) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
  }
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(date);
}

function getRawGradeUnitPriceIdr(grade: TeaGrade): number {
  const rawInv = findRawInventoryForGrade(grade);
  return rawInv?.unit_price_idr ?? 0;
}

function computeOrderFinalAmount(order: {
  final_total_idr?: number | null;
  total_price_idr: number;
  is_preorder: boolean;
}): number {
  if (typeof order.final_total_idr === 'number' && Number.isFinite(order.final_total_idr)) {
    return order.final_total_idr;
  }
  return order.is_preorder ? 0 : order.total_price_idr;
}

apiRouter.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'teastock-api' });
});

// ==================== AUTHENTICATION ====================

apiRouter.get('/auth/bootstrap-status', (_req, res) => {
  const store = db.getSnapshot();
  const demoEnabled = isDemoLoginEnabled();
  res.json({
    has_registered_users: store.users.length > 0,
    demo_login_enabled: demoEnabled,
    demo_roles: demoEnabled ? ['mandor', 'warehouse_admin', 'umkm_partner', 'super_admin'] : [],
    blocks: store.plantation_blocks,
    warehouses: store.warehouses || [],
  });
});

apiRouter.post('/auth/demo-login', (req, res) => {
  if (!isDemoLoginEnabled()) {
    res.status(403).json({ error: 'Login demo hanya tersedia di lingkungan uji coba.' });
    return;
  }

  const { role } = req.body ?? {};
  if (!VALID_ROLES.includes(role as UserRole)) {
    res.status(400).json({
      error: 'Pilih peran demo yang valid: mandor, warehouse_admin, umkm_partner, atau super_admin.',
    });
    return;
  }

  const demoUser = getOrProvisionDemoUser(role as UserRole);
  const token = createSession(demoUser.id);
  setSessionCookie(res, token);

  res.json({
    token,
    user: toPublicUser(demoUser),
  });
});

apiRouter.post('/auth/register', (req, res) => {
  const { username, password, full_name, role, default_block_code, organization_name } = req.body ?? {};

  if (typeof username !== 'string' || !/^[a-zA-Z0-9._-]{3,32}$/.test(username.trim())) {
    res.status(400).json({
      error: 'Username harus 3–32 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).',
    });
    return;
  }

  if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Kata sandi minimal 6 karakter.' });
    return;
  }

  if (typeof full_name !== 'string' || full_name.trim().length < 2) {
    res.status(400).json({ error: 'Nama lengkap wajib diisi minimal 2 karakter.' });
    return;
  }

  if (!PUBLIC_REGISTER_ROLES.includes(role as UserRole)) {
    res.status(403).json({ error: 'Pendaftaran mandiri hanya tersedia untuk Mandor, Admin Gudang, atau Mitra UMKM.' });
    return;
  }

  const normalizedUsername = username.trim().toLowerCase();
  const store = db.getSnapshot();

  if (store.users.some((u) => u.username === normalizedUsername)) {
    res.status(409).json({ error: 'Username sudah terdaftar. Silakan pilih username lain atau masuk.' });
    return;
  }

  const validBlock =
    role === 'mandor'
      ? store.plantation_blocks.find((b) => b.block_code === default_block_code)?.block_code ??
        store.plantation_blocks[0]?.block_code ??
        'BLK-A1'
      : null;

  const newUser = {
    id: `usr-${crypto.randomUUID()}`,
    username: normalizedUsername,
    full_name: full_name.trim(),
    role: role as UserRole,
    default_block_code: validBlock,
    organization_name:
      role === 'umkm_partner'
        ? (typeof organization_name === 'string' && organization_name.trim()) || full_name.trim()
        : role === 'warehouse_admin'
          ? 'Gudang Pabrik Mitra Utama'
          : null,
    password_hash: hashPassword(password),
    is_demo_account: false,
    created_at: new Date().toISOString(),
  };

  store.users.push(newUser);
  db.commit();

  const token = createSession(newUser.id);
  setSessionCookie(res, token);

  res.status(201).json({
    token,
    user: toPublicUser(newUser),
  });
});

apiRouter.post('/auth/login', (req, res) => {
  const { username, password } = req.body ?? {};
  if (typeof username !== 'string' || typeof password !== 'string' || !username.trim() || !password) {
    res.status(400).json({ error: 'Username dan kata sandi wajib diisi.' });
    return;
  }

  const normalized = username.trim().toLowerCase();
  const rateKey = `${req.ip}:${normalized}`;
  const rateCheck = checkLoginRateLimit(rateKey);
  if (!rateCheck.allowed) {
    res.status(429).json({
      error: `Terlalu banyak percobaan gagal. Coba lagi dalam ${rateCheck.retryAfterSec} detik.`,
    });
    return;
  }

  const store = db.getSnapshot();
  const user = store.users.find((u) => u.username === normalized);

  if (!user || !verifyPassword(password, user.password_hash)) {
    recordFailedLogin(rateKey);
    res.status(401).json({ error: 'Username atau kata sandi tidak sesuai.' });
    return;
  }

  clearFailedLogin(rateKey);
  const token = createSession(user.id);
  setSessionCookie(res, token);

  res.json({
    token,
    user: toPublicUser(user),
  });
});

apiRouter.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.tokenHash) {
    revokeSession(req.tokenHash);
  }
  clearSessionCookie(res);
  res.json({ ok: true });
});

apiRouter.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

// ==================== MASTER DATA (WAREHOUSES & BLOCKS) ====================

apiRouter.get('/warehouses', requireAuth, (_req, res) => {
  const store = db.getSnapshot();
  res.json({ warehouses: store.warehouses || [] });
});

apiRouter.put(
  '/warehouses/:id/pricing',
  requireAuth,
  requireRole('warehouse_admin', 'super_admin'),
  (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const {
      is_open,
      daily_quota_kg,
      transport_cost_per_kg,
      buying_prices,
      selling_prices,
      notes,
    } = req.body ?? {};

    const store = db.getSnapshot();
    const wh = store.warehouses.find((w) => w.id === id);
    if (!wh) {
      res.status(404).json({ error: 'Gudang pabrik tidak ditemukan.' });
      return;
    }

    if (typeof is_open === 'boolean') {
      wh.is_open = is_open;
    }
    if (typeof daily_quota_kg === 'number' && daily_quota_kg > 0) {
      wh.daily_quota_kg = Math.round(daily_quota_kg);
    }
    if (typeof transport_cost_per_kg === 'number' && transport_cost_per_kg >= 0) {
      wh.transport_cost_per_kg = Math.round(transport_cost_per_kg);
    }
    if (buying_prices && typeof buying_prices === 'object') {
      if (typeof buying_prices.grade_a_peko === 'number' && buying_prices.grade_a_peko > 0) {
        wh.buying_prices.grade_a_peko = Math.round(buying_prices.grade_a_peko);
      }
      if (typeof buying_prices.grade_b_young === 'number' && buying_prices.grade_b_young > 0) {
        wh.buying_prices.grade_b_young = Math.round(buying_prices.grade_b_young);
      }
      if (typeof buying_prices.grade_c_mature === 'number' && buying_prices.grade_c_mature > 0) {
        wh.buying_prices.grade_c_mature = Math.round(buying_prices.grade_c_mature);
      }
    }
    if (selling_prices && typeof selling_prices === 'object') {
      if (typeof selling_prices.grade_a_peko === 'number' && selling_prices.grade_a_peko > 0) {
        wh.selling_prices.grade_a_peko = Math.round(selling_prices.grade_a_peko);
      }
      if (typeof selling_prices.grade_b_young === 'number' && selling_prices.grade_b_young > 0) {
        wh.selling_prices.grade_b_young = Math.round(selling_prices.grade_b_young);
      }
      if (typeof selling_prices.grade_c_mature === 'number' && selling_prices.grade_c_mature > 0) {
        wh.selling_prices.grade_c_mature = Math.round(selling_prices.grade_c_mature);
      }
    }
    if (typeof notes === 'string') {
      wh.notes = notes.trim().slice(0, 300);
    }
    wh.updated_at = new Date().toISOString();
    db.commit();

    res.json({ ok: true, warehouse: wh, warehouses: store.warehouses });
  }
);

apiRouter.get('/blocks', requireAuth, (_req, res) => {
  const store = db.getSnapshot();
  res.json({ blocks: store.plantation_blocks });
});

apiRouter.post(
  '/blocks',
  requireAuth,
  requireRole('warehouse_admin', 'super_admin'),
  (req: AuthenticatedRequest, res) => {
    const { block_code, block_name, elevation_m, region_name, daily_target_kg } = req.body ?? {};

    if (typeof block_code !== 'string' || !block_code.trim()) {
      res.status(400).json({ error: 'Kode blok wajib diisi (misal: BLK-D4).' });
      return;
    }
    if (typeof block_name !== 'string' || !block_name.trim()) {
      res.status(400).json({ error: 'Nama blok wajib diisi.' });
      return;
    }

    const normCode = block_code.trim().toUpperCase();
    if (!/^[A-Z0-9-]{2,20}$/.test(normCode)) {
      res.status(400).json({ error: 'Kode blok harus 2–20 karakter (huruf, angka, atau tanda hubung).' });
      return;
    }
    const store = db.getSnapshot();
    if (store.plantation_blocks.some((b) => b.block_code.toUpperCase() === normCode)) {
      res.status(409).json({ error: `Kode blok ${normCode} sudah terdaftar.` });
      return;
    }

    const newBlock: PlantationBlock = {
      block_code: normCode,
      block_name: block_name.trim(),
      elevation_m: Number.isFinite(Number(elevation_m)) ? Number(elevation_m) : 1300,
      region_name: typeof region_name === 'string' && region_name.trim() ? region_name.trim() : 'Pangalengan',
      daily_target_kg: Number.isFinite(Number(daily_target_kg)) ? Number(daily_target_kg) : 200,
      qr_payload: `TEASTOCK:${normCode}`,
    };

    store.plantation_blocks.push(newBlock);
    db.commit();

    res.status(201).json({ block: newBlock, blocks: store.plantation_blocks });
  }
);

apiRouter.patch(
  '/blocks/:code',
  requireAuth,
  requireRole('warehouse_admin', 'super_admin'),
  (req: AuthenticatedRequest, res) => {
    const code = req.params.code?.toUpperCase();
    const { block_name, elevation_m, region_name, daily_target_kg } = req.body ?? {};
    const store = db.getSnapshot();
    const block = store.plantation_blocks.find((b) => b.block_code.toUpperCase() === code);
    if (!block) {
      res.status(404).json({ error: 'Blok kebun tidak ditemukan.' });
      return;
    }
    if (typeof block_name === 'string' && block_name.trim()) {
      block.block_name = block_name.trim();
    }
    if (Number.isFinite(Number(elevation_m)) && Number(elevation_m) > 0) {
      block.elevation_m = Number(elevation_m);
    }
    if (typeof region_name === 'string' && region_name.trim()) {
      block.region_name = region_name.trim();
    }
    if (Number.isFinite(Number(daily_target_kg)) && Number(daily_target_kg) > 0) {
      block.daily_target_kg = Number(daily_target_kg);
    }
    db.commit();
    res.json({ block, blocks: store.plantation_blocks });
  }
);

// ==================== AI PHOTO INSPECTION ====================

apiRouter.post(
  '/ai/inspect-leaf',
  requireAuth,
  requireRole('mandor', 'warehouse_admin', 'super_admin'),
  async (req: AuthenticatedRequest, res) => {
    const { image_base64, mime_type, sample_asset_path, block_code } = req.body ?? {};

    if (!image_base64 && !sample_asset_path) {
      res.status(400).json({ error: 'Lampirkan foto daun teh atau pilih contoh foto lapangan.' });
      return;
    }

    try {
      const analysis = await inspectTeaLeafPhoto({
        imageBase64: typeof image_base64 === 'string' ? image_base64 : undefined,
        mimeType: typeof mime_type === 'string' ? mime_type : undefined,
        sampleAssetPath: typeof sample_asset_path === 'string' ? sample_asset_path : undefined,
        blockCode: typeof block_code === 'string' ? block_code : undefined,
      });
      res.json({ analysis });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'UNKNOWN_ERROR';
      if (msg === 'GEMINI_API_KEY_MISSING') {
        res.status(503).json({
          error:
            'Layanan asisten foto AI belum aktif (GEMINI_API_KEY belum diatur). Anda tetap dapat memilih grade daun secara manual.',
          code: 'AI_UNCONFIGURED',
        });
        return;
      }
      if (msg === 'INVALID_SAMPLE_PATH' || msg === 'MISSING_IMAGE') {
        res.status(400).json({ error: 'Berkas foto tidak valid atau tidak ditemukan.' });
        return;
      }
      console.error('Gemini leaf inspection error:', err);
      res.status(502).json({
        error:
          'Analisa foto AI sedang mengalami gangguan sementara. Silakan pilih mutu daun secara manual agar pencatatan tetap berjalan.',
        code: 'AI_UPSTREAM_ERROR',
      });
    }
  }
);

// ==================== HARVEST BATCHES ====================

apiRouter.get(
  '/harvest-batches',
  requireAuth,
  requireRole('mandor', 'warehouse_admin', 'super_admin'),
  (req: AuthenticatedRequest, res) => {
    const store = db.getSnapshot();
    const enrichBatch = (b: (typeof store.harvest_batches)[number]) => {
      let traceSummary: string | null = null;
      if (b.status === 'verified' || b.status === 'split_verified') {
        const matchingLots = store.inventory_lots.filter((l) => l.source_reference === b.batch_code);
        const rawUsed = matchingLots.some((l) => l.remaining_qty < l.initial_qty);
        const hasDryProcessed =
          b.verified_at &&
          store.processing_batches.some(
            (p) =>
              new Date(p.created_at).getTime() >= new Date(b.verified_at!).getTime() &&
              store.inventory_items.some((i) => i.id === p.input_item_id && i.grade === b.final_grade)
          );
        if (hasDryProcessed || rawUsed) {
          traceSummary = 'Daun sudah masuk tahap pengolahan / pengeringan teh curah di pabrik.';
        } else if (b.intake_target === 'wip_withering') {
          traceSummary = 'Sedang masuk antrean pelayuan awal di ruang pabrik.';
        } else {
          traceSummary = 'Sudah diterima dan masuk stok daun basah siap olah di gudang.';
        }
      }
      return { ...b, trace_summary: traceSummary };
    };

    const batches = [...store.harvest_batches]
      .sort((a, b) => new Date(b.server_received_at).getTime() - new Date(a.server_received_at).getTime())
      .map(enrichBatch);

    if (req.user?.role === 'mandor') {
      const ownBatches = batches.filter((b) => b.mandor_id === req.user?.id);
      const todayWib = getWibDateKey();
      res.json({
        batches: ownBatches,
        my_total_kg_today: Number(
          ownBatches
            .filter((b) => b.status !== 'rejected' && getWibDateKey(b.device_recorded_at) === todayWib)
            .reduce((sum, b) => sum + (b.verified_weight_kg ?? b.weight_kg), 0)
            .toFixed(1)
        ),
      });
      return;
    }

    res.json({ batches });
  }
);

apiRouter.post(
  '/harvest-batches',
  requireAuth,
  requireRole('mandor'),
  (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const {
      block_code,
      weight_kg,
      confirm_high_weight,
      suggested_grade,
      final_grade,
      manual_override,
      override_reason,
      moisture_estimate_pct,
      ai_confidence,
      ai_notes,
      photo_storage_path,
      device_recorded_at,
      client_offline_id,
      target_warehouse_id,
    } = req.body ?? {};

    const store = db.getSnapshot();

    if (typeof client_offline_id === 'string' && client_offline_id.trim()) {
      const existing = store.harvest_batches.find(
        (b) => b.client_offline_id === client_offline_id.trim() && b.mandor_id === user.id
      );
      if (existing) {
        res.status(200).json({ batch: existing, deduplicated: true });
        return;
      }
    }

    const numericWeight = Number(weight_kg);
    if (!Number.isFinite(numericWeight) || numericWeight < 0.5 || numericWeight > 500) {
      res.status(400).json({
        error: 'Berat panen harus berada di antara 0.5 kg hingga 500 kg per keranjang/batch.',
      });
      return;
    }

    if (numericWeight > 150 && confirm_high_weight !== true) {
      res.status(400).json({
        error: 'Berat di atas 150 kg memerlukan konfirmasi khusus agar terhindar dari salah ketik.',
        code: 'CONFIRM_HIGH_WEIGHT_REQUIRED',
      });
      return;
    }

    const blockExists = store.plantation_blocks.some((b) => b.block_code === block_code);
    if (!blockExists) {
      res.status(400).json({ error: 'Kode blok kebun tidak dikenali.' });
      return;
    }

    if (!VALID_GRADES.includes(final_grade as TeaGrade)) {
      res.status(400).json({ error: 'Grade daun akhir wajib dipilih.' });
      return;
    }

    const validSuggested = VALID_GRADES.includes(suggested_grade as TeaGrade)
      ? (suggested_grade as TeaGrade)
      : null;

    const isOverride = Boolean(manual_override) || (validSuggested !== null && validSuggested !== final_grade);
    const nowIso = new Date().toISOString();
    const safeDeviceAt =
      typeof device_recorded_at === 'string' && !Number.isNaN(Date.parse(device_recorded_at))
        ? new Date(device_recorded_at).toISOString()
        : nowIso;

    const targetWh =
      (typeof target_warehouse_id === 'string' &&
        store.warehouses.find((w) => w.id === target_warehouse_id)) ||
      store.warehouses[0] ||
      null;

    const unitPrice = targetWh
      ? targetWh.buying_prices[final_grade as TeaGrade] || getRawGradeUnitPriceIdr(final_grade as TeaGrade)
      : getRawGradeUnitPriceIdr(final_grade as TeaGrade);
    const transportPerKg = targetWh ? targetWh.transport_cost_per_kg : 250;
    const estWeight = Number(numericWeight.toFixed(1));
    const transportCost = Math.round(estWeight * transportPerKg);
    const netPayout = Math.max(0, Math.round(estWeight * unitPrice) - transportCost);

    const sequence = String(store.harvest_batches.length + 1).padStart(3, '0');
    const batch = {
      id: `hb-${crypto.randomUUID()}`,
      batch_code: `PAN-2612-${sequence}`,
      mandor_id: user.id,
      mandor_name: user.full_name,
      block_code: String(block_code),
      target_warehouse_id: targetWh?.id ?? null,
      target_warehouse_name: targetWh?.name ?? 'Gudang Pabrik Malabar Utama',
      estimated_unit_price_idr: unitPrice,
      estimated_transport_cost_idr: transportCost,
      estimated_net_payout_idr: netPayout,
      weight_kg: estWeight,
      suggested_grade: validSuggested,
      final_grade: final_grade as TeaGrade,
      split_allocations: null,
      manual_override: isOverride,
      override_reason:
        typeof override_reason === 'string' && override_reason.trim() ? override_reason.trim().slice(0, 240) : null,
      moisture_estimate_pct:
        typeof moisture_estimate_pct === 'number' && Number.isFinite(moisture_estimate_pct)
          ? Math.round(moisture_estimate_pct)
          : null,
      ai_confidence:
        typeof ai_confidence === 'number' && Number.isFinite(ai_confidence) ? Number(ai_confidence.toFixed(2)) : null,
      ai_notes: typeof ai_notes === 'string' && ai_notes.trim() ? ai_notes.trim().slice(0, 300) : null,
      photo_storage_path:
        typeof photo_storage_path === 'string' && photo_storage_path.length <= 450_000 ? photo_storage_path : null,
      status: 'submitted' as BatchStatus,
      warehouse_notes: null,
      verified_by: null,
      verified_at: null,
      device_recorded_at: safeDeviceAt,
      server_received_at: nowIso,
      client_offline_id:
        typeof client_offline_id === 'string' && client_offline_id.trim() ? client_offline_id.trim() : null,
    };

    store.harvest_batches.push(batch);
    db.commit();

    res.status(201).json({ batch });
  }
);

apiRouter.delete(
  '/harvest-batches/:id',
  requireAuth,
  requireRole('mandor'),
  (req: AuthenticatedRequest, res) => {
    const { id } = req.params;
    const store = db.getSnapshot();
    const idx = store.harvest_batches.findIndex((b) => b.id === id);
    if (idx === -1) {
      res.status(404).json({ error: 'Catatan panen tidak ditemukan.' });
      return;
    }
    const batch = store.harvest_batches[idx];
    if (batch.mandor_id !== req.user?.id) {
      res.status(403).json({ error: 'Anda hanya dapat membatalkan catatan panen milik Anda sendiri.' });
      return;
    }
    if (batch.status !== 'submitted') {
      res.status(409).json({ error: 'Catatan panen yang sudah diproses gudang tidak dapat dihapus.' });
      return;
    }
    store.harvest_batches.splice(idx, 1);
    db.commit();
    res.json({ ok: true });
  }
);

apiRouter.patch(
  '/harvest-batches/:id/verify',
  requireAuth,
  requireRole('warehouse_admin', 'super_admin'),
  (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const { id } = req.params;
    const {
      decision,
      accepted_grade,
      verified_weight_kg,
      variance_reason,
      split_allocations,
      intake_target,
      warehouse_notes,
    } = req.body ?? {};

    const store = db.getSnapshot();
    const batch = store.harvest_batches.find((b) => b.id === id);

    if (!batch) {
      res.status(404).json({ error: 'Batch panen tidak ditemukan.' });
      return;
    }

    if (batch.status !== 'submitted') {
      res.status(409).json({ error: 'Batch panen ini sudah diproses sebelumnya (state terminal).' });
      return;
    }

    if (decision !== 'verified' && decision !== 'split_verified' && decision !== 'rejected') {
      res.status(400).json({ error: 'Keputusan harus berupa verified, split_verified, atau rejected.' });
      return;
    }

    const nowIso = new Date().toISOString();

    if (decision === 'rejected') {
      batch.status = 'rejected';
      batch.warehouse_notes =
        typeof warehouse_notes === 'string' && warehouse_notes.trim()
          ? warehouse_notes.trim()
          : 'Ditolak gudang saat pemeriksaan fisik.';
      batch.verified_by = user.full_name;
      batch.verified_at = nowIso;
      db.commit();
      res.json({ batch });
      return;
    }

    const finalWeight =
      verified_weight_kg !== undefined && Number.isFinite(Number(verified_weight_kg))
        ? Number(Number(verified_weight_kg).toFixed(1))
        : batch.weight_kg;

    if (finalWeight < 0.5 || finalWeight > 500) {
      res.status(400).json({ error: 'Berat verifikasi gudang harus antara 0.5 kg hingga 500 kg.' });
      return;
    }

    const weightDiff = Math.abs(finalWeight - batch.weight_kg);
    if (weightDiff >= 0.5 && (typeof variance_reason !== 'string' || !variance_reason.trim())) {
      res.status(400).json({
        error: `Berat berbeda ${weightDiff.toFixed(1)} kg dari catatan kebun. Wajib isi alasan selisih timbangan.`,
      });
      return;
    }
    batch.variance_reason =
      weightDiff >= 0.5 && typeof variance_reason === 'string' ? variance_reason.trim().slice(0, 200) : null;

    let allocations: BatchSplitAllocation[] = [];
    if (decision === 'split_verified') {
      if (!Array.isArray(split_allocations) || split_allocations.length === 0) {
        res.status(400).json({ error: 'Rincian pecah mutu wajib diisi.' });
        return;
      }
      for (const part of split_allocations) {
        const w = Number(part?.weight_kg);
        if (!VALID_GRADES.includes(part?.grade) || !Number.isFinite(w) || w <= 0) {
          res.status(400).json({ error: 'Setiap bagian pecah mutu harus memiliki grade valid dan berat > 0 kg.' });
          return;
        }
        allocations.push({ grade: part.grade, weight_kg: Number(w.toFixed(1)) });
      }
      const sumSplit = allocations.reduce((s, p) => s + p.weight_kg, 0);
      if (Math.abs(sumSplit - finalWeight) > 0.2) {
        res.status(400).json({
          error: `Total berat pecah mutu (${sumSplit.toFixed(1)} kg) harus sama dengan berat verifikasi (${finalWeight.toFixed(1)} kg).`,
        });
        return;
      }
      batch.split_allocations = allocations;
      batch.status = 'split_verified';
      batch.final_grade = [...allocations].sort((a, b) => b.weight_kg - a.weight_kg)[0].grade;
    } else {
      const targetGrade: TeaGrade = VALID_GRADES.includes(accepted_grade as TeaGrade)
        ? (accepted_grade as TeaGrade)
        : batch.final_grade;
      if (targetGrade !== batch.final_grade) {
        batch.manual_override = true;
        batch.final_grade = targetGrade;
      }
      allocations = [{ grade: targetGrade, weight_kg: finalWeight }];
      batch.status = 'verified';
    }

    batch.verified_weight_kg = finalWeight;
    batch.intake_target = intake_target;
    batch.verified_by = user.full_name;
    batch.verified_at = nowIso;

    const targetWh =
      (batch.target_warehouse_id && store.warehouses.find((w) => w.id === batch.target_warehouse_id)) ||
      store.warehouses[0] ||
      null;

    const splitValueAllocations: BatchSplitValueAllocation[] = allocations.map((part) => {
      const unitPrice = targetWh
        ? targetWh.buying_prices[part.grade] || getRawGradeUnitPriceIdr(part.grade)
        : getRawGradeUnitPriceIdr(part.grade);
      return {
        grade: part.grade,
        weight_kg: part.weight_kg,
        unit_price_idr: unitPrice,
        subtotal_idr: Math.round(part.weight_kg * unitPrice),
      };
    });
    const verifiedTotalIdr = splitValueAllocations.reduce((sum, p) => sum + p.subtotal_idr, 0);
    batch.split_value_allocations = splitValueAllocations;
    batch.verified_total_idr = verifiedTotalIdr;
    batch.unit_price_snapshot_idr =
      allocations.length === 1
        ? splitValueAllocations[0].unit_price_idr
        : finalWeight > 0
          ? Math.round(verifiedTotalIdr / finalWeight)
          : 0;

    if (targetWh) {
      targetWh.today_intake_kg = Number((targetWh.today_intake_kg + finalWeight).toFixed(1));
    }

    const whLabel = targetWh?.name ?? 'Gudang Pabrik';
    batch.trace_summary = `Diterima di ${whLabel} · ${finalWeight} kg (Upah Bersih: ${formatIdr(verifiedTotalIdr)}) · Masuk ${
      intake_target === 'ready_raw' ? 'stok siap olah' : 'antrean pelayuan'
    }`;

    batch.warehouse_notes =
      typeof warehouse_notes === 'string' && warehouse_notes.trim()
        ? warehouse_notes.trim()
        : intake_target === 'ready_raw'
          ? `Diterima di ${whLabel} ke stok daun basah siap olah (dengan lot FEFO).`
          : `Diterima di ${whLabel} dan masuk antrean pelayuan awal.`;

    for (const part of allocations) {
      const inv = findRawInventoryForGrade(part.grade);
      if (!inv) continue;

      if (intake_target === 'ready_raw') {
        inv.available_qty = Number((inv.available_qty + part.weight_kg).toFixed(2));
        inv.version += 1;
        inv.stock_status_reason = computeDerivedStockReason(inv);
        inv.status_explanation = defaultExplanationForReason(inv.stock_status_reason, inv);
        const lot = createLotForItem({
          item: inv,
          qty: part.weight_kg,
          sourceReference: batch.batch_code,
        });
        store.stock_movements.push({
          id: `mov-${crypto.randomUUID()}`,
          inventory_item_id: inv.id,
          lot_code: lot.lot_code,
          grade: inv.grade,
          stage: inv.stage,
          movement_type: 'intake_harvest',
          delta_qty: part.weight_kg,
          balance_after_qty: inv.available_qty,
          reference_code: batch.batch_code,
          actor_id: user.id,
          actor_name: user.full_name,
          note: `Penerimaan kebun ${batch.block_code} ke daun basah siap olah (${lot.lot_code}).`,
          created_at: nowIso,
        });
      } else {
        inv.wip_qty = Number((inv.wip_qty + part.weight_kg).toFixed(2));
        inv.version += 1;
        if (inv.available_qty <= 0) {
          inv.stock_status_reason = 'in_processing';
          inv.status_explanation = defaultExplanationForReason('in_processing', inv);
        }
        store.stock_movements.push({
          id: `mov-${crypto.randomUUID()}`,
          inventory_item_id: inv.id,
          lot_code: null,
          grade: inv.grade,
          stage: inv.stage,
          movement_type: 'intake_harvest',
          delta_qty: part.weight_kg,
          balance_after_qty: inv.available_qty,
          reference_code: batch.batch_code,
          actor_id: user.id,
          actor_name: user.full_name,
          note: `Penerimaan kebun ${batch.block_code} masuk antrean pelayuan (WIP).`,
          created_at: nowIso,
        });
      }
      inv.updated_at = nowIso;
    }

    db.commit();
    res.json({ batch });
  }
);

// ==================== INVENTORY, LOTS, PROCESSING & RECOMMENDATIONS ====================

apiRouter.get(
  '/inventory',
  requireAuth,
  requireRole('warehouse_admin', 'umkm_partner', 'super_admin'),
  (_req, res) => {
    const store = db.getSnapshot();
    res.json({
      inventory_items: store.inventory_items,
      inventory_lots: store.inventory_lots.filter((l) => l.remaining_qty > 0),
      processing_batches: [...store.processing_batches]
        .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
        .slice(0, 10),
    });
  }
);

apiRouter.post(
  '/processing-batches',
  requireAuth,
  requireRole('warehouse_admin', 'super_admin'),
  (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const { input_item_id, output_item_id, input_qty, output_qty, confirm_yield_anomaly, note } = req.body ?? {};

    const store = db.getSnapshot();
    const inputItem = store.inventory_items.find((i) => i.id === input_item_id);
    const outputItem = store.inventory_items.find((i) => i.id === output_item_id);

    if (!inputItem || !outputItem) {
      res.status(404).json({ error: 'Item input atau output pengolahan tidak ditemukan.' });
      return;
    }

    const inQty = Number(input_qty);
    const outQty = Number(output_qty);

    if (!Number.isFinite(inQty) || inQty <= 0 || !Number.isFinite(outQty) || outQty <= 0) {
      res.status(400).json({ error: 'Jumlah input dan output harus lebih dari 0.' });
      return;
    }

    if (inputItem.available_qty + 0.001 < inQty) {
      res.status(409).json({
        error: `Stok ${inputItem.name} tidak mencukupi (tersedia ${inputItem.available_qty} ${inputItem.unit}).`,
      });
      return;
    }

    const yieldRatio = Number((outQty / inQty).toFixed(4));
    if (inputItem.stage === 'raw_leaf' && outputItem.stage === 'processed_tea') {
      if ((yieldRatio < 0.15 || yieldRatio > 0.35) && confirm_yield_anomaly !== true) {
        res.status(400).json({
          error: `Rasio rendemen ${(yieldRatio * 100).toFixed(1)}% berada di luar kisaran wajar pengeringan teh (15%–35%). Centang konfirmasi jika hasil penimbangan fisik benar.`,
          code: 'CONFIRM_YIELD_ANOMALY',
        });
        return;
      }
    }

    const fefo = allocateLotsFEFO(inputItem.id, inQty);
    if (!fefo.ok) {
      res.status(409).json({ error: 'Lot aktif pada bahan input tidak mencukupi untuk alokasi FEFO.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const processCode = `PROC-2612-${String(store.processing_batches.length + 1).padStart(2, '0')}`;

    inputItem.available_qty = Number((inputItem.available_qty - inQty).toFixed(2));
    inputItem.version += 1;
    inputItem.stock_status_reason = computeDerivedStockReason(inputItem);
    inputItem.status_explanation = defaultExplanationForReason(inputItem.stock_status_reason, inputItem);
    inputItem.updated_at = nowIso;

    outputItem.available_qty = Number((outputItem.available_qty + outQty).toFixed(2));
    outputItem.wip_qty = Math.max(0, Number((outputItem.wip_qty - outQty).toFixed(2)));
    outputItem.version += 1;
    outputItem.stock_status_reason = computeDerivedStockReason(outputItem);
    outputItem.status_explanation = defaultExplanationForReason(outputItem.stock_status_reason, outputItem);
    outputItem.next_estimated_arrival = outputItem.available_qty > 0 ? null : outputItem.next_estimated_arrival;
    outputItem.updated_at = nowIso;

    const newLot = createLotForItem({
      item: outputItem,
      qty: outQty,
      sourceReference: processCode,
    });

    const procBatch = {
      id: `proc-${crypto.randomUUID()}`,
      process_code: processCode,
      input_item_id: inputItem.id,
      output_item_id: outputItem.id,
      input_qty: Number(inQty.toFixed(2)),
      output_qty: Number(outQty.toFixed(2)),
      yield_ratio: yieldRatio,
      actor_id: user.id,
      actor_name: user.full_name,
      note:
        typeof note === 'string' && note.trim()
          ? note.trim()
          : `Pengolahan ${inputItem.name} → ${outputItem.name} (rendemen ${(yieldRatio * 100).toFixed(1)}%).`,
      created_at: nowIso,
    };

    store.processing_batches.push(procBatch);

    store.stock_movements.push({
      id: `mov-${crypto.randomUUID()}`,
      inventory_item_id: inputItem.id,
      lot_code: fefo.allocations.map((a) => a.lot_code).join(', '),
      grade: inputItem.grade,
      stage: inputItem.stage,
      movement_type: 'processing_consume',
      delta_qty: -inQty,
      balance_after_qty: inputItem.available_qty,
      reference_code: processCode,
      actor_id: user.id,
      actor_name: user.full_name,
      note: `Pemakaian bahan olah (${fefo.allocations.map((a) => `${a.lot_code}: ${a.qty}`).join(', ')}).`,
      created_at: nowIso,
    });

    store.stock_movements.push({
      id: `mov-${crypto.randomUUID()}`,
      inventory_item_id: outputItem.id,
      lot_code: newLot.lot_code,
      grade: outputItem.grade,
      stage: outputItem.stage,
      movement_type: 'processing_output',
      delta_qty: outQty,
      balance_after_qty: outputItem.available_qty,
      reference_code: processCode,
      actor_id: user.id,
      actor_name: user.full_name,
      note: `Hasil olah masuk ke ${newLot.lot_code} (rendemen ${(yieldRatio * 100).toFixed(1)}%).`,
      created_at: nowIso,
    });

    db.commit();
    res.status(201).json({ processing_batch: procBatch, input_item: inputItem, output_item: outputItem });
  }
);

apiRouter.patch(
  '/inventory/:id',
  requireAuth,
  requireRole('warehouse_admin', 'super_admin'),
  (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const { id } = req.params;
    const {
      action,
      convert_wip_qty,
      adjust_available_qty,
      stock_status_reason,
      status_explanation,
      next_estimated_arrival,
      note,
    } = req.body ?? {};

    const store = db.getSnapshot();
    const inv = store.inventory_items.find((item) => item.id === id);
    if (!inv) {
      res.status(404).json({ error: 'Item stok gudang tidak ditemukan.' });
      return;
    }

    const nowIso = new Date().toISOString();

    if (action === 'convert_wip') {
      const qty = Number(convert_wip_qty);
      if (!Number.isFinite(qty) || qty <= 0 || qty > inv.wip_qty) {
        res.status(400).json({ error: 'Jumlah WIP yang diselesaikan tidak valid atau melebihi antrean.' });
        return;
      }
      inv.wip_qty = Number((inv.wip_qty - qty).toFixed(2));
      inv.available_qty = Number((inv.available_qty + qty).toFixed(2));
      inv.version += 1;
      inv.stock_status_reason = computeDerivedStockReason(inv);
      inv.status_explanation =
        typeof status_explanation === 'string' && status_explanation.trim()
          ? status_explanation.trim()
          : defaultExplanationForReason(inv.stock_status_reason, inv);
      inv.next_estimated_arrival = inv.available_qty > 0 ? null : inv.next_estimated_arrival;
      inv.updated_at = nowIso;

      const lot = createLotForItem({
        item: inv,
        qty,
        sourceReference: `WIP-${new Date().toISOString().slice(5, 10).replace('-', '')}`,
      });

      store.stock_movements.push({
        id: `mov-${crypto.randomUUID()}`,
        inventory_item_id: inv.id,
        lot_code: lot.lot_code,
        grade: inv.grade,
        stage: inv.stage,
        movement_type: 'processing_output',
        delta_qty: qty,
        balance_after_qty: inv.available_qty,
        reference_code: lot.lot_code,
        actor_id: user.id,
        actor_name: user.full_name,
        note: typeof note === 'string' && note.trim() ? note.trim() : `Selesai proses ke lot ${lot.lot_code}.`,
        created_at: nowIso,
      });

      db.commit();
      res.json({ inventory_item: inv });
      return;
    }

    if (action === 'adjust_stock') {
      const newAvail = Number(adjust_available_qty);
      if (!Number.isFinite(newAvail) || newAvail < 0 || newAvail > 50_000) {
        res.status(400).json({ error: 'Nilai stok siap kirim harus 0 hingga 50.000.' });
        return;
      }
      const delta = Number((newAvail - inv.available_qty).toFixed(2));
      if (delta > 0) {
        createLotForItem({ item: inv, qty: delta, sourceReference: 'ADJ-PLUS' });
      } else if (delta < 0) {
        allocateLotsFEFO(inv.id, Math.abs(delta));
      }

      inv.available_qty = Number(newAvail.toFixed(2));
      inv.version += 1;
      inv.stock_status_reason = VALID_STOCK_REASONS.includes(stock_status_reason as StockStatusReason)
        ? (stock_status_reason as StockStatusReason)
        : computeDerivedStockReason(inv);
      inv.status_explanation =
        typeof status_explanation === 'string' && status_explanation.trim()
          ? status_explanation.trim()
          : defaultExplanationForReason(inv.stock_status_reason, inv);
      inv.next_estimated_arrival =
        typeof next_estimated_arrival === 'string' && next_estimated_arrival.trim()
          ? next_estimated_arrival.trim()
          : inv.available_qty > 0
            ? null
            : inv.next_estimated_arrival;
      inv.updated_at = nowIso;

      if (delta !== 0) {
        store.stock_movements.push({
          id: `mov-${crypto.randomUUID()}`,
          inventory_item_id: inv.id,
          lot_code: null,
          grade: inv.grade,
          stage: inv.stage,
          movement_type: 'manual_adjustment',
          delta_qty: delta,
          balance_after_qty: inv.available_qty,
          reference_code: 'ADJ-OPNAME',
          actor_id: user.id,
          actor_name: user.full_name,
          note: typeof note === 'string' && note.trim() ? note.trim() : 'Penyesuaian stok opname gudang.',
          created_at: nowIso,
        });
      }

      db.commit();
      res.json({ inventory_item: inv });
      return;
    }

    if (VALID_STOCK_REASONS.includes(stock_status_reason as StockStatusReason)) {
      inv.stock_status_reason = stock_status_reason as StockStatusReason;
    }
    if (typeof status_explanation === 'string' && status_explanation.trim()) {
      inv.status_explanation = status_explanation.trim().slice(0, 260);
    }
    if (next_estimated_arrival !== undefined) {
      inv.next_estimated_arrival =
        typeof next_estimated_arrival === 'string' && next_estimated_arrival.trim()
          ? next_estimated_arrival.trim()
          : null;
    }
    inv.version += 1;
    inv.updated_at = nowIso;
    db.commit();
    res.json({ inventory_item: inv });
  }
);

apiRouter.get(
  '/stock-movements',
  requireAuth,
  requireRole('warehouse_admin', 'super_admin'),
  (_req, res) => {
    const store = db.getSnapshot();
    const movements = [...store.stock_movements].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
    res.json({ movements });
  }
);

apiRouter.get(
  '/recommendations',
  requireAuth,
  requireRole('warehouse_admin', 'umkm_partner', 'super_admin'),
  (_req, res) => {
    res.json({ recommendations: buildStockRecommendations() });
  }
);

// ==================== UMKM PARTNER ORDERS ====================

apiRouter.get(
  '/orders',
  requireAuth,
  requireRole('umkm_partner', 'warehouse_admin', 'super_admin'),
  (req: AuthenticatedRequest, res) => {
    const store = db.getSnapshot();
    const allOrders = [...store.umkm_orders].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );

    if (req.user?.role === 'umkm_partner') {
      res.json({
        orders: allOrders.filter((o) => o.umkm_user_id === req.user?.id),
      });
      return;
    }

    res.json({ orders: allOrders });
  }
);

apiRouter.post(
  '/orders',
  requireAuth,
  requireRole('umkm_partner'),
  (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const { inventory_item_id, requested_qty, is_preorder, expected_version, note, warehouse_id } = req.body ?? {};

    const qty = Number(requested_qty);
    if (!Number.isFinite(qty) || qty < 1 || qty > 1000) {
      res.status(400).json({ error: 'Jumlah pesanan harus antara 1 hingga 1.000.' });
      return;
    }

    const store = db.getSnapshot();
    const inv = store.inventory_items.find((item) => item.id === inventory_item_id);
    if (!inv || inv.stage === 'raw_leaf') {
      res.status(404).json({ error: 'Produk teh untuk mitra UMKM tidak ditemukan.' });
      return;
    }

    if (inv.unit === 'pack' && !Number.isInteger(qty)) {
      res.status(400).json({ error: 'Jumlah produk kemasan harus berupa angka bulat (pack).' });
      return;
    }

    if (typeof expected_version === 'number' && expected_version !== inv.version && !is_preorder) {
      res.status(409).json({
        error: 'Stok baru saja berubah oleh transaksi lain. Muat ulang katalog dan cek ketersediaan terbaru.',
      });
      return;
    }

    const wantPreorder = Boolean(is_preorder) || inv.available_qty < qty;
    const nowIso = new Date().toISOString();
    const sequence = String(store.umkm_orders.length + 101);
    const orderCode = `ORD-2612-${sequence}`;
    let allocatedLots: Array<{ lot_code: string; qty: number }> = [];

    const chosenWh =
      (typeof warehouse_id === 'string' &&
        store.warehouses.find((w) => w.id === warehouse_id)) ||
      store.warehouses[0] ||
      null;

    const unitPriceSnapshot =
      chosenWh && inv.stage === 'processed_tea'
        ? chosenWh.selling_prices[inv.grade] || inv.unit_price_idr
        : inv.unit_price_idr;

    if (!wantPreorder) {
      const fefo = allocateLotsFEFO(inv.id, qty);
      if (!fefo.ok) {
        res.status(409).json({
          error: `Stok fisik lot tidak mencukupi. Alasan: ${inv.status_explanation}`,
        });
        return;
      }
      allocatedLots = fefo.allocations;

      inv.available_qty = Number((inv.available_qty - qty).toFixed(2));
      inv.reserved_qty = Number((inv.reserved_qty + qty).toFixed(2));
      inv.version += 1;
      inv.stock_status_reason = computeDerivedStockReason(inv);
      inv.status_explanation = defaultExplanationForReason(inv.stock_status_reason, inv);
      inv.updated_at = nowIso;

      store.stock_movements.push({
        id: `mov-${crypto.randomUUID()}`,
        inventory_item_id: inv.id,
        lot_code: allocatedLots.map((a) => a.lot_code).join(', '),
        grade: inv.grade,
        stage: inv.stage,
        movement_type: 'umkm_dispatch',
        delta_qty: -qty,
        balance_after_qty: inv.available_qty,
        reference_code: orderCode,
        actor_id: user.id,
        actor_name: user.organization_name || user.full_name,
        note: `Alokasi FEFO pesanan ${orderCode} dari ${chosenWh?.name ?? 'Gudang'}: ${allocatedLots.map((a) => `${a.lot_code} (${a.qty})`).join(', ')}.`,
        created_at: nowIso,
      });
    }

    const estimatedTotal = Math.round(qty * unitPriceSnapshot);
    const order = {
      id: `ord-${crypto.randomUUID()}`,
      order_code: orderCode,
      umkm_user_id: user.id,
      umkm_name: user.full_name,
      organization_name: user.organization_name || user.full_name,
      warehouse_id: chosenWh?.id ?? null,
      warehouse_name: chosenWh?.name ?? 'Gudang Pabrik Malabar Utama',
      inventory_item_id: inv.id,
      grade: inv.grade,
      stage: inv.stage,
      requested_qty: Number(qty.toFixed(2)),
      unit: inv.unit,
      unit_price_snapshot_idr: unitPriceSnapshot,
      estimated_total_idr: estimatedTotal,
      final_total_idr: wantPreorder ? null : estimatedTotal,
      total_price_idr: estimatedTotal,
      payment_status: wantPreorder ? ('unpaid_preorder' as const) : ('invoiced' as const),
      is_preorder: wantPreorder,
      allocated_lots: allocatedLots,
      status: 'pending' as OrderStatus,
      note: typeof note === 'string' && note.trim() ? note.trim().slice(0, 250) : null,
      created_at: nowIso,
      updated_at: nowIso,
    };

    store.umkm_orders.push(order);
    db.commit();

    res.status(201).json({ order, inventory_item: inv });
  }
);

apiRouter.patch(
  '/orders/:id/status',
  requireAuth,
  requireRole('warehouse_admin', 'super_admin', 'umkm_partner'),
  (req: AuthenticatedRequest, res) => {
    const user = req.user!;
    const { id } = req.params;
    const { status } = req.body ?? {};

    const store = db.getSnapshot();
    const order = store.umkm_orders.find((o) => o.id === id);
    if (!order) {
      res.status(404).json({ error: 'Pesanan tidak ditemukan.' });
      return;
    }

    if (user.role === 'umkm_partner') {
      if (order.umkm_user_id !== user.id) {
        res.status(403).json({ error: 'Anda hanya dapat membatalkan pesanan milik usaha Anda sendiri.' });
        return;
      }
      if (status !== 'cancelled' || order.status !== 'pending') {
        res.status(403).json({ error: 'Mitra UMKM hanya dapat membatalkan pesanan yang masih menunggu konfirmasi.' });
        return;
      }
    }

    const allowedNext = ORDER_ALLOWED_TRANSITIONS[order.status] ?? [];
    if (!allowedNext.includes(status as OrderStatus)) {
      res.status(409).json({
        error: `Transisi status dari "${order.status}" ke "${status}" tidak diperbolehkan.`,
      });
      return;
    }

    const inv = store.inventory_items.find((item) => item.id === order.inventory_item_id);
    const nowIso = new Date().toISOString();

    if (status === 'cancelled' && !order.is_preorder && inv) {
      inv.reserved_qty = Math.max(0, Number((inv.reserved_qty - order.requested_qty).toFixed(2)));
      inv.available_qty = Number((inv.available_qty + order.requested_qty).toFixed(2));
      inv.version += 1;
      inv.stock_status_reason = computeDerivedStockReason(inv);
      inv.status_explanation = defaultExplanationForReason(inv.stock_status_reason, inv);
      inv.updated_at = nowIso;

      const returnLot = createLotForItem({
        item: inv,
        qty: order.requested_qty,
        sourceReference: `BATAL-${order.order_code}`,
      });

      store.stock_movements.push({
        id: `mov-${crypto.randomUUID()}`,
        inventory_item_id: inv.id,
        lot_code: returnLot.lot_code,
        grade: inv.grade,
        stage: inv.stage,
        movement_type: 'manual_adjustment',
        delta_qty: order.requested_qty,
        balance_after_qty: inv.available_qty,
        reference_code: order.order_code,
        actor_id: user.id,
        actor_name: user.full_name,
        note: `Pembatalan ${order.order_code}, stok dikembalikan ke lot ${returnLot.lot_code}.`,
        created_at: nowIso,
      });
    } else if (status === 'dispatched' && !order.is_preorder && inv) {
      inv.reserved_qty = Math.max(0, Number((inv.reserved_qty - order.requested_qty).toFixed(2)));
      inv.version += 1;
      inv.updated_at = nowIso;
    }

    if (status === 'cancelled') {
      order.payment_status = 'cancelled';
    } else if (status === 'approved' && inv) {
      if (order.is_preorder) {
        if (inv.available_qty < order.requested_qty) {
          res.status(409).json({
            error: `Stok ${inv.name} belum mencukupi untuk memenuhi Pesan Duluan ini (tersedia ${inv.available_qty} ${inv.unit}).`,
          });
          return;
        }
        const fefo = allocateLotsFEFO(inv.id, order.requested_qty);
        if (!fefo.ok) {
          res.status(409).json({ error: 'Lot stok baru belum mencukupi untuk alokasi pesanan.' });
          return;
        }
        inv.available_qty = Number((inv.available_qty - order.requested_qty).toFixed(2));
        inv.reserved_qty = Number((inv.reserved_qty + order.requested_qty).toFixed(2));
        inv.version += 1;
        inv.stock_status_reason = computeDerivedStockReason(inv);
        inv.status_explanation = defaultExplanationForReason(inv.stock_status_reason, inv);
        inv.updated_at = nowIso;
        order.is_preorder = false;
        order.allocated_lots = fefo.allocations;

        const lockedFinalTotal = Math.round(order.requested_qty * inv.unit_price_idr);
        order.unit_price_snapshot_idr = inv.unit_price_idr;
        order.final_total_idr = lockedFinalTotal;
        order.total_price_idr = lockedFinalTotal;
        order.payment_status = 'invoiced';

        store.stock_movements.push({
          id: `mov-${crypto.randomUUID()}`,
          inventory_item_id: inv.id,
          lot_code: fefo.allocations.map((a) => a.lot_code).join(', '),
          grade: inv.grade,
          stage: inv.stage,
          movement_type: 'umkm_dispatch',
          delta_qty: -order.requested_qty,
          balance_after_qty: inv.available_qty,
          reference_code: order.order_code,
          actor_id: user.id,
          actor_name: user.full_name,
          note: `Pre-order ${order.order_code} terpenuhi dari stok baru (${fefo.allocations.map((a) => a.lot_code).join(', ')}).`,
          created_at: nowIso,
        });
      } else {
        order.final_total_idr = order.final_total_idr ?? order.total_price_idr;
        order.payment_status = order.payment_status ?? 'invoiced';
      }
    }

    if (status === 'completed' && inv) {
      order.final_total_idr = order.final_total_idr ?? order.total_price_idr;
      order.payment_status = 'paid';
      let shopItem = store.umkm_shop_stocks.find(
        (s) => s.umkm_user_id === order.umkm_user_id && s.inventory_item_id === inv.id
      );
      if (!shopItem) {
        shopItem = {
          id: `shop-${crypto.randomUUID()}`,
          umkm_user_id: order.umkm_user_id,
          inventory_item_id: inv.id,
          name: inv.name,
          stage: inv.stage,
          grade: inv.grade,
          unit: inv.unit,
          shop_qty: order.requested_qty,
          safety_qty: inv.unit === 'pack' ? 10 : 5,
          retail_price_idr: Math.round((inv.unit_price_idr * 1.25) / 500) * 500,
          last_opname_at: nowIso,
          last_note: `Masuk dari pesanan ${order.order_code}`,
        };
        store.umkm_shop_stocks.push(shopItem);
      } else {
        shopItem.shop_qty = Number((shopItem.shop_qty + order.requested_qty).toFixed(2));
        shopItem.last_opname_at = nowIso;
        shopItem.last_note = `Ditambah ${order.requested_qty} ${order.unit} dari ${order.order_code}`;
      }
    }

    order.status = status as OrderStatus;
    order.updated_at = nowIso;
    db.commit();

    res.json({ order, inventory_item: inv });
  }
);

// ==================== UMKM SHOP STOCK (OPNAME, PACKING & KEDAI SALES) ====================

function ensureUmkmShopBaseline(umkmUserId: string) {
  const store = db.getSnapshot();
  const existing = store.umkm_shop_stocks.filter((s) => s.umkm_user_id === umkmUserId);
  if (existing.length > 0) {
    let changed = false;
    for (const s of existing) {
      if (typeof s.retail_price_idr !== 'number' || s.retail_price_idr <= 0) {
        const inv = store.inventory_items.find((i) => i.id === s.inventory_item_id);
        s.retail_price_idr = inv ? Math.round((inv.unit_price_idr * 1.25) / 500) * 500 : 25_000;
        changed = true;
      }
    }
    if (changed) db.commit();
    return existing;
  }

  const nowIso = new Date().toISOString();
  const catalogItems = store.inventory_items.filter((i) => i.stage !== 'raw_leaf');
  const created = catalogItems.map((item) => {
    const record = {
      id: `shop-${crypto.randomUUID()}`,
      umkm_user_id: umkmUserId,
      inventory_item_id: item.id,
      name: item.name,
      stage: item.stage,
      grade: item.grade,
      unit: item.unit,
      shop_qty: 0,
      safety_qty: item.unit === 'pack' ? 10 : 5,
      retail_price_idr: Math.round((item.unit_price_idr * 1.25) / 500) * 500,
      last_opname_at: nowIso,
      last_note: 'Belum ada stok di kedai',
    };
    store.umkm_shop_stocks.push(record);
    return record;
  });
  db.commit();
  return created;
}

apiRouter.get('/umkm/shop-stock', requireAuth, requireRole('umkm_partner'), (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const shopStocks = ensureUmkmShopBaseline(userId);
  const store = db.getSnapshot();
  const packLogs = store.umkm_pack_logs
    .filter((l) => l.umkm_user_id === userId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 15);
  const saleLogs = store.umkm_sale_logs
    .filter((l) => l.umkm_user_id === userId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 20);
  res.json({ shop_stocks: shopStocks, pack_logs: packLogs, sale_logs: saleLogs });
});

apiRouter.post('/umkm/shop-stock/opname', requireAuth, requireRole('umkm_partner'), (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const { shop_stock_id, actual_qty, note } = req.body ?? {};
  const qty = Number(actual_qty);
  if (!Number.isFinite(qty) || qty < 0 || qty > 10_000) {
    res.status(400).json({ error: 'Jumlah stok fisik harus antara 0 hingga 10.000.' });
    return;
  }

  ensureUmkmShopBaseline(userId);
  const store = db.getSnapshot();
  const item = store.umkm_shop_stocks.find((s) => s.id === shop_stock_id && s.umkm_user_id === userId);
  if (!item) {
    res.status(404).json({ error: 'Item stok kedai tidak ditemukan.' });
    return;
  }

  item.shop_qty = Number(qty.toFixed(1));
  item.last_opname_at = new Date().toISOString();
  item.last_note =
    typeof note === 'string' && note.trim() ? note.trim().slice(0, 160) : 'Cek ulang stok fisik kedai (opname)';
  db.commit();
  res.json({ shop_stock: item });
});

apiRouter.post('/umkm/shop-stock/pack', requireAuth, requireRole('umkm_partner'), (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const { source_shop_stock_id, target_shop_stock_id, used_kg, packed_count, note } = req.body ?? {};
  const used = Number(used_kg);
  const packed = Number(packed_count);

  if (!Number.isFinite(used) || used <= 0 || !Number.isFinite(packed) || packed < 1) {
    res.status(400).json({ error: 'Masukkan berat teh curah (> 0 kg) dan jumlah kemasan hasil (>= 1 pack).' });
    return;
  }

  ensureUmkmShopBaseline(userId);
  const store = db.getSnapshot();
  const source = store.umkm_shop_stocks.find(
    (s) => s.id === source_shop_stock_id && s.umkm_user_id === userId && s.stage === 'processed_tea'
  );
  const target = store.umkm_shop_stocks.find(
    (s) => s.id === target_shop_stock_id && s.umkm_user_id === userId && s.stage === 'packaged_product'
  );

  if (!source || !target) {
    res.status(404).json({ error: 'Pilih stok teh curah asal dan produk kemasan tujuan yang valid.' });
    return;
  }

  if (source.shop_qty + 0.001 < used) {
    res.status(409).json({
      error: `Stok ${source.name} di kedai tidak cukup (tersisa ${source.shop_qty} ${source.unit}).`,
    });
    return;
  }

  const nowIso = new Date().toISOString();
  source.shop_qty = Math.max(0, Number((source.shop_qty - used).toFixed(1)));
  source.last_opname_at = nowIso;
  source.last_note = `Dipakai kemas ${Math.round(packed)} pack`;

  target.shop_qty = Math.round(target.shop_qty + packed);
  target.last_opname_at = nowIso;
  target.last_note = `Tambah ${Math.round(packed)} pack dari kemas ulang`;

  const packLog = {
    id: `upack-${crypto.randomUUID()}`,
    umkm_user_id: userId,
    source_item_id: source.id,
    source_name: source.name,
    target_item_id: target.id,
    target_name: target.name,
    used_kg: Number(used.toFixed(1)),
    packed_count: Math.round(packed),
    note: typeof note === 'string' && note.trim() ? note.trim().slice(0, 160) : null,
    created_at: nowIso,
  };
  store.umkm_pack_logs.push(packLog);
  db.commit();

  res.status(201).json({ pack_log: packLog, source, target });
});

apiRouter.patch(
  '/umkm/shop-stock/:id/price',
  requireAuth,
  requireRole('umkm_partner'),
  (req: AuthenticatedRequest, res) => {
    const userId = req.user!.id;
    const { id } = req.params;
    const price = Number(req.body?.retail_price_idr);
    if (!Number.isFinite(price) || price < 500 || price > 10_000_000) {
      res.status(400).json({ error: 'Harga jual kedai harus antara Rp 500 hingga Rp 10.000.000.' });
      return;
    }

    ensureUmkmShopBaseline(userId);
    const store = db.getSnapshot();
    const item = store.umkm_shop_stocks.find((s) => s.id === id && s.umkm_user_id === userId);
    if (!item) {
      res.status(404).json({ error: 'Produk stok kedai tidak ditemukan.' });
      return;
    }

    item.retail_price_idr = Math.round(price);
    db.commit();
    res.json({ shop_stock: item });
  }
);

apiRouter.post('/umkm/shop-stock/sell', requireAuth, requireRole('umkm_partner'), (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const { shop_stock_id, sold_qty, unit_price_idr, note } = req.body ?? {};
  const qty = Number(sold_qty);

  if (!Number.isFinite(qty) || qty <= 0 || qty > 10_000) {
    res.status(400).json({ error: 'Masukkan jumlah terjual lebih dari 0.' });
    return;
  }

  ensureUmkmShopBaseline(userId);
  const store = db.getSnapshot();
  const item = store.umkm_shop_stocks.find((s) => s.id === shop_stock_id && s.umkm_user_id === userId);
  if (!item) {
    res.status(404).json({ error: 'Produk kedai tidak ditemukan.' });
    return;
  }

  if (item.unit === 'pack' && !Number.isInteger(qty)) {
    res.status(400).json({ error: 'Jumlah terjual produk kemasan harus berupa angka bulat (pack).' });
    return;
  }

  if (item.shop_qty + 0.001 < qty) {
    res.status(409).json({
      error: `Stok ${item.name} di kedai hanya tersisa ${item.shop_qty} ${item.unit}.`,
    });
    return;
  }

  const resolvedPrice =
    unit_price_idr !== undefined && Number.isFinite(Number(unit_price_idr)) && Number(unit_price_idr) > 0
      ? Math.round(Number(unit_price_idr))
      : item.retail_price_idr ?? 25_000;

  if (resolvedPrice < 500 || resolvedPrice > 10_000_000) {
    res.status(400).json({ error: 'Harga jual per satuan tidak valid.' });
    return;
  }

  const nowIso = new Date().toISOString();
  item.shop_qty = Math.max(0, Number((item.shop_qty - qty).toFixed(item.unit === 'pack' ? 0 : 1)));
  item.retail_price_idr = resolvedPrice;
  item.last_opname_at = nowIso;
  item.last_note = `Terjual ${qty} ${item.unit} di kedai`;

  const saleLog = {
    id: `usale-${crypto.randomUUID()}`,
    umkm_user_id: userId,
    shop_stock_id: item.id,
    item_name: item.name,
    unit: item.unit,
    sold_qty: Number(qty.toFixed(item.unit === 'pack' ? 0 : 1)),
    unit_price_idr: resolvedPrice,
    total_idr: Math.round(qty * resolvedPrice),
    note: typeof note === 'string' && note.trim() ? note.trim().slice(0, 160) : null,
    created_at: nowIso,
  };

  store.umkm_sale_logs.push(saleLog);
  db.commit();
  res.status(201).json({ sale_log: saleLog, shop_stock: item });
});

// ==================== ROLE-SCOPED FINANCE SUMMARY ====================

apiRouter.get('/finance/summary', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const store = db.getSnapshot();
  const todayWib = getWibDateKey();

  const resolveBatchVerifiedValue = (b: (typeof store.harvest_batches)[number]) => {
    if (typeof b.verified_total_idr === 'number' && Number.isFinite(b.verified_total_idr)) {
      return b.verified_total_idr;
    }
    if (b.status === 'split_verified' && Array.isArray(b.split_allocations)) {
      return b.split_allocations.reduce(
        (sum, s) => sum + Math.round(s.weight_kg * getRawGradeUnitPriceIdr(s.grade)),
        0
      );
    }
    const w = b.verified_weight_kg ?? b.weight_kg;
    return Math.round(w * getRawGradeUnitPriceIdr(b.final_grade));
  };

  if (user.role === 'mandor') {
    const ownBatches = store.harvest_batches.filter((b) => b.mandor_id === user.id);
    const verified = ownBatches.filter((b) => b.status === 'verified' || b.status === 'split_verified');
    const pending = ownBatches.filter((b) => b.status === 'submitted');
    const todayVerified = verified.filter((b) => getWibDateKey(b.verified_at || b.device_recorded_at) === todayWib);

    const summary: RoleFinanceSummary = {
      role: user.role,
      date_wib: todayWib,
      mandor: {
        verified_payout_idr: verified.reduce((sum, b) => sum + resolveBatchVerifiedValue(b), 0),
        pending_estimate_idr: pending.reduce(
          (sum, b) => sum + Math.round(b.weight_kg * getRawGradeUnitPriceIdr(b.final_grade)),
          0
        ),
        today_payout_idr: todayVerified.reduce((sum, b) => sum + resolveBatchVerifiedValue(b), 0),
        today_verified_kg: Number(
          todayVerified.reduce((sum, b) => sum + (b.verified_weight_kg ?? b.weight_kg), 0).toFixed(1)
        ),
      },
    };
    res.json({ summary });
    return;
  }

  if (user.role === 'umkm_partner') {
    const ownOrders = store.umkm_orders.filter((o) => o.umkm_user_id === user.id && o.status !== 'cancelled');
    const billedOrders = ownOrders.filter((o) => !o.is_preorder);
    const preorderOrders = ownOrders.filter((o) => o.is_preorder);
    const ownSales = store.umkm_sale_logs.filter((s) => s.umkm_user_id === user.id);

    const shopRevenue = ownSales.reduce((sum, s) => sum + s.total_idr, 0);
    const todayShopRevenue = ownSales
      .filter((s) => getWibDateKey(s.created_at) === todayWib)
      .reduce((sum, s) => sum + s.total_idr, 0);
    const factorySpend = billedOrders.reduce((sum, o) => sum + computeOrderFinalAmount(o), 0);
    const preorderEstimate = preorderOrders.reduce(
      (sum, o) => sum + (o.estimated_total_idr ?? o.total_price_idr),
      0
    );

    const summary: RoleFinanceSummary = {
      role: user.role,
      date_wib: todayWib,
      umkm: {
        shop_revenue_idr: shopRevenue,
        today_shop_revenue_idr: todayShopRevenue,
        factory_spend_idr: factorySpend,
        preorder_estimate_idr: preorderEstimate,
        net_cashflow_idr: shopRevenue - factorySpend,
      },
    };
    res.json({ summary });
    return;
  }

  // warehouse_admin & super_admin
  const verifiedBatches = store.harvest_batches.filter(
    (b) => b.status === 'verified' || b.status === 'split_verified'
  );
  const activeOrders = store.umkm_orders.filter((o) => o.status !== 'cancelled' && !o.is_preorder);
  const completedOrders = activeOrders.filter((o) => o.status === 'completed');

  const harvestPurchaseIdr = verifiedBatches.reduce((sum, b) => sum + resolveBatchVerifiedValue(b), 0);
  const umkmSalesCompletedIdr = completedOrders.reduce((sum, o) => sum + computeOrderFinalAmount(o), 0);
  const umkmSalesActiveIdr = activeOrders.reduce((sum, o) => sum + computeOrderFinalAmount(o), 0);
  const todayIntakeIdr = verifiedBatches
    .filter((b) => getWibDateKey(b.verified_at || b.server_received_at) === todayWib)
    .reduce((sum, b) => sum + resolveBatchVerifiedValue(b), 0);
  const todaySalesIdr = activeOrders
    .filter((o) => getWibDateKey(o.created_at) === todayWib)
    .reduce((sum, o) => sum + computeOrderFinalAmount(o), 0);

  const summary: RoleFinanceSummary = {
    role: user.role,
    date_wib: todayWib,
    warehouse: {
      harvest_purchase_idr: harvestPurchaseIdr,
      umkm_sales_completed_idr: umkmSalesCompletedIdr,
      umkm_sales_active_idr: umkmSalesActiveIdr,
      gross_margin_idr: umkmSalesCompletedIdr - harvestPurchaseIdr,
      today_intake_idr: todayIntakeIdr,
      today_sales_idr: todaySalesIdr,
    },
  };
  res.json({ summary });
});

// ==================== SUPER ADMIN & PRICING MANAGEMENT ====================

apiRouter.get('/admin/users', requireAuth, requireRole('super_admin'), (_req, res) => {
  const store = db.getSnapshot();
  const safeUsers = store.users.map((u) => ({
    id: u.id,
    username: u.username,
    full_name: u.full_name,
    role: u.role,
    default_block_code: u.default_block_code,
    organization_name: u.organization_name,
    is_demo_account: u.is_demo_account,
    created_at: u.created_at,
  }));
  res.json({ users: safeUsers });
});

apiRouter.put('/admin/users/:id/role', requireAuth, requireRole('super_admin'), (req, res) => {
  const { id } = req.params;
  const { role } = req.body ?? {};
  if (!VALID_ROLES.includes(role as UserRole)) {
    res.status(400).json({ error: 'Peran pengguna tidak valid.' });
    return;
  }
  const store = db.getSnapshot();
  const target = store.users.find((u) => u.id === id);
  if (!target) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  target.role = role as UserRole;
  db.commit();
  res.json({ ok: true, user: toPublicUser(target) });
});

apiRouter.post('/admin/users', requireAuth, requireRole('super_admin'), (req, res) => {
  const { username, password, full_name, role, default_block_code, organization_name } = req.body ?? {};

  if (typeof username !== 'string' || !/^[a-zA-Z0-9._-]{3,32}$/.test(username.trim())) {
    res.status(400).json({
      error: 'Username harus 3–32 karakter (huruf, angka, titik, garis bawah, atau tanda hubung).',
    });
    return;
  }

  if (typeof password !== 'string' || password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Kata sandi minimal 6 karakter.' });
    return;
  }

  if (typeof full_name !== 'string' || full_name.trim().length < 2) {
    res.status(400).json({ error: 'Nama lengkap wajib diisi minimal 2 karakter.' });
    return;
  }

  if (!VALID_ROLES.includes(role as UserRole)) {
    res.status(400).json({ error: 'Peran pengguna tidak valid.' });
    return;
  }

  const normalizedUsername = username.trim().toLowerCase();
  const store = db.getSnapshot();

  if (store.users.some((u) => u.username === normalizedUsername)) {
    res.status(409).json({ error: 'Username sudah terdaftar.' });
    return;
  }

  const validBlock =
    role === 'mandor'
      ? store.plantation_blocks.find((b) => b.block_code === default_block_code)?.block_code ??
        store.plantation_blocks[0]?.block_code ??
        'BLK-A1'
      : null;

  const newUser = {
    id: `usr-${crypto.randomUUID()}`,
    username: normalizedUsername,
    full_name: full_name.trim(),
    role: role as UserRole,
    default_block_code: validBlock,
    organization_name:
      role === 'umkm_partner'
        ? (typeof organization_name === 'string' && organization_name.trim()) || full_name.trim()
        : role === 'warehouse_admin'
          ? 'Gudang Pabrik Mitra Utama'
          : null,
    password_hash: hashPassword(password),
    is_demo_account: false,
    created_at: new Date().toISOString(),
  };

  store.users.push(newUser);
  db.commit();

  res.status(201).json({
    ok: true,
    user: toPublicUser(newUser),
  });
});

apiRouter.delete('/admin/users/:id', requireAuth, requireRole('super_admin'), (req: AuthenticatedRequest, res) => {
  const { id } = req.params;
  const store = db.getSnapshot();
  const idx = store.users.findIndex((u) => u.id === id);
  if (idx === -1) {
    res.status(404).json({ error: 'Pengguna tidak ditemukan.' });
    return;
  }
  if (store.users[idx].id === req.user?.id) {
    res.status(400).json({ error: 'Tidak dapat menghapus akun Anda sendiri saat sedang masuk.' });
    return;
  }
  const deletedUserId = store.users[idx].id;
  store.users.splice(idx, 1);
  store.sessions = store.sessions.filter((s) => s.user_id !== deletedUserId);
  db.commit();
  res.json({ ok: true });
});

apiRouter.post('/admin/inventory', requireAuth, requireRole('super_admin'), (req, res) => {
  const { name, stage, grade, unit, unit_price_idr, description, pack_weight_kg } = req.body ?? {};

  if (typeof name !== 'string' || name.trim().length < 2) {
    res.status(400).json({ error: 'Nama produk teh wajib diisi minimal 2 karakter.' });
    return;
  }
  if (!['raw_leaf', 'processed_tea', 'packaged_product'].includes(stage)) {
    res.status(400).json({ error: 'Tahapan produk tidak valid.' });
    return;
  }
  if (!['grade_a_peko', 'grade_b_young', 'grade_c_mature'].includes(grade)) {
    res.status(400).json({ error: 'Mutu (grade) tidak valid.' });
    return;
  }
  if (!['kg', 'pack'].includes(unit)) {
    res.status(400).json({ error: 'Satuan harus kg atau pack.' });
    return;
  }
  const price = Number(unit_price_idr);
  if (!Number.isFinite(price) || price < 0 || price > 100_000_000) {
    res.status(400).json({ error: 'Harga satuan IDR harus berupa angka antara Rp 0 hingga Rp 100.000.000.' });
    return;
  }

  const store = db.getSnapshot();
  const nowIso = new Date().toISOString();
  const newItem = {
    id: `inv-${crypto.randomUUID()}`,
    sku_code: `SKU-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
    stage: stage as any,
    grade: grade as any,
    name: name.trim(),
    description: typeof description === 'string' && description.trim() ? description.trim() : 'Produk teh standar TeaStock AI.',
    unit: unit as any,
    pack_weight_kg: Number(pack_weight_kg) || (unit === 'pack' ? 0.25 : 1),
    available_qty: 0,
    wip_qty: 0,
    reserved_qty: 0,
    safety_stock_qty: 20,
    unit_price_idr: Math.round(price),
    stock_status_reason: stage === 'raw_leaf' ? ('awaiting_harvest' as StockStatusReason) : ('sold_out' as StockStatusReason),
    status_explanation: 'Produk baru ditambahkan — stok awal 0.',
    substitute_item_id: null,
    next_estimated_arrival: null,
    version: 1,
    updated_at: nowIso,
  };

  store.inventory_items.push(newItem);
  db.commit();

  res.status(201).json({ ok: true, inventory_item: newItem, inventory_items: store.inventory_items });
});

apiRouter.put('/admin/inventory/:id/price', requireAuth, requireRole('super_admin', 'warehouse_admin'), (req, res) => {
  const { id } = req.params;
  const { unit_price_idr } = req.body ?? {};
  const price = Number(unit_price_idr);
  if (!Number.isFinite(price) || price < 0 || price > 100_000_000) {
    res.status(400).json({ error: 'Harga satuan IDR harus berupa angka valid antara Rp 0 hingga Rp 100.000.000.' });
    return;
  }
  const store = db.getSnapshot();
  const item = store.inventory_items.find((i) => i.id === id);
  if (!item) {
    res.status(404).json({ error: 'Item produk inventaris tidak ditemukan.' });
    return;
  }
  item.unit_price_idr = Math.round(price);
  item.version += 1;
  item.updated_at = new Date().toISOString();
  db.commit();
  res.json({ ok: true, inventory_item: item });
});

apiRouter.delete('/blocks/:code', requireAuth, requireRole('super_admin', 'warehouse_admin'), (req, res) => {
  const code = req.params.code?.toUpperCase();
  const store = db.getSnapshot();
  const idx = store.plantation_blocks.findIndex((b) => b.block_code.toUpperCase() === code);
  if (idx === -1) {
    res.status(404).json({ error: 'Blok kebun tidak ditemukan.' });
    return;
  }
  store.plantation_blocks.splice(idx, 1);
  db.commit();
  res.json({ ok: true, blocks: store.plantation_blocks });
});

