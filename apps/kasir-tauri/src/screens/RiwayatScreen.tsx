import React, { useMemo, useState } from "react";
import { api, formatClock, formatRupiah } from "../lib/api";
import type { Transaction } from "../lib/types";

interface RiwayatScreenProps {
  sessionOpen: boolean;
  transactions: Transaction[];
  initialFilter?: "ALL" | "PENDING" | "PAID" | "CANCELLED";
  onRefresh: () => Promise<void>;
  notify: (msg: string, isError?: boolean) => void;
}

const CANCEL_REASONS = [
  "Salah pencet menu",
  "Pembeli batal pesan",
  "Salah nominal",
  "Duplikat catatan",
];

export const RiwayatScreen: React.FC<RiwayatScreenProps> = ({
  sessionOpen,
  transactions,
  initialFilter = "ALL",
  onRefresh,
  notify,
}) => {
  const [filter, setFilter] = useState<"ALL" | "PENDING" | "PAID" | "CANCELLED">(
    initialFilter
  );

  // Pay Pending WA modal
  const [payingTx, setPayingTx] = useState<Transaction | null>(null);
  const [payMethod, setPayMethod] = useState<"CASH" | "QRIS">("CASH");
  const [payCashInput, setPayCashInput] = useState<string>("");

  // Nota WA modal (Screen 3.2)
  const [receiptText, setReceiptText] = useState<string | null>(null);
  const [receiptTitle, setReceiptTitle] = useState<string>("");

  // Cancel modal (Screen 3.3)
  const [cancelingTx, setCancelingTx] = useState<Transaction | null>(null);
  const [cancelReason, setCancelReason] = useState<string>(CANCEL_REASONS[0]);

  const [busy, setBusy] = useState(false);

  const pendingCount = useMemo(
    () => transactions.filter((t) => t.status === "PENDING").length,
    [transactions]
  );

  const filtered = useMemo(() => {
    if (filter === "ALL") return transactions;
    return transactions.filter((t) => t.status === filter);
  }, [transactions, filter]);

  const openNotaWa = async (tx: Transaction) => {
    try {
      const text = await api.formatWhatsappReceipt(tx.id);
      setReceiptTitle(`${tx.receipt_no}${tx.customer_name ? ` - ${tx.customer_name}` : ""}`);
      setReceiptText(text);
    } catch (err) {
      notify(String(err), true);
    }
  };

  const handleCopyReceipt = async () => {
    if (!receiptText) return;
    try {
      await navigator.clipboard.writeText(receiptText);
      notify("Teks nota WA berhasil disalin");
    } catch {
      notify("Gagal menyalin otomatis. Silakan blok teks lalu salin.", true);
    }
  };

  const handleOpenWhatsApp = () => {
    if (!receiptText) return;
    const url = `https://wa.me/?text=${encodeURIComponent(receiptText)}`;
    window.open(url, "_blank", "noopener,noreferrer");
  };

  const handleConfirmPayPending = async () => {
    if (!payingTx) return;
    const cashVal =
      payMethod === "CASH"
        ? payCashInput.trim() === ""
          ? payingTx.total_amount
          : Number(payCashInput) || 0
        : payingTx.total_amount;

    if (payMethod === "CASH" && cashVal < payingTx.total_amount) {
      notify("Uang tunai kurang dari total pesanan", true);
      return;
    }

    setBusy(true);
    try {
      await api.markTransactionPaid(payingTx.id, payMethod, cashVal);
      notify(`Pesanan ${payingTx.receipt_no} sudah LUNAS`);
      setPayingTx(null);
      await onRefresh();
    } catch (err) {
      notify(String(err), true);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCancel = async () => {
    if (!cancelingTx) return;
    if (!cancelReason.trim()) {
      notify("Tulis alasan pembatalan dulu", true);
      return;
    }
    setBusy(true);
    try {
      await api.cancelTransaction(cancelingTx.id, cancelReason.trim());
      notify(`Transaksi ${cancelingTx.receipt_no} dibatalkan dan stok dikembalikan`);
      setCancelingTx(null);
      await onRefresh();
    } catch (err) {
      notify(String(err), true);
    } finally {
      setBusy(false);
    }
  };

  if (!sessionOpen && transactions.length === 0) {
    return (
      <div className="card empty-state">
        <strong>Belum Ada Transaksi Sesi Ini</strong>
        <p className="muted" style={{ margin: "6px 0 0" }}>
          Buka lapak di tab Kasir untuk mulai mencatat pesanan pembeli langsung maupun WhatsApp.
        </p>
      </div>
    );
  }

  return (
    <div className="stack">
      <div className="chip-row">
        <button
          type="button"
          className={`chip ${filter === "ALL" ? "active" : ""}`}
          onClick={() => setFilter("ALL")}
        >
          Semua ({transactions.length})
        </button>
        <button
          type="button"
          className={`chip ${filter === "PENDING" ? "active" : ""}`}
          onClick={() => setFilter("PENDING")}
        >
          Pending WA ({pendingCount})
        </button>
        <button
          type="button"
          className={`chip ${filter === "PAID" ? "active" : ""}`}
          onClick={() => setFilter("PAID")}
        >
          Lunas
        </button>
        <button
          type="button"
          className={`chip ${filter === "CANCELLED" ? "active" : ""}`}
          onClick={() => setFilter("CANCELLED")}
        >
          Batal
        </button>
      </div>

      {filtered.length === 0 ? (
        <div className="card empty-state">
          <strong>Tidak Ada Transaksi</strong>
          <span>Belum ada pesanan pada filter ini.</span>
        </div>
      ) : (
        <div className="riwayat-grid">
        {filtered.map((tx) => {
          const statusPill =
            tx.status === "PAID"
              ? "pill-success"
              : tx.status === "PENDING"
              ? "pill-warning"
              : "pill-danger";
          const statusLabel =
            tx.status === "PAID"
              ? `Lunas (${tx.payment_method ?? "-"})`
              : tx.status === "PENDING"
              ? "Pending WA"
              : "Batal";

          return (
            <div key={tx.id} className="card stack">
              <div className="row">
                <div>
                  <div style={{ fontWeight: 800 }}>
                    {tx.receipt_no}{" "}
                    {tx.customer_name ? `- ${tx.customer_name}` : ""}
                  </div>
                  <div className="muted num" style={{ fontSize: 12 }}>
                    {formatClock(tx.created_at)} |{" "}
                    {tx.channel === "WHATSAPP" ? "Pesanan WA" : "Langsung"}
                  </div>
                </div>
                <span className={`pill ${statusPill}`}>{statusLabel}</span>
              </div>

              <div style={{ fontSize: 14 }}>
                {tx.items.map((it) => (
                  <div key={it.id} className="row" style={{ padding: "2px 0" }}>
                    <span>
                      {it.qty}x {it.product_name}
                    </span>
                    <span className="num muted">{formatRupiah(it.line_total)}</span>
                  </div>
                ))}
              </div>

              {(tx.order_tags.length > 0 || tx.notes) && (
                <div className="muted" style={{ fontSize: 12 }}>
                  {tx.order_tags.length > 0 && <span>[{tx.order_tags.join(", ")}] </span>}
                  {tx.notes && <span>{tx.notes}</span>}
                </div>
              )}

              {tx.cancel_reason && (
                <div className="banner banner-danger" style={{ padding: "8px 10px" }}>
                  <span>Alasan batal: {tx.cancel_reason}</span>
                </div>
              )}

              <div className="divider" style={{ margin: "6px 0" }} />

              <div className="row">
                <strong className="num" style={{ fontSize: 17 }}>
                  {formatRupiah(tx.total_amount)}
                </strong>
                <div className="row-wrap">
                  {tx.status === "PENDING" && (
                    <button
                      type="button"
                      className="btn btn-success btn-sm"
                      onClick={() => {
                        setPayingTx(tx);
                        setPayMethod("CASH");
                        setPayCashInput(String(tx.total_amount));
                      }}
                    >
                      Lunas
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => openNotaWa(tx)}
                  >
                    Nota WA
                  </button>
                  {tx.status !== "CANCELLED" && (
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      onClick={() => {
                        setCancelingTx(tx);
                        setCancelReason(CANCEL_REASONS[0]);
                      }}
                    >
                      Batal
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
        </div>
      )}

      {/* Modal Pelunasan Pending WA */}
      {payingTx && (
        <div className="modal-overlay" onClick={() => setPayingTx(null)}>
          <div className="modal-card stack" onClick={(e) => e.stopPropagation()}>
            <div className="section-header" style={{ marginBottom: 0 }}>
              <h3 style={{ margin: 0 }}>Lunasi {payingTx.receipt_no}</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setPayingTx(null)}
              >
                Tutup
              </button>
            </div>
            <div className="row">
              <span className="muted">Total Tagihan</span>
              <strong className="num" style={{ fontSize: 19, color: "var(--brand-primary)" }}>
                {formatRupiah(payingTx.total_amount)}
              </strong>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <button
                type="button"
                className={`btn ${payMethod === "CASH" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setPayMethod("CASH")}
              >
                Tunai
              </button>
              <button
                type="button"
                className={`btn ${payMethod === "QRIS" ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setPayMethod("QRIS")}
              >
                QRIS
              </button>
            </div>
            {payMethod === "CASH" && (
              <div className="field">
                <label htmlFor="pay-pending-cash">Uang Diterima (Rp)</label>
                <input
                  id="pay-pending-cash"
                  className="input input-lg num"
                  type="number"
                  value={payCashInput}
                  onChange={(e) => setPayCashInput(e.target.value)}
                />
                <div className="muted num">
                  Kembalian:{" "}
                  <strong>
                    {formatRupiah(
                      Math.max(0, (Number(payCashInput) || 0) - payingTx.total_amount)
                    )}
                  </strong>
                </div>
              </div>
            )}
            <button
              type="button"
              className="btn btn-success btn-full"
              disabled={busy}
              onClick={handleConfirmPayPending}
            >
              {busy ? "Memproses..." : "Tandai Lunas Sekarang"}
            </button>
          </div>
        </div>
      )}

      {/* Modal Nota WhatsApp (Screen 3.2) */}
      {receiptText !== null && (
        <div className="modal-overlay" onClick={() => setReceiptText(null)}>
          <div className="modal-card stack" onClick={(e) => e.stopPropagation()}>
            <div className="section-header" style={{ marginBottom: 0 }}>
              <h3 style={{ margin: 0 }}>Nota WA ({receiptTitle})</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setReceiptText(null)}
              >
                Tutup
              </button>
            </div>
            <pre className="pre-receipt">{receiptText}</pre>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={handleCopyReceipt}
              >
                Salin Teks
              </button>
              <button
                type="button"
                className="btn btn-success"
                onClick={handleOpenWhatsApp}
              >
                Kirim ke WA
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Batal Transaksi (Screen 3.3) */}
      {cancelingTx && (
        <div className="modal-overlay" onClick={() => setCancelingTx(null)}>
          <div className="modal-card stack" onClick={(e) => e.stopPropagation()}>
            <div className="section-header" style={{ marginBottom: 0 }}>
              <h3 style={{ margin: 0 }}>Batalkan {cancelingTx.receipt_no}?</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setCancelingTx(null)}
              >
                Tutup
              </button>
            </div>
            <p className="muted" style={{ margin: 0 }}>
              Stok dandang akan otomatis dikembalikan dan omzet transaksi ini tidak dihitung lagi.
            </p>
            <div className="chip-row">
              {CANCEL_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  className={`chip ${cancelReason === r ? "active" : ""}`}
                  onClick={() => setCancelReason(r)}
                >
                  {r}
                </button>
              ))}
            </div>
            <div className="field">
              <label htmlFor="cancel-reason">Alasan pembatalan</label>
              <input
                id="cancel-reason"
                className="input"
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-danger-solid btn-full"
              disabled={busy}
              onClick={handleConfirmCancel}
            >
              {busy ? "Membatalkan..." : "Ya, Batalkan & Kembalikan Stok"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
