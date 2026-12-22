export interface Product {
  id: string;
  name: string;
  price: number;
  cost_price: number | null;
  sort_order: number;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface UpsertProductInput {
  id?: string | null;
  name: string;
  price: number;
  cost_price?: number | null;
  sort_order?: number | null;
  is_active?: boolean | null;
}

export interface BundleItem {
  product_id: string;
  qty: number;
}

export interface BundlePreset {
  id: string;
  name: string;
  target_price: number;
  items: BundleItem[];
  sort_order: number;
  is_active: boolean;
}

export interface Supply {
  id: string;
  group_name: string;
  label: string;
  unit_volume_ml: number;
  carry_over: boolean;
  is_active: boolean;
}

export interface UpsertSupplyInput {
  id?: string | null;
  group_name: string;
  label: string;
  unit_volume_ml: number;
  carry_over: boolean;
  is_active?: boolean | null;
}

export interface DailySession {
  id: string;
  session_date: string;
  opened_at: string;
  closed_at: string | null;
  opening_cash: number;
  actual_closing_cash: number | null;
  status: "OPEN" | "CLOSED" | string;
  notes: string | null;
}

export interface OpenSessionStockInput {
  product_id: string;
  initial_qty: number;
}

export interface OpenSessionSupplyInput {
  supply_id: string;
  opening_qty: number;
  backup_qty: number;
}

export interface OpenSessionInput {
  session_date: string;
  opening_cash: number;
  stocks: OpenSessionStockInput[];
  supplies: OpenSessionSupplyInput[];
  notes: string | null;
}

export interface SessionStockView {
  id: string;
  session_id: string;
  product_id: string;
  product_name: string;
  price: number;
  initial_qty: number;
  restocked_qty: number;
  sold_qty: number;
  reduced_qty: number;
  remaining_system_qty: number;
  actual_remaining_qty: number | null;
}

export interface SessionSupplyView {
  id: string;
  session_id: string;
  supply_id: string;
  group_name: string;
  label: string;
  unit_volume_ml: number;
  carry_over: boolean;
  opening_qty: number;
  restocked_qty: number;
  backup_qty: number;
  closing_qty: number | null;
  used_volume_ml: number | null;
}

export interface CloseStockOpnameInput {
  product_id: string;
  actual_remaining_qty: number;
}

export interface CloseSupplyOpnameInput {
  supply_id: string;
  closing_qty: number;
}

export interface CloseSessionInput {
  actual_closing_cash: number;
  stocks: CloseStockOpnameInput[];
  supplies: CloseSupplyOpnameInput[];
  notes: string | null;
}

export interface CartItemInput {
  product_id: string;
  qty: number;
}

export interface CreateTransactionInput {
  channel: "WALK_IN" | "WHATSAPP";
  customer_name: string | null;
  is_pending: boolean;
  payment_method: "CASH" | "QRIS" | null;
  discount_amount: number;
  cash_received: number | null;
  order_tags: string[];
  notes: string | null;
  items: CartItemInput[];
}

export interface TransactionItem {
  id: string;
  transaction_id: string;
  product_id: string;
  product_name: string;
  unit_price: number;
  unit_cost: number | null;
  qty: number;
  line_total: number;
}

export interface Transaction {
  id: string;
  session_id: string;
  receipt_no: string;
  channel: "WALK_IN" | "WHATSAPP" | string;
  customer_name: string | null;
  status: "PENDING" | "PAID" | "CANCELLED" | string;
  cancel_reason: string | null;
  payment_method: "CASH" | "QRIS" | null;
  subtotal: number;
  discount_amount: number;
  total_amount: number;
  cash_received: number | null;
  change_amount: number | null;
  order_tags: string[];
  notes: string | null;
  created_at: string;
  paid_at: string | null;
  items: TransactionItem[];
}

export type ExpenseCategory = "BAHAN_PRODUKSI" | "STOK_AWET" | "OPERASIONAL";

export interface RecordExpenseInput {
  expense_date: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  paid_from_cash_drawer: boolean;
}

export interface Expense {
  id: string;
  session_id: string | null;
  expense_date: string;
  category: ExpenseCategory | string;
  description: string;
  amount: number;
  paid_from_cash_drawer: boolean;
  created_at: string;
}

export interface DailySummary {
  session: DailySession | null;
  total_revenue: number;
  cash_revenue: number;
  qris_revenue: number;
  total_discount: number;
  paid_tx_count: number;
  pending_wa_count: number;
  walk_in_count: number;
  wa_count: number;
  estimated_hpp_total: number;
  estimated_hpp_profit: number;
  total_expenses_today: number;
  cash_drawer_expenses: number;
  expected_cash_in_drawer: number;
  peanut_sauce_used_ml: number;
  work_duration_minutes: number;
  suggestions: string[];
}

export interface MenuRankingItem {
  product_name: string;
  qty_sold: number;
  revenue: number;
}

export interface DayOfWeekStat {
  day_label: string;
  is_weekend: boolean;
  avg_revenue: number;
  days_count: number;
}

export interface PeriodSummary {
  start_date: string;
  end_date: string;
  open_days: number;
  total_revenue: number;
  cash_revenue: number;
  qris_revenue: number;
  total_expenses: number;
  expense_bahan_produksi: number;
  expense_stok_awet: number;
  expense_operasional: number;
  net_profit: number;
  avg_daily_revenue: number;
  paid_tx_count: number;
  walk_in_count: number;
  wa_count: number;
  peanut_sauce_total_ml: number;
  total_stock_shrinkage: number;
  total_work_minutes: number;
  avg_daily_work_minutes: number;
  top_menus: MenuRankingItem[];
  weekday_stats: DayOfWeekStat[];
}

export interface AppSettings {
  shop_name: string;
  theme_mode: "DAY" | "NIGHT" | string;
  qris_image_path: string | null;
  logo_image_path: string | null;
  last_backup_at: string | null;
  sync_server_url: string | null;
  cash_presets: number[];
  low_stock_threshold: number;
  default_opening_stocks: Record<string, number>;
  default_opening_supplies: Record<string, number>;
  has_admin_pin: boolean;
}

export interface DbHealthInfo {
  db_path: string;
  file_size_bytes: number;
  total_transactions: number;
  total_sessions: number;
  last_backup_at: string | null;
  days_since_backup: number | null;
  needs_weekly_backup: boolean;
}
