export type UserRole = 'mandor' | 'warehouse_admin' | 'umkm_partner' | 'super_admin';

export type TeaGrade = 'grade_a_peko' | 'grade_b_young' | 'grade_c_mature';

export type ProductStage = 'raw_leaf' | 'processed_tea' | 'packaged_product';

export type BatchStatus = 'submitted' | 'verified' | 'split_verified' | 'rejected';

export type StockStatusReason =
  | 'available'
  | 'low_stock'
  | 'awaiting_harvest'
  | 'in_processing'
  | 'packaging_out'
  | 'sold_out';

export type StockMovementType =
  | 'intake_harvest'
  | 'processing_consume'
  | 'processing_output'
  | 'manual_adjustment'
  | 'umkm_dispatch';

export type OrderStatus =
  | 'pending'
  | 'approved'
  | 'dispatched'
  | 'completed'
  | 'cancelled';

export interface PublicUser {
  id: string;
  username: string;
  full_name: string;
  role: UserRole;
  default_block_code: string | null;
  organization_name: string | null;
  is_demo_account?: boolean;
  created_at: string;
}

export interface PlantationBlock {
  block_code: string;
  block_name: string;
  elevation_m: number;
  region_name: string;
  daily_target_kg: number;
  qr_payload: string;
}

export interface BatchSplitAllocation {
  grade: TeaGrade;
  weight_kg: number;
}

export interface BatchSplitValueAllocation {
  grade: TeaGrade;
  weight_kg: number;
  unit_price_idr: number;
  subtotal_idr: number;
}

export interface WarehouseFacility {
  id: string;
  code: string;
  name: string;
  region: string;
  distance_km: number;
  transport_cost_per_kg: number;
  is_open: boolean;
  daily_quota_kg: number;
  today_intake_kg: number;
  buying_prices: {
    grade_a_peko: number;
    grade_b_young: number;
    grade_c_mature: number;
  };
  selling_prices: {
    grade_a_peko: number;
    grade_b_young: number;
    grade_c_mature: number;
  };
  notes?: string;
  updated_at: string;
}

export interface HarvestBatch {
  id: string;
  batch_code: string;
  mandor_id: string;
  mandor_name: string;
  block_code: string;
  target_warehouse_id?: string | null;
  target_warehouse_name?: string | null;
  estimated_unit_price_idr?: number | null;
  estimated_transport_cost_idr?: number | null;
  estimated_net_payout_idr?: number | null;
  weight_kg: number;
  suggested_grade: TeaGrade | null;
  final_grade: TeaGrade;
  split_allocations: BatchSplitAllocation[] | null;
  manual_override: boolean;
  override_reason: string | null;
  moisture_estimate_pct: number | null;
  ai_confidence: number | null;
  ai_notes: string | null;
  photo_storage_path: string | null;
  status: BatchStatus;
  warehouse_notes: string | null;
  verified_by: string | null;
  verified_at: string | null;
  verified_weight_kg?: number | null;
  variance_reason?: string | null;
  intake_target?: 'wip_withering' | 'ready_raw' | null;
  unit_price_snapshot_idr?: number | null;
  verified_total_idr?: number | null;
  split_value_allocations?: BatchSplitValueAllocation[] | null;
  trace_summary?: string | null;
  device_recorded_at: string;
  server_received_at: string;
  client_offline_id: string | null;
}

export interface InventoryItem {
  id: string;
  sku_code: string;
  stage: ProductStage;
  grade: TeaGrade;
  name: string;
  description: string;
  unit: 'kg' | 'pack';
  pack_weight_kg: number;
  available_qty: number;
  wip_qty: number;
  reserved_qty: number;
  safety_stock_qty: number;
  unit_price_idr: number;
  stock_status_reason: StockStatusReason;
  status_explanation: string;
  substitute_item_id: string | null;
  next_estimated_arrival: string | null;
  version: number;
  updated_at: string;
}

export interface InventoryLot {
  id: string;
  lot_code: string;
  inventory_item_id: string;
  grade: TeaGrade;
  stage: ProductStage;
  source_reference: string;
  initial_qty: number;
  remaining_qty: number;
  received_at: string;
  best_before_at: string;
  status: 'active' | 'depleted' | 'expired';
}

export interface ProcessingBatch {
  id: string;
  process_code: string;
  input_item_id: string;
  output_item_id: string;
  input_qty: number;
  output_qty: number;
  yield_ratio: number;
  actor_id: string;
  actor_name: string;
  note: string;
  created_at: string;
}

export interface StockMovement {
  id: string;
  inventory_item_id: string;
  lot_code: string | null;
  grade: TeaGrade;
  stage: ProductStage;
  movement_type: StockMovementType;
  delta_qty: number;
  balance_after_qty: number;
  reference_code: string;
  actor_id: string;
  actor_name: string;
  note: string;
  created_at: string;
}

export type OrderPaymentStatus = 'unpaid_preorder' | 'invoiced' | 'paid' | 'cancelled';

export interface UmkmOrder {
  id: string;
  order_code: string;
  umkm_user_id: string;
  umkm_name: string;
  organization_name: string;
  warehouse_id?: string | null;
  warehouse_name?: string | null;
  inventory_item_id: string;
  grade: TeaGrade;
  stage: ProductStage;
  requested_qty: number;
  unit: 'kg' | 'pack';
  unit_price_snapshot_idr?: number;
  estimated_total_idr?: number;
  final_total_idr?: number | null;
  total_price_idr: number;
  payment_status?: OrderPaymentStatus;
  is_preorder: boolean;
  allocated_lots: Array<{ lot_code: string; qty: number }>;
  status: OrderStatus;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface StockRecommendation {
  inventory_item_id: string;
  item_name: string;
  stage: ProductStage;
  grade: TeaGrade;
  available_qty: number;
  wip_qty: number;
  safety_stock_qty: number;
  avg_daily_usage: number;
  recommended_restock_qty: number;
  priority_level: 'urgent' | 'watch' | 'healthy';
  recommendation_source: 'baseline_rule' | 'weighted_moving_average';
  fifo_fefo_alert: string | null;
  guidance_text: string;
}

export interface UmkmShopStockItem {
  id: string;
  umkm_user_id: string;
  inventory_item_id: string;
  name: string;
  stage: ProductStage;
  grade: TeaGrade;
  unit: 'kg' | 'pack';
  shop_qty: number;
  safety_qty: number;
  retail_price_idr?: number;
  last_opname_at: string;
  last_note: string | null;
}

export interface UmkmPackLog {
  id: string;
  umkm_user_id: string;
  source_item_id: string;
  source_name: string;
  target_item_id: string;
  target_name: string;
  used_kg: number;
  packed_count: number;
  note: string | null;
  created_at: string;
}

export interface UmkmSaleLog {
  id: string;
  umkm_user_id: string;
  shop_stock_id: string;
  item_name: string;
  unit: 'kg' | 'pack';
  sold_qty: number;
  unit_price_idr: number;
  total_idr: number;
  note: string | null;
  created_at: string;
}

export interface RoleFinanceSummary {
  role: UserRole;
  date_wib: string;
  mandor?: {
    verified_payout_idr: number;
    pending_estimate_idr: number;
    today_payout_idr: number;
    today_verified_kg: number;
  };
  warehouse?: {
    harvest_purchase_idr: number;
    umkm_sales_completed_idr: number;
    umkm_sales_active_idr: number;
    gross_margin_idr: number;
    today_intake_idr: number;
    today_sales_idr: number;
  };
  umkm?: {
    shop_revenue_idr: number;
    today_shop_revenue_idr: number;
    factory_spend_idr: number;
    preorder_estimate_idr: number;
    net_cashflow_idr: number;
  };
}

export type InspectionStatus = 'tea_detected' | 'not_tea' | 'unclear_image' | 'service_fallback';

export interface LeafInspectionResult {
  is_tea_related: boolean;
  status: InspectionStatus;
  suggested_grade: TeaGrade | null;
  estimated_moisture_pct: number | null;
  confidence_score: number;
  visual_indicators: string[];
  assistant_summary: string;
  next_action: 'retake_photo' | 'confirm_grade_or_continue' | 'manual_input';
  disclaimer: string;
}

export interface OfflineHarvestDraft {
  client_offline_id: string;
  block_code: string;
  target_warehouse_id?: string | null;
  target_warehouse_name?: string | null;
  estimated_unit_price_idr?: number | null;
  estimated_transport_cost_idr?: number | null;
  estimated_net_payout_idr?: number | null;
  weight_kg: number;
  confirm_high_weight: boolean;
  suggested_grade: TeaGrade | null;
  final_grade: TeaGrade;
  manual_override: boolean;
  override_reason: string | null;
  moisture_estimate_pct: number | null;
  ai_confidence: number | null;
  ai_notes: string | null;
  photo_storage_path: string | null;
  device_recorded_at: string;
  sync_status?: 'waiting' | 'failed';
  last_error?: string | null;
}

export const ROLE_LABELS: Record<UserRole, { title: string; short: string; description: string }> = {
  mandor: {
    title: 'Mandor / Pemetik Kebun',
    short: 'Mandor Kebun',
    description: 'Catat timbangan panen blok, cek kode blok, dan simpan antrean di HP saat sinyal lemah.',
  },
  warehouse_admin: {
    title: 'Admin Gudang Pabrik',
    short: 'Admin Gudang',
    description: 'Terima hasil kebun, pecah mutu, catat pengolahan, kelola stok, dan proses pesanan UMKM.',
  },
  umkm_partner: {
    title: 'Mitra UMKM Teh',
    short: 'Mitra UMKM',
    description: 'Pantau stok curah & kemasan siap kirim, lihat alasan stok kosong, produk pengganti, dan pesan.',
  },
  super_admin: {
    title: 'Super Admin Sistem',
    short: 'Super Admin',
    description: 'Kelola blok kebun, atur harga produk/grade, dan kelola akun pengguna.',
  },
};

export const GRADE_LABELS: Record<TeaGrade, { name: string; short: string; hint: string }> = {
  grade_a_peko: {
    name: 'Grade A · Pucuk Peko Super',
    short: 'Grade A (Peko)',
    hint: 'Kuncup + 1-2 daun muda segar, minim batang',
  },
  grade_b_young: {
    name: 'Grade B · Daun Muda Reguler',
    short: 'Grade B (Muda)',
    hint: '2-3 daun muda seimbang, sedikit tangkai halus',
  },
  grade_c_mature: {
    name: 'Grade C · Daun Tua / Seduh Kuat',
    short: 'Grade C (Tua)',
    hint: 'Daun lebar lebih matang, tangkai lebih tebal',
  },
};

export const STAGE_LABELS: Record<ProductStage, string> = {
  raw_leaf: 'Daun Basah Kebun',
  processed_tea: 'Teh Kering Curah',
  packaged_product: 'Kemasan Siap Jual',
};

export const STOCK_REASON_LABELS: Record<StockStatusReason, { label: string }> = {
  available: { label: 'Siap Kirim' },
  low_stock: { label: 'Stok Menipis' },
  in_processing: { label: 'Sedang Diolah' },
  packaging_out: { label: 'Kemasan Kosong (Curah Ada)' },
  awaiting_harvest: { label: 'Menunggu Setoran Kebun' },
  sold_out: { label: 'Habis Terjual' },
};

export const BATCH_STATUS_LABELS: Record<BatchStatus, string> = {
  submitted: 'Menunggu Verifikasi Gudang',
  verified: 'Diterima Gudang',
  split_verified: 'Diterima (Pecah Mutu)',
  rejected: 'Perlu Pengecekan Ulang',
};

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Menunggu Konfirmasi',
  approved: 'Disetujui Gudang',
  dispatched: 'Dalam Pengiriman',
  completed: 'Selesai Diterima',
  cancelled: 'Dibatalkan',
};

export function formatIdr(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatDateTimeId(isoString: string | null): string {
  if (!isoString) return '-';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '-';
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}
