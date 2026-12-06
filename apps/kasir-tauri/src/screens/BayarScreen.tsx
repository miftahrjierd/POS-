import React, { useMemo, useState } from "react";
import { IconBack, IconQr } from "../components/Icons";
import { api, formatRupiah } from "../lib/api";
import type { AppSettings, SessionStockView, Transaction } from "../lib/types";

interface BayarScreenProps {
  stocks: SessionStockView[];
  cart: Record<string, number>;
  settings: AppSettings | null;
  initialPaymentMethod?: "CASH" | "QRIS";
  onBack: () => void;
  onSuccess: (tx: Transaction, openWaReceipt?: boolean) => Promise<void>;
  notify: (msg: string, isError?: boolean) => void;
}

// Mutually exclusive serving mode (cannot pick both Bungkus and Makan di Tempat)
const SERVING_OPTIONS = ["Bungkus", "Makan di Tempat"] as const;

// Mutually exclusive spice level (cannot pick both Pedas and Tidak Pedas)
const SPICE_OPTIONS = ["Pedas", "Sedang", "Tidak Pedas"] as const;

// Independent optional extras (compatible with each other)
const EXTRA_OPTIONS = ["Pisah Bumbu", "Ekstra Jeruk", "Tanpa Kecap", "Tanpa Saos"] as const;

export const BayarScreen: React.FC<BayarScreenProps> = ({
  stocks,
  cart,
  settings,
  initialPaymentMethod = "CASH",
  onBack,
  onSuccess,
  notify,
}) => {
  const [channel, setChannel] = useState<"WALK_IN" | "WHATSAPP">("WALK_IN");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "QRIS">(
    initialPaymentMethod
  );
  const [discountInput, setDiscountInput] = useState<string>("0");
  const [cashInput, setCashInput] = useState<string>("");
  const [customerName, setCustomerName] = useState<string>("");

  // Structured tag groups so contradictory options are impossible!
  const [servingTag, setServingTag] = useState<string>("Bungkus");
  const [spiceTag, setSpiceTag] = useState<string | null>(null);
  const [extraTags, setExtraTags] = useState<string[]>([]);

  const [notes, setNotes] = useState<string>("");
  const [showQris, setShowQris] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const itemsList = useMemo(() => {
    const byId = new Map(stocks.map((s) => [s.product_id, s]));
    return Object.entries(cart)
      .filter(([, qty]) => qty > 0)
      .map(([pid, qty]) => {
        const st = byId.get(pid);
        return {
          product_id: pid,
          name: st?.product_name ?? pid,
          price: st?.price ?? 0,
          qty,
          lineTotal: (st?.price ?? 0) * qty,
        };
      });
  }, [stocks, cart]);

  const subtotal = itemsList.reduce((acc, it) => acc + it.lineTotal, 0);
  const discount = Math.min(subtotal, Math.max(0, Number(discountInput) || 0));
  const totalAmount = Math.max(0, subtotal - discount);

  const quickCashOptions = useMemo(() => {
    const set = new Set<number>([totalAmount]);
    const candidates =
      settings?.cash_presets && settings.cash_presets.length > 0
        ? settings.cash_presets
        : [10000, 15000, 20000, 25000, 30000, 50000, 100000];
    for (const c of candidates) {
      if (c >= totalAmount) set.add(c);
    }
    return Array.from(set).sort((a, b) => a - b).slice(0, 8);
  }, [totalAmount, settings?.cash_presets]);

  const cashReceivedNum = cashInput.trim() === "" ? totalAmount : Number(cashInput) || 0;
  const changeAmount = cashReceivedNum - totalAmount;

  const toggleExtra = (tag: string) => {
    setExtraTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag]
    );
  };

  const combinedTags = useMemo(() => {
    const out: string[] = [];
    if (servingTag) out.push(servingTag);
    if (spiceTag) out.push(spiceTag);
    out.push(...extraTags);
    return out;
  }, [servingTag, spiceTag, extraTags]);

  const submitTransaction = async (isPendingWa: boolean) => {
    if (itemsList.length === 0) {
      notify("Keranjang kosong", true);
      return;
    }
    if (!isPendingWa && paymentMethod === "CASH" && cashReceivedNum < totalAmount) {
      notify("Uang tunai yang diterima masih kurang dari total bayar", true);
      return;
    }

    setSubmitting(true);
    try {
      const tx = await api.createTransaction({
        channel: isPendingWa ? "WHATSAPP" : channel,
        customer_name: customerName.trim() ? customerName.trim() : null,
        is_pending: isPendingWa,
        payment_method: isPendingWa ? null : paymentMethod,
        discount_amount: discount,
        cash_received: isPendingWa
          ? null
          : paymentMethod === "CASH"
          ? cashReceivedNum
          : totalAmount,
        order_tags: combinedTags,
        notes: notes.trim() ? notes.trim() : null,
        items: itemsList.map((i) => ({ product_id: i.product_id, qty: i.qty })),
      });
      notify(
        isPendingWa
          ? `Pesanan Pending WA ${tx.receipt_no} tersimpan`
          : `Transaksi ${tx.receipt_no} LUNAS`
      );
      await onSuccess(tx, isPendingWa || channel === "WHATSAPP");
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
            <h1 className="topbar-title">Bayar Pesanan</h1>
            <div className="topbar-subtitle">Periksa ringkasan lalu selesaikan</div>
          </div>
        </div>
        <strong className="num" style={{ fontSize: 17, color: "var(--brand-accent)" }}>
          {formatRupiah(totalAmount)}
        </strong>
      </header>

      <main className="app-content stack">
        {/* Segmented Channel Switch (Ref 1 style) */}
        <div className="segmented">
          <button
            type="button"
            className={`segmented-btn ${channel === "WALK_IN" ? "active" : ""}`}
            onClick={() => setChannel("WALK_IN")}
          >
            Pembeli Langsung
          </button>
          <button
            type="button"
            className={`segmented-btn ${channel === "WHATSAPP" ? "active" : ""}`}
            onClick={() => setChannel("WHATSAPP")}
          >
            Pesanan WA
          </button>
        </div>

        {/* Ringkasan Pesanan (Ref 0 airy card) */}
        <div className="card stack-sm">
          <div className="section-header">
            <h2 className="section-title">Ringkasan Pesanan</h2>
            <span className="pill pill-subtle num">{itemsList.length} jenis</span>
          </div>
          {itemsList.map((it) => (
            <div key={it.product_id} className="row" style={{ padding: "2px 0" }}>
              <span className="row-main">
                <strong>{it.qty}x</strong> {it.name}
              </span>
              <span className="num" style={{ fontWeight: 700 }}>
                {formatRupiah(it.lineTotal)}
              </span>
            </div>
          ))}
          <div className="divider" />
          <div className="row">
            <span className="muted">Subtotal</span>
            <strong className="num">{formatRupiah(subtotal)}</strong>
          </div>
          <div className="row">
            <label htmlFor="discount-input" className="muted">
              Potongan / Pembulatan (Rp)
            </label>
            <input
              id="discount-input"
              className="input num"
              style={{ width: 118, minHeight: 36, textAlign: "right", padding: "6px 10px" }}
              type="number"
              min={0}
              max={subtotal}
              step={500}
              value={discountInput}
              onChange={(e) => setDiscountInput(e.target.value)}
            />
          </div>
          <div className="row" style={{ marginTop: 4 }}>
            <strong style={{ fontSize: 15 }}>Total Bayar</strong>
            <strong className="num" style={{ fontSize: 19, color: "var(--brand-primary)" }}>
              {formatRupiah(totalAmount)}
            </strong>
          </div>
        </div>

        {/* Keterangan Penyajian (Mutually Exclusive Groups!) */}
        <div className="card stack">
          <h2 className="section-title">Keterangan Penyajian</h2>

          <div className="field">
            <span className="field-label">Cara Penyajian (pilih satu)</span>
            <div className="chip-row">
              {SERVING_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={`chip subtle ${servingTag === opt ? "active" : ""}`}
                  onClick={() => setServingTag(opt)}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span className="field-label">Level Pedas (pilih satu)</span>
            <div className="chip-row">
              {SPICE_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={`chip subtle ${spiceTag === opt ? "active" : ""}`}
                  onClick={() => setSpiceTag((cur) => (cur === opt ? null : opt))}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <span className="field-label">Permintaan Tambahan (boleh lebih dari satu)</span>
            <div className="chip-row">
              {EXTRA_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  className={`chip subtle ${extraTags.includes(opt) ? "active" : ""}`}
                  onClick={() => toggleExtra(opt)}
                >
                  {opt}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label htmlFor="cust-name">Nama Pembeli (opsional, disarankan untuk WA)</label>
            <input
              id="cust-name"
              className="input"
              placeholder="Misal: Bu Rina / Pak Budi"
              value={customerName}
              onChange={(e) => setCustomerName(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="order-note">Catatan tambahan (opsional)</label>
            <input
              id="order-note"
              className="input"
              placeholder="Misal: bumbu banyak, sambal dipisah"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>
        </div>

        {/* Metode Pembayaran (Ref 1 Clean Selector Tiles) */}
        <div className="stack-sm">
          <h2 className="section-title">Metode Bayar</h2>
          <div className="grid-2">
            <button
              type="button"
              className={`option-card ${paymentMethod === "CASH" ? "active" : ""}`}
              style={{ alignItems: "center", textAlign: "center" }}
              onClick={() => setPaymentMethod("CASH")}
            >
              <span className="option-card-title">Tunai</span>
              <span className="option-card-desc">Hitung kembalian</span>
            </button>
            <button
              type="button"
              className={`option-card ${paymentMethod === "QRIS" ? "active" : ""}`}
              style={{ alignItems: "center", textAlign: "center" }}
              onClick={() => setPaymentMethod("QRIS")}
            >
              <span className="option-card-title">QRIS</span>
              <span className="option-card-desc">Tampilkan kode QR</span>
            </button>
          </div>
        </div>

        {paymentMethod === "CASH" ? (
          <div className="card stack">
            <div className="field">
              <label htmlFor="cash-input">Uang Diterima (kosongkan jika uang pas)</label>
              <input
                id="cash-input"
                className="input input-lg num"
                type="number"
                min={0}
                step={1000}
                placeholder={String(totalAmount)}
                value={cashInput}
                onChange={(e) => setCashInput(e.target.value)}
              />
            </div>
            <div className="chip-row">
              {quickCashOptions.map((nom) => (
                <button
                  key={nom}
                  type="button"
                  className={`chip subtle num ${cashReceivedNum === nom ? "active" : ""}`}
                  onClick={() => setCashInput(String(nom))}
                >
                  {nom === totalAmount ? "Uang Pas" : formatRupiah(nom)}
                </button>
              ))}
            </div>
            <div
              className={`banner ${
                changeAmount < 0 ? "banner-danger" : "banner-success"
              }`}
            >
              <span>{changeAmount < 0 ? "Kurang Bayar" : "Kembalian"}</span>
              <strong className="num" style={{ fontSize: 17 }}>
                {formatRupiah(Math.abs(changeAmount))}
              </strong>
            </div>
          </div>
        ) : (
          <div className="card stack-sm">
            <button
              type="button"
              className="btn btn-secondary btn-full"
              onClick={() => setShowQris(true)}
            >
              <IconQr size={17} />
              Tampilkan QRIS untuk Pembeli
            </button>
            <p className="muted" style={{ margin: 0 }}>
              Pastikan notifikasi masuk QRIS sesuai nominal {formatRupiah(totalAmount)} sebelum menyelesaikan.
            </p>
          </div>
        )}
      </main>

      <div className="sticky-footer">
        <button
          type="button"
          className="btn btn-secondary"
          style={{ flex: 1 }}
          disabled={submitting}
          onClick={() => submitTransaction(true)}
        >
          Pending WA
        </button>
        <button
          type="button"
          className="btn btn-primary"
          style={{ flex: 1.5 }}
          disabled={submitting}
          onClick={() => submitTransaction(false)}
        >
          {submitting ? "Menyimpan..." : "Selesaikan Bayar"}
        </button>
      </div>

      {showQris && (
        <div className="modal-overlay" onClick={() => setShowQris(false)}>
          <div className="modal-card stack" onClick={(e) => e.stopPropagation()}>
            <div className="section-header">
              <h3 style={{ margin: 0 }}>QRIS {settings?.shop_name ?? "Siomay Uhuy"}</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowQris(false)}
              >
                Tutup
              </button>
            </div>
            {settings?.qris_image_path ? (
              <div style={{ textAlign: "center" }}>
                <img
                  src={settings.qris_image_path}
                  alt="QRIS"
                  style={{ width: "100%", maxWidth: 290, borderRadius: 12 }}
                />
              </div>
            ) : (
              <div className="empty-state subcard">
                <strong>Gambar QRIS Belum Diatur</strong>
                <span>Upload gambar QRIS di menu Pengaturan.</span>
              </div>
            )}
            <div className="banner banner-success">
              <span>Nominal Bayar</span>
              <strong className="num">{formatRupiah(totalAmount)}</strong>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
