import React, { useState } from "react";
import { FoodIllustration } from "../components/FoodIllustrations";
import { IconMinus, IconPlus, IconQr, IconTrash } from "../components/Icons";
import { formatRupiah } from "../lib/api";
import type { AppSettings, BundlePreset, SessionStockView } from "../lib/types";

interface KasirScreenProps {
  stocks: SessionStockView[];
  presets: BundlePreset[];
  cart: Record<string, number>;
  activePresetId: string | null;
  settings: AppSettings | null;
  isNightClosingHour: boolean;
  onChangeCart: (next: Record<string, number>, nextPresetId?: string | null) => void;
  onProceedPay: () => void;
  onOpenCloseSession: () => void;
  notify: (msg: string, isError?: boolean) => void;
}

export const KasirScreen: React.FC<KasirScreenProps> = ({
  stocks,
  presets,
  cart,
  activePresetId,
  settings,
  isNightClosingHour,
  onChangeCart,
  onProceedPay,
  onOpenCloseSession,
  notify,
}) => {
  const [showQrisModal, setShowQrisModal] = useState(false);

  const stockByProduct = new Map(stocks.map((s) => [s.product_id, s]));

  const adjustItem = (productId: string, delta: number) => {
    const stock = stockByProduct.get(productId);
    const current = cart[productId] ?? 0;
    const nextQty = current + delta;
    if (nextQty <= 0) {
      const clone = { ...cart };
      delete clone[productId];
      const stillHasItems = Object.keys(clone).length > 0;
      onChangeCart(clone, stillHasItems ? activePresetId : null);
      return;
    }
    if (stock && nextQty > stock.remaining_system_qty) {
      notify(
        `Stok ${stock.product_name} tersisa ${stock.remaining_system_qty} pcs. Tambah bawaan di tab Stok jika perlu.`,
        true
      );
      return;
    }
    onChangeCart({ ...cart, [productId]: nextQty }, activePresetId);
  };

  // Smart Paket Cepat logic:
  // - Tap the SAME active preset -> cancels/clears it (toggle off)
  // - Tap a DIFFERENT preset -> switches cleanly to that preset (replaces instead of stacking!)
  const toggleOrSwitchPreset = (preset: BundlePreset) => {
    if (activePresetId === preset.id) {
      onChangeCart({}, null);
      return;
    }

    const next: Record<string, number> = {};
    const shortages: string[] = [];

    for (const item of preset.items) {
      const stock = stockByProduct.get(item.product_id);
      if (!stock) continue;
      if (item.qty > stock.remaining_system_qty) {
        shortages.push(`${stock.product_name} (sisa ${stock.remaining_system_qty})`);
      } else if (item.qty > 0) {
        next[item.product_id] = item.qty;
      }
    }

    if (shortages.length > 0) {
      notify(`Stok tidak cukup untuk ${preset.name}: ${shortages.join(", ")}`, true);
      return;
    }
    if (Object.keys(next).length === 0) {
      notify(`Isi menu ${preset.name} belum diatur di Pengaturan`, true);
      return;
    }
    onChangeCart(next, preset.id);
  };

  let totalQty = 0;
  let totalAmount = 0;
  const cartEntries: { id: string; name: string; qty: number; lineTotal: number }[] = [];
  for (const [pid, qty] of Object.entries(cart)) {
    const st = stockByProduct.get(pid);
    if (st && qty > 0) {
      totalQty += qty;
      const lineTotal = st.price * qty;
      totalAmount += lineTotal;
      cartEntries.push({ id: pid, name: st.product_name, qty, lineTotal });
    }
  }

  const activePresets = presets.filter((p) => p.is_active);

  return (
    <div className="kasir-layout">
      <div className="stack">
      {/* 21:00+ Closing Reminder Banner */}
      {isNightClosingHour && (
        <div className="banner banner-warning">
          <div className="row-main">
            <strong>Sudah lewat jam 21:00</strong>
            <div style={{ fontSize: 12, marginTop: 2 }}>
              Jika tidak ada transaksi antara 21:00 - 22:00, lapak otomatis ditutup jam 22:00.
            </div>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onOpenCloseSession}
          >
            Akhiri Jualan
          </button>
        </div>
      )}

      {/* Paket Cepat Section + QRIS Quick Chip */}
      {activePresets.length > 0 && (
        <div className="stack-sm">
          <div className="section-header">
            <h2 className="section-title">Paket Cepat</h2>
            <button
              type="button"
              className="chip"
              onClick={() => setShowQrisModal(true)}
            >
              <IconQr size={14} />
              QRIS
            </button>
          </div>
          <div className="preset-strip">
            {activePresets.map((preset) => {
              const pcsCount = preset.items.reduce((a, b) => a + b.qty, 0);
              const isSelected = activePresetId === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  className={`preset-chip ${isSelected ? "active" : ""}`}
                  onClick={() => toggleOrSwitchPreset(preset)}
                >
                  <span>{preset.name.replace(" Campur", "")}</span>
                  <small className="num">
                    {isSelected ? "Batal ×" : `${pcsCount} pcs`}
                  </small>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Menu Dandang 2-Col Floating Cards */}
      <div className="stack-sm">
        <div className="section-header">
          <h2 className="section-title">Menu Dandang</h2>
          {activePresets.length === 0 && (
            <button
              type="button"
              className="chip"
              onClick={() => setShowQrisModal(true)}
            >
              <IconQr size={14} />
              QRIS
            </button>
          )}
        </div>

        <div className="menu-grid">
          {stocks.map((st) => {
            const inCart = cart[st.product_id] ?? 0;
            const remainingAfterCart = st.remaining_system_qty - inCart;
            const isSoldOut = st.remaining_system_qty <= 0;
            const isLow = st.remaining_system_qty > 0 && st.remaining_system_qty <= 5;

            return (
              <div
                key={st.product_id}
                className={`menu-card ${inCart > 0 ? "selected" : ""} ${
                  isSoldOut ? "sold-out" : ""
                }`}
                role="button"
                tabIndex={0}
                onClick={() => {
                  if (!isSoldOut) adjustItem(st.product_id, 1);
                }}
                onKeyDown={(e) => {
                  if ((e.key === "Enter" || e.key === " ") && !isSoldOut) {
                    e.preventDefault();
                    adjustItem(st.product_id, 1);
                  }
                }}
              >
                <div className="menu-card-head">
                  <div className="menu-plate" style={{ width: 44, height: 44 }}>
                    <FoodIllustration name={st.product_name} />
                  </div>
                  <div className="menu-card-info">
                    <div className="menu-name">{st.product_name}</div>
                    <div className="menu-price num">{formatRupiah(st.price)}</div>
                    <div className="stock-dot-wrap num">
                      <span
                        className={`stock-dot ${
                          isSoldOut ? "danger" : isLow ? "warn" : ""
                        }`}
                      />
                      <span>{isSoldOut ? "Habis" : `Sisa ${remainingAfterCart}`}</span>
                    </div>
                  </div>
                </div>

                {inCart === 0 ? (
                  <button
                    type="button"
                    className="menu-add-bar"
                    disabled={isSoldOut}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!isSoldOut) adjustItem(st.product_id, 1);
                    }}
                  >
                    <IconPlus size={15} />
                    <span>{isSoldOut ? "Habis" : "Tambah"}</span>
                  </button>
                ) : (
                  <div className="menu-stepper-bar" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="menu-step-btn"
                      onClick={() => adjustItem(st.product_id, -1)}
                      aria-label={`Kurangi ${st.product_name}`}
                    >
                      <IconMinus size={15} />
                    </button>
                    <span className="menu-step-qty num">{inCart}</span>
                    <button
                      type="button"
                      className="menu-step-btn plus"
                      onClick={() => adjustItem(st.product_id, 1)}
                      aria-label={`Tambah ${st.product_name}`}
                    >
                      <IconPlus size={15} />
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Modern Unified Floating Cart Bar (HP < 700px) */}
      {totalQty > 0 && (
        <div className="cart-bar">
          <button
            type="button"
            className="cart-bar-reset"
            onClick={() => onChangeCart({}, null)}
            aria-label="Kosongkan keranjang"
          >
            <IconTrash size={17} />
          </button>
          <button type="button" className="cart-bar-main" onClick={onProceedPay}>
            <span className="num">{totalQty} item</span>
            <span className="num">Bayar • {formatRupiah(totalAmount)} ›</span>
          </button>
        </div>
      )}
      </div>

      {/* Tablet Right-Side Live Cart Panel (>= 700px) */}
      <aside className="tablet-cart-panel" aria-label="Pesanan Saat Ini">
        <div className="section-header">
          <h2 className="section-title">Pesanan Saat Ini</h2>
          <span className="pill pill-subtle num">{totalQty} pcs</span>
        </div>

        {cartEntries.length === 0 ? (
          <div className="empty-state" style={{ padding: "24px 8px" }}>
            <span className="muted">
              Ketuk menu atau Paket Cepat di kiri untuk mulai mencatat pesanan.
            </span>
          </div>
        ) : (
          <div className="stack-sm">
            {cartEntries.map((item) => (
              <div key={item.id} className="row" style={{ padding: "2px 0" }}>
                <span className="row-main" style={{ fontSize: 13 }}>
                  <strong>{item.qty}x</strong> {item.name}
                </span>
                <strong className="num" style={{ fontSize: 13 }}>
                  {formatRupiah(item.lineTotal)}
                </strong>
              </div>
            ))}
            <div className="divider" />
            <div className="row">
              <span className="muted">Total</span>
              <strong className="num" style={{ fontSize: 18, color: "var(--brand-primary)" }}>
                {formatRupiah(totalAmount)}
              </strong>
            </div>
            <button
              type="button"
              className="btn btn-primary btn-full"
              style={{ marginTop: 4 }}
              onClick={onProceedPay}
            >
              BAYAR SEKARANG
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm btn-full"
              onClick={() => onChangeCart({}, null)}
            >
              Kosongkan Keranjang
            </button>
          </div>
        )}
      </aside>

      {/* QRIS Popup Modal */}
      {showQrisModal && (
        <div className="modal-overlay" onClick={() => setShowQrisModal(false)}>
          <div className="modal-card stack" onClick={(e) => e.stopPropagation()}>
            <div className="section-header">
              <h3 style={{ margin: 0, fontSize: 17 }}>
                QRIS {settings?.shop_name ?? "Siomay Uhuy"}
              </h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowQrisModal(false)}
              >
                Tutup
              </button>
            </div>
            {settings?.qris_image_path ? (
              <div style={{ textAlign: "center" }}>
                <img
                  src={settings.qris_image_path}
                  alt="Kode QRIS Siomay Uhuy"
                  style={{
                    width: "100%",
                    maxWidth: 300,
                    borderRadius: "var(--radius-md)",
                  }}
                />
              </div>
            ) : (
              <div className="empty-state subcard">
                <strong>Gambar QRIS Belum Dipasang</strong>
                <p className="muted" style={{ margin: 0 }}>
                  Upload foto QRIS usaha Anda di tab Keuangan lalu Pengaturan agar muncul penuh di layar ini.
                </p>
              </div>
            )}
            {totalAmount > 0 && (
              <div className="banner banner-success">
                <span>Total Pesanan Saat Ini</span>
                <strong className="num">{formatRupiah(totalAmount)}</strong>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
