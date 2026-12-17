import { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  DollarSign,
  Edit3,
  Eye,
  EyeOff,
  Loader2,
  PlusCircle,
  RefreshCw,
  Trash2,
  UserPlus,
  X,
} from 'lucide-react';
import { apiClient } from '../../data/apiClient.ts';
import {
  ROLE_LABELS,
  STAGE_LABELS,
  formatIdr,
  type InventoryItem,
  type PlantationBlock,
  type PublicUser,
  type UserRole,
} from '../../domain/models.ts';

export type SuperAdminTab = 'blocks' | 'pricing' | 'users';

interface SuperAdminDashboardProps {
  user: PublicUser;
  blocks: PlantationBlock[];
  activeTab: SuperAdminTab;
  onChangeTab: (tab: SuperAdminTab) => void;
  onBlocksUpdated: (blocks: PlantationBlock[]) => void;
}

export function SuperAdminDashboard({
  user,
  blocks,
  activeTab,
  onBlocksUpdated,
}: SuperAdminDashboardProps) {
  const [users, setUsers] = useState<PublicUser[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Add/Edit/Delete block state
  const [showAddBlockModal, setShowAddBlockModal] = useState(false);
  const [blockStep, setBlockStep] = useState<1 | 2>(1);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newElevation, setNewElevation] = useState('1350');
  const [newTarget, setNewTarget] = useState('200');
  const [addBlockError, setAddBlockError] = useState<string | null>(null);
  const [addingBlock, setAddingBlock] = useState(false);

  const [editingBlock, setEditingBlock] = useState<PlantationBlock | null>(null);
  const [editBlockName, setEditBlockName] = useState('');
  const [editElevation, setEditElevation] = useState('');
  const [editTarget, setEditTarget] = useState('');
  const [editBlockError, setEditBlockError] = useState<string | null>(null);
  const [savingBlockEdit, setSavingBlockEdit] = useState(false);

  const [blockToDelete, setBlockToDelete] = useState<string | null>(null);
  const [deleteBlockError, setDeleteBlockError] = useState<string | null>(null);
  const [deletingBlock, setDeletingBlock] = useState(false);

  // Price edit sheet
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [newPriceInput, setNewPriceInput] = useState('');
  const [priceError, setPriceError] = useState<string | null>(null);
  const [savingPrice, setSavingPrice] = useState(false);

  // 2-Step Add New User Sheet
  const [showAddUserModal, setShowAddUserModal] = useState(false);
  const [addUserStep, setAddUserStep] = useState<1 | 2>(1);
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [newFullName, setNewFullName] = useState('');
  const [newUserRole, setNewUserRole] = useState<UserRole>('mandor');
  const [newUserBlock, setNewUserBlock] = useState('BLK-A1');
  const [newUserOrg, setNewUserOrg] = useState('');
  const [addUserError, setAddUserError] = useState<string | null>(null);
  const [savingUser, setSavingUser] = useState(false);

  // Delete user state
  const [userToDelete, setUserToDelete] = useState<PublicUser | null>(null);
  const [deleteUserError, setDeleteUserError] = useState<string | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);

  const loadAdminData = useCallback(async () => {
    try {
      const [uRes, iRes, bRes] = await Promise.all([
        apiClient.getUsers(),
        apiClient.getInventory(),
        apiClient.getBlocks(),
      ]);
      setUsers(uRes.users);
      setInventoryItems(iRes.inventory_items);
      onBlocksUpdated(bRes.blocks);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Gagal memuat data administrasi pusat.',
      });
    } finally {
      setLoading(false);
    }
  }, [onBlocksUpdated]);

  useEffect(() => {
    void loadAdminData();
  }, [loadAdminData]);

  const openAddBlockModal = () => {
    setNewCode('');
    setNewName('');
    setNewElevation('1350');
    setNewTarget('200');
    setBlockStep(1);
    setAddBlockError(null);
    setShowAddBlockModal(true);
  };

  const handleAddBlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddBlockError(null);
    setAddingBlock(true);
    setFeedback(null);
    try {
      const res = await apiClient.registerBlock({
        block_code: newCode,
        block_name: newName,
        elevation_m: Number(newElevation) || 1350,
        region_name: 'Pangalengan',
        daily_target_kg: Number(newTarget) || 200,
      });
      onBlocksUpdated(res.blocks);
      setShowAddBlockModal(false);
      setBlockStep(1);
      setFeedback({
        type: 'success',
        text: `Blok ${res.block.block_code} (${res.block.block_name}) berhasil didaftarkan.`,
      });
    } catch (err) {
      setAddBlockError(err instanceof Error ? err.message : 'Gagal menambah blok.');
    } finally {
      setAddingBlock(false);
    }
  };

  const openEditBlock = (b: PlantationBlock) => {
    setEditingBlock(b);
    setEditBlockName(b.block_name);
    setEditElevation(String(b.elevation_m));
    setEditTarget(String(b.daily_target_kg));
    setEditBlockError(null);
  };

  const handleSaveBlockEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBlock) return;
    setEditBlockError(null);
    setSavingBlockEdit(true);
    setFeedback(null);
    try {
      const res = await apiClient.updateBlock(editingBlock.block_code, {
        block_name: editBlockName,
        elevation_m: Number(editElevation) || editingBlock.elevation_m,
        daily_target_kg: Number(editTarget) || editingBlock.daily_target_kg,
      });
      onBlocksUpdated(res.blocks);
      setEditingBlock(null);
      setFeedback({ type: 'success', text: `Blok ${res.block.block_code} berhasil diperbarui.` });
    } catch (err) {
      setEditBlockError(err instanceof Error ? err.message : 'Gagal memperbarui blok.');
    } finally {
      setSavingBlockEdit(false);
    }
  };

  const confirmDeleteBlockAction = async () => {
    if (!blockToDelete) return;
    setDeleteBlockError(null);
    setDeletingBlock(true);
    setFeedback(null);
    try {
      const res = await apiClient.deleteBlock(blockToDelete);
      onBlocksUpdated(res.blocks);
      setFeedback({ type: 'success', text: `Blok ${blockToDelete} berhasil dihapus.` });
      setBlockToDelete(null);
    } catch (err) {
      setDeleteBlockError(err instanceof Error ? err.message : 'Gagal menghapus blok.');
    } finally {
      setDeletingBlock(false);
    }
  };

  const handleSavePrice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem) return;
    const numericPrice = Number(newPriceInput);
    if (!Number.isFinite(numericPrice) || numericPrice <= 0) {
      setPriceError('Masukkan harga satuan yang valid lebih dari Rp 0.');
      return;
    }
    setPriceError(null);
    setSavingPrice(true);
    setFeedback(null);
    try {
      const res = await apiClient.updateItemPrice(editingItem.id, numericPrice);
      setInventoryItems((prev) => prev.map((i) => (i.id === res.inventory_item.id ? res.inventory_item : i)));
      setEditingItem(null);
      setFeedback({
        type: 'success',
        text: `Harga ${res.inventory_item.name} diperbarui menjadi ${formatIdr(res.inventory_item.unit_price_idr)}/${res.inventory_item.unit}.`,
      });
    } catch (err) {
      setPriceError(err instanceof Error ? err.message : 'Gagal mengubah harga.');
    } finally {
      setSavingPrice(false);
    }
  };

  const handleRoleChange = async (targetUserId: string, newRole: UserRole) => {
    setFeedback(null);
    try {
      const res = await apiClient.updateUserRole(targetUserId, newRole);
      setUsers((prev) => prev.map((u) => (u.id === res.user.id ? res.user : u)));
      setFeedback({ type: 'success', text: `Peran ${res.user.full_name} diubah menjadi ${ROLE_LABELS[newRole].short}.` });
    } catch (err) {
      setFeedback({ type: 'error', text: err instanceof Error ? err.message : 'Gagal mengubah peran pengguna.' });
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddUserError(null);
    setSavingUser(true);
    setFeedback(null);
    try {
      const res = await apiClient.createUser({
        username: newUsername.trim(),
        password: newPassword,
        full_name: newFullName.trim(),
        role: newUserRole,
        default_block_code: newUserRole === 'mandor' ? newUserBlock : undefined,
        organization_name: newUserRole === 'umkm_partner' ? newUserOrg.trim() : undefined,
      });
      setUsers((prev) => [res.user, ...prev]);
      setShowAddUserModal(false);
      setAddUserStep(1);
      setNewUsername('');
      setNewPassword('');
      setNewFullName('');
      setNewUserOrg('');
      setFeedback({
        type: 'success',
        text: `Pengguna baru "${res.user.full_name}" (${res.user.username}) berhasil ditambahkan.`,
      });
    } catch (err) {
      setAddUserError(err instanceof Error ? err.message : 'Gagal menambahkan pengguna baru.');
    } finally {
      setSavingUser(false);
    }
  };

  const confirmDeleteUserAction = async () => {
    if (!userToDelete) return;
    setDeleteUserError(null);
    setDeletingUser(true);
    setFeedback(null);
    try {
      await apiClient.deleteUser(userToDelete.id);
      setUsers((prev) => prev.filter((u) => u.id !== userToDelete.id));
      setFeedback({ type: 'success', text: `Akun "${userToDelete.full_name}" berhasil dihapus.` });
      setUserToDelete(null);
    } catch (err) {
      setDeleteUserError(err instanceof Error ? err.message : 'Gagal menghapus pengguna.');
    } finally {
      setDeletingUser(false);
    }
  };

  return (
    <div className="space-y-3.5 sm:space-y-5">
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0">
          <h1 className="font-display text-lg font-bold tracking-tight text-[#17211B] sm:text-2xl">
            {activeTab === 'blocks'
              ? 'Kelola Blok Kebun'
              : activeTab === 'pricing'
                ? 'Atur Harga Produk'
                : 'Kelola Akun Pengguna'}
          </h1>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[#526056] sm:text-sm">
            <span className="truncate max-w-[130px] sm:max-w-none">{user.full_name}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{blocks.length} blok</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{users.length} akun</span>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void loadAdminData()}
          aria-label="Segarkan data admin"
          className="inline-flex min-h-[42px] min-w-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#DCE2D7] bg-white px-2.5 text-xs font-medium text-[#1B4D3E] hover:bg-[#EDF2EE] sm:min-h-[44px] sm:px-3.5 sm:text-sm"
        >
          <RefreshCw className="h-4 w-4" />
          <span className="hidden sm:inline">Segarkan</span>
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
          <span>Memuat data kontrol pusat...</span>
        </div>
      ) : null}

      {/* TAB 1: BLOCKS MANAGEMENT */}
      {!loading && activeTab === 'blocks' && (
        <section className="space-y-3 rounded-xl border border-[#DCE2D7] bg-white p-3.5 sm:rounded-2xl sm:p-5">
          <div className="flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-base font-semibold text-[#17211B] sm:text-lg">
                Daftar Blok Aktif ({blocks.length})
              </h2>
              <p className="text-xs text-[#526056] sm:text-sm">Kelola blok kebun, QR, dan target petik harian.</p>
            </div>
            <button
              type="button"
              onClick={openAddBlockModal}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#1B4D3E] px-4 text-sm font-semibold text-white hover:bg-[#153D31] whitespace-nowrap shrink-0"
            >
              <PlusCircle className="h-4 w-4" />
              <span>Tambah Blok Baru</span>
            </button>
          </div>

          <div className="divide-y divide-[#ECEFE8]">
            {blocks.map((b) => (
              <div key={b.block_code} className="py-3 flex items-center justify-between gap-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold text-[#17211B] truncate">{b.block_name}</div>
                  <div className="text-xs text-[#526056]">
                    {b.block_code} · {b.elevation_m} mdpl · Target {b.daily_target_kg} kg
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEditBlock(b)}
                    aria-label={`Ubah blok ${b.block_code}`}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-[#DCE2D7] text-[#1B4D3E] hover:bg-[#EDF2EE]"
                  >
                    <Edit3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setDeleteBlockError(null);
                      setBlockToDelete(b.block_code);
                    }}
                    aria-label={`Hapus blok ${b.block_code}`}
                    className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-red-200 text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 2: PRICING MANAGEMENT */}
      {!loading && activeTab === 'pricing' && (
        <section className="space-y-3 rounded-xl border border-[#DCE2D7] bg-white p-3.5 sm:rounded-2xl sm:p-5">
          <div>
            <h2 className="font-display text-base font-semibold text-[#17211B] sm:text-lg">
              Harga Produk & Mutu Teh
            </h2>
            <p className="text-xs text-[#526056] sm:text-sm">
              Perbarui harga satuan per kg atau per pack untuk mitra UMKM.
            </p>
          </div>

          <div className="divide-y divide-[#ECEFE8]">
            {inventoryItems.map((item) => (
              <div key={item.id} className="py-3 flex items-center justify-between gap-2.5">
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-[11px] font-semibold text-[#1B4D3E] sm:text-xs">{STAGE_LABELS[item.stage]}</div>
                  <div className="text-sm font-bold text-[#17211B] truncate sm:text-base">{item.name}</div>
                  <div className="font-mono-num text-xs font-semibold text-[#1B4D3E] sm:text-sm">
                    {formatIdr(item.unit_price_idr)}/{item.unit}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setPriceError(null);
                    setEditingItem(item);
                    setNewPriceInput(String(item.unit_price_idr));
                  }}
                  className="inline-flex min-h-[44px] shrink-0 items-center gap-1 rounded-xl border border-[#1B4D3E] bg-white px-3 text-xs font-semibold text-[#1B4D3E] hover:bg-[#EDF2EE] sm:px-4 sm:text-sm"
                >
                  <DollarSign className="h-3.5 w-3.5" />
                  <span>Ubah</span>
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 3: USER MANAGEMENT */}
      {!loading && activeTab === 'users' && (
        <section className="space-y-3 rounded-xl border border-[#DCE2D7] bg-white p-3.5 sm:rounded-2xl sm:p-5">
          <div className="flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-base font-semibold text-[#17211B] sm:text-lg">
                Akun Pengguna ({users.length})
              </h2>
              <p className="text-xs text-[#526056] sm:text-sm">Tambahkan akun baru atau atur peran pengguna.</p>
            </div>
            <button
              type="button"
              onClick={() => {
                setAddUserError(null);
                setAddUserStep(1);
                setShowAddUserModal(true);
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-xl bg-[#1B4D3E] px-4 text-sm font-semibold text-white hover:bg-[#153D31] whitespace-nowrap shrink-0"
            >
              <UserPlus className="h-4 w-4" />
              <span>Tambah Pengguna</span>
            </button>
          </div>

          <div className="divide-y divide-[#ECEFE8]">
            {users.map((u) => (
              <div key={u.id} className="py-3 flex flex-col justify-between gap-2.5 sm:flex-row sm:items-center">
                <div className="min-w-0">
                  <div className="text-sm font-bold text-[#17211B] truncate sm:text-base">{u.full_name}</div>
                  <div className="text-xs text-[#526056] sm:text-sm">
                    <span className="font-mono-num font-semibold">{u.username}</span>
                    {u.organization_name ? ` · ${u.organization_name}` : ''}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <select
                    value={u.role}
                    onChange={(e) => void handleRoleChange(u.id, e.target.value as UserRole)}
                    className="min-h-[44px] flex-1 sm:flex-initial rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] px-3 text-xs font-semibold text-[#17211B] sm:text-sm"
                  >
                    <option value="mandor">Mandor Kebun</option>
                    <option value="warehouse_admin">Admin Gudang</option>
                    <option value="umkm_partner">Mitra UMKM</option>
                    <option value="super_admin">Super Admin</option>
                  </select>

                  {u.id !== user.id && (
                    <button
                      type="button"
                      onClick={() => {
                        setDeleteUserError(null);
                        setUserToDelete(u);
                      }}
                      aria-label={`Hapus akun ${u.full_name}`}
                      className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border border-red-200 text-red-700 hover:bg-red-50"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 2-Step Add Block Sheet */}
      {showAddBlockModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4">
          <form
            onSubmit={handleAddBlock}
            className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl sm:p-6 space-y-4"
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#17211B]">Tambah Blok Baru</h3>
                <p className="text-sm text-[#526056]">Langkah {blockStep} dari 2</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddBlockModal(false)}
                aria-label="Tutup tambah blok"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#526056]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {[1, 2].map((s) => (
                <div
                  key={s}
                  className={`h-2 rounded-full transition-colors ${blockStep >= s ? 'bg-[#1B4D3E]' : 'bg-[#E2E6DC]'}`}
                />
              ))}
            </div>

            {addBlockError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
                {addBlockError}
              </div>
            )}

            {blockStep === 1 ? (
              <div className="space-y-4">
                <div>
                  <label className="mb-1 block text-sm font-semibold text-[#17211B]">Kode Blok (Unik)</label>
                  <input
                    type="text"
                    required
                    value={newCode}
                    onChange={(e) => {
                      setNewCode(e.target.value);
                      setAddBlockError(null);
                    }}
                    placeholder="Contoh: BLK-D5"
                    className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 text-sm uppercase"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-semibold text-[#17211B]">Nama Blok Kebun</label>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => {
                      setNewName(e.target.value);
                      setAddBlockError(null);
                    }}
                    placeholder="Contoh: Blok Lembah Cipelah D5"
                    className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 text-sm"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (!newCode.trim() || !newName.trim()) {
                      setAddBlockError('Mohon isi kode dan nama blok terlebih dahulu.');
                      return;
                    }
                    setAddBlockError(null);
                    setBlockStep(2);
                  }}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1B4D3E] px-6 text-sm font-semibold text-white hover:bg-[#153D31]"
                >
                  <span>Lanjut ke Ketinggian & Target</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-[#17211B]">Ketinggian (m)</label>
                    <input
                      type="number"
                      value={newElevation}
                      onChange={(e) => setNewElevation(e.target.value)}
                      className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 font-mono-num text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-[#17211B]">Target Harian (kg)</label>
                    <input
                      type="number"
                      value={newTarget}
                      onChange={(e) => setNewTarget(e.target.value)}
                      className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 font-mono-num text-sm"
                    />
                  </div>
                </div>

                <div className="rounded-xl border border-[#DCE2D7] bg-[#F8FAF7] p-3 text-sm text-[#526056]">
                  <div className="font-semibold text-[#17211B]">Kode Papan Blok Otomatis:</div>
                  <div className="mt-1 font-mono-num font-semibold text-[#1B4D3E]">
                    TEASTOCK:{(newCode || 'BLK-X').toUpperCase()}
                  </div>
                </div>

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setBlockStep(1)}
                    className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE2D7] bg-white px-5 text-sm font-medium text-[#17211B] hover:bg-[#F3F5F0]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Kembali</span>
                  </button>
                  <button
                    type="submit"
                    disabled={addingBlock}
                    className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1B4D3E] px-6 text-sm font-semibold text-white hover:bg-[#153D31]"
                  >
                    {addingBlock && <Loader2 className="h-4 w-4 animate-spin" />}
                    <span>Daftarkan Blok</span>
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Edit Block Sheet */}
      {editingBlock && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4">
          <form
            onSubmit={handleSaveBlockEdit}
            className="w-full max-w-md rounded-t-3xl bg-white p-5 sm:rounded-3xl sm:p-6 space-y-4"
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#17211B]">Ubah Blok {editingBlock.block_code}</h3>
                <p className="text-sm text-[#526056]">Perbarui nama blok, ketinggian, atau target harian.</p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBlock(null)}
                aria-label="Tutup ubah blok"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#526056]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {editBlockError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
                {editBlockError}
              </div>
            )}

            <div>
              <label className="mb-1 block text-sm font-semibold text-[#17211B]">Nama Blok</label>
              <input
                type="text"
                required
                value={editBlockName}
                onChange={(e) => setEditBlockName(e.target.value)}
                className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1 block text-sm font-semibold text-[#17211B]">Ketinggian (m)</label>
                <input
                  type="number"
                  required
                  value={editElevation}
                  onChange={(e) => setEditElevation(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 font-mono-num text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold text-[#17211B]">Target Harian (kg)</label>
                <input
                  type="number"
                  required
                  value={editTarget}
                  onChange={(e) => setEditTarget(e.target.value)}
                  className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 font-mono-num text-sm"
                />
              </div>
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setEditingBlock(null)}
                className="min-h-[48px] flex-1 rounded-xl border border-[#DCE2D7] bg-white text-sm font-semibold text-[#17211B]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingBlockEdit}
                className="min-h-[48px] flex-1 rounded-xl bg-[#1B4D3E] text-sm font-semibold text-white hover:bg-[#153D31]"
              >
                {savingBlockEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Block Sheet */}
      {blockToDelete && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="w-full max-w-sm rounded-t-3xl bg-white p-5 sm:rounded-3xl space-y-4">
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center gap-2.5 text-amber-700">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h3 className="font-display text-lg font-bold text-[#17211B]">Hapus Blok Kebun?</h3>
            </div>
            <p className="text-sm leading-relaxed text-[#526056]">
              Apakah Anda yakin ingin menghapus blok <span className="font-semibold text-[#17211B]">{blockToDelete}</span>? Mandor tidak akan melihat blok ini lagi.
            </p>
            {deleteBlockError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
                {deleteBlockError}
              </div>
            )}
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setBlockToDelete(null)}
                className="flex-1 min-h-[48px] rounded-xl border border-[#DCE2D7] bg-white text-sm font-semibold text-[#17211B]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingBlock}
                onClick={() => void confirmDeleteBlockAction()}
                className="flex-1 min-h-[48px] rounded-xl bg-red-700 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                {deletingBlock ? 'Menghapus...' : 'Ya, Hapus'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete User Sheet */}
      {userToDelete && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4">
          <div className="w-full max-w-sm rounded-t-3xl bg-white p-5 sm:rounded-3xl space-y-4">
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-center gap-2.5 text-red-700">
              <AlertTriangle className="h-6 w-6 shrink-0" />
              <h3 className="font-display text-lg font-bold text-[#17211B]">Hapus Pengguna?</h3>
            </div>
            <p className="text-sm leading-relaxed text-[#526056]">
              Hapus akun <span className="font-semibold text-[#17211B]">{userToDelete.full_name}</span> ({userToDelete.username})? Tindakan ini tidak dapat dibatalkan.
            </p>
            {deleteUserError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
                {deleteUserError}
              </div>
            )}
            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                className="flex-1 min-h-[48px] rounded-xl border border-[#DCE2D7] bg-white text-sm font-semibold text-[#17211B]"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={deletingUser}
                onClick={() => void confirmDeleteUserAction()}
                className="flex-1 min-h-[48px] rounded-xl bg-red-700 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
              >
                {deletingUser ? 'Menghapus...' : 'Ya, Hapus Akun'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 2-Step Add New User Bottom Sheet */}
      {showAddUserModal && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4">
          <form
            onSubmit={handleCreateUser}
            className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 sm:rounded-3xl sm:p-6 space-y-4"
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-start justify-between">
              <div>
                <h3 className="font-display text-lg font-semibold text-[#17211B]">Tambah Pengguna Baru</h3>
                <p className="text-sm text-[#526056]">Langkah {addUserStep} dari 2</p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddUserModal(false)}
                aria-label="Tutup tambah pengguna"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#526056] hover:bg-slate-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {[1, 2].map((s) => (
                <div
                  key={s}
                  className={`h-1.5 rounded-full transition-colors ${addUserStep >= s ? 'bg-[#1B4D3E]' : 'bg-[#E2E6DC]'}`}
                />
              ))}
            </div>

            {addUserError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
                {addUserError}
              </div>
            )}

            {addUserStep === 1 ? (
              <div className="space-y-4">
                <div>
                  <label className="mb-1 block text-sm font-semibold text-[#17211B]">Peran Akun</label>
                  <select
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as UserRole)}
                    className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] px-3.5 text-sm"
                  >
                    <option value="mandor">Mandor Kebun</option>
                    <option value="warehouse_admin">Admin Gudang Pabrik</option>
                    <option value="umkm_partner">Mitra UMKM Teh</option>
                    <option value="super_admin">Super Admin Sistem</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-sm font-semibold text-[#17211B]">Nama Lengkap</label>
                  <input
                    type="text"
                    required
                    value={newFullName}
                    onChange={(e) => {
                      setNewFullName(e.target.value);
                      setAddUserError(null);
                    }}
                    placeholder="Contoh: Pak Supriyadi"
                    className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 text-sm"
                  />
                </div>

                {newUserRole === 'mandor' && blocks.length > 0 && (
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-[#17211B]">Blok Kebun Utama</label>
                    <select
                      value={newUserBlock}
                      onChange={(e) => setNewUserBlock(e.target.value)}
                      className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] bg-[#F9FAF7] px-3.5 text-sm"
                    >
                      {blocks.map((b) => (
                        <option key={b.block_code} value={b.block_code}>
                          {b.block_code} — {b.block_name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {newUserRole === 'umkm_partner' && (
                  <div>
                    <label className="mb-1 block text-sm font-semibold text-[#17211B]">Nama Usaha / Kedai UMKM</label>
                    <input
                      type="text"
                      required
                      value={newUserOrg}
                      onChange={(e) => {
                        setNewUserOrg(e.target.value);
                        setAddUserError(null);
                      }}
                      placeholder="Contoh: Kedai Teh Parahyangan"
                      className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 text-sm"
                    />
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    if (newFullName.trim().length < 2) {
                      setAddUserError('Masukkan nama lengkap minimal 2 karakter.');
                      return;
                    }
                    if (newUserRole === 'umkm_partner' && newUserOrg.trim().length < 2) {
                      setAddUserError('Masukkan nama usaha UMKM.');
                      return;
                    }
                    setAddUserError(null);
                    setAddUserStep(2);
                  }}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[#1B4D3E] text-sm font-semibold text-white hover:bg-[#153D31]"
                >
                  <span>Lanjut Buat Username & Sandi</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="mb-1 block text-sm font-semibold text-[#17211B]">Username (Tanpa Spasi)</label>
                  <input
                    type="text"
                    required
                    value={newUsername}
                    onChange={(e) => {
                      setNewUsername(e.target.value.replace(/\s+/g, ''));
                      setAddUserError(null);
                    }}
                    placeholder="Contoh: supriyadi.kebun"
                    className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 text-sm"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-sm font-semibold text-[#17211B]">Kata Sandi (Min. 6 Karakter)</label>
                  <div className="relative">
                    <input
                      type={showNewPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      value={newPassword}
                      onChange={(e) => {
                        setNewPassword(e.target.value);
                        setAddUserError(null);
                      }}
                      placeholder="Minimal 6 karakter"
                      className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] pl-3.5 pr-12 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      aria-label={showNewPassword ? 'Sembunyikan sandi' : 'Lihat sandi'}
                      className="absolute right-1 top-1/2 flex min-h-[44px] min-w-[44px] -translate-y-1/2 items-center justify-center rounded-lg text-[#526056]"
                    >
                      {showNewPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <div className="flex gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setAddUserError(null);
                      setAddUserStep(1);
                    }}
                    className="inline-flex min-h-[48px] items-center justify-center gap-1.5 rounded-xl border border-[#DCE2D7] bg-white px-5 text-sm font-semibold text-[#17211B]"
                  >
                    <ArrowLeft className="h-4 w-4" />
                    <span>Kembali</span>
                  </button>
                  <button
                    type="submit"
                    disabled={savingUser}
                    className="flex-1 min-h-[48px] rounded-xl bg-[#1B4D3E] text-sm font-semibold text-white hover:bg-[#153D31] disabled:opacity-50"
                  >
                    {savingUser ? 'Menyimpan...' : 'Buat Akun Pengguna'}
                  </button>
                </div>
              </div>
            )}
          </form>
        </div>
      )}

      {/* Price Edit Bottom Sheet */}
      {editingItem && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/55 backdrop-blur-sm sm:items-center sm:p-4">
          <form
            onSubmit={handleSavePrice}
            className="w-full max-w-md rounded-t-3xl bg-white p-5 sm:rounded-3xl sm:p-6 space-y-4"
          >
            <div className="mx-auto h-1.5 w-10 rounded-full bg-slate-200 sm:hidden" />
            <div className="flex items-start justify-between">
              <h3 className="font-display text-lg font-semibold text-[#17211B]">Atur Harga {editingItem.name}</h3>
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                aria-label="Tutup ubah harga"
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-[#526056]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {priceError && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-medium text-red-800">
                {priceError}
              </div>
            )}
            <div>
              <label className="mb-1 block text-sm font-semibold text-[#17211B]">
                Harga Satuan Baru (IDR per {editingItem.unit})
              </label>
              <input
                type="number"
                step="500"
                min="0"
                required
                value={newPriceInput}
                onChange={(e) => {
                  setNewPriceInput(e.target.value);
                  setPriceError(null);
                }}
                className="min-h-[48px] w-full rounded-xl border border-[#DCE2D7] px-3.5 font-mono-num text-base font-semibold"
              />
            </div>

            <div className="flex gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => setEditingItem(null)}
                className="flex min-h-[48px] flex-1 items-center justify-center rounded-xl border border-[#DCE2D7] bg-white px-4 text-sm font-medium text-[#17211B]"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingPrice}
                className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1B4D3E] px-4 text-sm font-semibold text-white hover:bg-[#153D31]"
              >
                {savingPrice && <Loader2 className="h-4 w-4 animate-spin" />}
                <span>Simpan Harga</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
