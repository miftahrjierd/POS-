import React, { useEffect, useState } from "react";
import { IconMinus, IconPlus } from "../components/Icons";
import { api, formatRupiah, todayIso } from "../lib/api";
import type { Product, Supply } from "../lib/types";

const BOTTLE_LEVELS = [
  { label: "Habis", value: 0 },
  { label: "1/4", value: 0.25 },
  { label: "1/2", value: 0.5 },
  { label: "3/4", value: 0.75 },
  { label: "1 Btl", value: 1 },
  { label: "2 Btl", value: 2 },
];

interface BukaLapakScreenProps {
  products: Product[];
  supplies: Supply[];
  onOpened: () => Promise<void>;
  notify: (msg: string, isError?: boolean) => void;
}

const DEFAULT_STOCK_BY_NAME: Record<string, number> = {
  "Siomay Ikan": 60,
  "Tahu Putih": 30,
  "Tahu Coklat": 25,
  "Kentang": 20,
  "Kol Gulung": 20,
  "Telur Rebus": 15,
};

export const BukaLapakScreen: React.FC<BukaLapakScreenProps> = ({
  products,
  supplies,
  onOpened,
  notify,
}) => {
  const [openingCash, setOpeningCash] = useState<string>("100000");
  const [stockMap, setStockMap] = useState<Record<string, number>>({});
  const [supplyOpenMap, setSupplyOpenMap] = useState<Record<string, number>>({});
  const [supplyBackupMap, setSupplyBackupMap] = useState<Record<string, number>>({});
  const [carryOverInfo, setCarryOverInfo] = useState<Record<string, number>>({});
  const [notes, setNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const initStocks: Record<string, number> = {};
    for (const p of products) {
      initStocks[p.id] = DEFAULT_STOCK_BY_NAME[p.name] ?? 20;
    }
    setStockMap(initStocks);
  }, [products]);

  useEffect(() => {
    let active = true;
    api
      .getCarryOverSuggestions()
      .then((map) => {
        if (!active) return;
        setCarryOverInfo(map);
        const initOpen: Record<string, number> = {};
        const initBackup: Record<string, number> = {};
        for (const s of supplies) {
          if (s.carry_over && map[s.id] !== undefined) {
            initOpen[s.id] = map[s.id];
          } else {
            initOpen[s.id] = s.group_name === "Bumbu Kacang" ? 2 : 1;
          }
          initBackup[s.id] = s.group_name === "Bumbu Kacang" ? 1 : 0;
        }
        setSupplyOpenMap(initOpen);
        setSupplyBackupMap(initBackup);
      })
      .catch(() => {
        const initOpen: Record<string, number> = {};
        const initBackup: Record<string, number> = {};
        for (const s of supplies) {
          initOpen[s.id] = 1;
          initBackup[s.id] = 0;
        }
        setSupplyOpenMap(initOpen);
        setSupplyBackupMap(initBackup);
      });
    return () => {
      active = false;
    };
  }, [supplies]);

  const adjustStock = (id: string, delta: number) => {
    setStockMap((prev) => ({
      ...prev,
      [id]: Math.max(0, (prev[id] ?? 0) + delta),
    }));
  };

  const handleOpen = async () => {
    const cashVal = Number(openingCash.replace(/[^\d]/g, "")) || 0;
    setSubmitting(true);
    try {
      await api.openSession({
        session_date: todayIso(),
        opening_cash: cashVal,
        stocks: products.map((p) => ({
          product_id: p.id,
          initial_qty: Math.max(0, Number(stockMap[p.id] ?? 0)),
        })),
        supplies: supplies.map((s) => ({
          supply_id: s.id,
          opening_qty: Math.max(0, Number(supplyOpenMap[s.id] ?? 0)),
          backup_qty: Math.max(0, Number(supplyBackupMap[s.id] ?? 0)),
        })),
        notes: notes.trim() ? notes.trim() : null,
      });
      notify("Lapak Siomay Uhuy berhasil dibuka");
      await onOpened();
    } catch (err) {
      notify(String(err), true);
    } finally {
      setSubmitting(false);
    }
  };

  const totalInitialPcs = Object.values(stockMap).reduce((a, b) => a + b, 0);

  return (
    <div className="tablet-2col">
      <div className="stack">
      <div className="card">
        <div className="section-header">
          <h2 className="section-title">1. Modal Uang Kembalian</h2>
          <span className="pill pill-subtle">{todayIso()}</span>
        </div>
        <div className="field">
          <label htmlFor="opening-cash">Uang pecahan di laci sebelum mulai jualan (Rp)</label>
          <input
            id="opening-cash"
            className="input input-lg num"
            type="number"
            min={0}
            step={5000}
            value={openingCash}
            onChange={(e) => setOpeningCash(e.target.value)}
          />
        </div>
        <div className="chip-row" style={{ marginTop: 10 }}>
          {[50000, 100000, 150000, 200000].map((v) => (
            <button
              key={v}
              type="button"
              className={`chip num ${Number(openingCash) === v ? "active" : ""}`}
              onClick={() => setOpeningCash(String(v))}
            >
              {formatRupiah(v)}
            </button>
          ))}
        </div>
      </div>

      <div className="card">
        <div className="section-header">
          <h2 className="section-title">2. Stok Bawaan Dandang</h2>
          <span className="pill pill-success num">Total {totalInitialPcs} pcs</span>
        </div>
        <div className="stack">
          {products.map((p) => {
            const qty = stockMap[p.id] ?? 0;
            return (
              <div key={p.id} className="row" style={{ padding: "2px 0" }}>
                <div className="row-main">
                  <div style={{ fontWeight: 700 }}>{p.name}</div>
                  <div className="muted num">{formatRupiah(p.price)} / pcs</div>
                </div>
                <div className="stepper">
                  <button
                    type="button"
                    className="stepper-btn"
                    onClick={() => adjustStock(p.id, -5)}
                    aria-label={`Kurangi 5 ${p.name}`}
                  >
                    -5
                  </button>
                  <input
                    className="input input-compact num"
                    style={{ width: 60 }}
                    type="number"
                    min={0}
                    value={qty}
                    onChange={(e) =>
                      setStockMap((prev) => ({
                        ...prev,
                        [p.id]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                  />
                  <button
                    type="button"
                    className="stepper-btn plus"
                    onClick={() => adjustStock(p.id, 5)}
                    aria-label={`Tambah 5 ${p.name}`}
                  >
                    +5
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      </div>

      <div className="stack">
      <div className="card stack">
        <div className="section-header">
          <h2 className="section-title">3. Botol Bumbu dan Pelengkap</h2>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          Ketuk langsung isi botol di meja dan cadangan utuh. Sisa kecap/saos kemarin otomatis terisi.
        </p>
        <div className="stack">
          {supplies.map((s) => {
            const carried = carryOverInfo[s.id];
            const openQty = supplyOpenMap[s.id] ?? 0;
            const backupQty = supplyBackupMap[s.id] ?? 0;
            const totalBtl = Number((openQty + backupQty).toFixed(2));
            const totalMl = Math.round(totalBtl * s.unit_volume_ml);

            return (
              <div key={s.id} className="subcard stack-sm">
                <div className="row">
                  <div className="row-main">
                    <div style={{ fontWeight: 700 }}>{s.label}</div>
                    <div className="muted num">
                      {s.group_name} ({s.unit_volume_ml} ml / btl)
                    </div>
                  </div>
                  <div className="row-wrap" style={{ gap: 6 }}>
                    {carried !== undefined && (
                      <span className="pill pill-warning num">Sisa kemarin: {carried}</span>
                    )}
                    <span className="pill pill-subtle num">
                      {totalBtl} btl ({totalMl} ml)
                    </span>
                  </div>
                </div>

                {s.carry_over ? (
                  <div className="field">
                    <span className="field-label">Isi Botol di Meja (pilih 1)</span>
                    <div className="bottle-level-grid">
                      {BOTTLE_LEVELS.map((lvl) => (
                        <button
                          key={lvl.label}
                          type="button"
                          className={`level-btn num ${
                            Math.abs(openQty - lvl.value) < 0.01 ? "active" : ""
                          }`}
                          onClick={() =>
                            setSupplyOpenMap((prev) => ({
                              ...prev,
                              [s.id]: lvl.value,
                            }))
                          }
                        >
                          {lvl.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="row">
                    <span className="field-label" style={{ margin: 0 }}>
                      Botol Aktif di Meja
                    </span>
                    <div className="stepper">
                      <button
                        type="button"
                        className="stepper-btn"
                        onClick={() =>
                          setSupplyOpenMap((prev) => ({
                            ...prev,
                            [s.id]: Math.max(0, (prev[s.id] ?? 0) - 1),
                          }))
                        }
                        aria-label={`Kurangi botol aktif ${s.label}`}
                      >
                        <IconMinus size={15} />
                      </button>
                      <span className="stepper-val num">{openQty}</span>
                      <button
                        type="button"
                        className="stepper-btn plus"
                        onClick={() =>
                          setSupplyOpenMap((prev) => ({
                            ...prev,
                            [s.id]: (prev[s.id] ?? 0) + 1,
                          }))
                        }
                        aria-label={`Tambah botol aktif ${s.label}`}
                      >
                        <IconPlus size={15} />
                      </button>
                    </div>
                  </div>
                )}

                <div className="row">
                  <span className="field-label" style={{ margin: 0 }}>
                    Cadangan Utuh (Segel)
                  </span>
                  <div className="stepper">
                    <button
                      type="button"
                      className="stepper-btn"
                      onClick={() =>
                        setSupplyBackupMap((prev) => ({
                          ...prev,
                          [s.id]: Math.max(0, (prev[s.id] ?? 0) - 1),
                        }))
                      }
                      aria-label={`Kurangi cadangan ${s.label}`}
                    >
                      <IconMinus size={15} />
                    </button>
                    <span className="stepper-val num">{backupQty}</span>
                    <button
                      type="button"
                      className="stepper-btn plus"
                      onClick={() =>
                        setSupplyBackupMap((prev) => ({
                          ...prev,
                          [s.id]: (prev[s.id] ?? 0) + 1,
                        }))
                      }
                      aria-label={`Tambah cadangan ${s.label}`}
                    >
                      <IconPlus size={15} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      <div className="card">
        <div className="field">
          <label htmlFor="open-notes">Catatan Buka Lapak (opsional)</label>
          <input
            id="open-notes"
            className="input"
            placeholder="Misal: cuaca cerah, bawa ekstra siomay"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="btn btn-primary btn-full"
          style={{ marginTop: 14, minHeight: 54, fontSize: 16 }}
          disabled={submitting || products.length === 0}
          onClick={handleOpen}
        >
          {submitting ? "Membuka Lapak..." : "Buka Lapak Sekarang"}
        </button>
      </div>
      </div>
    </div>
  );
};
