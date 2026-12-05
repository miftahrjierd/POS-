import React, { useState } from "react";
import { IconBack } from "../components/Icons";
import {
  api,
  calcElapsedMinutes,
  formatDurationMinutes,
  formatLocalClock,
  formatRupiah,
} from "../lib/api";
import type {
  DailySession,
  DailySummary,
  SessionStockView,
  SessionSupplyView,
} from "../lib/types";

interface TutupLapakScreenProps {
  session: DailySession;
  stocks: SessionStockView[];
  supplies: SessionSupplyView[];
  dailySummary: DailySummary | null;
  onBack: () => void;
  onClosed: () => Promise<void>;
  notify: (msg: string, isError?: boolean) => void;
}

const FRACTION_CHIPS = [
  { label: "Habis (0)", value: 0 },
  { label: "1/4", value: 0.25 },
  { label: "1/2", value: 0.5 },
  { label: "3/4", value: 0.75 },
  { label: "1 Penuh", value: 1 },
];

export const TutupLapakScreen: React.FC<TutupLapakScreenProps> = ({
  session,
  stocks,
  supplies,
  dailySummary,
  onBack,
  onClosed,
  notify,
}) => {
  const [closingStocks, setClosingStocks] = useState<Record<string, number>>(() => {
    const m: Record<string, number> = {};
    for (const st of stocks) m[st.product_id] = Math.max(0, st.remaining_system_qty);
    return m;
  });

  const [closingSupplies, setClosingSupplies] = useState<Record<string, number>>(() => {
    const m: Record<string, number> = {};
    for (const sp of supplies) m[sp.supply_id] = sp.carry_over ? 0.5 : 0;
    return m;
  });

  const expectedCash = dailySummary?.expected_cash_in_drawer ?? 0;
  const [actualClosingCash, setActualClosingCash] = useState<string>(String(expectedCash));
  const [closeNote, setCloseNote] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  const actualCashNum = Number(actualClosingCash) || 0;
  const cashDiff = actualCashNum - expectedCash;
  const elapsedMinutes = calcElapsedMinutes(session.opened_at);

  const handleCloseLapak = async () => {
    setSubmitting(true);
    try {
      await api.closeSession({
        actual_closing_cash: actualCashNum,
        stocks: stocks.map((st) => ({
          product_id: st.product_id,
          actual_remaining_qty: Math.max(0, closingStocks[st.product_id] ?? 0),
        })),
        supplies: supplies.map((sp) => ({
          supply_id: sp.supply_id,
          closing_qty: Math.max(0, closingSupplies[sp.supply_id] ?? 0),
        })),
        notes: closeNote.trim() || null,
      });
      notify("Penjualan hari ini berhasil diakhiri. Laporan sudah siap.");
      await onClosed();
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
            <h1 className="topbar-title">Akhiri Penjualan</h1>
            <div className="topbar-subtitle">
              Buka {formatLocalClock(session.opened_at)} - Total {formatDurationMinutes(elapsedMinutes)}
            </div>
          </div>
        </div>
      </header>

      <main className="app-content stack">
        {(dailySummary?.pending_wa_count ?? 0) > 0 && (
          <div className="banner banner-warning">
            <span>
              Masih ada {dailySummary?.pending_wa_count} pesanan Pending WA belum dilunasi.
              Cek tab Riwayat bila ingin dilunasi dulu.
            </span>
          </div>
        )}

        {/* 1. Sisa Fisik Menu */}
        <div className="card stack">
          <h2 className="section-title">1. Sisa Fisik Dandang (pcs)</h2>
          {stocks.map((st) => {
            const actual = closingStocks[st.product_id] ?? 0;
            const diff = actual - st.remaining_system_qty;
            return (
              <div key={st.product_id} className="row">
                <div className="row-main">
                  <div style={{ fontWeight: 700 }}>{st.product_name}</div>
                  <div className="muted num">
                    Sistem: {st.remaining_system_qty} pcs{" "}
                    {diff !== 0 && (
                      <strong
                        style={{
                          color:
                            diff < 0 ? "var(--status-danger)" : "var(--status-success)",
                        }}
                      >
                        ({diff > 0 ? `+${diff}` : diff})
                      </strong>
                    )}
                  </div>
                </div>
                <input
                  className="input input-compact num"
                  type="number"
                  min={0}
                  value={actual}
                  onChange={(e) =>
                    setClosingStocks((p) => ({
                      ...p,
                      [st.product_id]: Math.max(0, Number(e.target.value) || 0),
                    }))
                  }
                />
              </div>
            );
          })}
        </div>

        {/* 2. Sisa Botol Bumbu */}
        <div className="card stack">
          <h2 className="section-title">2. Sisa Botol Bumbu</h2>
          {supplies.map((sp) => {
            const val = closingSupplies[sp.supply_id] ?? 0;
            const totalAvail = sp.opening_qty + sp.restocked_qty + sp.backup_qty;
            const levelChoices =
              totalAvail >= 2
                ? [...FRACTION_CHIPS, { label: "2 Btl", value: 2 }]
                : FRACTION_CHIPS;
            return (
              <div key={sp.supply_id} className="subcard stack-sm">
                <div className="row">
                  <div className="row-main">
                    <div style={{ fontWeight: 700 }}>{sp.label}</div>
                    <div className="muted num">
                      Bawaan: {totalAvail} btl ({sp.unit_volume_ml} ml)
                    </div>
                  </div>
                  <span className="pill pill-success num">Sisa: {val} btl</span>
                </div>
                <div className="bottle-level-grid">
                  {levelChoices.map((c) => (
                    <button
                      key={c.label}
                      type="button"
                      className={`level-btn num ${Math.abs(val - c.value) < 0.01 ? "active" : ""}`}
                      onClick={() =>
                        setClosingSupplies((p) => ({ ...p, [sp.supply_id]: c.value }))
                      }
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* 3. Cek Uang Laci */}
        <div className="card stack">
          <h2 className="section-title">3. Hitung Uang Tunai di Laci</h2>
          <div className="row">
            <span className="muted row-main">
              Seharusnya di Laci (Modal + Tunai - Keluar Laci)
            </span>
            <strong className="num">{formatRupiah(expectedCash)}</strong>
          </div>
          <div className="field">
            <label htmlFor="actual-cash">Uang Fisik yang Dihitung Sekarang (Rp)</label>
            <input
              id="actual-cash"
              className="input input-lg num"
              type="number"
              min={0}
              step={1000}
              value={actualClosingCash}
              onChange={(e) => setActualClosingCash(e.target.value)}
            />
          </div>
          <div
            className={`banner ${
              cashDiff === 0
                ? "banner-success"
                : cashDiff < 0
                ? "banner-danger"
                : "banner-warning"
            }`}
          >
            <span>
              {cashDiff === 0
                ? "Uang Laci Cocok 100%"
                : cashDiff < 0
                ? "Selisih Kurang"
                : "Selisih Lebih"}
            </span>
            <strong className="num">
              {cashDiff === 0 ? "Rp 0" : formatRupiah(cashDiff)}
            </strong>
          </div>
          <div className="field">
            <label htmlFor="close-note">Catatan Tutup Lapak (opsional)</label>
            <input
              id="close-note"
              className="input"
              placeholder="Misal: hujan sore, sisa dibawa pulang"
              value={closeNote}
              onChange={(e) => setCloseNote(e.target.value)}
            />
          </div>
        </div>
      </main>

      <div className="sticky-footer">
        <button
          type="button"
          className="btn btn-primary btn-full"
          disabled={submitting}
          onClick={handleCloseLapak}
        >
          {submitting ? "Menyimpan..." : "Konfirmasi Akhiri Penjualan"}
        </button>
      </div>
    </div>
  );
};
