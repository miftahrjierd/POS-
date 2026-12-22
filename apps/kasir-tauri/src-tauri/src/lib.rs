use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::Mutex;

use chrono::Local;
use pos_core::*;
use tauri::{Manager, State};

pub struct AppState {
    pub db: Mutex<PosDb>,
    pub backup_dir: PathBuf,
}

fn map_err(e: PosError) -> String {
    e.to_string()
}

#[tauri::command]
fn list_products(state: State<'_, AppState>, include_inactive: bool) -> Result<Vec<Product>, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.list_products(include_inactive).map_err(map_err)
}

#[tauri::command]
fn upsert_product(state: State<'_, AppState>, input: UpsertProductInput) -> Result<Product, String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.upsert_product(input).map_err(map_err)
}

#[tauri::command]
fn delete_product(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.delete_product(&id).map_err(map_err)
}

#[tauri::command]
fn list_presets(state: State<'_, AppState>) -> Result<Vec<BundlePreset>, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.list_presets().map_err(map_err)
}

#[tauri::command]
fn save_preset(state: State<'_, AppState>, preset: BundlePreset) -> Result<BundlePreset, String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.save_preset(preset).map_err(map_err)
}

#[tauri::command]
fn delete_preset(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.delete_preset(&id).map_err(map_err)
}

#[tauri::command]
fn list_supplies(state: State<'_, AppState>) -> Result<Vec<Supply>, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.list_supplies().map_err(map_err)
}

#[tauri::command]
fn upsert_supply(state: State<'_, AppState>, input: UpsertSupplyInput) -> Result<Supply, String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.upsert_supply(input).map_err(map_err)
}

#[tauri::command]
fn delete_supply(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.delete_supply(&id).map_err(map_err)
}

#[tauri::command]
fn get_settings(state: State<'_, AppState>) -> Result<AppSettings, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.get_settings().map_err(map_err)
}

#[tauri::command]
fn set_setting(state: State<'_, AppState>, key: String, value: String) -> Result<(), String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.set_setting(&key, &value).map_err(map_err)
}

#[tauri::command]
fn delete_setting(state: State<'_, AppState>, key: String) -> Result<(), String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.delete_setting(&key).map_err(map_err)
}

#[tauri::command]
fn get_active_session(state: State<'_, AppState>) -> Result<Option<DailySession>, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.get_active_session().map_err(map_err)
}

#[tauri::command]
fn get_carry_over_suggestions(state: State<'_, AppState>) -> Result<HashMap<String, f64>, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.get_carry_over_suggestions().map_err(map_err)
}

#[tauri::command]
fn open_session(state: State<'_, AppState>, input: OpenSessionInput) -> Result<DailySession, String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.open_session(input).map_err(map_err)
}

#[tauri::command]
fn close_session(state: State<'_, AppState>, input: CloseSessionInput) -> Result<DailySession, String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.close_session(input).map_err(map_err)
}

#[tauri::command]
fn cancel_session(state: State<'_, AppState>, reason: Option<String>) -> Result<DailySession, String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.cancel_session(reason).map_err(map_err)
}

#[tauri::command]
fn auto_close_session(state: State<'_, AppState>, note: Option<String>) -> Result<DailySession, String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.auto_close_session(note).map_err(map_err)
}

#[tauri::command]
fn get_session_stocks(state: State<'_, AppState>, session_id: String) -> Result<Vec<SessionStockView>, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.get_session_stocks(&session_id).map_err(map_err)
}

#[tauri::command]
fn get_session_supplies(state: State<'_, AppState>, session_id: String) -> Result<Vec<SessionSupplyView>, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.get_session_supplies(&session_id).map_err(map_err)
}

#[tauri::command]
fn restock_product(state: State<'_, AppState>, product_id: String, qty_add: i64, notes: Option<String>) -> Result<(), String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.restock_product(&product_id, qty_add, notes).map_err(map_err)
}

#[tauri::command]
fn restock_supply(state: State<'_, AppState>, supply_id: String, qty_add: f64, notes: Option<String>) -> Result<(), String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.restock_supply(&supply_id, qty_add, notes).map_err(map_err)
}

#[tauri::command]
fn reduce_product_stock(
    state: State<'_, AppState>,
    product_id: String,
    qty_reduce: i64,
    reason: String,
    notes: Option<String>,
) -> Result<(), String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.reduce_product_stock(&product_id, qty_reduce, &reason, notes).map_err(map_err)
}

#[tauri::command]
fn create_transaction(state: State<'_, AppState>, input: CreateTransactionInput) -> Result<Transaction, String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.create_transaction(input).map_err(map_err)
}

#[tauri::command]
fn mark_transaction_paid(
    state: State<'_, AppState>,
    tx_id: String,
    payment_method: String,
    cash_received: Option<i64>,
) -> Result<Transaction, String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.mark_transaction_paid(&tx_id, &payment_method, cash_received).map_err(map_err)
}

#[tauri::command]
fn cancel_transaction(state: State<'_, AppState>, tx_id: String, reason: String) -> Result<Transaction, String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.cancel_transaction(&tx_id, &reason).map_err(map_err)
}

#[tauri::command]
fn list_session_transactions(state: State<'_, AppState>, session_id: String) -> Result<Vec<Transaction>, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.list_session_transactions(&session_id).map_err(map_err)
}

#[tauri::command]
fn format_whatsapp_receipt(state: State<'_, AppState>, tx_id: String) -> Result<String, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.format_whatsapp_receipt(&tx_id).map_err(map_err)
}

#[tauri::command]
fn record_expense(state: State<'_, AppState>, input: RecordExpenseInput) -> Result<Expense, String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.record_expense(input).map_err(map_err)
}

#[tauri::command]
fn update_expense(state: State<'_, AppState>, id: String, input: RecordExpenseInput) -> Result<Expense, String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.update_expense(&id, input).map_err(map_err)
}

#[tauri::command]
fn delete_expense(state: State<'_, AppState>, id: String) -> Result<(), String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.delete_expense(&id).map_err(map_err)
}

#[tauri::command]
fn set_admin_pin(state: State<'_, AppState>, new_pin: Option<String>) -> Result<(), String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.set_admin_pin(new_pin.as_deref()).map_err(map_err)
}

#[tauri::command]
fn verify_admin_pin(state: State<'_, AppState>, pin: String) -> Result<bool, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.verify_admin_pin(&pin).map_err(map_err)
}

#[tauri::command]
fn list_expenses(state: State<'_, AppState>, start_date: String, end_date: String) -> Result<Vec<Expense>, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.list_expenses(&start_date, &end_date).map_err(map_err)
}

#[tauri::command]
fn get_daily_summary(state: State<'_, AppState>, date: String) -> Result<DailySummary, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.get_daily_summary(&date).map_err(map_err)
}

#[tauri::command]
fn get_period_summary(state: State<'_, AppState>, start_date: String, end_date: String) -> Result<PeriodSummary, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.get_period_summary(&start_date, &end_date).map_err(map_err)
}

#[tauri::command]
fn get_db_health(state: State<'_, AppState>) -> Result<DbHealthInfo, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.get_db_health().map_err(map_err)
}

#[tauri::command]
fn backup_database(state: State<'_, AppState>) -> Result<String, String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    let stamp = Local::now().format("%Y%m%d_%H%M%S");
    let dest = state.backup_dir.join(format!("siomay_uhuy_backup_{stamp}.db"));
    let saved = db.backup_to_file(&dest).map_err(map_err)?;
    Ok(saved.to_string_lossy().to_string())
}

#[tauri::command]
fn restore_database(state: State<'_, AppState>, backup_path: String) -> Result<(), String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.restore_from_file(&backup_path).map_err(map_err)
}

#[tauri::command]
fn export_csv(state: State<'_, AppState>, start_date: String, end_date: String) -> Result<String, String> {
    let db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    let csv = db.export_transactions_csv(&start_date, &end_date).map_err(map_err)?;
    let stamp = Local::now().format("%Y%m%d_%H%M%S");
    std::fs::create_dir_all(&state.backup_dir).map_err(|e| e.to_string())?;
    let dest = state.backup_dir.join(format!("laporan_siomay_uhuy_{stamp}.csv"));
    std::fs::write(&dest, csv).map_err(|e| e.to_string())?;
    Ok(dest.to_string_lossy().to_string())
}

#[tauri::command]
fn clear_test_data(state: State<'_, AppState>) -> Result<(), String> {
    let mut db = state.db.lock().map_err(|_| "DB lock error".to_string())?;
    db.clear_test_data().map_err(map_err)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .setup(|app| {
            let data_dir = app
                .path()
                .app_data_dir()
                .expect("failed to resolve app_data_dir");
            std::fs::create_dir_all(&data_dir)?;
            let db_path = data_dir.join("siomay_uhuy.db");
            let backup_dir = data_dir.join("backups");
            let db = PosDb::open(&db_path).expect("failed to open siomay_uhuy.db");
            app.manage(AppState {
                db: Mutex::new(db),
                backup_dir,
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            list_products,
            upsert_product,
            delete_product,
            list_presets,
            save_preset,
            delete_preset,
            list_supplies,
            upsert_supply,
            delete_supply,
            get_settings,
            set_setting,
            delete_setting,
            get_active_session,
            get_carry_over_suggestions,
            open_session,
            close_session,
            cancel_session,
            auto_close_session,
            get_session_stocks,
            get_session_supplies,
            restock_product,
            restock_supply,
            reduce_product_stock,
            create_transaction,
            mark_transaction_paid,
            cancel_transaction,
            list_session_transactions,
            format_whatsapp_receipt,
            record_expense,
            update_expense,
            delete_expense,
            set_admin_pin,
            verify_admin_pin,
            list_expenses,
            get_daily_summary,
            get_period_summary,
            get_db_health,
            backup_database,
            restore_database,
            export_csv,
            clear_test_data,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Siomay Uhuy POS");
}
