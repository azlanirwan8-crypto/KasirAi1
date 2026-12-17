import crypto from 'node:crypto';
import { db } from '../data/database.ts';
import type {
  InventoryItem,
  InventoryLot,
  StockRecommendation,
  StockStatusReason,
  TeaGrade,
} from '../domain/types.ts';

export function computeDerivedStockReason(item: InventoryItem): StockStatusReason {
  if (item.available_qty <= 0) {
    if (item.stock_status_reason === 'packaging_out' && item.stage === 'packaged_product') {
      return 'packaging_out';
    }
    if (item.wip_qty > 0 || item.stock_status_reason === 'in_processing') {
      return 'in_processing';
    }
    if (item.stock_status_reason === 'awaiting_harvest') {
      return 'awaiting_harvest';
    }
    return 'sold_out';
  }
  if (item.available_qty < item.safety_stock_qty) {
    return 'low_stock';
  }
  return 'available';
}

export function defaultExplanationForReason(reason: StockStatusReason, item: InventoryItem): string {
  switch (reason) {
    case 'available':
      return `Stok ${item.name} siap diproses atau dikirim sesuai prioritas FIFO/FEFO.`;
    case 'low_stock':
      return `Stok menipis (${item.available_qty} ${item.unit}, di bawah batas aman ${item.safety_stock_qty} ${item.unit}).`;
    case 'in_processing':
      return `Stok siap kirim kosong sementara: ${item.wip_qty} ${item.unit} masih dalam proses olah/pelayuan di pabrik.`;
    case 'packaging_out':
      return 'Kemasan siap jual kosong (0 pack), namun stok teh curah masih tersedia untuk dikemas atau dipesan curah.';
    case 'awaiting_harvest':
      return 'Belum ada kiriman panen terbaru dari kebun untuk mutu ini.';
    case 'sold_out':
      return 'Stok habis terjual. Anda dapat menitip pre-order atau memilih produk substitusi.';
  }
}

/**
 * Allocates stock strictly following FEFO (best_before_at ASC, then received_at ASC)
 * across active inventory lots, supporting automatic multi-lot split allocation.
 */
export function allocateLotsFEFO(
  inventoryItemId: string,
  requestedQty: number
): { ok: boolean; allocations: Array<{ lot_code: string; qty: number }> } {
  const store = db.getSnapshot();
  const activeLots = store.inventory_lots
    .filter(
      (lot) =>
        lot.inventory_item_id === inventoryItemId &&
        lot.status === 'active' &&
        lot.remaining_qty > 0
    )
    .sort((a, b) => {
      const expDiff = new Date(a.best_before_at).getTime() - new Date(b.best_before_at).getTime();
      if (expDiff !== 0) return expDiff;
      return new Date(a.received_at).getTime() - new Date(b.received_at).getTime();
    });

  const totalLotAvailable = activeLots.reduce((sum, lot) => sum + lot.remaining_qty, 0);
  if (totalLotAvailable + 0.001 < requestedQty) {
    return { ok: false, allocations: [] };
  }

  let remainingToTake = requestedQty;
  const allocations: Array<{ lot_code: string; qty: number }> = [];

  for (const lot of activeLots) {
    if (remainingToTake <= 0) break;
    const take = Number(Math.min(lot.remaining_qty, remainingToTake).toFixed(2));
    if (take <= 0) continue;

    lot.remaining_qty = Number((lot.remaining_qty - take).toFixed(2));
    if (lot.remaining_qty <= 0) {
      lot.remaining_qty = 0;
      lot.status = 'depleted';
    }
    allocations.push({ lot_code: lot.lot_code, qty: take });
    remainingToTake = Number((remainingToTake - take).toFixed(2));
  }

  return { ok: true, allocations };
}

export function createLotForItem(params: {
  item: InventoryItem;
  qty: number;
  sourceReference: string;
}): InventoryLot {
  const store = db.getSnapshot();
  const now = new Date();
  const shelfLifeHours =
    params.item.stage === 'raw_leaf' ? 14 : params.item.stage === 'processed_tea' ? 24 * 120 : 24 * 180;

  const prefix =
    params.item.stage === 'raw_leaf' ? 'LOT-RAW' : params.item.stage === 'processed_tea' ? 'LOT-DRY' : 'LOT-PKT';
  const lot: InventoryLot = {
    id: `lot-${crypto.randomUUID()}`,
    lot_code: `${prefix}-${String(store.inventory_lots.length + 1).padStart(3, '0')}`,
    inventory_item_id: params.item.id,
    grade: params.item.grade,
    stage: params.item.stage,
    source_reference: params.sourceReference,
    initial_qty: Number(params.qty.toFixed(2)),
    remaining_qty: Number(params.qty.toFixed(2)),
    received_at: now.toISOString(),
    best_before_at: new Date(now.getTime() + shelfLifeHours * 3600_000).toISOString(),
    status: 'active',
  };

  store.inventory_lots.push(lot);
  return lot;
}

export function buildStockRecommendations(): StockRecommendation[] {
  const store = db.getSnapshot();
  const now = Date.now();

  return store.inventory_items.map((item) => {
    const outMovements = store.stock_movements.filter(
      (m) => m.inventory_item_id === item.id && m.delta_qty < 0
    );

    const hasEnoughHistory = outMovements.length >= 5;
    let avgDailyUsage = 0;

    if (hasEnoughHistory) {
      const recent7d = outMovements
        .filter((m) => now - new Date(m.created_at).getTime() <= 7 * 24 * 3600_000)
        .reduce((sum, m) => sum + Math.abs(m.delta_qty), 0);
      const older = outMovements
        .filter((m) => now - new Date(m.created_at).getTime() > 7 * 24 * 3600_000)
        .reduce((sum, m) => sum + Math.abs(m.delta_qty), 0);
      avgDailyUsage = Number(((recent7d / 7) * 0.7 + (older / 14) * 0.3).toFixed(1));
    } else {
      avgDailyUsage = Number((item.safety_stock_qty / 3).toFixed(1));
    }

    const leadTimeDays = item.stage === 'raw_leaf' ? 1 : 2;
    const targetBuffer = avgDailyUsage * leadTimeDays + item.safety_stock_qty;
    const projectedPosition = item.available_qty + item.wip_qty;
    const recommendedRestockQty = Math.max(0, Number((targetBuffer - projectedPosition).toFixed(1)));

    const priorityLevel: StockRecommendation['priority_level'] =
      item.available_qty <= 0
        ? 'urgent'
        : item.available_qty < item.safety_stock_qty
          ? 'watch'
          : 'healthy';

    const activeLots = store.inventory_lots
      .filter((l) => l.inventory_item_id === item.id && l.status === 'active' && l.remaining_qty > 0)
      .sort((a, b) => new Date(a.best_before_at).getTime() - new Date(b.best_before_at).getTime());

    let fifoFefoAlert: string | null = null;
    if (activeLots.length > 0) {
      const topLot = activeLots[0];
      const hoursLeft = Math.round((new Date(topLot.best_before_at).getTime() - now) / 3600_000);
      if (item.stage === 'raw_leaf' && hoursLeft <= 8) {
        fifoFefoAlert = `Prioritas FEFO: ${topLot.lot_code} (${topLot.remaining_qty} kg) perlu segera diolah dalam ${Math.max(1, hoursLeft)} jam agar mutu pucuk terjaga.`;
      } else if (activeLots.length > 1) {
        fifoFefoAlert = `Urutan keluar utama: ${topLot.lot_code} (${topLot.remaining_qty} ${item.unit}) lebih dulu dari lot baru.`;
      }
    }

    const guidanceText =
      recommendedRestockQty > 0
        ? item.stage === 'raw_leaf'
          ? `Disarankan jadwalkan petik tambahan sekitar ${recommendedRestockQty} kg untuk menjaga batas aman ${item.safety_stock_qty} kg.`
          : item.stage === 'processed_tea'
            ? `Disarankan olah pucuk basah agar menghasilkan tambahan ±${recommendedRestockQty} kg teh kering.`
            : `Disarankan kemas ulang ±${recommendedRestockQty} pack dari stok teh curah.`
        : `Stok dan antrean olah mencukupi kebutuhan ${leadTimeDays} hari ke depan.`;

    return {
      inventory_item_id: item.id,
      item_name: item.name,
      stage: item.stage,
      grade: item.grade,
      available_qty: item.available_qty,
      wip_qty: item.wip_qty,
      safety_stock_qty: item.safety_stock_qty,
      avg_daily_usage: avgDailyUsage,
      recommended_restock_qty: recommendedRestockQty,
      priority_level: priorityLevel,
      recommendation_source: hasEnoughHistory ? 'weighted_moving_average' : 'baseline_rule',
      fifo_fefo_alert: fifoFefoAlert,
      guidance_text: guidanceText,
    };
  });
}

export function findRawInventoryForGrade(grade: TeaGrade): InventoryItem | undefined {
  const store = db.getSnapshot();
  return store.inventory_items.find((i) => i.stage === 'raw_leaf' && i.grade === grade);
}
