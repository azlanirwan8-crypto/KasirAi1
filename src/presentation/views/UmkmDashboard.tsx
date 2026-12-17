import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowRightLeft,
  Check,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Loader2,
  Minus,
  Package,
  Plus,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { apiClient } from '../../data/apiClient.ts';
import { readCachedPayload, writeCachedPayload } from '../../data/offlineQueue.ts';
import {
  GRADE_LABELS,
  ORDER_STATUS_LABELS,
  STAGE_LABELS,
  STOCK_REASON_LABELS,
  formatDateTimeId,
  formatIdr,
  type InventoryItem,
  type ProductStage,
  type PublicUser,
  type RoleFinanceSummary,
  type StockRecommendation,
  type UmkmOrder,
  type UmkmPackLog,
  type UmkmSaleLog,
  type UmkmShopStockItem,
} from '../../domain/models.ts';

export type UmkmTab = 'catalog' | 'shop_stock' | 'orders' | 'profile';

interface UmkmDashboardProps {
  user: PublicUser;
  activeTab: UmkmTab;
  onChangeTab: (tab: UmkmTab) => void;
}

interface UmkmCacheBundle {
  items: InventoryItem[];
  orders: UmkmOrder[];
  recommendations: StockRecommendation[];
  shopStocks: UmkmShopStockItem[];
  packLogs: UmkmPackLog[];
  saleLogs?: UmkmSaleLog[];
  finance?: RoleFinanceSummary['umkm'] | null;
}

export function UmkmDashboard({ user, activeTab, onChangeTab }: UmkmDashboardProps) {
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine
  );
  const [usingCache, setUsingCache] = useState(false);

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [orders, setOrders] = useState<UmkmOrder[]>([]);
  const [recommendations, setRecommendations] = useState<StockRecommendation[]>([]);
  const [shopStocks, setShopStocks] = useState<UmkmShopStockItem[]>([]);
  const [packLogs, setPackLogs] = useState<UmkmPackLog[]>([]);
  const [saleLogs, setSaleLogs] = useState<UmkmSaleLog[]>([]);
  const [financeSummary, setFinanceSummary] = useState<RoleFinanceSummary['umkm'] | null>(null);
  const [stageFilter, setStageFilter] = useState<'all' | Extract<ProductStage, 'processed_tea' | 'packaged_product'>>('all');

  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // 2-Step Order Bottom Sheet
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null);
  const [orderStep, setOrderStep] = useState<1 | 2>(1);
  const [orderQty, setOrderQty] = useState('10');
  const [orderNote, setOrderNote] = useState('');
  const [orderModalError, setOrderModalError] = useState<string | null>(null);
  const [submittingOrder, setSubmittingOrder] = useState(false);

  // Cancel order sheet
  const [orderToCancel, setOrderToCancel] = useState<UmkmOrder | null>(null);
  const [cancelModalError, setCancelModalError] = useState<string | null>(null);
  const [cancellingOrder, setCancellingOrder] = useState(false);

  // Quick Opname Sheet (Shop Stock)
  const [opnameTarget, setOpnameTarget] = useState<UmkmShopStockItem | null>(null);
  const [opnameQty, setOpnameQty] = useState('0');
  const [opnameNote, setOpnameNote] = useState('');
  const [opnameError, setOpnameError] = useState<string | null>(null);
  const [savingOpname, setSavingOpname] = useState(false);

  // Record Kedai Retail Sale Sheet
  const [saleTarget, setSaleTarget] = useState<UmkmShopStockItem | null>(null);
  const [saleQty, setSaleQty] = useState('1');
  const [salePrice, setSalePrice] = useState('25000');
  const [saleNote, setSaleNote] = useState('');
  const [saleError, setSaleError] = useState<string | null>(null);
  const [savingSale, setSavingSale] = useState(false);

  // 2-Step Catat Kemas Sheet (Bulk kg -> Retail pack)
  const [showPackModal, setShowPackModal] = useState(false);
  const [packStep, setPackStep] = useState<1 | 2>(1);
  const [packSourceId, setPackSourceId] = useState('');
  const [packTargetId, setPackTargetId] = useState('');
  const [packUsedKg, setPackUsedKg] = useState('2');
  const [packCount, setPackCount] = useState('10');
  const [packNote, setPackNote] = useState('');
  const [packError, setPackError] = useState<string | null>(null);
  const [savingPack, setSavingPack] = useState(false);

  useEffect(() => {
    const goOnline = () => setIsOnline(true);
    const goOffline = () => setIsOnline(false);
    window.addEventListener('online', goOnline);
    window.addEventListener('offline', goOffline);
    return () => {
      window.removeEventListener('online', goOnline);
      window.removeEventListener('offline', goOffline);
    };
  }, []);

  const loadData = useCallback(async () => {
    try {
      const [invRes, ordRes, recRes, shopRes, finRes] = await Promise.all([
        apiClient.getInventory(),
        apiClient.getOrders(),
        apiClient.getRecommendations(),
        apiClient.getUmkmShopStock(),
        apiClient.getFinanceSummary().catch(() => null),
      ]);
      const filteredItems = invRes.inventory_items.filter((i) => i.stage !== 'raw_leaf');
      const filteredRecs = recRes.recommendations.filter((r) => r.stage !== 'raw_leaf');
      const umkmFin = finRes?.summary?.umkm ?? null;
      setItems(filteredItems);
      setOrders(ordRes.orders);
      setRecommendations(filteredRecs);
      setShopStocks(shopRes.shop_stocks);
      setPackLogs(shopRes.pack_logs);
      setSaleLogs(shopRes.sale_logs ?? []);
      if (umkmFin) setFinanceSummary(umkmFin);
      setUsingCache(false);
      writeCachedPayload<UmkmCacheBundle>('umkm_data', user.id, {
        items: filteredItems,
        orders: ordRes.orders,
        recommendations: filteredRecs,
        shopStocks: shopRes.shop_stocks,
        packLogs: shopRes.pack_logs,
        saleLogs: shopRes.sale_logs ?? [],
        finance: umkmFin,
      });
    } catch (err) {
      const cached = readCachedPayload<UmkmCacheBundle>('umkm_data', user.id);
      if (cached) {
        setItems(cached.items);
        setOrders(cached.orders);
        setRecommendations(cached.recommendations);
        setShopStocks(cached.shopStocks);
        setPackLogs(cached.packLogs);
        setSaleLogs(cached.saleLogs ?? []);
        if (cached.finance) setFinanceSummary(cached.finance);
        setUsingCache(true);
      } else {
        setFeedback({
          type: 'error',
          text: err instanceof Error ? err.message : 'Gagal memuat katalog stok teh.',
        });
      }
    } finally {
      setLoading(false);
    }
  }, [user.id]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const openOrderModal = (item: InventoryItem, presetQty?: number) => {
    setSelectedItem(item);
    setOrderStep(1);
    setOrderModalError(null);
    if (presetQty && presetQty >= 1) {
      setOrderQty(String(presetQty));
    } else {
      setOrderQty(item.available_qty > 0 ? String(Math.min(10, Math.max(1, Math.floor(item.available_qty)))) : '10');
    }
    setOrderNote('');
  };

  const adjustOrderQty = (delta: number) => {
    const current = Number(orderQty) || 0;
    const next = Math.min(1000, Math.max(1, current + delta));
    setOrderQty(String(next));
    setOrderModalError(null);
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem) return;
    const qty = Number(orderQty);
    if (!Number.isFinite(qty) || qty < 1) {
      setOrderModalError('Jumlah pesanan minimal 1.');
      return;
    }

    const isPreorder = selectedItem.available_qty < qty;
    setOrderModalError(null);
    setSubmittingOrder(true);
    setFeedback(null);

    try {
      const res = await apiClient.createOrder({
        inventory_item_id: selectedItem.id,
        requested_qty: qty,
        is_preorder: isPreorder,
        expected_version: selectedItem.version,
        note: orderNote,
      });
      setSelectedItem(null);
      await loadData();
      setFeedback({
        type: 'success',
        text: res.order.is_preorder
          ? `Pesanan duluan ${res.order.order_code} (${res.order.requested_qty} ${res.order.unit}) tercatat. Gudang akan konfirmasi setelah barang siap.`
          : `Pesanan ${res.order.order_code} (${res.order.requested_qty} ${res.order.unit}) berhasil dibuat.`,
      });
      onChangeTab('orders');
    } catch (err) {
      setOrderModalError(err instanceof Error ? err.message : 'Gagal membuat pesanan.');
    } finally {
      setSubmittingOrder(false);
    }
  };

  const confirmCancelOrder = async () => {
    if (!orderToCancel) return;
    setCancelModalError(null);
    setCancellingOrder(true);
    setFeedback(null);
    try {
      await apiClient.updateOrderStatus(orderToCancel.id, 'cancelled');
      setOrderToCancel(null);
      await loadData();
      setFeedback({ type: 'success', text: `Pesanan ${orderToCancel.order_code} berhasil dibatalkan.` });
    } catch (err) {
      setCancelModalError(err instanceof Error ? err.message : 'Gagal membatalkan pesanan.');
    } finally {
      setCancellingOrder(false);
    }
  };

  const openOpnameModal = (stock: UmkmShopStockItem) => {
    setOpnameTarget(stock);
    setOpnameQty(String(stock.shop_qty));
    setOpnameNote('');
    setOpnameError(null);
  };

  const adjustOpnameQty = (delta: number) => {
    const current = Number(opnameQty) || 0;
    const next = Math.max(0, Math.round((current + delta) * 10) / 10);
    setOpnameQty(String(next));
    setOpnameError(null);
  };

  const handleSaveOpname = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!opnameTarget) return;
    const actual = Number(opnameQty);
    if (!Number.isFinite(actual) || actual < 0) {
      setOpnameError('Jumlah stok kedai tidak boleh kurang dari 0.');
      return;
    }

    setSavingOpname(true);
    setOpnameError(null);
    setFeedback(null);
    try {
      const res = await apiClient.opnameUmkmShopStock({
        shop_stock_id: opnameTarget.id,
        actual_qty: actual,
        note: opnameNote,
      });
      setOpnameTarget(null);
      await loadData();
      setFeedback({
        type: 'success',
        text: `Stok kedai ${res.shop_stock.name} diperbarui menjadi ${res.shop_stock.shop_qty} ${res.shop_stock.unit}.`,
      });
    } catch (err) {
      setOpnameError(err instanceof Error ? err.message : 'Gagal memperbarui cek stok kedai.');
    } finally {
      setSavingOpname(false);
    }
  };

  const openSaleModal = (stock: UmkmShopStockItem) => {
    setSaleTarget(stock);
    setSaleQty(stock.unit === 'pack' ? '1' : '0.5');
    setSalePrice(String(stock.retail_price_idr ?? 25000));
    setSaleNote('');
    setSaleError(null);
  };

  const adjustSaleQty = (delta: number) => {
    if (!saleTarget) return;
    const step = saleTarget.unit === 'pack' ? 1 : 0.5;
    const current = Number(saleQty) || 0;
    const next = Math.min(saleTarget.shop_qty, Math.max(step, Math.round((current + delta * step) * 10) / 10));
    setSaleQty(String(next));
    setSaleError(null);
  };

  const handleSaveSale = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!saleTarget) return;
    const qty = Number(saleQty);
    const unitPrice = Number(salePrice);

    if (!Number.isFinite(qty) || qty <= 0) {
      setSaleError('Masukkan jumlah yang terjual lebih dari 0.');
      return;
    }
    if (saleTarget.unit === 'pack' && !Number.isInteger(qty)) {
      setSaleError('Jumlah kemasan terjual harus angka bulat.');
      return;
    }
    if (qty > saleTarget.shop_qty) {
      setSaleError(`Stok ${saleTarget.name} di kedai hanya ${saleTarget.shop_qty} ${saleTarget.unit}.`);
      return;
    }
    if (!Number.isFinite(unitPrice) || unitPrice < 500) {
      setSaleError('Harga jual per satuan minimal Rp 500.');
      return;
    }

    setSavingSale(true);
    setSaleError(null);
    setFeedback(null);
    try {
      const res = await apiClient.sellUmkmShopStock({
        shop_stock_id: saleTarget.id,
        sold_qty: qty,
        unit_price_idr: unitPrice,
        note: saleNote,
      });
      setSaleTarget(null);
      await loadData();
      setFeedback({
        type: 'success',
        text: `Penjualan ${res.sale_log.sold_qty} ${res.sale_log.unit} ${res.sale_log.item_name} tercatat (${formatIdr(res.sale_log.total_idr)}).`,
      });
    } catch (err) {
      setSaleError(err instanceof Error ? err.message : 'Gagal mencatat penjualan kedai.');
    } finally {
      setSavingSale(false);
    }
  };

  const openPackModal = () => {
    const bulkSources = shopStocks.filter((s) => s.stage === 'processed_tea');
    const packTargets = shopStocks.filter((s) => s.stage === 'packaged_product');
    const bestBulk = bulkSources.find((s) => s.shop_qty > 0) || bulkSources[0];
    const bestPack = packTargets[0];
    setPackSourceId(bestBulk?.id || '');
    setPackTargetId(bestPack?.id || '');
    setPackUsedKg('2');
    setPackCount('10');
    setPackNote('');
    setPackError(null);
    setPackStep(1);
    setShowPackModal(true);
  };

  const selectedPackSource = shopStocks.find((s) => s.id === packSourceId);
  const selectedPackTarget = shopStocks.find((s) => s.id === packTargetId);

  const handleSavePack = async (e: React.FormEvent) => {
    e.preventDefault();
    const used = Number(packUsedKg);
    const count = Number(packCount);
    if (!packSourceId || !packTargetId) {
      setPackError('Pilih bahan curah dan hasil kemasan terlebih dahulu.');
      return;
    }
    if (!Number.isFinite(used) || used <= 0 || !Number.isFinite(count) || count < 1) {
      setPackError('Masukkan jumlah bahan (kg) dan hasil kemasan (pack) yang valid.');
      return;
    }
    if (selectedPackSource && used > selectedPackSource.shop_qty) {
      setPackError(
        `Stok curah ${selectedPackSource.name} di kedai hanya ${selectedPackSource.shop_qty} kg.`
      );
      return;
    }

    setSavingPack(true);
    setPackError(null);
    setFeedback(null);
    try {
      const res = await apiClient.packUmkmShopStock({
        source_shop_stock_id: packSourceId,
        target_shop_stock_id: packTargetId,
        used_kg: used,
        packed_count: Math.round(count),
        note: packNote,
      });
      setShowPackModal(false);
      await loadData();
      setFeedback({
        type: 'success',
        text: `Berhasil kemas ${res.pack_log.packed_count} pack ${res.pack_log.target_name} dari ${res.pack_log.used_kg} kg teh curah.`,
      });
    } catch (err) {
      setPackError(err instanceof Error ? err.message : 'Gagal mencatat proses kemas kedai.');
    } finally {
      setSavingPack(false);
    }
  };

  const visibleItems = stageFilter === 'all' ? items : items.filter((i) => i.stage === stageFilter);
  const bulkShopStocks = shopStocks.filter((s) => s.stage === 'processed_tea');
  const packagedShopStocks = shopStocks.filter((s) => s.stage === 'packaged_product');

  return (
    <div className="space-y-3.5 sm:space-y-5">
      {(!isOnline || usingCache) && (
        <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-950 sm:text-sm">
          <WifiOff className="h-4 w-4 shrink-0 text-amber-700" />
          <span>
            {!isOnline
              ? 'Sinyal putus. Menampilkan stok terakhir di HP.'
              : 'Menampilkan data tersimpan di HP sambil menunggu koneksi stabil.'}
          </span>
        </div>
      )}

      {/* Compact unboxed page header */}
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <h1 className="font-display text-lg font-bold tracking-tight text-[#17211B] sm:text-2xl">
            {activeTab === 'catalog'
              ? 'Katalog Teh & Kemasan'
              : activeTab === 'shop_stock'
                ? 'Stok Kedai & Kemas'
                : activeTab === 'orders'
                  ? 'Pesanan & Titip Pesan'
                  : 'Profil Mitra UMKM'}
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[#526056] sm:text-sm">
            <span className="truncate max-w-[160px] sm:max-w-none">{user.organization_name || user.full_name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{orders.length} pesanan</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          aria-label="Perbarui data kedai"
          className="inline-flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#DCE2D7] bg-white px-2.5 text-xs font-medium text-[#1B4D3E] hover:bg-[#EDF2EE] sm:min-h-[44px] sm:px-3.5 sm:text-sm"
        >
          <RefreshCw className="h-4 w-4" />
          <span className="hidden sm:inline">Perbarui</span>
        </button>
      </div>

      {feedback && (
        <div
          className={`flex items-start justify-between gap-2.5 rounded-2xl border px-4 py-3 text-sm ${
            feedback.type === 'success'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-red-200 bg-red-50 text-red-800'
          }`}
        >
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="flex min-h-[36px] min-w-[36px] items-center justify-center rounded-lg hover:bg-black/5 text-[#526056]"
            aria-label="Tutup pemberitahuan"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 rounded-2xl border border-[#DCE2D7] bg-white py-16 text-sm text-[#526056]">
          <Loader2 className="h-5 w-5 animate-spin" />
          <span>Memuat data stok teh...</span>
        </div>
      ) : null}

      {/* TAB 1: KATALOG PABRIK & SARAN KEBUTUHAN */}
      {!loading && activeTab === 'catalog' && (
        <div className="space-y-4">
          {/* Hero banner on desktop/tablet only so mobile starts directly with filter & catalog */}
          <div className="hidden overflow-hidden rounded-2xl border border-[#DCE2D7] bg-white sm:grid sm:grid-cols-12 sm:items-stretch">
            <div className="p-5 lg:col-span-7">
              <div className="text-xs font-semibold uppercase tracking-wide text-[#1B4D3E]">
                Pasokan Langsung dari Pabrik
              </div>
              <h2 className="mt-1 font-display text-lg font-semibold tracking-tight text-[#17211B] sm:text-xl">
                Stok jelas, alasan kosong transparan, dan tersedia saran kebutuhan.
              </h2>
              <p className="mt-1 text-sm text-[#526056]">
                Jika kemasan habis, pilih teh curah pengganti atau titip pesan duluan.
              </p>
            </div>
            <div className="h-36 sm:col-span-5 sm:h-full">
              <img
                src="/src/assets/images/tea_dried_loose_leaf_1797474015782.jpg"
                alt="Ragam mutu daun teh kering siap kirim untuk mitra UMKM"
                referrerPolicy="no-referrer"
                className="h-full w-full object-cover"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1 rounded-xl border border-[#DCE2D7] bg-[#EDF1EB] p-1">
            {([
              { id: 'all', label: 'Semua' },
              { id: 'packaged_product', label: 'Kemasan' },
              { id: 'processed_tea', label: 'Curah' },
            ] as const).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStageFilter(tab.id)}
                className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold transition-colors whitespace-nowrap sm:text-sm ${
                  stageFilter === tab.id ? 'bg-white text-[#17211B] shadow-sm' : 'text-[#526056] hover:text-[#17211B]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-2">
            {visibleItems.map((item) => {
              const reasonMeta = STOCK_REASON_LABELS[item.stock_status_reason];
              const isEmpty = item.available_qty <= 0;
              const substitute = item.substitute_item_id
                ? items.find((i) => i.id === item.substitute_item_id)
                : null;
              const rec = recommendations.find((r) => r.inventory_item_id === item.id);
              const suggestedQty = rec && rec.recommended_restock_qty > 0 ? Math.ceil(rec.recommended_restock_qty) : 0;

              return (
                <article
                  key={item.id}
                  className="flex flex-col justify-between rounded-xl border border-[#DCE2D7] bg-white p-3.5 sm:rounded-2xl sm:p-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[11px] font-medium text-[#526056] sm:text-xs">
                          {STAGE_LABELS[item.stage]} · {reasonMeta.label}
                        </div>
                        <h3 className="mt-0.5 font-display text-base font-semibold text-[#17211B] sm:text-lg">
                          {item.name}
                        </h3>
                      </div>
                      <div className="shrink-0 text-right font-mono-num text-xs font-bold text-[#1B4D3E] sm:text-sm">
                        {formatIdr(item.unit_price_idr)}/{item.unit}
                      </div>
                    </div>

                    <p className="text-xs leading-relaxed text-[#526056] sm:text-sm">{item.description}</p>

                    <div className="flex items-baseline justify-between gap-2 border-y border-[#ECEFE8] py-2">
                      <span className="text-xs font-medium text-[#526056] sm:text-sm">Stok Siap Kirim</span>
                      <span
                        className={`font-mono-num text-lg font-bold sm:text-xl ${
                          isEmpty ? 'text-amber-800' : 'text-[#1B4D3E]'
                        }`}
                      >
                        {item.available_qty} {item.unit}
                      </span>
                    </div>

                    <div
                      className={`border-l-2 pl-2.5 text-xs leading-relaxed ${
                        isEmpty ? 'border-amber-400 text-amber-950' : 'border-[#D7E0D7] text-[#435247]'
                      }`}
                    >
                      <span className="font-semibold">{isEmpty ? 'Kosong: ' : 'Info: '}</span>
                      <span>{item.status_explanation}</span>
                      {item.next_estimated_arrival && (
                        <div className="mt-1 flex items-center gap-1 font-mono-num font-semibold text-[#1B4D3E]">
                          <Clock className="h-3 w-3 shrink-0" />
                          <span>Perkiraan siap: {formatDateTimeId(item.next_estimated_arrival)}</span>
                        </div>
                      )}
                    </div>

                    {rec && (
                      <div className="flex items-start gap-2 rounded-lg bg-[#F4F7F4] px-3 py-2 text-xs text-[#435247]">
                        <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#1B4D3E]" />
                        <div className="min-w-0">
                          <span className="font-semibold text-[#1B4D3E]">
                            {suggestedQty > 0 ? `Saran ~${suggestedQty} ${item.unit}: ` : 'Saran AI: '}
                          </span>
                          <span>{rec.guidance_text}</span>
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="mt-3.5 space-y-2 border-t border-[#ECEFE8] pt-3">
                    {suggestedQty > 0 ? (
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => openOrderModal(item, suggestedQty)}
                          className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#1B4D3E] px-3 text-xs font-semibold text-white hover:bg-[#153D31] sm:text-sm"
                        >
                          <ShoppingBag className="h-4 w-4 shrink-0" />
                          <span>
                            Pesan ({suggestedQty} {item.unit})
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => openOrderModal(item)}
                          className="flex min-h-[44px] items-center justify-center rounded-xl border border-[#1B4D3E] bg-white px-3 text-xs font-semibold text-[#1B4D3E] hover:bg-[#EDF2EE] sm:text-sm"
                        >
                          <span>Ubah Manual</span>
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => openOrderModal(item)}
                        className={`flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl px-4 text-sm font-semibold transition-colors ${
                          isEmpty
                            ? 'border border-[#1B4D3E] bg-white text-[#1B4D3E] hover:bg-[#EDF2EE]'
                            : 'bg-[#1B4D3E] text-white hover:bg-[#153D31]'
                        }`}
                      >
                        <ShoppingBag className="h-4 w-4" />
                        <span>{isEmpty ? 'Titip Pesan Duluan' : 'Pesan Sekarang'}</span>
                      </button>
                    )}

                    {isEmpty && substitute && substitute.available_qty > 0 && (
                      <button
                        type="button"
                        onClick={() => openOrderModal(substitute)}
                        className="flex min-h-[44px] w-full items-center justify-center gap-1.5 rounded-xl bg-[#EDF2EE] px-3 text-xs font-semibold text-[#1B4D3E] hover:bg-[#E1EAE3] sm:text-sm"
                      >
                        <ArrowRightLeft className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">
                          Ganti ke {substitute.name} ({substitute.available_qty} {substitute.unit})
                        </span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: STOK KEDAI (QUICK OPNAME, CATAT JUAL & CATAT KEMAS) */}
      {!loading && activeTab === 'shop_stock' && (
        <div className="space-y-4">
          {financeSummary && (
            <section className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
              <div className="rounded-xl border border-[#DCE2D7] bg-white p-3 sm:rounded-2xl sm:p-4">
                <div className="text-xs font-medium text-[#526056]">Pemasukan Kedai</div>
                <div className="mt-0.5 font-mono-num text-base font-bold text-[#1B4D3E] sm:text-xl">
                  {formatIdr(financeSummary.shop_revenue_idr)}
                </div>
                <div className="mt-0.5 text-[11px] text-[#6B796E] sm:text-xs">
                  Hari ini: {formatIdr(financeSummary.today_shop_revenue_idr)}
                </div>
              </div>
              <div className="rounded-xl border border-[#DCE2D7] bg-white p-3 sm:rounded-2xl sm:p-4">
                <div className="text-xs font-medium text-[#526056]">Belanja Pabrik</div>
                <div className="mt-0.5 font-mono-num text-base font-bold text-[#17211B] sm:text-xl">
                  {formatIdr(financeSummary.factory_spend_idr)}
                </div>
                <div className="mt-0.5 text-[11px] text-[#6B796E] sm:text-xs">
                  {financeSummary.preorder_estimate_idr > 0
                    ? `Titip: ${formatIdr(financeSummary.preorder_estimate_idr)}`
                    : 'Pesanan ditagihkan'}
                </div>
              </div>
              <div className="col-span-2 rounded-xl border border-[#DCE2D7] bg-white p-3 sm:col-span-1 sm:rounded-2xl sm:p-4">
                <div className="text-xs font-medium text-[#526056]">Sisa Lebih Kedai</div>
                <div
                  className={`mt-0.5 font-mono-num text-base font-bold sm:text-xl ${
                    financeSummary.net_cashflow_idr >= 0 ? 'text-[#1B4D3E]' : 'text-amber-800'
                  }`}
                >
                  {formatIdr(financeSummary.net_cashflow_idr)}
                </div>
                <div className="mt-0.5 text-[11px] text-[#6B796E] sm:text-xs">Pemasukan dikurangi belanja pabrik</div>
              </div>
            </section>
          )}

          <div className="flex items-center justify-between gap-3 rounded-xl border border-[#DCE2D7] bg-white p-3.5 sm:rounded-2xl sm:p-4">
            <div className="min-w-0">
              <h2 className="font-display text-sm font-semibold text-[#17211B] sm:text-base">
                Stok Kedai Anda
              </h2>
              <p className="text-xs text-[#526056]">
                Catat penjualan, cek ulang stok, atau kemas curah.
              </p>
            </div>
            <button
              type="button"
              onClick={openPackModal}
              disabled={bulkShopStocks.length === 0 || packagedShopStocks.length === 0}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#1B4D3E] px-3.5 text-xs font-semibold text-white hover:bg-[#153D31] disabled:opacity-50 whitespace-nowrap shrink-0 sm:px-4 sm:text-sm"
            >
              <Package className="h-4 w-4" />
              <span>Catat Kemas</span>
            </button>
          </div>

          <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
            {shopStocks.map((stock) => {
              const isLow = stock.shop_qty <= stock.safety_qty;
              const catalogMatch = items.find((i) => i.id === stock.inventory_item_id);

              return (
                <article
                  key={stock.id}
                  className="flex flex-col justify-between rounded-xl border border-[#DCE2D7] bg-white p-3.5 sm:rounded-2xl sm:p-4"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-medium text-[#526056] sm:text-xs">{STAGE_LABELS[stock.stage]}</span>
                      {isLow && (
                        <span className="text-[11px] font-semibold text-amber-800">
                          Stok Menipis
                        </span>
                      )}
                    </div>
                    <h3 className="font-display text-base font-semibold text-[#17211B] sm:text-lg">{stock.name}</h3>

                    <div className="grid grid-cols-2 gap-3 border-y border-[#ECEFE8] py-2">
                      <div>
                        <div className="text-[11px] text-[#526056]">Sisa di Kedai</div>
                        <div
                          className={`font-mono-num text-lg font-bold sm:text-xl ${
                            stock.shop_qty <= 0 ? 'text-amber-800' : 'text-[#1B4D3E]'
                          }`}
                        >
                          {stock.shop_qty} {stock.unit}
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="text-[11px] text-[#526056]">Harga Jual</div>
                        <div className="font-mono-num text-sm font-semibold text-[#17211B] sm:text-base">
                          {formatIdr(stock.retail_price_idr ?? 25000)}/{stock.unit}
                        </div>
                      </div>
                    </div>

                    <div className="text-xs text-[#526056]">
                      Dicek: <span className="font-semibold text-[#17211B]">{formatDateTimeId(stock.last_opname_at)}</span>
                      {stock.last_note ? ` · ${stock.last_note}` : ''}
                    </div>
                  </div>

                  <div className="mt-3.5 space-y-2 border-t border-[#ECEFE8] pt-3">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={stock.shop_qty <= 0}
                        onClick={() => openSaleModal(stock)}
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#1B4D3E] px-3 text-xs font-semibold text-white hover:bg-[#153D31] disabled:opacity-45 sm:text-sm"
                      >
                        <ShoppingBag className="h-4 w-4" />
                        <span>Catat Terjual</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openOpnameModal(stock)}
                        className="flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl border border-[#1B4D3E] bg-white px-3 text-xs font-semibold text-[#1B4D3E] hover:bg-[#EDF2EE] sm:text-sm"
                      >
                        <ClipboardCheck className="h-4 w-4" />
                        <span>Cek Stok</span>
                      </button>
                    </div>
                    {isLow && catalogMatch && (
                      <button
                        type="button"
                        onClick={() => openOrderModal(catalogMatch)}
                        className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#DCE2D7] bg-[#F8FAF7] px-3 text-xs font-semibold text-[#1B4D3E] hover:bg-[#EDF2EE]"
                      >
                        <ShoppingBag className="h-3.5 w-3.5" />
                        <span>Pesan Ulang ke Pabrik</span>
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          <section className="rounded-2xl border border-[#DCE2D7] bg-white">
            <div className="border-b border-[#E6EAE1] px-4 py-3.5 sm:px-6">
              <h3 className="font-display text-base font-semibold text-[#17211B]">
                Riwayat Penjualan Kedai ({saleLogs.length})
              </h3>
            </div>
            {saleLogs.length === 0 ? (
              <div className="px-6 py-8 text-center text-sm text-[#526056]">
                Belum ada catatan penjualan kedai. Ketuk &ldquo;Catat Terjual&rdquo; pada produk di atas saat ada pembeli.
              </div>
            ) : (
              <div className="divide-y divide-[#ECEFE8]">
                {saleLogs.map((sale) => (
                  <div
                    key={sale.id}
                    className="flex flex-col justify-between gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:px-6"
                  >
                    <div>
                      <div className="text-base font-semibold text-[#17211B]">
                        {sale.item_name} ({sale.sold_qty} {sale.unit})
                      </div>
                      <div className="text-sm text-[#526056]">
                        {formatDateTimeId(sale.created_at)} · {formatIdr(sale.unit_price_idr)}/{sale.unit}
                        {sale.note ? ` · ${sale.note}` : ''}
                      </div>
                    </div>
                    <div className="font-mono-num text-base font-bold text-[#1B4D3E]">
                      +{formatIdr(sale.total_idr)}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="rounded-2xl border border-[#DCE2D7] bg-white">
            <div className="border-b border-[#E6EAE1] px-4 py-3.5 sm:px-6">
              <h3 className="font-display text-base font-semibold text-[#17211B]">
                Riwayat Pengemasan di Kedai ({packLogs.length})
              </h3>
            </div>
            {packLogs.length === 0 ? (
              <div className="px-6 py-10 text-center text-sm text-[#526056]">
                Belum ada catatan pengemasan ulang dari teh curah di kedai.
              </div>
            ) : (
              <div className="divide-y divide-[#ECEFE8]">
                {packLogs.map((log) => (
                  <div
                    key={log.id}
                    className="flex flex-col justify-between gap-2 px-4 py-3.5 sm:flex-row sm:items-center sm:px-6"
                  >
                    <div>
                      <div className="text-base font-semibold text-[#17211B]">
                        {log.source_name} → {log.target_name}
                      </div>
                      <div className="text-sm text-[#526056]">
                        {formatDateTimeId(log.created_at)}
                        {log.note ? ` · ${log.note}` : ''}
                      </div>
                    </div>
                    <div className="font-mono-num text-sm font-semibold text-[#1B4D3E]">
                      -{log.used_kg} kg → +{log.packed_count} pack
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 3: PESANAN */}
      {!loading && activeTab === 'orders' && (
        <section className="rounded-2xl border border-[#DCE2D7] bg-white">
          <div className="border-b border-[#E6EAE1] px-4 py-3.5 sm:px-6">
            <h2 className="font-display text-base font-semibold text-[#17211B]">Riwayat Pesanan Saya</h2>
          </div>

          {orders.length === 0 ? (
            <div className="px-6 py-12 text-center text-sm text-[#526056]">
              Belum ada pesanan tercatat. Pilih produk teh di Katalog Stok untuk membuat pesanan pertama.
            </div>
          ) : (
            <div className="divide-y divide-[#ECEFE8]">
              {orders.map((order) => (
                <div
                  key={order.id}
                  className="flex flex-col justify-between gap-3 px-4 py-4 sm:flex-row sm:items-center sm:px-6"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-x-2 text-sm text-[#526056]">
                      <span className="font-mono-num font-semibold text-[#17211B]">{order.order_code}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatDateTimeId(order.created_at)}</span>
                      <span aria-hidden="true">·</span>
                      <span className={order.is_preorder ? 'font-semibold text-amber-800' : ''}>
                        {order.is_preorder ? 'Pesan Duluan (Barang Disiapkan)' : 'Pesanan Langsung'}
                      </span>
                    </div>
                    <div className="text-base font-semibold text-[#17211B]">
                      {GRADE_LABELS[order.grade].short} · {STAGE_LABELS[order.stage]}
                    </div>
                    <div className="text-sm text-[#526056]">
                      Status:{' '}
                      <span
                        className={`font-semibold ${
                          order.status === 'cancelled' ? 'text-red-700' : 'text-[#1B4D3E]'
                        }`}
                      >
                        {ORDER_STATUS_LABELS[order.status]}
                      </span>
                      {order.allocated_lots.length > 0
                        ? ' · Disiapkan dari produksi paling segar'
                        : ''}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 sm:justify-end">
                    <div className="text-left sm:text-right">
                      <div className="font-mono-num text-base font-semibold text-[#17211B]">
                        {order.requested_qty} {order.unit}
                      </div>
                      <div className="font-mono-num text-sm text-[#526056]">
                        {order.is_preorder
                          ? `Perkiraan: ${formatIdr(order.estimated_total_idr ?? order.total_price_idr)}`
                          : order.payment_status === 'paid'
                            ? `Lunas: ${formatIdr(order.final_total_idr ?? order.total_price_idr)}`
                            : `Tagihan: ${formatIdr(order.final_total_idr ?? order.total_price_idr)}`}
                      </div>
                    </div>
                    {order.status === 'pending' && (
                      <button
                        type="button"
                        onClick={() => {
                          setCancelModalError(null);
                          setOrderToCancel(order);
                        }}
                        className="min-h-[44px] rounded-xl border border-red-200 bg-white px-4 text-sm font-semibold text-red-700 hover:bg-red-50"
                      >
                        Batalkan
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* TAB 4: PROFIL */}
      {!loading && activeTab === 'profile' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section className="space-y-3 rounded-2xl border border-[#DCE2D7] bg-white p-5">
            <h2 className="font-display text-lg font-semibold text-[#17211B]">Identitas Mitra UMKM</h2>
            <dl className="divide-y divide-[#ECEFE8] text-sm">
              <div className="flex flex-wrap justify-between gap-2 py-2.5">
                <dt className="text-[#526056]">Nama Usaha</dt>
                <dd className="font-semibold text-[#17211B]">{user.organization_name || user.full_name}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2 py-2.5">
                <dt className="text-[#526056]">Penanggung Jawab</dt>
                <dd className="font-medium text-[#17211B]">{user.full_name}</dd>
              </div>
              <div className="flex flex-wrap justify-between gap-2 py-2.5">
                <dt className="text-[#526056]">Username Akun</dt>
                <dd className="font-mono-num text-[#17211B]">{user.username}</dd>
              </div>
            </dl>
          </section>

          <section className="space-y-3 rounded-2xl border border-[#DCE2D7] bg-white p-5">
            <h2 className="font-display text-lg font-semibold text-[#17211B]">Panduan Status Stok</h2>
            <ul className="space-y-2.5 text-sm leading-relaxed text-[#526056]">
              <li>
                <span className="font-semibold text-[#17211B]">Kemasan Kosong (Curah Ada):</span> Kemasan siap jual 0
                pack karena kantong foil habis, namun teh kering curah tersedia untuk dipesan dan dikemas di kedai.
              </li>
              <li>
                <span className="font-semibold text-[#17211B]">Sedang Diolah:</span> Daun segar sedang
                dilayukan atau dikeringkan di pabrik dengan perkiraan waktu siap.
              </li>
              <li>
                <span className="font-semibold text-[#17211B]">Pengiriman Prioritas Segar:</span> Pesanan otomatis
                mengambil batch teh paling segar terlebih dahulu dan saat selesai otomatis menambah Stok Kedai Anda.
              </li>
            </ul>
          </section>
        </div>
      )}

      {/* 2-Step Order / Pre-Order Bottom Sheet */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4">
          <form
            onSubmit={handleSubmitOrder}
            className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl sm:p-6"
          >
            <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#17211B]">{selectedItem.name}</h3>
                <p className="text-sm text-[#526056]">
                  Tersedia:{' '}
                  <span className="font-mono-num font-semibold">
                    {selectedItem.available_qty} {selectedItem.unit}
                  </span>{' '}
                  · {formatIdr(selectedItem.unit_price_idr)}/{selectedItem.unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                aria-label="Tutup form pesanan"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#526056] hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-3 space-y-1.5">
              <div className="flex items-center justify-between text-sm font-semibold text-[#526056]">
                <span>Buat Pesanan</span>
                <span>Langkah {orderStep} dari 2</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                {[1, 2].map((s) => (
                  <div
                    key={s}
                    className={`h-1.5 rounded-full transition-colors ${orderStep >= s ? 'bg-[#1B4D3E]' : 'bg-[#E2E6DC]'}`}
                  />
                ))}
              </div>
            </div>

            {orderModalError && (
              <div className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
                {orderModalError}
              </div>
            )}

            {orderStep === 1 ? (
              <div className="mt-4 space-y-4">
                <div>
                  <label htmlFor="order_qty" className="mb-1.5 block text-sm font-semibold text-[#17211B]">
                    Langkah 1: Tentukan Jumlah ({selectedItem.unit})
                  </label>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => adjustOrderQty(-1)}
                      aria-label="Kurangi jumlah"
                      className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] text-[#17211B] hover:bg-[#EDF2EE]"
                    >
                      <Minus className="h-4 w-4" />
                    </button>
                    <input
                      id="order_qty"
                      type="number"
                      min="1"
                      max="1000"
                      step={selectedItem.unit === 'pack' ? '1' : '0.5'}
                      required
                      value={orderQty}
                      onChange={(e) => {
                        setOrderQty(e.target.value);
                        setOrderModalError(null);
                      }}
                      className="min-h-[48px] flex-1 rounded-xl border border-[#DCE2D7] px-3 text-center font-mono-num text-lg font-semibold text-[#17211B]"
                    />
                    <button
                      type="button"
                      onClick={() => adjustOrderQty(1)}
                      aria-label="Tambah jumlah"
                      className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] text-[#17211B] hover:bg-[#EDF2EE]"
                    >
                      <Plus className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {Number(orderQty) > selectedItem.available_qty && (
                  <div className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-950">
                    <div>
                      Permintaan melebihi stok siap kirim ({selectedItem.available_qty} {selectedItem.unit}). Pesanan akan dicatat sebagai{' '}
                      <span className="font-semibold">Pesan Duluan (Barang Sedang Disiapkan)</span>.
                    </div>
                    {selectedItem.next_estimated_arrival && (
                      <div className="flex items-center gap-1.5 font-mono-num text-xs font-semibold text-amber-900">
                        <Clock className="h-4 w-4 shrink-0" />
                        <span>Perkiraan siap: {formatDateTimeId(selectedItem.next_estimated_arrival)}</span>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 rounded-xl border border-[#E7EBE2] bg-[#F8FAF7] px-4 py-3 text-sm">
                  <span className="text-[#526056]">Perkiraan Nilai Pesanan</span>
                  <span className="font-mono-num text-base font-semibold text-[#17211B]">
                    {formatIdr((Number(orderQty) || 0) * selectedItem.unit_price_idr)}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (!Number.isFinite(Number(orderQty)) || Number(orderQty) < 1) {
                      setOrderModalError('Jumlah pesanan minimal 1.');
                      return;
                    }
                    setOrderModalError(null);
                    setOrderStep(2);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1B4D3E] px-4 text-sm font-semibold text-white hover:bg-[#153D31]"
                >
                  <span>Lanjut ke Konfirmasi</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="mt-4 space-y-4">
                <div>
                  <label htmlFor="order_note" className="mb-1.5 block text-sm font-semibold text-[#17211B]">
                    Langkah 2: Catatan Pengiriman (Opsional)
                  </label>
                  <input
                    id="order_note"
                    type="text"
                    value={orderNote}
                    onChange={(e) => setOrderNote(e.target.value)}
                    placeholder="Misal: Kemas rapi untuk pengiriman besok pagi"
                    className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 text-sm"
                  />
                </div>

                <div className="space-y-2 rounded-xl border border-[#E7EBE2] bg-[#F8FAF7] p-4 text-sm">
                  <div className="flex justify-between gap-2">
                    <span className="text-[#526056]">Produk</span>
                    <span className="font-semibold text-[#17211B] text-right">{selectedItem.name}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-[#526056]">Jumlah</span>
                    <span className="font-mono-num font-semibold text-[#17211B]">
                      {orderQty} {selectedItem.unit}
                    </span>
                  </div>
                  {Number(orderQty) > selectedItem.available_qty && selectedItem.next_estimated_arrival && (
                    <div className="flex justify-between gap-2">
                      <span className="text-[#526056]">Perkiraan Siap</span>
                      <span className="font-mono-num font-semibold text-amber-900">
                        {formatDateTimeId(selectedItem.next_estimated_arrival)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between gap-2 border-t border-[#E2E6DC] pt-2">
                    <span className="text-[#526056]">Perkiraan Nilai Pesanan (Bayar setelah barang siap)</span>
                    <span className="font-mono-num font-bold text-[#1B4D3E]">
                      {formatIdr((Number(orderQty) || 0) * selectedItem.unit_price_idr)}
                    </span>
                  </div>
                </div>

                <div className="flex gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setOrderModalError(null);
                      setOrderStep(1);
                    }}
                    className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE2D7] bg-white px-5 text-sm font-medium text-[#17211B]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Kembali</span>
                  </button>
                  <button
                    type="submit"
                    disabled={submittingOrder}
                    className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1B4D3E] px-4 text-sm font-semibold text-white hover:bg-[#153D31]"
                  >
                    {submittingOrder ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    <span>
                      {Number(orderQty) > selectedItem.available_qty ? 'Titip Pesan Duluan' : 'Kirim Pesanan'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Quick Opname Bottom Sheet */}
      {opnameTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4">
          <form
            onSubmit={handleSaveOpname}
            className="w-full max-w-md rounded-t-3xl bg-white p-5 sm:rounded-3xl sm:p-6 space-y-4"
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#17211B]">Cek Ulang Stok Kedai</h3>
                <p className="text-sm text-[#526056]">
                  {opnameTarget.name} (Catatan sebelumnya: {opnameTarget.shop_qty} {opnameTarget.unit})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpnameTarget(null)}
                aria-label="Tutup cek stok"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#526056]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {opnameError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
                {opnameError}
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#17211B]">
                Jumlah Sisa Sebenarnya di Kedai ({opnameTarget.unit})
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => adjustOpnameQty(-1)}
                  aria-label="Kurangi stok"
                  className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] text-[#17211B]"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <input
                  type="number"
                  step={opnameTarget.unit === 'pack' ? '1' : '0.5'}
                  min="0"
                  required
                  value={opnameQty}
                  onChange={(e) => {
                    setOpnameQty(e.target.value);
                    setOpnameError(null);
                  }}
                  className="min-h-[48px] flex-1 rounded-xl border border-[#DCE2D7] px-3 text-center font-mono-num text-lg font-semibold"
                />
                <button
                  type="button"
                  onClick={() => adjustOpnameQty(1)}
                  aria-label="Tambah stok"
                  className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] text-[#17211B]"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#17211B]">Catatan (Opsional)</label>
              <input
                type="text"
                value={opnameNote}
                onChange={(e) => setOpnameNote(e.target.value)}
                placeholder="Misal: Hitung ulang rak depan sore ini"
                className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 text-sm"
              />
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setOpnameTarget(null)}
                className="min-h-[48px] flex-1 rounded-xl border border-[#DCE2D7] bg-white text-sm font-semibold text-[#17211B]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingOpname}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1B4D3E] text-sm font-semibold text-white hover:bg-[#153D31]"
              >
                {savingOpname && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Simpan Cek Stok</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* 2-Step Catat Kemas Bottom Sheet */}
      {showPackModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4">
          <form
            onSubmit={handleSavePack}
            className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl sm:p-6 space-y-4"
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#17211B]">Catat Kemas dari Teh Curah</h3>
                <p className="text-sm text-[#526056]">Langkah {packStep} dari 2 · Ubah teh curah kedai menjadi kemasan jual.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowPackModal(false)}
                aria-label="Tutup catat kemas"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#526056]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {[1, 2].map((s) => (
                <div
                  key={s}
                  className={`h-1.5 rounded-full transition-colors ${packStep >= s ? 'bg-[#1B4D3E]' : 'bg-[#E2E6DC]'}`}
                />
              ))}
            </div>

            {packError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
                {packError}
              </div>
            )}

            {packStep === 1 ? (
              <div className="space-y-4">
                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-[#17211B]">1. Ambil dari Teh Curah Kedai</label>
                  <select
                    value={packSourceId}
                    onChange={(e) => {
                      setPackSourceId(e.target.value);
                      setPackError(null);
                    }}
                    className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] bg-white px-3 text-sm"
                  >
                    {bulkShopStocks.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} (sisa {s.shop_qty} {s.unit})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-[#17211B]">2. Jadi Kemasan Jual</label>
                  <select
                    value={packTargetId}
                    onChange={(e) => {
                      setPackTargetId(e.target.value);
                      setPackError(null);
                    }}
                    className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] bg-white px-3 text-sm"
                  >
                    {packagedShopStocks.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} (sisa {s.shop_qty} {s.unit})
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (!packSourceId || !packTargetId) {
                      setPackError('Pilih bahan curah dan kemasan hasil terlebih dahulu.');
                      return;
                    }
                    setPackError(null);
                    setPackStep(2);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1B4D3E] px-4 text-sm font-semibold text-white hover:bg-[#153D31]"
                >
                  <span>Lanjut Isi Jumlah</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-[#17211B]">
                      Curah Terpakai (kg)
                    </label>
                    <input
                      type="number"
                      step="0.2"
                      min="0.2"
                      required
                      value={packUsedKg}
                      onChange={(e) => {
                        setPackUsedKg(e.target.value);
                        setPackError(null);
                      }}
                      className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3 font-mono-num text-base font-semibold"
                    />
                    {selectedPackSource && (
                      <div className="mt-1 text-xs text-[#526056]">
                        Tersedia: {selectedPackSource.shop_qty} kg
                      </div>
                    )}
                  </div>
                  <div>
                    <label className="mb-1.5 block text-sm font-semibold text-[#17211B]">
                      Hasil Kemasan (pack)
                    </label>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      required
                      value={packCount}
                      onChange={(e) => {
                        setPackCount(e.target.value);
                        setPackError(null);
                      }}
                      className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3 font-mono-num text-base font-semibold"
                    />
                    {selectedPackTarget && (
                      <div className="mt-1 text-xs text-[#526056]">
                        Saat ini: {selectedPackTarget.shop_qty} pack
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="mb-1.5 block text-sm font-semibold text-[#17211B]">Catatan (Opsional)</label>
                  <input
                    type="text"
                    value={packNote}
                    onChange={(e) => setPackNote(e.target.value)}
                    placeholder="Contoh: Kemas plastik 200gr untuk pajangan depan"
                    className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 text-sm"
                  />
                </div>

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setPackError(null);
                      setPackStep(1);
                    }}
                    className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE2D7] bg-white px-5 text-sm font-medium text-[#17211B]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Kembali</span>
                  </button>
                  <button
                    type="submit"
                    disabled={savingPack}
                    className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1B4D3E] text-sm font-semibold text-white hover:bg-[#153D31]"
                  >
                    {savingPack ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
                    <span>Simpan Kemas</span>
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Record Kedai Retail Sale Bottom Sheet */}
      {saleTarget && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4">
          <form
            onSubmit={handleSaveSale}
            className="w-full max-w-md rounded-t-3xl bg-white p-5 sm:rounded-3xl sm:p-6 space-y-4"
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#17211B]">Catat Penjualan Kedai</h3>
                <p className="text-sm text-[#526056]">
                  {saleTarget.name} (Sisa: {saleTarget.shop_qty} {saleTarget.unit})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSaleTarget(null)}
                aria-label="Tutup catat penjualan"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#526056]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {saleError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
                {saleError}
              </div>
            )}

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#17211B]">
                Jumlah Terjual ({saleTarget.unit})
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => adjustSaleQty(-1)}
                  aria-label="Kurangi jumlah terjual"
                  className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] text-[#17211B]"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <input
                  type="number"
                  step={saleTarget.unit === 'pack' ? '1' : '0.5'}
                  min={saleTarget.unit === 'pack' ? '1' : '0.1'}
                  max={saleTarget.shop_qty}
                  required
                  value={saleQty}
                  onChange={(e) => {
                    setSaleQty(e.target.value);
                    setSaleError(null);
                  }}
                  className="min-h-[48px] flex-1 rounded-xl border border-[#DCE2D7] px-3 text-center font-mono-num text-lg font-semibold"
                />
                <button
                  type="button"
                  onClick={() => adjustSaleQty(1)}
                  aria-label="Tambah jumlah terjual"
                  className="flex min-h-[48px] min-w-[48px] items-center justify-center rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] text-[#17211B]"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#17211B]">
                Harga Jual per {saleTarget.unit} (Rp)
              </label>
              <input
                type="number"
                min="500"
                step="500"
                required
                value={salePrice}
                onChange={(e) => {
                  setSalePrice(e.target.value);
                  setSaleError(null);
                }}
                className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 font-mono-num text-base font-semibold"
              />
            </div>

            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm">
              <span className="font-medium text-emerald-950">Total Uang Masuk</span>
              <span className="font-mono-num text-lg font-bold text-[#1B4D3E]">
                {formatIdr(Math.round((Number(saleQty) || 0) * (Number(salePrice) || 0)))}
              </span>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-[#17211B]">Catatan Pembeli (Opsional)</label>
              <input
                type="text"
                value={saleNote}
                onChange={(e) => setSaleNote(e.target.value)}
                placeholder="Misal: Pembeli oleh-oleh / pesanan kafe"
                className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 text-sm"
              />
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setSaleTarget(null)}
                className="min-h-[48px] flex-1 rounded-xl border border-[#DCE2D7] bg-white text-sm font-semibold text-[#17211B]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingSale}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1B4D3E] text-sm font-semibold text-white hover:bg-[#153D31]"
              >
                {savingSale && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Simpan Penjualan</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Cancel Order Confirmation Sheet */}
      {orderToCancel && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="w-full max-w-sm rounded-t-3xl bg-white p-5 sm:rounded-3xl space-y-4">
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <h3 className="font-display text-lg font-semibold text-[#17211B]">Batalkan Pesanan {orderToCancel.order_code}?</h3>
            <p className="text-sm leading-relaxed text-[#526056]">
              Pesanan {orderToCancel.requested_qty} {orderToCancel.unit} akan dibatalkan karena masih menunggu konfirmasi gudang.
            </p>
            {cancelModalError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
                {cancelModalError}
              </div>
            )}
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => setOrderToCancel(null)}
                className="min-h-[48px] flex-1 rounded-xl border border-[#DCE2D7] bg-white text-sm font-semibold text-[#17211B]"
              >
                Kembali
              </button>
              <button
                type="button"
                disabled={cancellingOrder}
                onClick={() => void confirmCancelOrder()}
                className="min-h-[48px] flex-1 rounded-xl bg-red-700 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                {cancellingOrder ? 'Membatalkan...' : 'Ya, Batalkan'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
