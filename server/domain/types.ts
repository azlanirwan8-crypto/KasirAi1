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

export interface UserRecord {
  id: string;
  username: string;
  full_name: string;
  role: UserRole;
  default_block_code: string | null;
  organization_name: string | null;
  password_hash: string;
  is_demo_account?: boolean;
  created_at: string;
}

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

export interface SessionRecord {
  token_hash: string;
  user_id: string;
  expires_at: string;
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

export interface DatabaseSchema {
  users: UserRecord[];
  sessions: SessionRecord[];
  plantation_blocks: PlantationBlock[];
  warehouses: WarehouseFacility[];
  harvest_batches: HarvestBatch[];
  inventory_items: InventoryItem[];
  inventory_lots: InventoryLot[];
  processing_batches: ProcessingBatch[];
  stock_movements: StockMovement[];
  umkm_orders: UmkmOrder[];
  umkm_shop_stocks: UmkmShopStockItem[];
  umkm_pack_logs: UmkmPackLog[];
  umkm_sale_logs: UmkmSaleLog[];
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
