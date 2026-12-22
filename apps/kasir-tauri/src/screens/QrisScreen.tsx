import React, { useEffect } from "react";
import { IconQr } from "../components/Icons";
import { formatRupiah } from "../lib/api";
import type { AppSettings } from "../lib/types";

interface QrisScreenProps {
  settings: AppSettings | null;
  cartTotal: number;
  cartItemCount: number;
  sessionOpen: boolean;
  onProceedPayQris: () => void;
  onOpenSettingsQris: () => void;
}

export const QrisScreen: React.FC<QrisScreenProps> = ({
  settings,
  cartTotal,
  cartItemCount,
  sessionOpen,
  onProceedPayQris,
  onOpenSettingsQris,
}) => {
  const shopName = settings?.shop_name ?? "Siomay Uhuy";
  const qrisSrc = settings?.qris_image_path ?? null;

  // Auto keep-screen-on & boost brightness while showing QRIS to customer
  useEffect(() => {
    window.AndroidUpdater?.setQrisDisplayMode?.(true);
    return () => {
      window.AndroidUpdater?.setQrisDisplayMode?.(false);
    };
  }, []);

  return (
    <div className="qris-stage stack">
      <section className="qris-display-card">
        <div>
          <h2 style={{ margin: 0, fontSize: 19, fontWeight: 800, color: "#0d3b7a" }}>
            {shopName.toUpperCase()}
          </h2>
          <div style={{ fontSize: 12, color: "#54647a", marginTop: 2 }}>
            QRIS Pembayaran Resmi • Tunjukkan ke pembeli untuk scan
          </div>
        </div>

        {qrisSrc ? (
          <img
            src={qrisSrc}
            alt={`QRIS ${shopName}`}
            className="qris-display-img"
          />
        ) : (
          <div
            className="qris-display-img"
            style={{
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: 10,
              color: "#54647a",
              background: "#f5f7fa",
            }}
          >
            <IconQr size={56} />
            <div style={{ fontWeight: 700, fontSize: 14, color: "#0f1b2d" }}>
              Foto QRIS belum diupload
            </div>
            <div style={{ fontSize: 12, maxWidth: 210 }}>
              Upload gambar QRIS sekali di Pengaturan agar langsung tampil besar di sini.
            </div>
          </div>
        )}

        {sessionOpen && cartItemCount > 0 && (
          <div
            style={{
              width: "100%",
              padding: "12px 14px",
              borderRadius: 14,
              background: "#e5f5ec",
              color: "#17804c",
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700 }}>
              Total Pesanan Keranjang Aktif ({cartItemCount} pcs)
            </div>
            <div className="num" style={{ fontSize: 24, fontWeight: 800, marginTop: 2 }}>
              {formatRupiah(cartTotal)}
            </div>
          </div>
        )}
      </section>

      <div className="stack-sm">
        {sessionOpen && cartItemCount > 0 && (
          <button
            type="button"
            className="btn btn-primary btn-full"
            onClick={onProceedPayQris}
          >
            Lanjut Bayar QRIS di Kasir
          </button>
        )}
        <button
          type="button"
          className="btn btn-surface btn-full"
          onClick={onOpenSettingsQris}
        >
          {qrisSrc ? "Ganti / Upload Ulang Foto QRIS" : "Upload Foto QRIS Sekarang"}
        </button>
      </div>
    </div>
  );
};
