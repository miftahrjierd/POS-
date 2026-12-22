import React, { useCallback, useEffect, useState } from "react";
import { IconBack, IconPlus } from "../components/Icons";
import {
  api,
  categoryLabel,
  daysAgoIso,
  formatDurationMinutes,
  formatLiters,
  formatRupiah,
  monthStartIso,
  todayIso,
} from "../lib/api";
import type {
  DailySummary,
  Expense,
  ExpenseCategory,
  PeriodSummary,
} from "../lib/types";

interface KeuanganScreenProps {
  refreshTick: number;
  onOpenAddExpense: () => void;
  onEditExpense: (expense: Expense) => void;
  onChanged: () => Promise<void>;
  notify: (msg: string, isError?: boolean) => void;
}

type PeriodMode = "TODAY" | "7D" | "MONTH" | "CUSTOM";

export const EXPENSE_CATEGORIES: {
  key: ExpenseCategory;
  title: string;
  desc: string;
}[] = [
  {
    key: "BAHAN_PRODUKSI",
    title: "Bahan Produksi",
    desc: "Ikan, tahu, kol, kentang, telur, kacang, bumbu harian",
  },
  {
    key: "STOK_AWET",
    title: "Stok Awet (> 1 Bulan)",
    desc: "Plastik, tusuk sate, kecap/saos dus, minyak, gas besar",
  },
  {
    key: "OPERASIONAL",
    title: "Operasional",
    desc: "Gas isi ulang, bensin, parkir, retribusi, es batu",
  },
];

export const KeuanganScreen: React.FC<KeuanganScreenProps> = ({
  refreshTick,
  onOpenAddExpense,
  onEditExpense,
  onChanged,
  notify,
}) => {
  const [periodMode, setPeriodMode] = useState<PeriodMode>("TODAY");
  const [customStart, setCustomStart] = useState<string>(daysAgoIso(6));
  const [customEnd, setCustomEnd] = useState<string>(todayIso());

  const [daily, setDaily] = useState<DailySummary | null>(null);
  const [period, setPeriod] = useState<PeriodSummary | null>(null);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState<boolean>(false);

  const getRange = useCallback((): [string, string] => {
    const today = todayIso();
    if (periodMode === "TODAY") return [today, today];
    if (periodMode === "7D") return [daysAgoIso(6), today];
    if (periodMode === "MONTH") return [monthStartIso(), today];
    return [customStart <= customEnd ? customStart : customEnd, customEnd];
  }, [periodMode, customStart, customEnd]);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [start, end] = getRange();
      const [dSum, pSum, expList] = await Promise.all([
        api.getDailySummary(todayIso()),
        api.getPeriodSummary(start, end),
        api.listExpenses(start, end),
      ]);
      setDaily(dSum);
      setPeriod(pSum);
      setExpenses(expList);
    } catch (err) {
      notify(String(err), true);
    } finally {
      setLoading(false);
    }
  }, [getRange, notify]);

  useEffect(() => {
    loadData();
  }, [loadData, refreshTick]);

  const maxWeekdayAvg = Math.max(
    1,
    ...(period?.weekday_stats.map((w) => w.avg_revenue) ?? [1])
  );

  return (
    <div className="stack">
      {/* Scrollable Period Switcher */}
      <div className="tab-strip">
        <button
          type="button"
          className={`chip ${periodMode === "TODAY" ? "active" : ""}`}
          onClick={() => setPeriodMode("TODAY")}
        >
          Hari Ini
        </button>
        <button
          type="button"
          className={`chip ${periodMode === "7D" ? "active" : ""}`}
          onClick={() => setPeriodMode("7D")}
        >
          7 Hari
        </button>
        <button
          type="button"
          className={`chip ${periodMode === "MONTH" ? "active" : ""}`}
          onClick={() => setPeriodMode("MONTH")}
        >
          Bulan Ini
        </button>
        <button
          type="button"
          className={`chip ${periodMode === "CUSTOM" ? "active" : ""}`}
          onClick={() => setPeriodMode("CUSTOM")}
        >
          Pilih Tanggal
        </button>
      </div>

      {periodMode === "CUSTOM" && (
        <div className="card">
          <div className="grid-2">
            <div className="field">
              <label htmlFor="range-start">Dari</label>
              <input
                id="range-start"
                className="input num"
                type="date"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="range-end">Sampai</label>
              <input
                id="range-end"
                className="input num"
                type="date"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </div>
          </div>
        </div>
      )}

      {loading && !period ? (
        <div className="card empty-state">Memuat laporan keuangan...</div>
      ) : periodMode === "TODAY" && daily ? (
        <>
          <div className="kpi-grid">
            <div className="kpi-card">
              <div className="kpi-label">Omzet Hari Ini</div>
              <div className="kpi-value num">{formatRupiah(daily.total_revenue)}</div>
              <div className="kpi-sub num">
                {daily.paid_tx_count} lunas | {daily.pending_wa_count} pending WA
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Estimasi Untung HPP</div>
              <div
                className={`kpi-value num ${
                  daily.estimated_hpp_profit >= 0 ? "success" : "danger"
                }`}
              >
                {formatRupiah(daily.estimated_hpp_profit)}
              </div>
              <div className="kpi-sub num">
                Modal item: {formatRupiah(daily.estimated_hpp_total)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Uang Seharusnya di Laci</div>
              <div className="kpi-value num">
                {formatRupiah(daily.expected_cash_in_drawer)}
              </div>
              <div className="kpi-sub num">
                Tunai {formatRupiah(daily.cash_revenue)} | QRIS {formatRupiah(daily.qris_revenue)}
              </div>
            </div>
            <div className="kpi-card">
              <div className="kpi-label">Total Jam Kerja Hari Ini</div>
              <div className="kpi-value num">
                {daily.session ? formatDurationMinutes(daily.work_duration_minutes) : "0 menit"}
              </div>
              <div className="kpi-sub num">
                Belanja hari ini: {formatRupiah(daily.total_expenses_today)}
              </div>
            </div>
          </div>

          {daily.suggestions.length > 0 && (
            <div className="card stack">
              <h2 className="section-title">Saran Otomatis (Offline)</h2>
              {daily.suggestions.map((sug, idx) => (
                <div key={idx} className="banner banner-warning">
                  <span>{sug}</span>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        period && (
          <>
            <div className="kpi-grid">
              <div className="kpi-card">
                <div className="kpi-label">Total Omzet</div>
                <div className="kpi-value num">{formatRupiah(period.total_revenue)}</div>
                <div className="kpi-sub num">
                  {period.open_days} hari buka | rata2 {formatRupiah(period.avg_daily_revenue)}/hari
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Laba Bersih (Omzet - Belanja)</div>
                <div
                  className={`kpi-value num ${
                    period.net_profit >= 0 ? "success" : "danger"
                  }`}
                >
                  {formatRupiah(period.net_profit)}
                </div>
                <div className="kpi-sub num">
                  {period.paid_tx_count} transaksi ({period.wa_count} WA)
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Total Jam Kerja</div>
                <div className="kpi-value num">
                  {formatDurationMinutes(period.total_work_minutes)}
                </div>
                <div className="kpi-sub num">
                  Rata-rata {formatDurationMinutes(period.avg_daily_work_minutes)} / hari
                </div>
              </div>
              <div className="kpi-card">
                <div className="kpi-label">Tunai / QRIS & Bumbu</div>
                <div className="kpi-value num" style={{ fontSize: 15 }}>
                  {formatRupiah(period.cash_revenue)}
                </div>
                <div className="kpi-sub num">
                  QRIS {formatRupiah(period.qris_revenue)} | Kacang{" "}
                  {formatLiters(period.peanut_sauce_total_ml)}
                </div>
              </div>
            </div>

            {/* Rincian Belanja per Kategori */}
            <div className="card stack-sm">
              <h2 className="section-title">Ringkasan Belanja Periode</h2>
              <div className="row">
                <span className="row-main">Bahan Produksi</span>
                <strong className="num">{formatRupiah(period.expense_bahan_produksi)}</strong>
              </div>
              <div className="row">
                <span className="row-main">Stok Awet (&gt; 1 Bulan)</span>
                <strong className="num">{formatRupiah(period.expense_stok_awet)}</strong>
              </div>
              <div className="row">
                <span className="row-main">Operasional</span>
                <strong className="num">{formatRupiah(period.expense_operasional)}</strong>
              </div>
              <div className="divider" />
              <div className="row">
                <strong>Total Pengeluaran</strong>
                <strong className="num" style={{ color: "var(--status-danger)" }}>
                  {formatRupiah(period.total_expenses)}
                </strong>
              </div>
            </div>

            {/* Grafik Weekday vs Weekend */}
            <div className="card stack-sm">
              <div className="section-header">
                <h2 className="section-title">Rata-rata Omzet per Hari</h2>
                <span className="pill pill-success">Hijau = Akhir Pekan</span>
              </div>
              <div className="bar-chart">
                {period.weekday_stats.map((ws) => {
                  const pct = Math.max(4, Math.round((ws.avg_revenue / maxWeekdayAvg) * 100));
                  return (
                    <div key={ws.day_label} className="bar-col">
                      <div
                        className="muted num"
                        style={{ fontSize: 10 }}
                        title={formatRupiah(ws.avg_revenue)}
                      >
                        {ws.avg_revenue > 0 ? `${Math.round(ws.avg_revenue / 1000)}k` : "-"}
                      </div>
                      <div
                        className={`bar-fill ${ws.is_weekend ? "weekend" : ""}`}
                        style={{ height: `${pct}%` }}
                      />
                      <div className="bar-label">{ws.day_label}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        )
      )}

      {/* Top Menus & Uang Keluar (2-Column on Tablet) */}
      <div className="tablet-2col">
      {period && period.top_menus.length > 0 && (
        <div className="card stack-sm">
          <div className="section-header">
            <h2 className="section-title">Menu Terlaris</h2>
            <span className="muted num">
              Susut stok: {period.total_stock_shrinkage} pcs
            </span>
          </div>
          {period.top_menus.map((m, idx) => (
            <div key={m.product_name} className="row">
              <span className="row-main">
                <strong>#{idx + 1}</strong> {m.product_name}
              </span>
              <span className="num">
                <strong>{m.qty_sold} pcs</strong>{" "}
                <span className="muted">({formatRupiah(m.revenue)})</span>
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Separate Uang Keluar / Belanja Section */}
      <div className="card stack">
        <div className="section-header">
          <h2 className="section-title">Uang Keluar / Belanja</h2>
          <button
            type="button"
            className="btn btn-primary btn-sm"
            onClick={onOpenAddExpense}
          >
            <IconPlus size={16} />
            Catat Belanja
          </button>
        </div>

        {expenses.length === 0 ? (
          <div className="empty-state" style={{ padding: "14px 8px" }}>
            <span className="muted">Belum ada catatan belanja pada periode ini.</span>
          </div>
        ) : (
          <div className="stack-sm">
            {expenses.map((ex) => (
              <div key={ex.id} className="subcard stack-sm" style={{ gap: 6 }}>
                <div className="row">
                  <strong className="row-main">{ex.description}</strong>
                  <strong className="num" style={{ color: "var(--status-danger)" }}>
                    -{formatRupiah(ex.amount)}
                  </strong>
                </div>
                <div className="row">
                  <span className="muted" style={{ fontSize: 12 }}>
                    {ex.expense_date} | {categoryLabel(ex.category)}
                  </span>
                  <span
                    className={`pill ${
                      ex.paid_from_cash_drawer ? "pill-warning" : "pill-subtle"
                    }`}
                  >
                    {ex.paid_from_cash_drawer ? "Kas Laci" : "Luar Laci"}
                  </span>
                </div>
                <div className="row-wrap" style={{ gap: 6 }}>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => onEditExpense(ex)}
                  >
                    Ubah
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-sm"
                    onClick={async () => {
                      try {
                        await api.deleteExpense(ex.id);
                        notify(`Belanja "${ex.description}" dihapus`);
                        await onChanged();
                      } catch (err) {
                        notify(String(err), true);
                      }
                    }}
                  >
                    Hapus
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
      </div>
    </div>
  );
};

/* ============================================================================
   Focused Screen 4.3: Catat Belanja / Uang Keluar (Clean Full-Width Cards)
   ============================================================================ */
interface CatatBelanjaScreenProps {
  initialExpense?: Expense | null;
  onBack: () => void;
  onSaved: () => Promise<void>;
  notify: (msg: string, isError?: boolean) => void;
}

export const CatatBelanjaScreen: React.FC<CatatBelanjaScreenProps> = ({
  initialExpense = null,
  onBack,
  onSaved,
  notify,
}) => {
  const [expDate, setExpDate] = useState<string>(
    initialExpense?.expense_date ?? todayIso()
  );
  const [expAmount, setExpAmount] = useState<string>(
    initialExpense ? String(initialExpense.amount) : ""
  );
  const [expCategory, setExpCategory] = useState<ExpenseCategory>(
    (initialExpense?.category as ExpenseCategory) ?? "BAHAN_PRODUKSI"
  );
  const [expDesc, setExpDesc] = useState<string>(initialExpense?.description ?? "");
  const [expFromDrawer, setExpFromDrawer] = useState<boolean>(
    initialExpense?.paid_from_cash_drawer ?? false
  );
  const [savingExp, setSavingExp] = useState<boolean>(false);

  const handleSaveExpense = async () => {
    const amt = Number(expAmount.replace(/[^\d]/g, "")) || 0;
    if (amt <= 0) {
      notify("Masukkan nominal belanja yang lebih dari Rp 0", true);
      return;
    }
    if (!expDesc.trim()) {
      notify("Tulis keterangan belanja (misal: Ikan tenggiri 2 kg)", true);
      return;
    }

    setSavingExp(true);
    try {
      const payload = {
        expense_date: expDate,
        category: expCategory,
        description: expDesc.trim(),
        amount: amt,
        paid_from_cash_drawer: expFromDrawer,
      };
      if (initialExpense) {
        await api.updateExpense(initialExpense.id, payload);
        notify("Catatan belanja berhasil diperbarui");
      } else {
        await api.recordExpense(payload);
        notify("Catatan belanja berhasil disimpan");
      }
      await onSaved();
    } catch (err) {
      notify(String(err), true);
    } finally {
      setSavingExp(false);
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
            <h1 className="topbar-title">
              {initialExpense ? "Ubah Catatan Belanja" : "Catat Belanja / Keluar"}
            </h1>
            <div className="topbar-subtitle">Bisa dicatat kapan saja walau lapak tutup</div>
          </div>
        </div>
      </header>

      <main className="app-content stack">
        <div className="card stack">
          <div className="field">
            <label htmlFor="exp-amount">1. Nominal Uang Keluar (Rp)</label>
            <input
              id="exp-amount"
              className="input input-lg num"
              type="number"
              min={0}
              step={1000}
              placeholder="Misal: 85000"
              value={expAmount}
              onChange={(e) => setExpAmount(e.target.value)}
            />
          </div>
          <div className="chip-row">
            {[20000, 50000, 100000, 150000, 200000].map((v) => (
              <button
                key={v}
                type="button"
                className={`chip num ${Number(expAmount) === v ? "active" : ""}`}
                onClick={() => setExpAmount(String(v))}
              >
                {formatRupiah(v)}
              </button>
            ))}
          </div>
        </div>

        <div className="card stack">
          <span className="field-label">2. Pilih Kategori Belanja</span>
          <div className="stack-sm">
            {EXPENSE_CATEGORIES.map((c) => (
              <button
                key={c.key}
                type="button"
                className={`option-card ${expCategory === c.key ? "active" : ""}`}
                onClick={() => setExpCategory(c.key)}
              >
                <span className="option-card-title">{c.title}</span>
                <span className="option-card-desc">{c.desc}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="card stack">
          <div className="field">
            <label htmlFor="exp-desc">3. Keterangan Belanja</label>
            <input
              id="exp-desc"
              className="input"
              placeholder="Misal: Belanja pasar ikan, tahu, kol, kacang"
              value={expDesc}
              onChange={(e) => setExpDesc(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="exp-date">Tanggal Belanja</label>
            <input
              id="exp-date"
              className="input num"
              type="date"
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
            />
          </div>

          <div className="field">
            <span className="field-label">Sumber Uang</span>
            <div className="grid-2">
              <button
                type="button"
                className={`btn ${!expFromDrawer ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setExpFromDrawer(false)}
              >
                Uang Luar Laci
              </button>
              <button
                type="button"
                className={`btn ${expFromDrawer ? "btn-primary" : "btn-secondary"}`}
                onClick={() => setExpFromDrawer(true)}
              >
                Ambil Kas Laci
              </button>
            </div>
            <div className="muted" style={{ fontSize: 12 }}>
              {expFromDrawer
                ? "Akan memotong hitungan uang fisik yang seharusnya ada di laci hari ini."
                : "Tidak memotong laci jualan (cocok untuk belanja pagi di pasar)."}
            </div>
          </div>
        </div>
      </main>

      <div className="sticky-footer">
        <button
          type="button"
          className="btn btn-primary btn-full"
          disabled={savingExp}
          onClick={handleSaveExpense}
        >
          {savingExp ? "Menyimpan..." : "Simpan Catatan Belanja"}
        </button>
      </div>
    </div>
  );
};
