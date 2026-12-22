import { invoke } from "@tauri-apps/api/core";
import type {
  AppSettings,
  BundlePreset,
  CloseSessionInput,
  CreateTransactionInput,
  DailySession,
  DailySummary,
  DbHealthInfo,
  Expense,
  OpenSessionInput,
  PeriodSummary,
  Product,
  RecordExpenseInput,
  SessionStockView,
  SessionSupplyView,
  Supply,
  Transaction,
  UpsertProductInput,
  UpsertSupplyInput,
} from "./types";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export const api = {
  listProducts: (includeInactive = false) =>
    invoke<Product[]>("list_products", { includeInactive }),

  upsertProduct: (input: UpsertProductInput) =>
    invoke<Product>("upsert_product", { input }),

  deleteProduct: (id: string) => invoke<void>("delete_product", { id }),

  listPresets: () => invoke<BundlePreset[]>("list_presets"),

  savePreset: (preset: BundlePreset) =>
    invoke<BundlePreset>("save_preset", { preset }),

  deletePreset: (id: string) => invoke<void>("delete_preset", { id }),

  listSupplies: () => invoke<Supply[]>("list_supplies"),

  upsertSupply: (input: UpsertSupplyInput) =>
    invoke<Supply>("upsert_supply", { input }),

  deleteSupply: (id: string) => invoke<void>("delete_supply", { id }),

  getSettings: () => invoke<AppSettings>("get_settings"),

  setSetting: (key: string, value: string) =>
    invoke<void>("set_setting", { key, value }),

  deleteSetting: (key: string) => invoke<void>("delete_setting", { key }),

  getActiveSession: () => invoke<DailySession | null>("get_active_session"),

  getCarryOverSuggestions: () =>
    invoke<Record<string, number>>("get_carry_over_suggestions"),

  openSession: (input: OpenSessionInput) =>
    invoke<DailySession>("open_session", { input }),

  closeSession: (input: CloseSessionInput) =>
    invoke<DailySession>("close_session", { input }),

  cancelSession: (reason?: string | null) =>
    invoke<DailySession>("cancel_session", { reason: reason ?? null }),

  autoCloseSession: (note?: string | null) =>
    invoke<DailySession>("auto_close_session", { note: note ?? null }),

  getSessionStocks: (sessionId: string) =>
    invoke<SessionStockView[]>("get_session_stocks", { sessionId }),

  getSessionSupplies: (sessionId: string) =>
    invoke<SessionSupplyView[]>("get_session_supplies", { sessionId }),

  restockProduct: (productId: string, qtyAdd: number, notes?: string | null) =>
    invoke<void>("restock_product", {
      productId,
      qtyAdd,
      notes: notes ?? null,
    }),

  restockSupply: (supplyId: string, qtyAdd: number, notes?: string | null) =>
    invoke<void>("restock_supply", {
      supplyId,
      qtyAdd,
      notes: notes ?? null,
    }),

  reduceProductStock: (
    productId: string,
    qtyReduce: number,
    reason: string,
    notes?: string | null
  ) =>
    invoke<void>("reduce_product_stock", {
      productId,
      qtyReduce,
      reason,
      notes: notes ?? null,
    }),

  createTransaction: (input: CreateTransactionInput) =>
    invoke<Transaction>("create_transaction", { input }),

  markTransactionPaid: (
    txId: string,
    paymentMethod: "CASH" | "QRIS",
    cashReceived?: number | null
  ) =>
    invoke<Transaction>("mark_transaction_paid", {
      txId,
      paymentMethod,
      cashReceived: cashReceived ?? null,
    }),

  cancelTransaction: (txId: string, reason: string) =>
    invoke<Transaction>("cancel_transaction", { txId, reason }),

  listSessionTransactions: (sessionId: string) =>
    invoke<Transaction[]>("list_session_transactions", { sessionId }),

  formatWhatsappReceipt: (txId: string) =>
    invoke<string>("format_whatsapp_receipt", { txId }),

  recordExpense: (input: RecordExpenseInput) =>
    invoke<Expense>("record_expense", { input }),

  updateExpense: (id: string, input: RecordExpenseInput) =>
    invoke<Expense>("update_expense", { id, input }),

  deleteExpense: (id: string) =>
    invoke<void>("delete_expense", { id }),

  setAdminPin: (newPin: string | null) =>
    invoke<void>("set_admin_pin", { newPin }),

  verifyAdminPin: (pin: string) =>
    invoke<boolean>("verify_admin_pin", { pin }),

  listExpenses: (startDate: string, endDate: string) =>
    invoke<Expense[]>("list_expenses", { startDate, endDate }),

  getDailySummary: (date: string) =>
    invoke<DailySummary>("get_daily_summary", { date }),

  getPeriodSummary: (startDate: string, endDate: string) =>
    invoke<PeriodSummary>("get_period_summary", { startDate, endDate }),

  getDbHealth: () => invoke<DbHealthInfo>("get_db_health"),

  backupDatabase: () => invoke<string>("backup_database"),

  restoreDatabase: (backupPath: string) =>
    invoke<void>("restore_database", { backupPath }),

  exportCsv: (startDate: string, endDate: string) =>
    invoke<string>("export_csv", { startDate, endDate }),

  clearTestData: () => invoke<void>("clear_test_data"),
};

export function formatRupiah(amount: number): string {
  const neg = amount < 0;
  const abs = Math.abs(Math.round(amount));
  const formatted = abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${neg ? "-Rp " : "Rp "}${formatted}`;
}

export function todayIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function daysAgoIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function monthStartIso(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}-01`;
}

export function formatClock(isoString: string): string {
  if (!isoString) return "";
  const tIndex = isoString.indexOf("T");
  if (tIndex !== -1 && isoString.length >= tIndex + 6) {
    return isoString.slice(tIndex + 1, tIndex + 6);
  }
  return isoString.slice(0, 16);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function categoryLabel(category: string): string {
  switch (category) {
    case "BAHAN_PRODUKSI":
      return "Bahan Produksi";
    case "STOK_AWET":
      return "Stok Awet (> 1 Bln)";
    case "OPERASIONAL":
      return "Operasional";
    default:
      return category;
  }
}

export function formatLiters(ml: number): string {
  return `${(ml / 1000).toFixed(2)} L`;
}

export function formatDurationMinutes(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hours === 0) return `${rem} menit`;
  if (rem === 0) return `${hours} jam`;
  return `${hours} jam ${rem} mnt`;
}

export function formatLocalClock(isoString: string): string {
  if (!isoString) return "";
  const d = new Date(isoString);
  if (Number.isNaN(d.getTime())) return formatClock(isoString);
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return `${hh}:${mm}`;
}

export function calcElapsedMinutes(openedAtIso: string): number {
  const start = new Date(openedAtIso).getTime();
  if (Number.isNaN(start)) return 0;
  return Math.max(0, Math.floor((Date.now() - start) / 60000));
}
