import React, { useState } from "react";
import { IconBack, IconMinus, IconPlus } from "../components/Icons";
import { api } from "../lib/api";
import type { SessionStockView, SessionSupplyView } from "../lib/types";

interface StokScreenProps {
  sessionOpen: boolean;
  stocks: SessionStockView[];
  supplies: SessionSupplyView[];
  lowStockThreshold: number;
  onOpenRestock: () => void;
  onOpenReduce: () => void;
}

export const StokScreen: React.FC<StokScreenProps> = ({
  sessionOpen,
  stocks,
  supplies,
  lowStockThreshold,
  onOpenRestock,
  onOpenReduce,
}) => {
  if (!sessionOpen) {
    return (
      <div className="card empty-state">
        <strong>Lapak Belum Dibuka</strong>
        <p className="muted" style={{ margin: "6px 0 0" }}>
          Buka lapak dulu di tab Kasir agar stok dandang dan botol bumbu tercatat otomatis di sini.
        </p>
      </div>
    );
  }

  const totalRemaining = stocks.reduce((a, s) => a + s.remaining_system_qty, 0);
  const totalSold = stocks.reduce((a, s) => a + s.sold_qty, 0);

  return (
    <div className="stack">
      <div className="grid-2">
        <button type="button" className="btn btn-primary" onClick={onOpenRestock}>
          <IconPlus size={18} />
          Tambah Bawaan
        </button>
        <button type="button" className="btn btn-secondary" onClick={onOpenReduce}>
          <IconMinus size={18} />
          Rusak / Bonus
        </button>
      </div>

      {/* Live Dandang Stock & Botol Bumbu (Side-by-side on Tablet) */}
      <div className="tablet-2col">
      <div className="card stack">
        <div className="section-header">
          <h2 className="section-title">Stok Dandang Hari Ini</h2>
          <span className="pill pill-subtle num">
            Terjual {totalSold} | Sisa {totalRemaining} pcs
          </span>
        </div>

        {stocks.map((st) => {
          const totalIn = Math.max(1, st.initial_qty + st.restocked_qty);
          const pct = Math.max(0, Math.min(100, (st.remaining_system_qty / totalIn) * 100));
          const isLow =
            lowStockThreshold > 0 &&
            st.remaining_system_qty > 0 &&
            st.remaining_system_qty <= lowStockThreshold;
          const barClass =
            st.remaining_system_qty <= 0
              ? "danger"
              : isLow
              ? "warn"
              : "";

          return (
            <div key={st.product_id} className="stack-sm" style={{ gap: 4 }}>
              <div className="row">
                <strong className="row-main">{st.product_name}</strong>
                <span
                  className={`pill num ${
                    st.remaining_system_qty <= 0
                      ? "pill-danger"
                      : isLow
                      ? "pill-warning"
                      : "pill-success"
                  }`}
                >
                  {st.remaining_system_qty <= 0
                    ? "Habis"
                    : isLow
                    ? `Menipis: ${st.remaining_system_qty} pcs`
                    : `Sisa ${st.remaining_system_qty} pcs`}
                </span>
              </div>
              <div className="muted num" style={{ fontSize: 12 }}>
                Awal {st.initial_qty}
                {st.restocked_qty > 0 ? ` + Restock ${st.restocked_qty}` : ""} - Terjual{" "}
                {st.sold_qty}
                {st.reduced_qty > 0 ? ` - Rusak/Bonus ${st.reduced_qty}` : ""}
              </div>
              <div className="stock-bar-track">
                <div
                  className={`stock-bar-fill ${barClass}`}
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Bawaan Bumbu di Motor */}
      <div className="card stack">
        <div className="section-header">
          <h2 className="section-title">Bawaan Bumbu di Motor</h2>
        </div>
        {supplies.map((sp) => {
          const totalBtl = Number(
            (sp.opening_qty + sp.restocked_qty + sp.backup_qty).toFixed(2)
          );
          const totalMl = Math.round(totalBtl * sp.unit_volume_ml);
          return (
            <div key={sp.supply_id} className="row" style={{ padding: "2px 0" }}>
              <div className="row-main">
                <div style={{ fontWeight: 700 }}>{sp.label}</div>
                <div className="muted num" style={{ fontSize: 12 }}>
                  Awal {sp.opening_qty + sp.backup_qty}
                  {sp.restocked_qty > 0 ? ` + Tambah ${sp.restocked_qty}` : ""} btl
                </div>
              </div>
              <span className="pill pill-subtle num">
                {totalBtl} btl ({totalMl} ml)
              </span>
            </div>
          );
        })}
      </div>
      </div>
    </div>
  );
};

/* ============================================================================
   Focused Screen 2.2: Tambah Bawaan (Restock Menu & Botol)
   ============================================================================ */
interface RestockScreenProps {
  stocks: SessionStockView[];
  supplies: SessionSupplyView[];
  onBack: () => void;
  onSaved: () => Promise<void>;
  notify: (msg: string, isError?: boolean) => void;
}

export const RestockScreen: React.FC<RestockScreenProps> = ({
  stocks,
  supplies,
  onBack,
  onSaved,
  notify,
}) => {
  const [restockProductQty, setRestockProductQty] = useState<Record<string, number>>({});
  const [restockSupplyQty, setRestockSupplyQty] = useState<Record<string, number>>({});
  const [restockNote, setRestockNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSaveRestock = async () => {
    const prodEntries = Object.entries(restockProductQty).filter(([, q]) => q > 0);
    const supEntries = Object.entries(restockSupplyQty).filter(([, q]) => q > 0);
    if (prodEntries.length === 0 && supEntries.length === 0) {
      notify("Isi minimal satu item yang ingin ditambah", true);
      return;
    }
    setSubmitting(true);
    try {
      for (const [pid, qty] of prodEntries) {
        await api.restockProduct(pid, qty, restockNote.trim() || null);
      }
      for (const [sid, qty] of supEntries) {
        await api.restockSupply(sid, qty, restockNote.trim() || null);
      }
      notify("Stok bawaan berhasil ditambahkan");
      await onSaved();
    } catch (err) {
      notify(String(err), true);
    } finally {
      setSubmitting(false);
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
            <h1 className="topbar-title">Tambah Bawaan</h1>
            <div className="topbar-subtitle">Restock menu atau botol di tengah jualan</div>
          </div>
        </div>
      </header>

      <main className="app-content stack">
        <div className="card stack">
          <h2 className="section-title">Tambah Stok Menu (pcs)</h2>
          {stocks.map((st) => {
            const add = restockProductQty[st.product_id] ?? 0;
            return (
              <div key={st.product_id} className="row">
                <div className="row-main">
                  <div style={{ fontWeight: 700 }}>{st.product_name}</div>
                  <div className="muted num">Sisa sekarang: {st.remaining_system_qty} pcs</div>
                </div>
                <div className="stepper">
                  <button
                    type="button"
                    className="stepper-btn"
                    onClick={() =>
                      setRestockProductQty((p) => ({
                        ...p,
                        [st.product_id]: Math.max(0, (p[st.product_id] ?? 0) - 5),
                      }))
                    }
                  >
                    -5
                  </button>
                  <input
                    className="input input-compact num"
                    style={{ width: 60 }}
                    type="number"
                    min={0}
                    value={add}
                    onChange={(e) =>
                      setRestockProductQty((p) => ({
                        ...p,
                        [st.product_id]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                  />
                  <button
                    type="button"
                    className="stepper-btn plus"
                    onClick={() =>
                      setRestockProductQty((p) => ({
                        ...p,
                        [st.product_id]: (p[st.product_id] ?? 0) + 5,
                      }))
                    }
                  >
                    +5
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="card stack">
          <h2 className="section-title">Tambah Botol Bumbu / Pelengkap</h2>
          {supplies.map((sp) => {
            const add = restockSupplyQty[sp.supply_id] ?? 0;
            return (
              <div key={sp.supply_id} className="row">
                <div className="row-main">
                  <div style={{ fontWeight: 700 }}>{sp.label}</div>
                  <div className="muted num">
                    {sp.unit_volume_ml} ml - Bawaan:{" "}
                    {sp.opening_qty + sp.restocked_qty + sp.backup_qty} btl
                  </div>
                </div>
                <div className="stepper">
                  <button
                    type="button"
                    className="stepper-btn"
                    onClick={() =>
                      setRestockSupplyQty((p) => ({
                        ...p,
                        [sp.supply_id]: Math.max(0, (p[sp.supply_id] ?? 0) - 1),
                      }))
                    }
                  >
                    <IconMinus size={16} />
                  </button>
                  <span className="stepper-val num">{add}</span>
                  <button
                    type="button"
                    className="stepper-btn plus"
                    onClick={() =>
                      setRestockSupplyQty((p) => ({
                        ...p,
                        [sp.supply_id]: (p[sp.supply_id] ?? 0) + 1,
                      }))
                    }
                  >
                    <IconPlus size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="card">
          <div className="field">
            <label htmlFor="restock-note">Catatan (opsional)</label>
            <input
              id="restock-note"
              className="input"
              placeholder="Misal: ambil tambahan dari rumah jam 15.00"
              value={restockNote}
              onChange={(e) => setRestockNote(e.target.value)}
            />
          </div>
        </div>
      </main>

      <div className="sticky-footer">
        <button
          type="button"
          className="btn btn-primary btn-full"
          disabled={submitting}
          onClick={handleSaveRestock}
        >
          {submitting ? "Menyimpan..." : "Simpan Tambahan Stok"}
        </button>
      </div>
    </div>
  );
};

/* ============================================================================
   Focused Screen 2.3: Catat Rusak / Bonus
   ============================================================================ */
const REDUCE_REASONS = [
  { key: "DAMAGED", label: "Rusak / Jatuh" },
  { key: "BONUS", label: "Bonus Pembeli" },
  { key: "SELF_CONSUME", label: "Makan Sendiri" },
];

interface ReduceStockScreenProps {
  stocks: SessionStockView[];
  onBack: () => void;
  onSaved: () => Promise<void>;
  notify: (msg: string, isError?: boolean) => void;
}

export const ReduceStockScreen: React.FC<ReduceStockScreenProps> = ({
  stocks,
  onBack,
  onSaved,
  notify,
}) => {
  const [reduceProductId, setReduceProductId] = useState<string>(
    stocks[0]?.product_id ?? ""
  );
  const [reduceQty, setReduceQty] = useState<number>(1);
  const [reduceReason, setReduceReason] = useState<string>("DAMAGED");
  const [reduceNote, setReduceNote] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  const handleReduce = async () => {
    if (!reduceProductId || reduceQty <= 0) {
      notify("Pilih menu dan jumlah yang valid", true);
      return;
    }
    setSubmitting(true);
    try {
      await api.reduceProductStock(
        reduceProductId,
        reduceQty,
        reduceReason,
        reduceNote.trim() || null
      );
      notify("Pengurangan stok fisik tercatat");
      await onSaved();
    } catch (err) {
      notify(String(err), true);
    } finally {
      setSubmitting(false);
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
            <h1 className="topbar-title">Rusak / Bonus</h1>
            <div className="topbar-subtitle">Catat barang keluar tanpa masuk omzet</div>
          </div>
        </div>
      </header>

      <main className="app-content stack">
        <div className="card stack">
          <div className="field">
            <label htmlFor="reduce-menu">Pilih Menu</label>
            <select
              id="reduce-menu"
              className="select"
              value={reduceProductId}
              onChange={(e) => setReduceProductId(e.target.value)}
            >
              {stocks.map((st) => (
                <option key={st.product_id} value={st.product_id}>
                  {st.product_name} (sisa {st.remaining_system_qty} pcs)
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label>Jumlah (pcs)</label>
            <div className="stepper">
              <button
                type="button"
                className="stepper-btn"
                onClick={() => setReduceQty((q) => Math.max(1, q - 1))}
              >
                <IconMinus />
              </button>
              <span className="stepper-val num">{reduceQty}</span>
              <button
                type="button"
                className="stepper-btn plus"
                onClick={() => setReduceQty((q) => q + 1)}
              >
                <IconPlus />
              </button>
            </div>
          </div>

          <div className="field">
            <label>Alasan</label>
            <div className="chip-row">
              {REDUCE_REASONS.map((r) => (
                <button
                  key={r.key}
                  type="button"
                  className={`chip ${reduceReason === r.key ? "active" : ""}`}
                  onClick={() => setReduceReason(r.key)}
                >
                  {r.label}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="reduce-note">Keterangan (opsional)</label>
            <input
              id="reduce-note"
              className="input"
              placeholder="Misal: jatuh saat membungkus"
              value={reduceNote}
              onChange={(e) => setReduceNote(e.target.value)}
            />
          </div>
        </div>
      </main>

      <div className="sticky-footer">
        <button
          type="button"
          className="btn btn-danger-solid btn-full"
          disabled={submitting}
          onClick={handleReduce}
        >
          {submitting ? "Menyimpan..." : "Kurangi Stok Fisik"}
        </button>
      </div>
    </div>
  );
};
