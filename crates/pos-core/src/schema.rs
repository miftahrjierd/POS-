use chrono::Utc;
use rusqlite::{params, Connection};
use uuid::Uuid;

use crate::error::PosResult;

pub fn new_id() -> String {
    Uuid::now_v7().to_string()
}

pub fn now_iso() -> String {
    Utc::now().to_rfc3339()
}

pub fn init_schema(conn: &Connection) -> PosResult<()> {
    conn.execute_batch(
        r#"
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;
        PRAGMA synchronous = NORMAL;

        CREATE TABLE IF NOT EXISTS products (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            price INTEGER NOT NULL,
            cost_price INTEGER,
            sort_order INTEGER NOT NULL DEFAULT 0,
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT,
            synced_at TEXT
        );

        CREATE TABLE IF NOT EXISTS bundle_presets (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            target_price INTEGER NOT NULL,
            items_json TEXT NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0,
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT,
            synced_at TEXT
        );

        CREATE TABLE IF NOT EXISTS supplies (
            id TEXT PRIMARY KEY,
            group_name TEXT NOT NULL,
            label TEXT NOT NULL,
            unit_volume_ml INTEGER NOT NULL,
            carry_over INTEGER NOT NULL DEFAULT 0,
            is_active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT,
            synced_at TEXT
        );

        CREATE TABLE IF NOT EXISTS daily_sessions (
            id TEXT PRIMARY KEY,
            session_date TEXT NOT NULL,
            opened_at TEXT NOT NULL,
            closed_at TEXT,
            opening_cash INTEGER NOT NULL DEFAULT 0,
            actual_closing_cash INTEGER,
            status TEXT NOT NULL DEFAULT 'OPEN',
            notes TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT,
            synced_at TEXT
        );

        CREATE TABLE IF NOT EXISTS session_stocks (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL REFERENCES daily_sessions(id) ON DELETE CASCADE,
            product_id TEXT NOT NULL REFERENCES products(id),
            initial_qty INTEGER NOT NULL DEFAULT 0,
            restocked_qty INTEGER NOT NULL DEFAULT 0,
            sold_qty INTEGER NOT NULL DEFAULT 0,
            reduced_qty INTEGER NOT NULL DEFAULT 0,
            actual_remaining_qty INTEGER,
            notes TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT,
            synced_at TEXT,
            UNIQUE(session_id, product_id)
        );

        CREATE TABLE IF NOT EXISTS session_supplies (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL REFERENCES daily_sessions(id) ON DELETE CASCADE,
            supply_id TEXT NOT NULL REFERENCES supplies(id),
            opening_qty REAL NOT NULL DEFAULT 0.0,
            restocked_qty REAL NOT NULL DEFAULT 0.0,
            backup_qty REAL NOT NULL DEFAULT 0.0,
            closing_qty REAL,
            used_volume_ml INTEGER,
            notes TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT,
            synced_at TEXT,
            UNIQUE(session_id, supply_id)
        );

        CREATE TABLE IF NOT EXISTS stock_adjustments (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL REFERENCES daily_sessions(id) ON DELETE CASCADE,
            item_type TEXT NOT NULL, -- PRODUCT | SUPPLY
            item_id TEXT NOT NULL,
            qty_delta REAL NOT NULL,
            reason TEXT NOT NULL, -- RESTOCK | DAMAGED | BONUS | SELF_CONSUME
            notes TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT,
            synced_at TEXT
        );

        CREATE TABLE IF NOT EXISTS transactions (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL REFERENCES daily_sessions(id) ON DELETE CASCADE,
            receipt_no TEXT NOT NULL,
            channel TEXT NOT NULL DEFAULT 'WALK_IN', -- WALK_IN | WHATSAPP
            customer_name TEXT,
            status TEXT NOT NULL DEFAULT 'PAID', -- PENDING | PAID | CANCELLED
            cancel_reason TEXT,
            payment_method TEXT, -- CASH | QRIS
            subtotal INTEGER NOT NULL,
            discount_amount INTEGER NOT NULL DEFAULT 0,
            total_amount INTEGER NOT NULL,
            cash_received INTEGER,
            change_amount INTEGER,
            order_tags_json TEXT NOT NULL DEFAULT '[]',
            notes TEXT,
            paid_at TEXT,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT,
            synced_at TEXT
        );

        CREATE TABLE IF NOT EXISTS transaction_items (
            id TEXT PRIMARY KEY,
            transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,
            product_id TEXT NOT NULL REFERENCES products(id),
            product_name_snapshot TEXT NOT NULL,
            unit_price_snapshot INTEGER NOT NULL,
            unit_cost_snapshot INTEGER,
            qty INTEGER NOT NULL,
            line_total INTEGER NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT,
            synced_at TEXT
        );

        CREATE TABLE IF NOT EXISTS expenses (
            id TEXT PRIMARY KEY,
            session_id TEXT REFERENCES daily_sessions(id) ON DELETE SET NULL,
            expense_date TEXT NOT NULL,
            category TEXT NOT NULL, -- BAHAN_PRODUKSI | STOK_AWET | OPERASIONAL
            description TEXT NOT NULL,
            amount INTEGER NOT NULL,
            paid_from_cash_drawer INTEGER NOT NULL DEFAULT 0,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            deleted_at TEXT,
            synced_at TEXT
        );

        CREATE TABLE IF NOT EXISTS app_settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL,
            updated_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_tx_session ON transactions(session_id);
        CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status);
        CREATE INDEX IF NOT EXISTS idx_tx_created ON transactions(created_at);
        CREATE INDEX IF NOT EXISTS idx_exp_date ON expenses(expense_date);
        CREATE INDEX IF NOT EXISTS idx_sess_date ON daily_sessions(session_date);
        "#,
    )?;

    seed_defaults_if_empty(conn)?;
    Ok(())
}

fn seed_defaults_if_empty(conn: &Connection) -> PosResult<()> {
    let prod_count: i64 =
        conn.query_row("SELECT COUNT(*) FROM products", [], |row| row.get(0))?;
    let now = now_iso();

    if prod_count == 0 {
        let default_products = [
            ("siomay", "Siomay", 2000_i64, Some(1000_i64), 1),
            ("tahu-putih", "Tahu Putih", 2000, Some(900), 2),
            ("tahu-coklat", "Tahu Coklat", 2000, Some(900), 3),
            ("kentang", "Kentang", 2500, Some(1100), 4),
            ("telur", "Telur", 4000, Some(2400), 5),
            ("kol-pare", "Kol / Pare", 2000, Some(800), 6),
        ];

        for (id, name, price, cost, sort) in default_products {
            conn.execute(
                "INSERT INTO products (id, name, price, cost_price, sort_order, is_active, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?6)",
                params![id, name, price, cost, sort, now],
            )?;
        }

        let presets = [
            (
                "preset-10rb",
                "10rb Campur",
                10000_i64,
                r#"[{"product_id":"siomay","qty":2},{"product_id":"tahu-putih","qty":1},{"product_id":"tahu-coklat","qty":1},{"product_id":"kol-pare","qty":1}]"#,
                1,
            ),
            (
                "preset-15rb",
                "15rb Campur",
                15000,
                r#"[{"product_id":"siomay","qty":3},{"product_id":"tahu-putih","qty":1},{"product_id":"tahu-coklat","qty":1},{"product_id":"kentang","qty":1},{"product_id":"kol-pare","qty":1}]"#,
                2,
            ),
            (
                "preset-20rb",
                "20rb Campur",
                20000,
                r#"[{"product_id":"siomay","qty":4},{"product_id":"tahu-putih","qty":2},{"product_id":"tahu-coklat","qty":1},{"product_id":"telur","qty":1},{"product_id":"kol-pare","qty":1}]"#,
                3,
            ),
        ];

        for (id, name, price, json, sort) in presets {
            conn.execute(
                "INSERT INTO bundle_presets (id, name, target_price, items_json, sort_order, is_active, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?6)",
                params![id, name, price, json, sort, now],
            )?;
        }
    }

    let supply_count: i64 =
        conn.query_row("SELECT COUNT(*) FROM supplies", [], |row| row.get(0))?;
    if supply_count == 0 {
        let default_supplies = [
            ("bumbu-kacang-1l", "Bumbu Kacang", "Botol 1 Liter", 1000_i64, 0_i64),
            ("bumbu-kacang-besar", "Bumbu Kacang", "Botol Besar", 600_i64, 0_i64),
            ("bumbu-kacang-kecil", "Bumbu Kacang", "Botol Kecil", 300, 0),
            ("kecap-manis", "Kecap", "Botol Kecap", 600, 1),
            ("saos-sambal", "Saos", "Botol Saos", 500, 1),
        ];

        for (id, grp, lbl, ml, carry) in default_supplies {
            conn.execute(
                "INSERT INTO supplies (id, group_name, label, unit_volume_ml, carry_over, is_active, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, 1, ?6, ?6)",
                params![id, grp, lbl, ml, carry, now],
            )?;
        }
    } else {
        // Ensure existing databases also receive the 1 Liter (1000 ml) bottle option
        conn.execute(
            "INSERT OR IGNORE INTO supplies (id, group_name, label, unit_volume_ml, carry_over, is_active, created_at, updated_at)
             VALUES ('bumbu-kacang-1l', 'Bumbu Kacang', 'Botol 1 Liter', 1000, 0, 1, ?1, ?1)",
            params![now],
        )?;
    }

    let settings_defaults = [
        ("shop_name", "Siomay Uhuy"),
        ("theme_mode", "DAY"),
    ];
    for (k, v) in settings_defaults {
        conn.execute(
            "INSERT OR IGNORE INTO app_settings (key, value, updated_at) VALUES (?1, ?2, ?3)",
            params![k, v, now],
        )?;
    }

    Ok(())
}
