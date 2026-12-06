import React, { useCallback, useEffect, useState } from "react";
import { IconBack, IconPlus } from "../components/Icons";
import { api, daysAgoIso, formatBytes, formatRupiah, todayIso } from "../lib/api";
import type {
  AppSettings,
  BundlePreset,
  DbHealthInfo,
  Product,
  Supply,
} from "../lib/types";

interface PengaturanScreenProps {
  settings: AppSettings | null;
  initialTab?: SettingsTab;
  onBack: () => void;
  onChanged: () => Promise<void>;
  notify: (msg: string, isError?: boolean) => void;
}

type SettingsTab = "MENU" | "PRESET" | "KASIR_STOK" | "BOTOL" | "BRAND" | "DATABASE";

const DEFAULT_CASH_PRESETS = [10000, 15000, 20000, 25000, 30000, 50000, 100000];

export const PengaturanScreen: React.FC<PengaturanScreenProps> = ({
  settings,
  initialTab = "MENU",
  onBack,
  onChanged,
  notify,
}) => {
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [products, setProducts] = useState<Product[]>([]);
  const [presets, setPresets] = useState<BundlePreset[]>([]);
  const [supplies, setSupplies] = useState<Supply[]>([]);
  const [dbHealth, setDbHealth] = useState<DbHealthInfo | null>(null);

  // Add/Edit Product form
  const [editProdId, setEditProdId] = useState<string | null>(null);
  const [prodName, setProdName] = useState("");
  const [prodPrice, setProdPrice] = useState("2500");
  const [prodCost, setProdCost] = useState("1500");

  // Add Preset form
  const [newPresetName, setNewPresetName] = useState("");
  const [newPresetPrice, setNewPresetPrice] = useState("25000");

  // Add/Edit Supply form
  const [editSupId, setEditSupId] = useState<string | null>(null);
  const [supGroup, setSupGroup] = useState("Bumbu Kacang");
  const [supLabel, setSupLabel] = useState("");
  const [supMl, setSupMl] = useState("600");
  const [supCarry, setSupCarry] = useState(false);

  // Brand & QRIS
  const [shopName, setShopName] = useState(settings?.shop_name ?? "Siomay Uhuy");

  // v2.2 Kasir & Stok settings (Customer Cash Presets & Low-Stock Threshold)
  const [cashPresets, setCashPresets] = useState<number[]>(
    settings?.cash_presets?.length ? settings.cash_presets : DEFAULT_CASH_PRESETS
  );
  const [newCashInput, setNewCashInput] = useState("");
  const [lowStockThreshold, setLowStockThreshold] = useState<number>(
    settings?.low_stock_threshold ?? 5
  );

  // DB actions
  const [restorePath, setRestorePath] = useState("");
  const [confirmClearStep, setConfirmClearStep] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadAll = useCallback(async () => {
    try {
      const [p, pr, sp, h] = await Promise.all([
        api.listProducts(true),
        api.listPresets(),
        api.listSupplies(),
        api.getDbHealth(),
      ]);
      setProducts(p);
      setPresets(pr);
      setSupplies(sp);
      setDbHealth(h);
    } catch (err) {
      notify(String(err), true);
    }
  }, [notify]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (settings?.shop_name) setShopName(settings.shop_name);
    if (settings?.cash_presets?.length) setCashPresets(settings.cash_presets);
    if (typeof settings?.low_stock_threshold === "number") {
      setLowStockThreshold(settings.low_stock_threshold);
    }
  }, [settings?.shop_name, settings?.cash_presets, settings?.low_stock_threshold]);

  const persistCashPresets = async (nextList: number[], successMsg: string) => {
    const cleaned = Array.from(new Set(nextList.filter((n) => n > 0))).sort(
      (a, b) => a - b
    );
    if (cleaned.length === 0) {
      notify("Sisakan minimal 1 variasi nominal uang", true);
      return;
    }
    setCashPresets(cleaned);
    try {
      await api.setSetting("cash_presets", JSON.stringify(cleaned));
      await onChanged();
      notify(successMsg);
    } catch (err) {
      notify(String(err), true);
    }
  };

  const handleAddCashPreset = async () => {
    const val = Math.round(Number(newCashInput));
    if (!Number.isFinite(val) || val < 500) {
      notify("Masukkan nominal minimal Rp 500 (misal: 7000 atau 35000)", true);
      return;
    }
    if (cashPresets.includes(val)) {
      notify(`Nominal ${formatRupiah(val)} sudah ada`, true);
      return;
    }
    setNewCashInput("");
    await persistCashPresets(
      [...cashPresets, val],
      `Nominal ${formatRupiah(val)} ditambahkan`
    );
  };

  const handleRemoveCashPreset = async (val: number) => {
    await persistCashPresets(
      cashPresets.filter((n) => n !== val),
      `Nominal ${formatRupiah(val)} dihapus`
    );
  };

  const handleResetCashPresets = async () => {
    await persistCashPresets(
      DEFAULT_CASH_PRESETS,
      "Variasi nominal uang dikembalikan ke bawaan"
    );
  };

  const handleUpdateThreshold = async (nextVal: number) => {
    const clamped = Math.max(0, Math.min(999, Math.round(nextVal)));
    setLowStockThreshold(clamped);
    try {
      await api.setSetting("low_stock_threshold", String(clamped));
      await onChanged();
    } catch (err) {
      notify(String(err), true);
    }
  };

  const handleSaveProduct = async () => {
    if (!prodName.trim()) {
      notify("Nama menu wajib diisi", true);
      return;
    }
    setBusy(true);
    try {
      await api.upsertProduct({
        id: editProdId,
        name: prodName.trim(),
        price: Math.max(0, Number(prodPrice) || 0),
        cost_price: prodCost.trim() ? Math.max(0, Number(prodCost) || 0) : null,
        is_active: true,
      });
      notify(editProdId ? "Menu diperbarui" : "Menu baru ditambahkan");
      setEditProdId(null);
      setProdName("");
      setProdPrice("2500");
      setProdCost("1500");
      await Promise.all([loadAll(), onChanged()]);
    } catch (err) {
      notify(String(err), true);
    } finally {
      setBusy(false);
    }
  };

  const toggleProductActive = async (p: Product) => {
    try {
      await api.upsertProduct({
        id: p.id,
        name: p.name,
        price: p.price,
        cost_price: p.cost_price,
        sort_order: p.sort_order,
        is_active: !p.is_active,
      });
      await Promise.all([loadAll(), onChanged()]);
      notify(`${p.name} ${!p.is_active ? "diaktifkan" : "dinonaktifkan"}`);
    } catch (err) {
      notify(String(err), true);
    }
  };

  const handleCreatePreset = async () => {
    if (!newPresetName.trim()) {
      notify("Nama paket cepat wajib diisi", true);
      return;
    }
    setBusy(true);
    try {
      await api.savePreset({
        id: "",
        name: newPresetName.trim(),
        target_price: Math.max(0, Number(newPresetPrice) || 0),
        items: [],
        sort_order: presets.length + 1,
        is_active: true,
      });
      setNewPresetName("");
      setNewPresetPrice("25000");
      notify("Paket cepat baru ditambahkan. Atur isi menunya di bawah.");
      await Promise.all([loadAll(), onChanged()]);
    } catch (err) {
      notify(String(err), true);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSupply = async () => {
    if (!supLabel.trim()) {
      notify("Nama botol / bumbu wajib diisi", true);
      return;
    }
    setBusy(true);
    try {
      await api.upsertSupply({
        id: editSupId,
        group_name: supGroup.trim() || "Pelengkap",
        label: supLabel.trim(),
        unit_volume_ml: Math.max(10, Number(supMl) || 500),
        carry_over: supCarry,
        is_active: true,
      });
      notify(editSupId ? "Data botol diperbarui" : "Botol baru ditambahkan");
      setEditSupId(null);
      setSupLabel("");
      setSupMl("600");
      setSupCarry(false);
      await Promise.all([loadAll(), onChanged()]);
    } catch (err) {
      notify(String(err), true);
    } finally {
      setBusy(false);
    }
  };

  const handlePresetItemQty = async (
    preset: BundlePreset,
    productId: string,
    delta: number
  ) => {
    const existing = preset.items.find((i) => i.product_id === productId);
    const nextQty = Math.max(0, (existing?.qty ?? 0) + delta);
    const filtered = preset.items.filter((i) => i.product_id !== productId);
    const nextItems =
      nextQty > 0 ? [...filtered, { product_id: productId, qty: nextQty }] : filtered;
    try {
      await api.savePreset({ ...preset, items: nextItems });
      await Promise.all([loadAll(), onChanged()]);
    } catch (err) {
      notify(String(err), true);
    }
  };

  const handleImageUpload = (settingKey: "logo_image_path" | "qris_image_path") => (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      notify("Ukuran gambar maksimal 2 MB agar aplikasi tetap ringan", true);
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === "string") {
        try {
          await api.setSetting(settingKey, reader.result);
          await onChanged();
          notify(
            settingKey === "logo_image_path"
              ? "Logo usaha berhasil dipasang"
              : "Gambar QRIS berhasil dipasang"
          );
        } catch (err) {
          notify(String(err), true);
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSaveShopName = async () => {
    if (!shopName.trim()) return;
    try {
      await api.setSetting("shop_name", shopName.trim());
      await onChanged();
      notify("Nama usaha berhasil disimpan");
    } catch (err) {
      notify(String(err), true);
    }
  };

  const handleBackupNow = async () => {
    setBusy(true);
    try {
      const savedPath = await api.backupDatabase();
      notify(`Backup berhasil disimpan di: ${savedPath}`);
      await Promise.all([loadAll(), onChanged()]);
    } catch (err) {
      notify(String(err), true);
    } finally {
      setBusy(false);
    }
  };

  const handleRestore = async () => {
    if (!restorePath.trim()) {
      notify("Isi path file backup .db terlebih dahulu", true);
      return;
    }
    setBusy(true);
    try {
      await api.restoreDatabase(restorePath.trim());
      notify("Database berhasil dipulihkan dari backup");
      setRestorePath("");
      await Promise.all([loadAll(), onChanged()]);
    } catch (err) {
      notify(String(err), true);
    } finally {
      setBusy(false);
    }
  };

  const handleExportCsv = async () => {
    setBusy(true);
    try {
      const csvPath = await api.exportCsv(daysAgoIso(30), todayIso());
      notify(`Laporan CSV 30 hari disimpan di: ${csvPath}`);
    } catch (err) {
      notify(String(err), true);
    } finally {
      setBusy(false);
    }
  };

  const handleClearTestData = async () => {
    setBusy(true);
    try {
      await api.clearTestData();
      setConfirmClearStep(false);
      notify("Semua data transaksi uji coba telah dibersihkan. Master menu tetap aman.");
      await Promise.all([loadAll(), onChanged()]);
    } catch (err) {
      notify(String(err), true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-title-wrap">
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Kembali">
            <IconBack />
          </button>
          <div style={{ minWidth: 0 }}>
            <h1 className="topbar-title">Pengaturan & Database</h1>
            <div className="topbar-subtitle">Menu, Paket, Botol, Logo/QRIS, dan Backup</div>
          </div>
        </div>
      </header>

      <main className="app-content stack">
        {dbHealth?.needs_weekly_backup && (
          <div className="banner banner-warning">
            <span className="row-main">
              Pengingat Backup Mingguan: belum ada backup database dalam 7 hari terakhir.
            </span>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => setTab("DATABASE")}
            >
              Backup
            </button>
          </div>
        )}

        <div className="tab-strip">
          {(
            [
              ["MENU", "Menu & Harga"],
              ["PRESET", "Paket Campur"],
              ["KASIR_STOK", "Kasir & Stok"],
              ["BOTOL", "Botol Bumbu"],
              ["BRAND", "Logo & QRIS"],
              ["DATABASE", "Database"],
            ] as [SettingsTab, string][]
          ).map(([k, label]) => (
            <button
              key={k}
              type="button"
              className={`chip ${tab === k ? "active" : ""}`}
              onClick={() => setTab(k)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* TAB KASIR & STOK: VARIASI NOMINAL UANG & BATAS PERINGATAN STOK */}
        {tab === "KASIR_STOK" && (
          <div className="stack">
            <div className="card stack">
              <div>
                <h2 className="section-title">Variasi Nominal Uang Pembeli</h2>
                <p className="muted" style={{ margin: "4px 0 0" }}>
                  Tombol pecahan cepat yang muncul di layar Bayar saat pembeli membayar tunai.
                </p>
              </div>

              <div className="chip-row">
                {cashPresets.map((nom) => (
                  <span key={nom} className="cash-preset-tag num">
                    <span>{formatRupiah(nom)}</span>
                    <button
                      type="button"
                      className="cash-preset-remove"
                      onClick={() => handleRemoveCashPreset(nom)}
                      aria-label={`Hapus nominal ${formatRupiah(nom)}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>

              <div className="field">
                <label htmlFor="new-cash-preset">Tambah Variasi Nominal Baru (Rp)</label>
                <div className="row" style={{ flexWrap: "nowrap" }}>
                  <input
                    id="new-cash-preset"
                    className="input num"
                    style={{ flex: 1 }}
                    type="number"
                    min={500}
                    step={500}
                    placeholder="Misal: 7000 atau 35000"
                    value={newCashInput}
                    onChange={(e) => setNewCashInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleAddCashPreset();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleAddCashPreset}
                  >
                    <IconPlus size={16} />
                    Tambah
                  </button>
                </div>
              </div>

              <div>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={handleResetCashPresets}
                >
                  Reset ke Nominal Bawaan
                </button>
              </div>
            </div>

            <div className="card stack">
              <div>
                <h2 className="section-title">Peringatan Stok Dandang Menipis</h2>
                <p className="muted" style={{ margin: "4px 0 0" }}>
                  Tampilkan notifikasi peringatan & badge di Kasir jika sisa menu kurang dari atau sama dengan batas ini (set 0 untuk menonaktifkan).
                </p>
              </div>

              <div className="subcard row">
                <span style={{ fontWeight: 700 }}>Batas Peringatan</span>
                <div className="stepper">
                  <button
                    type="button"
                    className="stepper-btn"
                    onClick={() => handleUpdateThreshold(lowStockThreshold - 1)}
                    aria-label="Kurangi batas peringatan stok"
                  >
                    −
                  </button>
                  <strong className="num" style={{ minWidth: 56, textAlign: "center" }}>
                    {lowStockThreshold === 0 ? "Off" : `${lowStockThreshold} pcs`}
                  </strong>
                  <button
                    type="button"
                    className="stepper-btn plus"
                    onClick={() => handleUpdateThreshold(lowStockThreshold + 1)}
                    aria-label="Tambah batas peringatan stok"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 1: MENU & HARGA */}
        {tab === "MENU" && (
          <div className="stack">
            <div className="card stack">
              <h2 className="section-title">
                {editProdId ? "Ubah Menu" : "Tambah Menu Baru"}
              </h2>
              <div className="field">
                <label htmlFor="prod-name">Nama Menu</label>
                <input
                  id="prod-name"
                  className="input"
                  placeholder="Misal: Pare / Otak-otak"
                  value={prodName}
                  onChange={(e) => setProdName(e.target.value)}
                />
              </div>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="prod-price">Harga Jual (Rp)</label>
                  <input
                    id="prod-price"
                    className="input num"
                    type="number"
                    value={prodPrice}
                    onChange={(e) => setProdPrice(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="prod-cost">Modal / HPP (Rp)</label>
                  <input
                    id="prod-cost"
                    className="input num"
                    type="number"
                    value={prodCost}
                    onChange={(e) => setProdCost(e.target.value)}
                  />
                </div>
              </div>
              <div className="row">
                {editProdId && (
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => {
                      setEditProdId(null);
                      setProdName("");
                    }}
                  >
                    Batal Ubah
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-primary"
                  style={{ flex: 1 }}
                  disabled={busy}
                  onClick={handleSaveProduct}
                >
                  <IconPlus size={16} />
                  {editProdId ? "Simpan Perubahan" : "Tambah Menu"}
                </button>
              </div>
            </div>

            <div className="card stack">
              <h2 className="section-title">Daftar Menu Saat Ini ({products.length})</h2>
              {products.map((p) => (
                <div key={p.id} className="row" style={{ padding: "2px 0" }}>
                  <div className="row-main">
                    <div style={{ fontWeight: 700, opacity: p.is_active ? 1 : 0.5 }}>
                      {p.name}
                    </div>
                    <div className="muted num" style={{ fontSize: 12 }}>
                      Jual {formatRupiah(p.price)} | HPP{" "}
                      {p.cost_price !== null ? formatRupiah(p.cost_price) : "-"}
                    </div>
                  </div>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => {
                        setEditProdId(p.id);
                        setProdName(p.name);
                        setProdPrice(String(p.price));
                        setProdCost(p.cost_price !== null ? String(p.cost_price) : "");
                      }}
                    >
                      Ubah
                    </button>
                    <button
                      type="button"
                      className={`btn btn-sm ${
                        p.is_active ? "btn-danger" : "btn-success"
                      }`}
                      onClick={() => toggleProductActive(p)}
                    >
                      {p.is_active ? "Nonaktif" : "Aktifkan"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 2: PAKET CAMPUR */}
        {tab === "PRESET" && (
          <div className="stack">
            <div className="card stack">
              <h2 className="section-title">Tambah Paket Cepat Baru</h2>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="preset-name">Nama Paket</label>
                  <input
                    id="preset-name"
                    className="input"
                    placeholder="Misal: 25rb Jumbo"
                    value={newPresetName}
                    onChange={(e) => setNewPresetName(e.target.value)}
                  />
                </div>
                <div className="field">
                  <label htmlFor="preset-price">Target Harga (Rp)</label>
                  <input
                    id="preset-price"
                    className="input num"
                    type="number"
                    value={newPresetPrice}
                    onChange={(e) => setNewPresetPrice(e.target.value)}
                  />
                </div>
              </div>
              <button
                type="button"
                className="btn btn-primary btn-full"
                disabled={busy}
                onClick={handleCreatePreset}
              >
                <IconPlus size={16} />
                Tambah Paket Cepat
              </button>
            </div>

            {presets.map((preset) => (
              <div key={preset.id} className="card stack-sm">
                <div className="row">
                  <strong className="row-main">{preset.name}</strong>
                  <span className="pill pill-success num">
                    Target {formatRupiah(preset.target_price)}
                  </span>
                </div>
                {products
                  .filter((p) => p.is_active)
                  .map((p) => {
                    const qty =
                      preset.items.find((i) => i.product_id === p.id)?.qty ?? 0;
                    return (
                      <div key={p.id} className="row">
                        <span className="row-main">{p.name}</span>
                        <div className="stepper">
                          <button
                            type="button"
                            className="stepper-btn"
                            style={{ minWidth: 34, height: 34 }}
                            onClick={() => handlePresetItemQty(preset, p.id, -1)}
                          >
                            -
                          </button>
                          <span className="stepper-val num">{qty}</span>
                          <button
                            type="button"
                            className="stepper-btn plus"
                            style={{ minWidth: 34, height: 34 }}
                            onClick={() => handlePresetItemQty(preset, p.id, 1)}
                          >
                            +
                          </button>
                        </div>
                      </div>
                    );
                  })}
              </div>
            ))}
          </div>
        )}

        {/* TAB 3: BOTOL BUMBU */}
        {tab === "BOTOL" && (
          <div className="stack">
            <div className="card stack">
              <h2 className="section-title">
                {editSupId ? "Ubah Ukuran Botol" : "Tambah Botol / Wadah Bumbu"}
              </h2>
              <div className="field">
                <label htmlFor="sup-group">Kelompok</label>
                <select
                  id="sup-group"
                  className="select"
                  value={supGroup}
                  onChange={(e) => setSupGroup(e.target.value)}
                >
                  <option value="Bumbu Kacang">Bumbu Kacang</option>
                  <option value="Kecap Manis">Kecap Manis</option>
                  <option value="Saos Sambal">Saos Sambal</option>
                  <option value="Jeruk Limau">Jeruk Limau</option>
                  <option value="Pelengkap">Pelengkap Lain</option>
                </select>
              </div>
              <div className="field">
                <label htmlFor="sup-label">Nama / Label Botol</label>
                <input
                  id="sup-label"
                  className="input"
                  placeholder="Misal: Bumbu Kacang Botol 1 Liter"
                  value={supLabel}
                  onChange={(e) => setSupLabel(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="sup-ml">Isi per Botol (ml)</label>
                <input
                  id="sup-ml"
                  className="input num"
                  type="number"
                  value={supMl}
                  onChange={(e) => setSupMl(e.target.value)}
                />
              </div>
              <label className="row" style={{ justifyContent: "flex-start", gap: 10 }}>
                <input
                  type="checkbox"
                  checked={supCarry}
                  onChange={(e) => setSupCarry(e.target.checked)}
                />
                <span className="row-main">
                  Sisa botol dibawa lagi besok (Carry-over untuk kecap/saos)
                </span>
              </label>
              <button
                type="button"
                className="btn btn-primary btn-full"
                disabled={busy}
                onClick={handleSaveSupply}
              >
                {editSupId ? "Simpan Perubahan Botol" : "Simpan Botol Baru"}
              </button>
            </div>

            <div className="card stack">
              <h2 className="section-title">Daftar Botol Aktif</h2>
              {supplies.map((s) => (
                <div key={s.id} className="row">
                  <div className="row-main">
                    <div style={{ fontWeight: 700 }}>{s.label}</div>
                    <div className="muted num" style={{ fontSize: 12 }}>
                      {s.group_name} | {s.unit_volume_ml} ml |{" "}
                      {s.carry_over ? "Carry-over aktif" : "Harian"}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setEditSupId(s.id);
                      setSupGroup(s.group_name);
                      setSupLabel(s.label);
                      setSupMl(String(s.unit_volume_ml));
                      setSupCarry(s.carry_over);
                    }}
                  >
                    Ubah
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: BRAND & QRIS */}
        {tab === "BRAND" && (
          <div className="stack">
            <div className="card stack">
              <h2 className="section-title">Identitas Usaha</h2>
              <div className="field">
                <label htmlFor="shop-name">Nama Lapak (tampil di Header & Nota WA)</label>
                <input
                  id="shop-name"
                  className="input"
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                />
              </div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={handleSaveShopName}
              >
                Simpan Nama Usaha
              </button>
            </div>

            <div className="card stack">
              <h2 className="section-title">Logo Siomay Uhuy</h2>
              <p className="muted" style={{ margin: 0 }}>
                Siap diganti kapan saja dengan logo desain sendiri tanpa mengubah logika aplikasi.
              </p>
              {settings?.logo_image_path && (
                <img
                  src={settings.logo_image_path}
                  alt="Logo Usaha"
                  style={{
                    width: 84,
                    height: 84,
                    borderRadius: 16,
                    objectFit: "cover",
                    border: "1px solid var(--border)",
                  }}
                />
              )}
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload("logo_image_path")}
              />
            </div>

            <div className="card stack">
              <h2 className="section-title">Gambar QRIS Pembayaran</h2>
              <p className="muted" style={{ margin: 0 }}>
                Akan muncul besar saat tombol QRIS ditekan di layar Kasir maupun Bayar.
              </p>
              {settings?.qris_image_path && (
                <img
                  src={settings.qris_image_path}
                  alt="Preview QRIS"
                  style={{
                    width: "100%",
                    maxWidth: 220,
                    borderRadius: 12,
                    border: "1px solid var(--border)",
                  }}
                />
              )}
              <input
                type="file"
                accept="image/*"
                onChange={handleImageUpload("qris_image_path")}
              />
            </div>
          </div>
        )}

        {/* TAB 5: DATABASE & BACKUP */}
        {tab === "DATABASE" && (
          <div className="stack">
            <div className="card stack">
              <h2 className="section-title">Kesehatan Database Lokal (SQLite)</h2>
              {dbHealth && (
                <>
                  <div className="row">
                    <span className="muted">Ukuran File DB</span>
                    <strong className="num">{formatBytes(dbHealth.file_size_bytes)}</strong>
                  </div>
                  <div className="row">
                    <span className="muted">Total Transaksi</span>
                    <strong className="num">{dbHealth.total_transactions}</strong>
                  </div>
                  <div className="row">
                    <span className="muted">Total Sesi Jualan</span>
                    <strong className="num">{dbHealth.total_sessions}</strong>
                  </div>
                  <div className="row">
                    <span className="muted">Backup Terakhir</span>
                    <strong className="num">
                      {dbHealth.last_backup_at ? dbHealth.last_backup_at.slice(0, 16) : "Belum pernah"}
                    </strong>
                  </div>
                  <div className="muted" style={{ fontSize: 11, overflowWrap: "anywhere" }}>
                    Lokasi: {dbHealth.db_path}
                  </div>
                </>
              )}
              <button
                type="button"
                className="btn btn-primary btn-full"
                disabled={busy}
                onClick={handleBackupNow}
              >
                Backup Database (.db) Sekarang
              </button>
              <button
                type="button"
                className="btn btn-secondary btn-full"
                disabled={busy}
                onClick={handleExportCsv}
              >
                Export Laporan Transaksi 30 Hari (.csv)
              </button>
            </div>

            <div className="card stack">
              <h2 className="section-title">Pulihkan Database (Restore .db)</h2>
              <p className="muted" style={{ margin: 0 }}>
                Tempel lokasi file backup .db. Sistem otomatis membuat salinan pengaman sebelum mengganti data aktif.
              </p>
              <input
                className="input"
                placeholder="C:\...\siomay_uhuy_backup_xxxx.db"
                value={restorePath}
                onChange={(e) => setRestorePath(e.target.value)}
              />
              <button
                type="button"
                className="btn btn-secondary btn-full"
                disabled={busy}
                onClick={handleRestore}
              >
                Pulihkan dari File Backup
              </button>
            </div>

            <div className="card stack">
              <h2 className="section-title">Siap Tahap 2 (Cloud Sync Rust)</h2>
              <div className="banner banner-success">
                <span>
                  Semua 11 tabel sudah memakai UUID v7 dan kolom sinkronisasi. Saat Cloud Backend Rust dan Web Admin dipasang nanti, data lama tetap utuh tanpa reset.
                </span>
              </div>
            </div>

            <div className="card stack">
              <h2 className="section-title">Bersihkan Data Uji Coba</h2>
              <p className="muted" style={{ margin: 0 }}>
                Menghapus semua transaksi, sesi, dan belanja latihan sebelum mulai dipakai jualan asli. Daftar menu, paket, dan botol tetap aman.
              </p>
              {!confirmClearStep ? (
                <button
                  type="button"
                  className="btn btn-danger btn-full"
                  onClick={() => setConfirmClearStep(true)}
                >
                  Hapus Semua Data Transaksi Uji Coba
                </button>
              ) : (
                <div className="stack">
                  <div className="banner banner-danger">
                    <span>
                      Yakin hapus semua transaksi dan sesi jualan? Tindakan ini tidak bisa dibatalkan.
                    </span>
                  </div>
                  <div className="grid-2">
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => setConfirmClearStep(false)}
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger-solid"
                      disabled={busy}
                      onClick={handleClearTestData}
                    >
                      Ya, Hapus Data Uji
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </main>
    </div>
  );
};
