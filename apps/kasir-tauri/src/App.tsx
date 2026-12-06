import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  IconKasir,
  IconKeuangan,
  IconMoon,
  IconQr,
  IconRiwayat,
  IconSettings,
  IconStok,
  IconSun,
} from "./components/Icons";
import {
  api,
  calcElapsedMinutes,
  formatDurationMinutes,
  formatLocalClock,
  isTauriRuntime,
  todayIso,
} from "./lib/api";
import type {
  AppSettings,
  BundlePreset,
  DailySession,
  DailySummary,
  DbHealthInfo,
  Product,
  SessionStockView,
  SessionSupplyView,
  Supply,
  Transaction,
} from "./lib/types";
import { BayarScreen } from "./screens/BayarScreen";
import { BukaLapakScreen } from "./screens/BukaLapakScreen";
import { KasirScreen } from "./screens/KasirScreen";
import { CatatBelanjaScreen, KeuanganScreen } from "./screens/KeuanganScreen";
import { PengaturanScreen } from "./screens/PengaturanScreen";
import { QrisScreen } from "./screens/QrisScreen";
import { RiwayatScreen } from "./screens/RiwayatScreen";
import {
  ReduceStockScreen,
  RestockScreen,
  StokScreen,
} from "./screens/StokScreen";
import { TutupLapakScreen } from "./screens/TutupLapakScreen";

type MainTab = "KASIR" | "STOK" | "QRIS" | "RIWAYAT" | "KEUANGAN";
type FocusedFlow =
  | null
  | "BAYAR"
  | "RESTOCK"
  | "REDUCE"
  | "CLOSE_SESSION"
  | "ADD_EXPENSE"
  | "SETTINGS";

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<MainTab>("KASIR");
  const [activeFlow, setActiveFlow] = useState<FocusedFlow>(null);
  const [riwayatFilter, setRiwayatFilter] = useState<
    "ALL" | "PENDING" | "PAID" | "CANCELLED"
  >("ALL");
  const [refreshTick, setRefreshTick] = useState(0);

  // Core data from Rust pos-core
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [presets, setPresets] = useState<BundlePreset[]>([]);
  const [supplies, setSupplies] = useState<Supply[]>([]);
  const [activeSession, setActiveSession] = useState<DailySession | null>(null);
  const [stocks, setStocks] = useState<SessionStockView[]>([]);
  const [sessionSupplies, setSessionSupplies] = useState<SessionSupplyView[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [dailySummary, setDailySummary] = useState<DailySummary | null>(null);
  const [dbHealth, setDbHealth] = useState<DbHealthInfo | null>(null);

  // Live Kasir cart + active preset tracker
  const [cart, setCart] = useState<Record<string, number>>({});
  const [activePresetId, setActivePresetId] = useState<string | null>(null);
  const [bayarInitialMethod, setBayarInitialMethod] = useState<"CASH" | "QRIS">("CASH");
  const [settingsInitialTab, setSettingsInitialTab] = useState<
    "MENU" | "PRESET" | "KASIR_STOK" | "BOTOL" | "BRAND" | "DATABASE"
  >("MENU");

  // Android Hardware/Gesture Back button state refs
  const navStateRef = useRef({
    activeTab: "KASIR" as MainTab,
    activeFlow: null as FocusedFlow,
    showShiftSheet: false,
    showNightModal: false,
  });
  const lastBackPressRef = useRef<number>(0);

  // Shift management bottom sheet (Akhiri Penjualan & Batalkan Shift)
  const [showShiftSheet, setShowShiftSheet] = useState(false);
  const [confirmCancelShift, setConfirmCancelShift] = useState(false);
  const [cancelShiftReason, setCancelShiftReason] = useState(
    "Salah input buka lapak / batal jualan"
  );
  const [cancelingShift, setCancelingShift] = useState(false);

  // 21:00 Reminder & 22:00 Auto-Close state
  const [isNightClosingHour, setIsNightClosingHour] = useState(false);
  const [showNightModal, setShowNightModal] = useState(false);
  const remindedSessionRef = useRef<string | null>(null);
  const autoClosedSessionRef = useRef<string | null>(null);

  // Toast feedback
  const [toast, setToast] = useState<{ msg: string; isError: boolean } | null>(null);
  const [loadingInit, setLoadingInit] = useState(true);

  const notify = useCallback((msg: string, isError = false) => {
    setToast({ msg, isError });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), 3500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const themeMode = settings?.theme_mode === "NIGHT" ? "NIGHT" : "DAY";

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", themeMode);
  }, [themeMode]);

  const refreshAll = useCallback(async () => {
    if (!isTauriRuntime()) {
      setLoadingInit(false);
      return;
    }
    try {
      const [st, prods, prs, sups, sess, health, dSum] = await Promise.all([
        api.getSettings(),
        api.listProducts(false),
        api.listPresets(),
        api.listSupplies(),
        api.getActiveSession(),
        api.getDbHealth(),
        api.getDailySummary(todayIso()),
      ]);
      setSettings(st);
      setProducts(prods);
      setPresets(prs);
      setSupplies(sups);
      setActiveSession(sess);
      setDbHealth(health);
      setDailySummary(dSum);

      if (sess) {
        const [stks, ss, txs] = await Promise.all([
          api.getSessionStocks(sess.id),
          api.getSessionSupplies(sess.id),
          api.listSessionTransactions(sess.id),
        ]);
        setStocks(stks);
        setSessionSupplies(ss);
        setTransactions(txs);
      } else {
        setStocks([]);
        setSessionSupplies([]);
        setTransactions([]);
      }
      setRefreshTick((t) => t + 1);
    } catch (err) {
      notify(String(err), true);
    } finally {
      setLoadingInit(false);
    }
  }, [notify]);

  useEffect(() => {
    refreshAll();
  }, [refreshAll]);

  // Keep latest navigation state in ref for Android Back (popstate) handler
  useEffect(() => {
    navStateRef.current = {
      activeTab,
      activeFlow,
      showShiftSheet,
      showNightModal,
    };
  }, [activeTab, activeFlow, showShiftSheet, showNightModal]);

  // Fix Android Hardware/Gesture Back Button so it navigates back inside the app instead of exiting immediately
  useEffect(() => {
    window.history.replaceState({ posRoot: true }, "");
    window.history.pushState({ posGuard: true }, "");

    const onPopState = () => {
      const st = navStateRef.current;

      if (st.showShiftSheet) {
        setShowShiftSheet(false);
        setConfirmCancelShift(false);
        window.history.pushState({ posGuard: true }, "");
        return;
      }

      if (st.showNightModal) {
        setShowNightModal(false);
        window.history.pushState({ posGuard: true }, "");
        return;
      }

      if (st.activeFlow !== null) {
        setActiveFlow(null);
        window.history.pushState({ posGuard: true }, "");
        return;
      }

      if (st.activeTab !== "KASIR") {
        setActiveTab("KASIR");
        window.history.pushState({ posGuard: true }, "");
        return;
      }

      const now = Date.now();
      if (now - lastBackPressRef.current < 2000) {
        window.history.back();
        return;
      }
      lastBackPressRef.current = now;
      notify("Tekan kembali sekali lagi untuk keluar aplikasi");
      window.history.pushState({ posGuard: true }, "");
    };

    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, [notify]);

  // Watchdog: Jam 21:00 notifikasi akhiri penjualan & Jam 22:00 auto-tutup bila tidak ada transaksi 21:00-22:00
  useEffect(() => {
    if (!activeSession || activeSession.status !== "OPEN") {
      setIsNightClosingHour(false);
      setShowNightModal(false);
      return;
    }

    const checkClosingSchedule = async () => {
      const now = new Date();
      const hour = now.getHours();

      if (hour >= 21) {
        setIsNightClosingHour(true);
        if (remindedSessionRef.current !== activeSession.id && hour < 22) {
          remindedSessionRef.current = activeSession.id;
          setShowNightModal(true);
        }
      } else {
        setIsNightClosingHour(false);
      }

      if (hour >= 22 && autoClosedSessionRef.current !== activeSession.id) {
        const hasTxBetween21And22 = transactions.some((tx) => {
          if (tx.status === "CANCELLED") return false;
          const d = new Date(tx.created_at);
          if (Number.isNaN(d.getTime())) return false;
          return d.getHours() >= 21;
        });

        if (!hasTxBetween21And22) {
          autoClosedSessionRef.current = activeSession.id;
          try {
            await api.autoCloseSession(
              "Tutup otomatis jam 22:00 (tidak ada transaksi antara 21:00 - 22:00)"
            );
            setCart({});
            setActivePresetId(null);
            setActiveFlow(null);
            setShowNightModal(false);
            notify(
              "Penjualan otomatis diakhiri (jam 22:00, tidak ada transaksi 21:00 - 22:00)."
            );
            await refreshAll();
            setActiveTab("KEUANGAN");
          } catch (err) {
            notify(String(err), true);
          }
        }
      }
    };

    checkClosingSchedule();
    const timer = window.setInterval(checkClosingSchedule, 30000);
    return () => window.clearInterval(timer);
  }, [activeSession, transactions, notify, refreshAll]);

  const toggleTheme = async () => {
    const next = themeMode === "DAY" ? "NIGHT" : "DAY";
    setSettings((prev) => (prev ? { ...prev, theme_mode: next } : prev));
    try {
      await api.setSetting("theme_mode", next);
    } catch (err) {
      notify(String(err), true);
    }
  };

  const handleCancelShift = async () => {
    setCancelingShift(true);
    try {
      await api.cancelSession(cancelShiftReason.trim() || null);
      setConfirmCancelShift(false);
      setShowShiftSheet(false);
      setCart({});
      setActivePresetId(null);
      notify("Shift berhasil dibatalkan. Silakan buka lapak ulang jika diperlukan.");
      await refreshAll();
    } catch (err) {
      notify(String(err), true);
    } finally {
      setCancelingShift(false);
    }
  };

  if (!isTauriRuntime()) {
    return (
      <div className="app-shell" style={{ padding: 24, justifyContent: "center" }}>
        <div className="card empty-state">
          <strong>Jalankan melalui Aplikasi Siomay Uhuy (Tauri)</strong>
          <p className="muted" style={{ marginTop: 8 }}>
            Database SQLite lokal berada di mesin Rust Tauri. Jalankan dengan perintah{" "}
            <code>npm run tauri dev</code> atau buka aplikasi APK / EXE Siomay Uhuy.
          </p>
        </div>
      </div>
    );
  }

  // Focused Full-Screen Flows
  if (activeFlow === "BAYAR") {
    return (
      <>
        <BayarScreen
          stocks={stocks}
          cart={cart}
          settings={settings}
          initialPaymentMethod={bayarInitialMethod}
          onBack={() => setActiveFlow(null)}
          onSuccess={async (createdTx, openWaTab) => {
            setCart({});
            setActivePresetId(null);
            setActiveFlow(null);
            setBayarInitialMethod("CASH");
            await refreshAll();
            if (activeSession) {
              try {
                const latestStocks = await api.getSessionStocks(activeSession.id);
                const threshold = settings?.low_stock_threshold ?? 5;
                if (threshold > 0) {
                  const soldIds = new Set(createdTx.items.map((it) => it.product_id));
                  const newlyLow = latestStocks.filter(
                    (s) => soldIds.has(s.product_id) && s.remaining_system_qty <= threshold
                  );
                  if (newlyLow.length > 0) {
                    const summary = newlyLow
                      .slice(0, 2)
                      .map((s) => `${s.product_name} sisa ${s.remaining_system_qty}`)
                      .join(", ");
                    notify(`Stok dandang menipis: ${summary}`);
                  }
                }
              } catch {
                // Non-blocking warning check
              }
            }
            if (openWaTab) {
              setRiwayatFilter("ALL");
              setActiveTab("RIWAYAT");
            }
          }}
          notify={notify}
        />
        {toast && (
          <div className={`toast ${toast.isError ? "error" : ""}`}>
            <span>{toast.msg}</span>
          </div>
        )}
      </>
    );
  }

  if (activeFlow === "RESTOCK") {
    return (
      <>
        <RestockScreen
          stocks={stocks}
          supplies={sessionSupplies}
          onBack={() => setActiveFlow(null)}
          onSaved={async () => {
            await refreshAll();
            setActiveFlow(null);
          }}
          notify={notify}
        />
        {toast && (
          <div className={`toast ${toast.isError ? "error" : ""}`}>
            <span>{toast.msg}</span>
          </div>
        )}
      </>
    );
  }

  if (activeFlow === "REDUCE") {
    return (
      <>
        <ReduceStockScreen
          stocks={stocks}
          onBack={() => setActiveFlow(null)}
          onSaved={async () => {
            await refreshAll();
            setActiveFlow(null);
          }}
          notify={notify}
        />
        {toast && (
          <div className={`toast ${toast.isError ? "error" : ""}`}>
            <span>{toast.msg}</span>
          </div>
        )}
      </>
    );
  }

  if (activeFlow === "CLOSE_SESSION" && activeSession) {
    return (
      <>
        <TutupLapakScreen
          session={activeSession}
          stocks={stocks}
          supplies={sessionSupplies}
          dailySummary={dailySummary}
          onBack={() => setActiveFlow(null)}
          onClosed={async () => {
            setCart({});
            setActivePresetId(null);
            setActiveFlow(null);
            await refreshAll();
            setActiveTab("KEUANGAN");
          }}
          notify={notify}
        />
        {toast && (
          <div className={`toast ${toast.isError ? "error" : ""}`}>
            <span>{toast.msg}</span>
          </div>
        )}
      </>
    );
  }

  if (activeFlow === "ADD_EXPENSE") {
    return (
      <>
        <CatatBelanjaScreen
          onBack={() => setActiveFlow(null)}
          onSaved={async () => {
            await refreshAll();
            setActiveFlow(null);
          }}
          notify={notify}
        />
        {toast && (
          <div className={`toast ${toast.isError ? "error" : ""}`}>
            <span>{toast.msg}</span>
          </div>
        )}
      </>
    );
  }

  if (activeFlow === "SETTINGS") {
    return (
      <>
        <PengaturanScreen
          settings={settings}
          initialTab={settingsInitialTab}
          onBack={() => setActiveFlow(null)}
          onChanged={refreshAll}
          notify={notify}
        />
        {toast && (
          <div className={`toast ${toast.isError ? "error" : ""}`}>
            <span>{toast.msg}</span>
          </div>
        )}
      </>
    );
  }

  const pendingWaCount = transactions.filter((t) => t.status === "PENDING").length;
  const activeTxCount = transactions.filter((t) => t.status !== "CANCELLED").length;
  const cartItemCount = Object.values(cart).reduce((acc, q) => acc + (q > 0 ? q : 0), 0);
  const cartHasItems = cartItemCount > 0;
  const cartTotal = stocks.reduce(
    (sum, s) => sum + (cart[s.product_id] ?? 0) * s.price,
    0
  );
  const lowStockThreshold = settings?.low_stock_threshold ?? 5;
  const lowStockItems =
    activeSession && lowStockThreshold > 0
      ? stocks.filter((s) => s.remaining_system_qty <= lowStockThreshold)
      : [];
  const shopName = settings?.shop_name ?? "Siomay Uhuy";
  const elapsedMins = activeSession ? calcElapsedMinutes(activeSession.opened_at) : 0;

  const tabTitle =
    activeTab === "KASIR"
      ? shopName
      : activeTab === "STOK"
      ? "Stok Lapak"
      : activeTab === "QRIS"
      ? `QRIS ${shopName}`
      : activeTab === "RIWAYAT"
      ? "Riwayat Pesanan"
      : "Keuangan";

  const tabSubtitle =
    activeTab === "KASIR"
      ? activeSession
        ? `Buka ${formatLocalClock(activeSession.opened_at)} • ${formatDurationMinutes(elapsedMins)}`
        : "Sampai lokasi? Buka lapak dulu"
      : activeTab === "STOK"
      ? "Pantau fisik dandang & bumbu di motor"
      : activeTab === "QRIS"
      ? "Tunjukkan ke pembeli untuk scan"
      : activeTab === "RIWAYAT"
      ? `${transactions.length} transaksi hari ini`
      : "Omzet, jam kerja, & belanja";

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-title-wrap">
          <div className="brand-mark">
            <img
              src={settings?.logo_image_path || "/logo-siomay-uhuy.png"}
              alt={shopName}
            />
          </div>
          <div style={{ minWidth: 0 }}>
            <h1 className="topbar-title">{tabTitle}</h1>
            <div className="topbar-subtitle">{tabSubtitle}</div>
          </div>
        </div>

        <div className="topbar-actions">
          {activeTab === "KASIR" && activeSession && (
            <button
              type="button"
              className="icon-btn accent"
              onClick={() => {
                setConfirmCancelShift(false);
                setShowShiftSheet(true);
              }}
            >
              Shift
            </button>
          )}

          <button
            type="button"
            className="icon-btn"
            onClick={toggleTheme}
            aria-label="Ganti Mode Siang atau Malam"
            title={themeMode === "DAY" ? "Pindah ke Mode Malam" : "Pindah ke Mode Siang"}
          >
            {themeMode === "DAY" ? <IconMoon size={16} /> : <IconSun size={16} />}
          </button>

          {activeTab === "KEUANGAN" && (
            <button
              type="button"
              className="icon-btn"
              onClick={() => {
                setSettingsInitialTab("MENU");
                setActiveFlow("SETTINGS");
              }}
              aria-label="Pengaturan"
            >
              <IconSettings size={17} />
              {dbHealth?.needs_weekly_backup && <span className="badge-count">!</span>}
            </button>
          )}
        </div>
      </header>

      <main
        className={`app-content ${
          activeTab === "KASIR" && activeSession && cartHasItems ? "has-cart" : ""
        }`}
      >
        {loadingInit ? (
          <div className="card empty-state">Memuat Siomay Uhuy POS...</div>
        ) : (
          <>
            {activeTab === "KASIR" &&
              (activeSession ? (
                <KasirScreen
                  stocks={stocks}
                  presets={presets}
                  cart={cart}
                  activePresetId={activePresetId}
                  lowStockThreshold={lowStockThreshold}
                  isNightClosingHour={isNightClosingHour}
                  onChangeCart={(nextCart, nextPreset) => {
                    setCart(nextCart);
                    if (nextPreset !== undefined) setActivePresetId(nextPreset);
                  }}
                  onProceedPay={() => {
                    setBayarInitialMethod("CASH");
                    setActiveFlow("BAYAR");
                  }}
                  onOpenRestock={() => setActiveFlow("RESTOCK")}
                  onOpenCloseSession={() => setActiveFlow("CLOSE_SESSION")}
                  notify={notify}
                />
              ) : (
                <BukaLapakScreen
                  products={products}
                  supplies={supplies}
                  onOpened={refreshAll}
                  notify={notify}
                />
              ))}

            {activeTab === "STOK" && (
              <StokScreen
                sessionOpen={Boolean(activeSession)}
                stocks={stocks}
                supplies={sessionSupplies}
                lowStockThreshold={lowStockThreshold}
                onOpenRestock={() => setActiveFlow("RESTOCK")}
                onOpenReduce={() => setActiveFlow("REDUCE")}
              />
            )}

            {activeTab === "QRIS" && (
              <QrisScreen
                settings={settings}
                cartTotal={cartTotal}
                cartItemCount={cartItemCount}
                sessionOpen={Boolean(activeSession)}
                onProceedPayQris={() => {
                  setBayarInitialMethod("QRIS");
                  setActiveFlow("BAYAR");
                }}
                onOpenSettingsQris={() => {
                  setSettingsInitialTab("BRAND");
                  setActiveFlow("SETTINGS");
                }}
              />
            )}

            {activeTab === "RIWAYAT" && (
              <RiwayatScreen
                key={riwayatFilter}
                sessionOpen={Boolean(activeSession)}
                transactions={transactions}
                initialFilter={riwayatFilter}
                onRefresh={refreshAll}
                notify={notify}
              />
            )}

            {activeTab === "KEUANGAN" && (
              <KeuanganScreen
                refreshTick={refreshTick}
                onOpenAddExpense={() => setActiveFlow("ADD_EXPENSE")}
                notify={notify}
              />
            )}
          </>
        )}
      </main>

      {/* 5-Tab Bottom Navigation Bar with Prominent Center QRIS Button */}
      <nav className="bottom-nav" aria-label="Menu Utama">
        <button
          type="button"
          className={`nav-item ${activeTab === "KASIR" ? "active" : ""}`}
          onClick={() => setActiveTab("KASIR")}
        >
          <IconKasir size={20} />
          <span>Kasir</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activeTab === "STOK" ? "active" : ""}`}
          onClick={() => setActiveTab("STOK")}
        >
          <IconStok size={20} />
          <span>Stok</span>
          {lowStockItems.length > 0 && (
            <span className="nav-badge danger" title="Stok dandang menipis">
              !
            </span>
          )}
        </button>

        <button
          type="button"
          className={`nav-item nav-item-qris ${activeTab === "QRIS" ? "active" : ""}`}
          onClick={() => setActiveTab("QRIS")}
          aria-label="Tampilkan QRIS"
        >
          <span className="nav-qris-pill">
            <IconQr size={20} />
          </span>
          <span>QRIS</span>
        </button>

        <button
          type="button"
          className={`nav-item ${activeTab === "RIWAYAT" ? "active" : ""}`}
          onClick={() => {
            setRiwayatFilter("ALL");
            setActiveTab("RIWAYAT");
          }}
        >
          <IconRiwayat size={20} />
          <span>Riwayat</span>
          {pendingWaCount > 0 && <span className="nav-badge num">{pendingWaCount}</span>}
        </button>

        <button
          type="button"
          className={`nav-item ${activeTab === "KEUANGAN" ? "active" : ""}`}
          onClick={() => setActiveTab("KEUANGAN")}
        >
          <IconKeuangan size={20} />
          <span>Keuangan</span>
        </button>
      </nav>

      {/* Kelola Shift Modal Sheet (Akhiri Penjualan & Batalkan Shift) */}
      {showShiftSheet && activeSession && (
        <div className="modal-overlay" onClick={() => setShowShiftSheet(false)}>
          <div className="modal-card stack" onClick={(e) => e.stopPropagation()}>
            <div className="section-header">
              <h3 style={{ margin: 0, fontSize: 17 }}>Kelola Shift Hari Ini</h3>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setShowShiftSheet(false)}
              >
                Tutup
              </button>
            </div>

            <div className="subcard row">
              <span className="muted">Mulai Buka</span>
              <strong className="num">
                {formatLocalClock(activeSession.opened_at)} ({formatDurationMinutes(elapsedMins)})
              </strong>
            </div>

            {!confirmCancelShift ? (
              <div className="stack-sm">
                <button
                  type="button"
                  className="option-card active"
                  onClick={() => {
                    setShowShiftSheet(false);
                    setActiveFlow("CLOSE_SESSION");
                  }}
                >
                  <span className="option-card-title">Akhiri Penjualan (Tutup Lapak)</span>
                  <span className="option-card-desc">
                    Hitung sisa dandang, sisa botol bumbu, cocokkan uang laci, dan simpan laporan harian.
                  </span>
                </button>

                <button
                  type="button"
                  className="option-card danger"
                  onClick={() => setConfirmCancelShift(true)}
                >
                  <span className="option-card-title">Batalkan Shift Ini</span>
                  <span className="option-card-desc">
                    Gunakan jika salah buka lapak atau batal jualan. Data shift ini tidak dihitung ke laporan.
                  </span>
                </button>
              </div>
            ) : (
              <div className="stack">
                <div className="banner banner-danger">
                  <span>
                    {activeTxCount > 0
                      ? `Perhatian: sudah ada ${activeTxCount} transaksi di shift ini. Membatalkan shift akan ikut membatalkan semua transaksi di shift ini!`
                      : "Yakin batalkan shift ini? Anda akan kembali ke layar Buka Lapak."}
                  </span>
                </div>
                <div className="field">
                  <label htmlFor="cancel-shift-reason">Alasan pembatalan shift</label>
                  <input
                    id="cancel-shift-reason"
                    className="input"
                    value={cancelShiftReason}
                    onChange={(e) => setCancelShiftReason(e.target.value)}
                  />
                </div>
                <div className="grid-2">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => setConfirmCancelShift(false)}
                  >
                    Kembali
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger-solid"
                    disabled={cancelingShift}
                    onClick={handleCancelShift}
                  >
                    {cancelingShift ? "Membatalkan..." : "Ya, Batalkan Shift"}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* 21:00 Reminder Popup Modal */}
      {showNightModal && activeSession && (
        <div className="modal-overlay" onClick={() => setShowNightModal(false)}>
          <div className="modal-card stack" onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0, fontSize: 17 }}>Sudah Jam 21:00 Malam</h3>
            <p className="muted" style={{ margin: 0 }}>
              Waktunya mengakhiri penjualan hari ini? Jika tidak ada transaksi antara jam 21:00 sampai 22:00, penjualan akan otomatis diakhiri pada jam 22:00.
            </p>
            <div className="grid-2">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => setShowNightModal(false)}
              >
                Lanjut Jualan
              </button>
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => {
                  setShowNightModal(false);
                  setActiveFlow("CLOSE_SESSION");
                }}
              >
                Akhiri Sekarang
              </button>
            </div>
          </div>
        </div>
      )}

      {toast && (
        <div className={`toast ${toast.isError ? "error" : ""}`}>
          <span>{toast.msg}</span>
        </div>
      )}
    </div>
  );
};
