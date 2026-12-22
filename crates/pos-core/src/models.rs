use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Product {
    pub id: String,
    pub name: String,
    pub price: i64,
    pub cost_price: Option<i64>,
    pub sort_order: i64,
    pub is_active: bool,
    pub created_at: String,
    pub updated_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpsertProductInput {
    pub id: Option<String>,
    pub name: String,
    pub price: i64,
    pub cost_price: Option<i64>,
    pub sort_order: Option<i64>,
    pub is_active: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BundleItem {
    pub product_id: String,
    pub qty: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BundlePreset {
    pub id: String,
    pub name: String,
    pub target_price: i64,
    pub items: Vec<BundleItem>,
    pub sort_order: i64,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Supply {
    pub id: String,
    pub group_name: String,
    pub label: String,
    pub unit_volume_ml: i64,
    pub carry_over: bool,
    pub is_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct UpsertSupplyInput {
    pub id: Option<String>,
    pub group_name: String,
    pub label: String,
    pub unit_volume_ml: i64,
    pub carry_over: bool,
    pub is_active: Option<bool>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DailySession {
    pub id: String,
    pub session_date: String,
    pub opened_at: String,
    pub closed_at: Option<String>,
    pub opening_cash: i64,
    pub actual_closing_cash: Option<i64>,
    pub status: String, // OPEN | CLOSED
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenSessionStockInput {
    pub product_id: String,
    pub initial_qty: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenSessionSupplyInput {
    pub supply_id: String,
    pub opening_qty: f64,
    pub backup_qty: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OpenSessionInput {
    pub session_date: String,
    pub opening_cash: i64,
    pub stocks: Vec<OpenSessionStockInput>,
    pub supplies: Vec<OpenSessionSupplyInput>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionStockView {
    pub id: String,
    pub session_id: String,
    pub product_id: String,
    pub product_name: String,
    pub price: i64,
    pub initial_qty: i64,
    pub restocked_qty: i64,
    pub sold_qty: i64,
    pub reduced_qty: i64,
    pub remaining_system_qty: i64,
    pub actual_remaining_qty: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SessionSupplyView {
    pub id: String,
    pub session_id: String,
    pub supply_id: String,
    pub group_name: String,
    pub label: String,
    pub unit_volume_ml: i64,
    pub carry_over: bool,
    pub opening_qty: f64,
    pub restocked_qty: f64,
    pub backup_qty: f64,
    pub closing_qty: Option<f64>,
    pub used_volume_ml: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloseStockOpnameInput {
    pub product_id: String,
    pub actual_remaining_qty: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloseSupplyOpnameInput {
    pub supply_id: String,
    pub closing_qty: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CloseSessionInput {
    pub actual_closing_cash: i64,
    pub stocks: Vec<CloseStockOpnameInput>,
    pub supplies: Vec<CloseSupplyOpnameInput>,
    pub notes: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CartItemInput {
    pub product_id: String,
    pub qty: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CreateTransactionInput {
    pub channel: String,                // WALK_IN | WHATSAPP
    pub customer_name: Option<String>,
    pub is_pending: bool,               // true for Pending WA (bayar nanti)
    pub payment_method: Option<String>, // CASH | QRIS
    pub discount_amount: i64,
    pub cash_received: Option<i64>,
    pub order_tags: Vec<String>,
    pub notes: Option<String>,
    pub items: Vec<CartItemInput>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct TransactionItem {
    pub id: String,
    pub transaction_id: String,
    pub product_id: String,
    pub product_name: String,
    pub unit_price: i64,
    pub unit_cost: Option<i64>,
    pub qty: i64,
    pub line_total: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Transaction {
    pub id: String,
    pub session_id: String,
    pub receipt_no: String,
    pub channel: String,
    pub customer_name: Option<String>,
    pub status: String, // PENDING | PAID | CANCELLED
    pub cancel_reason: Option<String>,
    pub payment_method: Option<String>,
    pub subtotal: i64,
    pub discount_amount: i64,
    pub total_amount: i64,
    pub cash_received: Option<i64>,
    pub change_amount: Option<i64>,
    pub order_tags: Vec<String>,
    pub notes: Option<String>,
    pub created_at: String,
    pub paid_at: Option<String>,
    pub items: Vec<TransactionItem>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecordExpenseInput {
    pub expense_date: String,
    pub category: String, // BAHAN_PRODUKSI | STOK_AWET | OPERASIONAL
    pub description: String,
    pub amount: i64,
    pub paid_from_cash_drawer: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Expense {
    pub id: String,
    pub session_id: Option<String>,
    pub expense_date: String,
    pub category: String,
    pub description: String,
    pub amount: i64,
    pub paid_from_cash_drawer: bool,
    pub created_at: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DailySummary {
    pub session: Option<DailySession>,
    pub total_revenue: i64,
    pub cash_revenue: i64,
    pub qris_revenue: i64,
    pub total_discount: i64,
    pub paid_tx_count: i64,
    pub pending_wa_count: i64,
    pub walk_in_count: i64,
    pub wa_count: i64,
    pub estimated_hpp_total: i64,
    pub estimated_hpp_profit: i64,
    pub total_expenses_today: i64,
    pub cash_drawer_expenses: i64,
    pub expected_cash_in_drawer: i64,
    pub peanut_sauce_used_ml: i64,
    pub work_duration_minutes: i64,
    pub suggestions: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MenuRankingItem {
    pub product_name: String,
    pub qty_sold: i64,
    pub revenue: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DayOfWeekStat {
    pub day_label: String, // Sen..Min
    pub is_weekend: bool,
    pub avg_revenue: i64,
    pub days_count: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PeriodSummary {
    pub start_date: String,
    pub end_date: String,
    pub open_days: i64,
    pub total_revenue: i64,
    pub cash_revenue: i64,
    pub qris_revenue: i64,
    pub total_expenses: i64,
    pub expense_bahan_produksi: i64,
    pub expense_stok_awet: i64,
    pub expense_operasional: i64,
    pub net_profit: i64,
    pub avg_daily_revenue: i64,
    pub paid_tx_count: i64,
    pub walk_in_count: i64,
    pub wa_count: i64,
    pub peanut_sauce_total_ml: i64,
    pub total_stock_shrinkage: i64,
    pub total_work_minutes: i64,
    pub avg_daily_work_minutes: i64,
    pub top_menus: Vec<MenuRankingItem>,
    pub weekday_stats: Vec<DayOfWeekStat>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AppSettings {
    pub shop_name: String,
    pub theme_mode: String, // DAY | NIGHT
    pub qris_image_path: Option<String>,
    pub logo_image_path: Option<String>,
    pub last_backup_at: Option<String>,
    pub sync_server_url: Option<String>,
    pub cash_presets: Vec<i64>,
    pub low_stock_threshold: i64,
    pub default_opening_stocks: std::collections::HashMap<String, i64>,
    pub default_opening_supplies: std::collections::HashMap<String, f64>,
    pub has_admin_pin: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DbHealthInfo {
    pub db_path: String,
    pub file_size_bytes: u64,
    pub total_transactions: i64,
    pub total_sessions: i64,
    pub last_backup_at: Option<String>,
    pub days_since_backup: Option<i64>,
    pub needs_weekly_backup: bool,
}
