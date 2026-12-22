use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::time::Duration;

use chrono::{DateTime, Datelike, NaiveDate, Utc};
use rusqlite::{backup::Backup, params, Connection, OptionalExtension};

use crate::error::{PosError, PosResult};
use crate::models::*;
use crate::schema::{init_schema, new_id, now_iso};

pub struct PosDb {
    conn: Connection,
    db_path: PathBuf,
}

impl PosDb {
    pub fn open<P: AsRef<Path>>(path: P) -> PosResult<Self> {
        let db_path = path.as_ref().to_path_buf();
        if let Some(parent) = db_path.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent)?;
            }
        }
        let conn = Connection::open(&db_path)?;
        init_schema(&conn)?;
        Ok(Self { conn, db_path })
    }

    pub fn open_in_memory() -> PosResult<Self> {
        let conn = Connection::open_in_memory()?;
        init_schema(&conn)?;
        Ok(Self {
            conn,
            db_path: PathBuf::from(":memory:"),
        })
    }

    pub fn db_path(&self) -> &Path {
        &self.db_path
    }

    // =========================================================================
    // MASTER DATA: PRODUCTS, PRESETS, SUPPLIES, SETTINGS
    // =========================================================================

    pub fn list_products(&self, include_inactive: bool) -> PosResult<Vec<Product>> {
        let sql = if include_inactive {
            "SELECT id, name, price, cost_price, sort_order, is_active, created_at, updated_at
             FROM products WHERE deleted_at IS NULL ORDER BY sort_order ASC, name ASC"
        } else {
            "SELECT id, name, price, cost_price, sort_order, is_active, created_at, updated_at
             FROM products WHERE deleted_at IS NULL AND is_active = 1 ORDER BY sort_order ASC, name ASC"
        };
        let mut stmt = self.conn.prepare(sql)?;
        let rows = stmt
            .query_map([], |r| {
                Ok(Product {
                    id: r.get(0)?,
                    name: r.get(1)?,
                    price: r.get(2)?,
                    cost_price: r.get(3)?,
                    sort_order: r.get(4)?,
                    is_active: r.get::<_, i64>(5)? != 0,
                    created_at: r.get(6)?,
                    updated_at: r.get(7)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn upsert_product(&mut self, input: UpsertProductInput) -> PosResult<Product> {
        let name = input.name.trim();
        if name.is_empty() {
            return Err(PosError::InvalidInput("Nama menu tidak boleh kosong".into()));
        }
        if name.chars().count() > 80 {
            return Err(PosError::InvalidInput("Nama menu maksimal 80 karakter".into()));
        }
        if input.price < 0 {
            return Err(PosError::InvalidInput("Harga tidak boleh negatif".into()));
        }
        let now = now_iso();
        let is_active = if input.is_active.unwrap_or(true) { 1 } else { 0 };
        let sort_order = input.sort_order.unwrap_or(99);

        if let Some(id) = input.id {
            let changed = self.conn.execute(
                "UPDATE products SET name = ?1, price = ?2, cost_price = ?3, sort_order = ?4,
                 is_active = ?5, updated_at = ?6, synced_at = NULL WHERE id = ?7",
                params![
                    input.name.trim(),
                    input.price,
                    input.cost_price,
                    sort_order,
                    is_active,
                    now,
                    id
                ],
            )?;
            if changed == 0 {
                return Err(PosError::NotFound(format!("Menu {id}")));
            }
            return self.get_product(&id);
        }

        let id = new_id();
        self.conn.execute(
            "INSERT INTO products (id, name, price, cost_price, sort_order, is_active, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)",
            params![
                id,
                input.name.trim(),
                input.price,
                input.cost_price,
                sort_order,
                is_active,
                now
            ],
        )?;
        self.get_product(&id)
    }

    pub fn delete_product(&mut self, id: &str) -> PosResult<()> {
        let now = now_iso();
        let changed = self.conn.execute(
            "UPDATE products SET deleted_at = ?1, is_active = 0, updated_at = ?1, synced_at = NULL
             WHERE id = ?2 AND deleted_at IS NULL",
            params![now, id],
        )?;
        if changed == 0 {
            return Err(PosError::NotFound(format!("Menu {id}")));
        }
        Ok(())
    }

    fn get_product(&self, id: &str) -> PosResult<Product> {
        self.conn
            .query_row(
                "SELECT id, name, price, cost_price, sort_order, is_active, created_at, updated_at
                 FROM products WHERE id = ?1",
                params![id],
                |r| {
                    Ok(Product {
                        id: r.get(0)?,
                        name: r.get(1)?,
                        price: r.get(2)?,
                        cost_price: r.get(3)?,
                        sort_order: r.get(4)?,
                        is_active: r.get::<_, i64>(5)? != 0,
                        created_at: r.get(6)?,
                        updated_at: r.get(7)?,
                    })
                },
            )
            .optional()?
            .ok_or_else(|| PosError::NotFound(format!("Menu {id}")))
    }

    pub fn list_presets(&self) -> PosResult<Vec<BundlePreset>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, name, target_price, items_json, sort_order, is_active
             FROM bundle_presets WHERE deleted_at IS NULL AND is_active = 1 ORDER BY sort_order ASC",
        )?;
        let rows = stmt.query_map([], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, i64>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, i64>(4)?,
                r.get::<_, i64>(5)? != 0,
            ))
        })?;

        let mut presets = Vec::new();
        for row in rows {
            let (id, name, target_price, items_json, sort_order, is_active) = row?;
            let items: Vec<BundleItem> = serde_json::from_str(&items_json)?;
            presets.push(BundlePreset {
                id,
                name,
                target_price,
                items,
                sort_order,
                is_active,
            });
        }
        Ok(presets)
    }

    pub fn save_preset(&mut self, preset: BundlePreset) -> PosResult<BundlePreset> {
        let now = now_iso();
        let items_json = serde_json::to_string(&preset.items)?;
        let id = if preset.id.trim().is_empty() {
            new_id()
        } else {
            preset.id.clone()
        };
        let active = if preset.is_active { 1 } else { 0 };
        self.conn.execute(
            "INSERT INTO bundle_presets (id, name, target_price, items_json, sort_order, is_active, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
             ON CONFLICT(id) DO UPDATE SET
               name = excluded.name,
               target_price = excluded.target_price,
               items_json = excluded.items_json,
               sort_order = excluded.sort_order,
               is_active = excluded.is_active,
               updated_at = excluded.updated_at,
               synced_at = NULL",
            params![id, preset.name, preset.target_price, items_json, preset.sort_order, active, now],
        )?;
        Ok(BundlePreset { id, ..preset })
    }

    pub fn delete_preset(&mut self, id: &str) -> PosResult<()> {
        let now = now_iso();
        let changed = self.conn.execute(
            "UPDATE bundle_presets SET deleted_at = ?1, is_active = 0, updated_at = ?1, synced_at = NULL
             WHERE id = ?2 AND deleted_at IS NULL",
            params![now, id],
        )?;
        if changed == 0 {
            return Err(PosError::NotFound(format!("Paket {id}")));
        }
        Ok(())
    }

    pub fn list_supplies(&self) -> PosResult<Vec<Supply>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, group_name, label, unit_volume_ml, carry_over, is_active
             FROM supplies WHERE deleted_at IS NULL AND is_active = 1 ORDER BY group_name ASC, unit_volume_ml DESC",
        )?;
        let rows = stmt
            .query_map([], |r| {
                Ok(Supply {
                    id: r.get(0)?,
                    group_name: r.get(1)?,
                    label: r.get(2)?,
                    unit_volume_ml: r.get(3)?,
                    carry_over: r.get::<_, i64>(4)? != 0,
                    is_active: r.get::<_, i64>(5)? != 0,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn upsert_supply(&mut self, input: UpsertSupplyInput) -> PosResult<Supply> {
        if input.unit_volume_ml <= 0 {
            return Err(PosError::InvalidInput("Volume botol (ml) harus lebih dari 0".into()));
        }
        let now = now_iso();
        let carry = if input.carry_over { 1 } else { 0 };
        let active = if input.is_active.unwrap_or(true) { 1 } else { 0 };
        let id = input.id.unwrap_or_else(new_id);

        self.conn.execute(
            "INSERT INTO supplies (id, group_name, label, unit_volume_ml, carry_over, is_active, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?7)
             ON CONFLICT(id) DO UPDATE SET
               group_name = excluded.group_name,
               label = excluded.label,
               unit_volume_ml = excluded.unit_volume_ml,
               carry_over = excluded.carry_over,
               is_active = excluded.is_active,
               updated_at = excluded.updated_at,
               synced_at = NULL",
            params![
                id,
                input.group_name.trim(),
                input.label.trim(),
                input.unit_volume_ml,
                carry,
                active,
                now
            ],
        )?;

        Ok(Supply {
            id,
            group_name: input.group_name.trim().to_string(),
            label: input.label.trim().to_string(),
            unit_volume_ml: input.unit_volume_ml,
            carry_over: input.carry_over,
            is_active: active != 0,
        })
    }

    pub fn delete_supply(&mut self, id: &str) -> PosResult<()> {
        let now = now_iso();
        let changed = self.conn.execute(
            "UPDATE supplies SET deleted_at = ?1, is_active = 0, updated_at = ?1, synced_at = NULL
             WHERE id = ?2 AND deleted_at IS NULL",
            params![now, id],
        )?;
        if changed == 0 {
            return Err(PosError::NotFound(format!("Botol {id}")));
        }
        Ok(())
    }

    pub fn get_settings(&self) -> PosResult<AppSettings> {
        let get = |k: &str| -> PosResult<Option<String>> {
            Ok(self
                .conn
                .query_row(
                    "SELECT value FROM app_settings WHERE key = ?1",
                    params![k],
                    |r| r.get(0),
                )
                .optional()?)
        };
        let default_cash_presets = vec![10_000, 15_000, 20_000, 25_000, 30_000, 50_000, 100_000];
        let cash_presets = get("cash_presets")?
            .and_then(|raw| serde_json::from_str::<Vec<i64>>(&raw).ok())
            .map(|mut list| {
                list.retain(|&v| v > 0);
                list.sort_unstable();
                list.dedup();
                list
            })
            .filter(|list| !list.is_empty())
            .unwrap_or(default_cash_presets);

        let low_stock_threshold = get("low_stock_threshold")?
            .and_then(|raw| raw.trim().parse::<i64>().ok())
            .map(|v| v.clamp(0, 999))
            .unwrap_or(5);

        let default_opening_stocks = get("default_opening_stocks")?
            .and_then(|raw| serde_json::from_str::<HashMap<String, i64>>(&raw).ok())
            .map(|map| {
                map.into_iter()
                    .map(|(k, v)| (k, v.max(0)))
                    .collect::<HashMap<String, i64>>()
            })
            .unwrap_or_default();

        let default_opening_supplies = get("default_opening_supplies")?
            .and_then(|raw| serde_json::from_str::<HashMap<String, f64>>(&raw).ok())
            .map(|map| {
                map.into_iter()
                    .filter(|(_, v)| v.is_finite() && *v >= 0.0)
                    .collect::<HashMap<String, f64>>()
            })
            .unwrap_or_default();

        let has_admin_pin = get("admin_pin_hash")?
            .map(|v| !v.trim().is_empty())
            .unwrap_or(false);

        Ok(AppSettings {
            shop_name: get("shop_name")?.unwrap_or_else(|| "Siomay Uhuy".to_string()),
            theme_mode: get("theme_mode")?.unwrap_or_else(|| "DAY".to_string()),
            qris_image_path: get("qris_image_path")?,
            logo_image_path: get("logo_image_path")?,
            last_backup_at: get("last_backup_at")?,
            sync_server_url: get("sync_server_url")?,
            cash_presets,
            low_stock_threshold,
            default_opening_stocks,
            default_opening_supplies,
            has_admin_pin,
        })
    }

    pub fn set_setting(&mut self, key: &str, value: &str) -> PosResult<()> {
        let k = key.trim();
        if k.is_empty() || k.len() > 64 {
            return Err(PosError::InvalidInput("Kunci pengaturan tidak valid".into()));
        }
        let max_len = if matches!(k, "logo_image_path" | "qris_image_path") {
            4 * 1024 * 1024 // 4 MB max base64 image
        } else {
            16 * 1024 // 16 KB max text/JSON setting
        };
        if value.len() > max_len {
            return Err(PosError::InvalidInput("Nilai pengaturan melebihi batas ukuran".into()));
        }
        let now = now_iso();
        self.conn.execute(
            "INSERT INTO app_settings (key, value, updated_at) VALUES (?1, ?2, ?3)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
            params![k, value, now],
        )?;
        Ok(())
    }

    pub fn delete_setting(&mut self, key: &str) -> PosResult<()> {
        let k = key.trim();
        if k.is_empty() || k.len() > 64 {
            return Err(PosError::InvalidInput("Kunci pengaturan tidak valid".into()));
        }
        self.conn
            .execute("DELETE FROM app_settings WHERE key = ?1", params![k])?;
        Ok(())
    }

    pub fn set_admin_pin(&mut self, new_pin: Option<&str>) -> PosResult<()> {
        let now = now_iso();
        match new_pin {
            None | Some("") => {
                self.conn.execute(
                    "DELETE FROM app_settings WHERE key = 'admin_pin_hash'",
                    [],
                )?;
                Ok(())
            }
            Some(pin) => {
                let trimmed = pin.trim();
                if trimmed.len() != 4 || !trimmed.chars().all(|c| c.is_ascii_digit()) {
                    return Err(PosError::InvalidInput(
                        "PIN pengaman harus tepat 4 angka (0-9)".into(),
                    ));
                }
                let salt = new_id();
                let digest = sha256_hex(format!("{salt}:{trimmed}").as_bytes());
                let stored = format!("{salt}${digest}");
                self.conn.execute(
                    "INSERT INTO app_settings (key, value, updated_at) VALUES ('admin_pin_hash', ?1, ?2)
                     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at",
                    params![stored, now],
                )?;
                Ok(())
            }
        }
    }

    pub fn verify_admin_pin(&self, pin: &str) -> PosResult<bool> {
        let stored: Option<String> = self
            .conn
            .query_row(
                "SELECT value FROM app_settings WHERE key = 'admin_pin_hash'",
                [],
                |r| r.get(0),
            )
            .optional()?;
        let Some(stored) = stored else {
            return Ok(true);
        };
        let Some((salt, expected_hex)) = stored.split_once('$') else {
            return Ok(false);
        };
        let candidate = sha256_hex(format!("{salt}:{}", pin.trim()).as_bytes());
        Ok(constant_time_eq(candidate.as_bytes(), expected_hex.as_bytes()))
    }

    // =========================================================================
    // SESSIONS (BUKA LAPAK / TUTUP LAPAK) & CARRY-OVER BUMBU
    // =========================================================================

    pub fn get_active_session(&self) -> PosResult<Option<DailySession>> {
        let row = self
            .conn
            .query_row(
                "SELECT id, session_date, opened_at, closed_at, opening_cash, actual_closing_cash, status, notes
                 FROM daily_sessions WHERE status = 'OPEN' AND deleted_at IS NULL
                 ORDER BY opened_at DESC LIMIT 1",
                [],
                |r| {
                    Ok(DailySession {
                        id: r.get(0)?,
                        session_date: r.get(1)?,
                        opened_at: r.get(2)?,
                        closed_at: r.get(3)?,
                        opening_cash: r.get(4)?,
                        actual_closing_cash: r.get(5)?,
                        status: r.get(6)?,
                        notes: r.get(7)?,
                    })
                },
            )
            .optional()?;
        Ok(row)
    }

    /// Returns suggested carry-over bottle quantities from the most recent CLOSED session
    /// for supplies marked with `carry_over = true` (e.g., Kecap & Saos).
    pub fn get_carry_over_suggestions(&self) -> PosResult<HashMap<String, f64>> {
        let mut map = HashMap::new();
        let last_session_id: Option<String> = self
            .conn
            .query_row(
                "SELECT id FROM daily_sessions WHERE status = 'CLOSED' AND deleted_at IS NULL
                 ORDER BY closed_at DESC LIMIT 1",
                [],
                |r| r.get(0),
            )
            .optional()?;

        if let Some(sid) = last_session_id {
            let mut stmt = self.conn.prepare(
                "SELECT ss.supply_id, ss.closing_qty
                 FROM session_supplies ss
                 JOIN supplies s ON s.id = ss.supply_id
                 WHERE ss.session_id = ?1 AND s.carry_over = 1 AND ss.closing_qty IS NOT NULL",
            )?;
            let rows = stmt.query_map(params![sid], |r| {
                Ok((r.get::<_, String>(0)?, r.get::<_, f64>(1)?))
            })?;
            for row in rows {
                let (supply_id, qty) = row?;
                map.insert(supply_id, qty);
            }
        }
        Ok(map)
    }

    pub fn open_session(&mut self, input: OpenSessionInput) -> PosResult<DailySession> {
        if self.get_active_session()?.is_some() {
            return Err(PosError::SessionAlreadyOpen);
        }
        let now = now_iso();
        let session_id = new_id();
        let tx = self.conn.transaction()?;

        tx.execute(
            "INSERT INTO daily_sessions (id, session_date, opened_at, opening_cash, status, notes, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, 'OPEN', ?5, ?3, ?3)",
            params![session_id, input.session_date, now, input.opening_cash, input.notes],
        )?;

        for st in &input.stocks {
            tx.execute(
                "INSERT INTO session_stocks (id, session_id, product_id, initial_qty, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?5)",
                params![new_id(), session_id, st.product_id, st.initial_qty.max(0), now],
            )?;
        }

        for sp in &input.supplies {
            tx.execute(
                "INSERT INTO session_supplies (id, session_id, supply_id, opening_qty, backup_qty, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
                params![
                    new_id(),
                    session_id,
                    sp.supply_id,
                    sp.opening_qty.max(0.0),
                    sp.backup_qty.max(0.0),
                    now
                ],
            )?;
        }

        tx.commit()?;
        Ok(DailySession {
            id: session_id,
            session_date: input.session_date,
            opened_at: now,
            closed_at: None,
            opening_cash: input.opening_cash,
            actual_closing_cash: None,
            status: "OPEN".into(),
            notes: input.notes,
        })
    }

    pub fn close_session(&mut self, input: CloseSessionInput) -> PosResult<DailySession> {
        let session = self.get_active_session()?.ok_or(PosError::NoActiveSession)?;
        let now = now_iso();
        let tx = self.conn.transaction()?;

        for st in &input.stocks {
            tx.execute(
                "UPDATE session_stocks SET actual_remaining_qty = ?1, updated_at = ?2, synced_at = NULL
                 WHERE session_id = ?3 AND product_id = ?4",
                params![st.actual_remaining_qty.max(0), now, session.id, st.product_id],
            )?;
        }

        for sp in &input.supplies {
            let row: Option<(f64, f64, f64, i64)> = tx
                .query_row(
                    "SELECT ss.opening_qty, ss.restocked_qty, ss.backup_qty, s.unit_volume_ml
                     FROM session_supplies ss
                     JOIN supplies s ON s.id = ss.supply_id
                     WHERE ss.session_id = ?1 AND ss.supply_id = ?2",
                    params![session.id, sp.supply_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                )
                .optional()?;

            if let Some((open_q, restock_q, backup_q, unit_ml)) = row {
                let total_available = open_q + restock_q + backup_q;
                let closing = sp.closing_qty.max(0.0);
                let used_bottles = (total_available - closing).max(0.0);
                let used_ml = (used_bottles * unit_ml as f64).round() as i64;

                tx.execute(
                    "UPDATE session_supplies
                     SET closing_qty = ?1, used_volume_ml = ?2, updated_at = ?3, synced_at = NULL
                     WHERE session_id = ?4 AND supply_id = ?5",
                    params![closing, used_ml, now, session.id, sp.supply_id],
                )?;
            }
        }

        tx.execute(
            "UPDATE daily_sessions
             SET closed_at = ?1, actual_closing_cash = ?2, status = 'CLOSED', notes = COALESCE(?3, notes),
                 updated_at = ?1, synced_at = NULL
             WHERE id = ?4",
            params![now, input.actual_closing_cash, input.notes, session.id],
        )?;

        tx.commit()?;
        Ok(DailySession {
            closed_at: Some(now),
            actual_closing_cash: Some(input.actual_closing_cash),
            status: "CLOSED".into(),
            notes: input.notes.or(session.notes),
            ..session
        })
    }

    /// Cancels/voids the currently OPEN shift (e.g., salah buka lapak atau batal jualan).
    /// Soft-deletes the session and marks any transactions in it as CANCELLED so reports stay clean.
    pub fn cancel_session(&mut self, reason: Option<String>) -> PosResult<DailySession> {
        let session = self.get_active_session()?.ok_or(PosError::NoActiveSession)?;
        let now = now_iso();
        let cancel_note = reason
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
            .unwrap_or("Shift dibatalkan oleh pemilik")
            .to_string();

        let tx = self.conn.transaction()?;
        tx.execute(
            "UPDATE transactions
             SET status = 'CANCELLED', cancel_reason = COALESCE(cancel_reason, ?1),
                 deleted_at = ?2, updated_at = ?2, synced_at = NULL
             WHERE session_id = ?3 AND deleted_at IS NULL",
            params![cancel_note, now, session.id],
        )?;
        tx.execute(
            "UPDATE daily_sessions
             SET status = 'CANCELLED', closed_at = ?1, notes = ?2,
                 deleted_at = ?1, updated_at = ?1, synced_at = NULL
             WHERE id = ?3",
            params![now, cancel_note, session.id],
        )?;
        tx.commit()?;

        Ok(DailySession {
            closed_at: Some(now),
            status: "CANCELLED".into(),
            notes: Some(cancel_note),
            ..session
        })
    }

    /// Automatically closes the active session (e.g., at 22:00 when no transaction happened in 21:00-22:00)
    /// using current system remaining stocks and expected cash in drawer.
    pub fn auto_close_session(&mut self, note: Option<String>) -> PosResult<DailySession> {
        let session = self.get_active_session()?.ok_or(PosError::NoActiveSession)?;
        let stocks = self.get_session_stocks(&session.id)?;
        let supplies = self.get_session_supplies(&session.id)?;
        let summary = self.get_daily_summary(&session.session_date)?;

        let close_input = CloseSessionInput {
            actual_closing_cash: summary.expected_cash_in_drawer.max(0),
            stocks: stocks
                .into_iter()
                .map(|st| CloseStockOpnameInput {
                    product_id: st.product_id,
                    actual_remaining_qty: st.remaining_system_qty.max(0),
                })
                .collect(),
            supplies: supplies
                .into_iter()
                .map(|sp| CloseSupplyOpnameInput {
                    supply_id: sp.supply_id,
                    closing_qty: if sp.carry_over { sp.opening_qty } else { 0.0 },
                })
                .collect(),
            notes: Some(note.unwrap_or_else(|| {
                "Tutup otomatis jam 22:00 (tidak ada transaksi 21:00 - 22:00)".to_string()
            })),
        };
        self.close_session(close_input)
    }

    // =========================================================================
    // STOK LAPAK (MURNI BARANG: DANDANG & BOTOL BUMBU, RESTOCK, RUSAK/BONUS)
    // =========================================================================

    pub fn get_session_stocks(&self, session_id: &str) -> PosResult<Vec<SessionStockView>> {
        let mut stmt = self.conn.prepare(
            "SELECT ss.id, ss.session_id, ss.product_id, p.name, p.price,
                    ss.initial_qty, ss.restocked_qty, ss.sold_qty, ss.reduced_qty, ss.actual_remaining_qty
             FROM session_stocks ss
             JOIN products p ON p.id = ss.product_id
             WHERE ss.session_id = ?1
             ORDER BY p.sort_order ASC, p.name ASC",
        )?;
        let rows = stmt
            .query_map(params![session_id], |r| {
                let initial: i64 = r.get(5)?;
                let restocked: i64 = r.get(6)?;
                let sold: i64 = r.get(7)?;
                let reduced: i64 = r.get(8)?;
                Ok(SessionStockView {
                    id: r.get(0)?,
                    session_id: r.get(1)?,
                    product_id: r.get(2)?,
                    product_name: r.get(3)?,
                    price: r.get(4)?,
                    initial_qty: initial,
                    restocked_qty: restocked,
                    sold_qty: sold,
                    reduced_qty: reduced,
                    remaining_system_qty: (initial + restocked - sold - reduced).max(0),
                    actual_remaining_qty: r.get(9)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn get_session_supplies(&self, session_id: &str) -> PosResult<Vec<SessionSupplyView>> {
        let mut stmt = self.conn.prepare(
            "SELECT ss.id, ss.session_id, ss.supply_id, s.group_name, s.label, s.unit_volume_ml,
                    s.carry_over, ss.opening_qty, ss.restocked_qty, ss.backup_qty, ss.closing_qty, ss.used_volume_ml
             FROM session_supplies ss
             JOIN supplies s ON s.id = ss.supply_id
             WHERE ss.session_id = ?1
             ORDER BY s.group_name ASC, s.unit_volume_ml DESC",
        )?;
        let rows = stmt
            .query_map(params![session_id], |r| {
                Ok(SessionSupplyView {
                    id: r.get(0)?,
                    session_id: r.get(1)?,
                    supply_id: r.get(2)?,
                    group_name: r.get(3)?,
                    label: r.get(4)?,
                    unit_volume_ml: r.get(5)?,
                    carry_over: r.get::<_, i64>(6)? != 0,
                    opening_qty: r.get(7)?,
                    restocked_qty: r.get(8)?,
                    backup_qty: r.get(9)?,
                    closing_qty: r.get(10)?,
                    used_volume_ml: r.get(11)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    /// Restock menu items mid-shift (e.g., bringing 40 extra cooked siomay from home)
    pub fn restock_product(&mut self, product_id: &str, qty_add: i64, notes: Option<String>) -> PosResult<()> {
        if qty_add <= 0 {
            return Err(PosError::InvalidInput("Jumlah tambahan stok harus > 0".into()));
        }
        let session = self.get_active_session()?.ok_or(PosError::NoActiveSession)?;
        let now = now_iso();
        let tx = self.conn.transaction()?;

        let updated = tx.execute(
            "UPDATE session_stocks SET restocked_qty = restocked_qty + ?1, updated_at = ?2, synced_at = NULL
             WHERE session_id = ?3 AND product_id = ?4",
            params![qty_add, now, session.id, product_id],
        )?;
        if updated == 0 {
            tx.execute(
                "INSERT INTO session_stocks (id, session_id, product_id, initial_qty, restocked_qty, created_at, updated_at)
                 VALUES (?1, ?2, ?3, 0, ?4, ?5, ?5)",
                params![new_id(), session.id, product_id, qty_add, now],
            )?;
        }

        tx.execute(
            "INSERT INTO stock_adjustments (id, session_id, item_type, item_id, qty_delta, reason, notes, created_at, updated_at)
             VALUES (?1, ?2, 'PRODUCT', ?3, ?4, 'RESTOCK', ?5, ?6, ?6)",
            params![new_id(), session.id, product_id, qty_add as f64, notes, now],
        )?;

        tx.commit()?;
        Ok(())
    }

    /// Restock condiment bottles mid-shift (e.g., bringing 2 extra peanut sauce bottles)
    pub fn restock_supply(&mut self, supply_id: &str, qty_add: f64, notes: Option<String>) -> PosResult<()> {
        if qty_add <= 0.0 {
            return Err(PosError::InvalidInput("Jumlah tambahan botol harus > 0".into()));
        }
        let session = self.get_active_session()?.ok_or(PosError::NoActiveSession)?;
        let now = now_iso();
        let tx = self.conn.transaction()?;

        let updated = tx.execute(
            "UPDATE session_supplies SET restocked_qty = restocked_qty + ?1, updated_at = ?2, synced_at = NULL
             WHERE session_id = ?3 AND supply_id = ?4",
            params![qty_add, now, session.id, supply_id],
        )?;
        if updated == 0 {
            tx.execute(
                "INSERT INTO session_supplies (id, session_id, supply_id, opening_qty, restocked_qty, created_at, updated_at)
                 VALUES (?1, ?2, ?3, 0.0, ?4, ?5, ?5)",
                params![new_id(), session.id, supply_id, qty_add, now],
            )?;
        }

        tx.execute(
            "INSERT INTO stock_adjustments (id, session_id, item_type, item_id, qty_delta, reason, notes, created_at, updated_at)
             VALUES (?1, ?2, 'SUPPLY', ?3, ?4, 'RESTOCK', ?5, ?6, ?6)",
            params![new_id(), session.id, supply_id, qty_add, notes, now],
        )?;

        tx.commit()?;
        Ok(())
    }

    /// Record stock reduction: DAMAGED | BONUS | SELF_CONSUME
    pub fn reduce_product_stock(
        &mut self,
        product_id: &str,
        qty_reduce: i64,
        reason: &str,
        notes: Option<String>,
    ) -> PosResult<()> {
        if qty_reduce <= 0 {
            return Err(PosError::InvalidInput("Jumlah pengurangan harus > 0".into()));
        }
        if !matches!(reason, "DAMAGED" | "BONUS" | "SELF_CONSUME") {
            return Err(PosError::InvalidInput("Alasan pengurangan tidak dikenal".into()));
        }
        let session = self.get_active_session()?.ok_or(PosError::NoActiveSession)?;
        let now = now_iso();
        let tx = self.conn.transaction()?;

        let updated = tx.execute(
            "UPDATE session_stocks SET reduced_qty = reduced_qty + ?1, updated_at = ?2, synced_at = NULL
             WHERE session_id = ?3 AND product_id = ?4",
            params![qty_reduce, now, session.id, product_id],
        )?;
        if updated == 0 {
            return Err(PosError::NotFound(format!("Stok sesi untuk produk {product_id}")));
        }

        tx.execute(
            "INSERT INTO stock_adjustments (id, session_id, item_type, item_id, qty_delta, reason, notes, created_at, updated_at)
             VALUES (?1, ?2, 'PRODUCT', ?3, ?4, ?5, ?6, ?7, ?7)",
            params![new_id(), session.id, product_id, -(qty_reduce as f64), reason, notes, now],
        )?;

        tx.commit()?;
        Ok(())
    }

    // =========================================================================
    // KASIR & TRANSAKSI (REAL-TIME STOCK DEDUCTION, PENDING WA, CANCEL)
    // =========================================================================

    pub fn create_transaction(&mut self, input: CreateTransactionInput) -> PosResult<Transaction> {
        if input.items.is_empty() {
            return Err(PosError::InvalidInput("Keranjang masih kosong".into()));
        }
        let session = self.get_active_session()?.ok_or(PosError::NoActiveSession)?;
        let now = now_iso();
        let tx = self.conn.transaction()?;

        // Resolve product snapshots & verify live stock
        let mut resolved_items = Vec::new();
        let mut subtotal: i64 = 0;

        for item in &input.items {
            if item.qty <= 0 {
                return Err(PosError::InvalidInput("Jumlah item harus lebih dari 0".into()));
            }
            let (name, price, cost): (String, i64, Option<i64>) = tx
                .query_row(
                    "SELECT name, price, cost_price FROM products WHERE id = ?1 AND deleted_at IS NULL",
                    params![item.product_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
                )
                .optional()?
                .ok_or_else(|| PosError::NotFound(format!("Menu {}", item.product_id)))?;

            let stock_row: Option<(i64, i64, i64, i64)> = tx
                .query_row(
                    "SELECT initial_qty, restocked_qty, sold_qty, reduced_qty
                     FROM session_stocks WHERE session_id = ?1 AND product_id = ?2",
                    params![session.id, item.product_id],
                    |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
                )
                .optional()?;

            if let Some((init, restock, sold, reduced)) = stock_row {
                let avail = init + restock - sold - reduced;
                if avail < item.qty {
                    return Err(PosError::InsufficientStock {
                        item: name,
                        available: avail.max(0),
                        requested: item.qty,
                    });
                }
            }

            let line_total = price * item.qty;
            subtotal += line_total;
            resolved_items.push((item.product_id.clone(), name, price, cost, item.qty, line_total));
        }

        let discount = input.discount_amount.max(0).min(subtotal);
        let total_amount = subtotal - discount;

        let (status, payment_method, cash_received, change_amount, paid_at) = if input.is_pending {
            ("PENDING".to_string(), None, None, None, None)
        } else {
            let pm = input
                .payment_method
                .clone()
                .ok_or_else(|| PosError::InvalidInput("Pilih metode pembayaran Tunai atau QRIS".into()))?;
            let (cash_in, change) = if pm == "CASH" {
                let received = input.cash_received.unwrap_or(total_amount);
                if received < total_amount {
                    return Err(PosError::InvalidInput("Uang tunai diterima kurang dari total bayar".into()));
                }
                (Some(received), Some(received - total_amount))
            } else {
                (None, None)
            };
            ("PAID".to_string(), Some(pm), cash_in, change, Some(now.clone()))
        };

        let tx_count: i64 = tx.query_row(
            "SELECT COUNT(*) FROM transactions WHERE session_id = ?1",
            params![session.id],
            |r| r.get(0),
        )?;
        let receipt_no = if input.channel == "WHATSAPP" {
            format!("#WA-{:02}", tx_count + 1)
        } else {
            format!("#{:03}", tx_count + 1)
        };

        let tx_id = new_id();
        let tags_json = serde_json::to_string(&input.order_tags)?;

        tx.execute(
            "INSERT INTO transactions (
                id, session_id, receipt_no, channel, customer_name, status, payment_method,
                subtotal, discount_amount, total_amount, cash_received, change_amount,
                order_tags_json, notes, paid_at, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?16)",
            params![
                tx_id,
                session.id,
                receipt_no,
                input.channel,
                input.customer_name,
                status,
                payment_method,
                subtotal,
                discount,
                total_amount,
                cash_received,
                change_amount,
                tags_json,
                input.notes,
                paid_at,
                now
            ],
        )?;

        let mut created_items = Vec::new();
        for (prod_id, name, price, cost, qty, line_total) in resolved_items {
            let item_id = new_id();
            tx.execute(
                "INSERT INTO transaction_items (
                    id, transaction_id, product_id, product_name_snapshot,
                    unit_price_snapshot, unit_cost_snapshot, qty, line_total, created_at, updated_at
                 ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?9)",
                params![item_id, tx_id, prod_id, name, price, cost, qty, line_total, now],
            )?;

            // Real-time stock deduction (including reserved stock for Pending WA!)
            tx.execute(
                "UPDATE session_stocks SET sold_qty = sold_qty + ?1, updated_at = ?2, synced_at = NULL
                 WHERE session_id = ?3 AND product_id = ?4",
                params![qty, now, session.id, prod_id],
            )?;

            created_items.push(TransactionItem {
                id: item_id,
                transaction_id: tx_id.clone(),
                product_id: prod_id,
                product_name: name,
                unit_price: price,
                unit_cost: cost,
                qty,
                line_total,
            });
        }

        tx.commit()?;
        Ok(Transaction {
            id: tx_id,
            session_id: session.id,
            receipt_no,
            channel: input.channel,
            customer_name: input.customer_name,
            status,
            cancel_reason: None,
            payment_method,
            subtotal,
            discount_amount: discount,
            total_amount,
            cash_received,
            change_amount,
            order_tags: input.order_tags,
            notes: input.notes,
            created_at: now,
            paid_at,
            items: created_items,
        })
    }

    pub fn mark_transaction_paid(
        &mut self,
        tx_id: &str,
        payment_method: &str,
        cash_received: Option<i64>,
    ) -> PosResult<Transaction> {
        let existing = self.get_transaction(tx_id)?;
        if existing.status != "PENDING" {
            return Err(PosError::InvalidInput("Hanya pesanan PENDING yang bisa ditandai lunas".into()));
        }
        let now = now_iso();
        let (cash_in, change) = if payment_method == "CASH" {
            let rec = cash_received.unwrap_or(existing.total_amount);
            if rec < existing.total_amount {
                return Err(PosError::InvalidInput("Uang tunai kurang dari total pesanan".into()));
            }
            (Some(rec), Some(rec - existing.total_amount))
        } else {
            (None, None)
        };

        self.conn.execute(
            "UPDATE transactions
             SET status = 'PAID', payment_method = ?1, cash_received = ?2, change_amount = ?3,
                 paid_at = ?4, updated_at = ?4, synced_at = NULL
             WHERE id = ?5",
            params![payment_method, cash_in, change, now, tx_id],
        )?;
        self.get_transaction(tx_id)
    }

    /// Cancels a PENDING or PAID transaction (e.g., salah pencet / pembeli batal) and restores stock automatically!
    pub fn cancel_transaction(&mut self, tx_id: &str, reason: &str) -> PosResult<Transaction> {
        let existing = self.get_transaction(tx_id)?;
        if existing.status == "CANCELLED" {
            return Ok(existing);
        }
        let now = now_iso();
        let tx = self.conn.transaction()?;

        tx.execute(
            "UPDATE transactions SET status = 'CANCELLED', cancel_reason = ?1, updated_at = ?2, synced_at = NULL
             WHERE id = ?3",
            params![reason, now, tx_id],
        )?;

        for item in &existing.items {
            tx.execute(
                "UPDATE session_stocks
                 SET sold_qty = MAX(0, sold_qty - ?1), updated_at = ?2, synced_at = NULL
                 WHERE session_id = ?3 AND product_id = ?4",
                params![item.qty, now, existing.session_id, item.product_id],
            )?;
        }

        tx.commit()?;
        self.get_transaction(tx_id)
    }

    pub fn get_transaction(&self, tx_id: &str) -> PosResult<Transaction> {
        let row = self
            .conn
            .query_row(
                "SELECT id, session_id, receipt_no, channel, customer_name, status, cancel_reason,
                        payment_method, subtotal, discount_amount, total_amount, cash_received,
                        change_amount, order_tags_json, notes, created_at, paid_at
                 FROM transactions WHERE id = ?1",
                params![tx_id],
                |r| {
                    Ok((
                        r.get::<_, String>(0)?,
                        r.get::<_, String>(1)?,
                        r.get::<_, String>(2)?,
                        r.get::<_, String>(3)?,
                        r.get::<_, Option<String>>(4)?,
                        r.get::<_, String>(5)?,
                        r.get::<_, Option<String>>(6)?,
                        r.get::<_, Option<String>>(7)?,
                        r.get::<_, i64>(8)?,
                        r.get::<_, i64>(9)?,
                        r.get::<_, i64>(10)?,
                        r.get::<_, Option<i64>>(11)?,
                        r.get::<_, Option<i64>>(12)?,
                        r.get::<_, String>(13)?,
                        r.get::<_, Option<String>>(14)?,
                        r.get::<_, String>(15)?,
                        r.get::<_, Option<String>>(16)?,
                    ))
                },
            )
            .optional()?
            .ok_or_else(|| PosError::NotFound(format!("Transaksi {tx_id}")))?;

        let items = self.list_transaction_items(&row.0)?;
        let order_tags: Vec<String> = serde_json::from_str(&row.13)?;
        Ok(Transaction {
            id: row.0,
            session_id: row.1,
            receipt_no: row.2,
            channel: row.3,
            customer_name: row.4,
            status: row.5,
            cancel_reason: row.6,
            payment_method: row.7,
            subtotal: row.8,
            discount_amount: row.9,
            total_amount: row.10,
            cash_received: row.11,
            change_amount: row.12,
            order_tags,
            notes: row.14,
            created_at: row.15,
            paid_at: row.16,
            items,
        })
    }

    fn list_transaction_items(&self, tx_id: &str) -> PosResult<Vec<TransactionItem>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, transaction_id, product_id, product_name_snapshot, unit_price_snapshot,
                    unit_cost_snapshot, qty, line_total
             FROM transaction_items WHERE transaction_id = ?1",
        )?;
        let rows = stmt
            .query_map(params![tx_id], |r| {
                Ok(TransactionItem {
                    id: r.get(0)?,
                    transaction_id: r.get(1)?,
                    product_id: r.get(2)?,
                    product_name: r.get(3)?,
                    unit_price: r.get(4)?,
                    unit_cost: r.get(5)?,
                    qty: r.get(6)?,
                    line_total: r.get(7)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn list_session_transactions(&self, session_id: &str) -> PosResult<Vec<Transaction>> {
        let mut stmt = self.conn.prepare(
            "SELECT id FROM transactions WHERE session_id = ?1 AND deleted_at IS NULL
             ORDER BY CASE WHEN status = 'PENDING' THEN 0 ELSE 1 END, created_at DESC",
        )?;
        let ids = stmt
            .query_map(params![session_id], |r| r.get::<_, String>(0))?
            .collect::<Result<Vec<_>, _>>()?;
        let mut result = Vec::with_capacity(ids.len());
        for id in ids {
            result.push(self.get_transaction(&id)?);
        }
        Ok(result)
    }

    pub fn format_whatsapp_receipt(&self, tx_id: &str) -> PosResult<String> {
        let tx = self.get_transaction(tx_id)?;
        let settings = self.get_settings()?;
        let mut lines = Vec::new();
        lines.push(format!("*NOTA {}*", settings.shop_name.to_uppercase()));
        lines.push(format!("No: {}", tx.receipt_no));
        if let Some(cust) = &tx.customer_name {
            if !cust.trim().is_empty() {
                lines.push(format!("Pemesan: {}", cust.trim()));
            }
        }
        lines.push("------------------------".to_string());
        for it in &tx.items {
            lines.push(format!(
                "• {}x {} = Rp {}",
                it.qty,
                it.product_name,
                format_rupiah(it.line_total)
            ));
        }
        lines.push("------------------------".to_string());
        if tx.discount_amount > 0 {
            lines.push(format!("Pembulatan/Diskon: -Rp {}", format_rupiah(tx.discount_amount)));
        }
        if !tx.order_tags.is_empty() {
            lines.push(format!("Catatan: {}", tx.order_tags.join(", ")));
        }
        lines.push(format!("*TOTAL: Rp {}*", format_rupiah(tx.total_amount)));
        let status_lbl = match tx.status.as_str() {
            "PENDING" => "Belum Lunas (Bayar saat ambil/antar)".to_string(),
            "PAID" => format!("Lunas ({})", tx.payment_method.as_deref().unwrap_or("Tunai")),
            _ => "Dibatalkan".to_string(),
        };
        lines.push(format!("Status: {}", status_lbl));
        lines.push(format!("Terima kasih sudah pesan {}!", settings.shop_name));
        Ok(lines.join("\n"))
    }

    // =========================================================================
    // KEUANGAN: CATAT BELANJA (KAPAN SAJA, 3 POS) & LAPORAN HARIAN / PERIODE
    // =========================================================================

    pub fn record_expense(&mut self, input: RecordExpenseInput) -> PosResult<Expense> {
        if input.amount <= 0 {
            return Err(PosError::InvalidInput("Nominal belanja harus > 0".into()));
        }
        if input.description.trim().chars().count() > 200 {
            return Err(PosError::InvalidInput("Keterangan belanja maksimal 200 karakter".into()));
        }
        if !matches!(
            input.category.as_str(),
            "BAHAN_PRODUKSI" | "STOK_AWET" | "OPERASIONAL"
        ) {
            return Err(PosError::InvalidInput(
                "Kategori belanja harus BAHAN_PRODUKSI, STOK_AWET, atau OPERASIONAL".into(),
            ));
        }
        let session_id = self.get_active_session()?.map(|s| s.id);
        let id = new_id();
        let now = now_iso();
        let from_drawer = if input.paid_from_cash_drawer { 1 } else { 0 };

        self.conn.execute(
            "INSERT INTO expenses (id, session_id, expense_date, category, description, amount, paid_from_cash_drawer, created_at, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?8)",
            params![
                id,
                session_id,
                input.expense_date,
                input.category,
                input.description.trim(),
                input.amount,
                from_drawer,
                now
            ],
        )?;

        Ok(Expense {
            id,
            session_id,
            expense_date: input.expense_date,
            category: input.category,
            description: input.description.trim().to_string(),
            amount: input.amount,
            paid_from_cash_drawer: input.paid_from_cash_drawer,
            created_at: now,
        })
    }

    pub fn update_expense(&mut self, id: &str, input: RecordExpenseInput) -> PosResult<Expense> {
        if input.amount <= 0 {
            return Err(PosError::InvalidInput("Nominal belanja harus > 0".into()));
        }
        let desc = input.description.trim();
        if desc.is_empty() {
            return Err(PosError::InvalidInput("Keterangan belanja wajib diisi".into()));
        }
        if desc.chars().count() > 200 {
            return Err(PosError::InvalidInput("Keterangan belanja maksimal 200 karakter".into()));
        }
        if !matches!(
            input.category.as_str(),
            "BAHAN_PRODUKSI" | "STOK_AWET" | "OPERASIONAL"
        ) {
            return Err(PosError::InvalidInput(
                "Kategori belanja harus BAHAN_PRODUKSI, STOK_AWET, atau OPERASIONAL".into(),
            ));
        }
        let now = now_iso();
        let from_drawer = if input.paid_from_cash_drawer { 1 } else { 0 };
        let changed = self.conn.execute(
            "UPDATE expenses
             SET expense_date = ?1, category = ?2, description = ?3, amount = ?4,
                 paid_from_cash_drawer = ?5, updated_at = ?6, synced_at = NULL
             WHERE id = ?7 AND deleted_at IS NULL",
            params![
                input.expense_date,
                input.category,
                desc,
                input.amount,
                from_drawer,
                now,
                id
            ],
        )?;
        if changed == 0 {
            return Err(PosError::NotFound(format!("Catatan belanja {id}")));
        }
        self.conn
            .query_row(
                "SELECT id, session_id, expense_date, category, description, amount, paid_from_cash_drawer, created_at
                 FROM expenses WHERE id = ?1",
                params![id],
                |r| {
                    Ok(Expense {
                        id: r.get(0)?,
                        session_id: r.get(1)?,
                        expense_date: r.get(2)?,
                        category: r.get(3)?,
                        description: r.get(4)?,
                        amount: r.get(5)?,
                        paid_from_cash_drawer: r.get::<_, i64>(6)? != 0,
                        created_at: r.get(7)?,
                    })
                },
            )
            .optional()?
            .ok_or_else(|| PosError::NotFound(format!("Catatan belanja {id}")))
    }

    pub fn delete_expense(&mut self, id: &str) -> PosResult<()> {
        let now = now_iso();
        let changed = self.conn.execute(
            "UPDATE expenses SET deleted_at = ?1, updated_at = ?1, synced_at = NULL
             WHERE id = ?2 AND deleted_at IS NULL",
            params![now, id],
        )?;
        if changed == 0 {
            return Err(PosError::NotFound(format!("Catatan belanja {id}")));
        }
        Ok(())
    }

    pub fn list_expenses(&self, start_date: &str, end_date: &str) -> PosResult<Vec<Expense>> {
        let mut stmt = self.conn.prepare(
            "SELECT id, session_id, expense_date, category, description, amount, paid_from_cash_drawer, created_at
             FROM expenses
             WHERE deleted_at IS NULL AND expense_date >= ?1 AND expense_date <= ?2
             ORDER BY expense_date DESC, created_at DESC",
        )?;
        let rows = stmt
            .query_map(params![start_date, end_date], |r| {
                Ok(Expense {
                    id: r.get(0)?,
                    session_id: r.get(1)?,
                    expense_date: r.get(2)?,
                    category: r.get(3)?,
                    description: r.get(4)?,
                    amount: r.get(5)?,
                    paid_from_cash_drawer: r.get::<_, i64>(6)? != 0,
                    created_at: r.get(7)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;
        Ok(rows)
    }

    pub fn get_daily_summary(&self, date: &str) -> PosResult<DailySummary> {
        let session = self
            .conn
            .query_row(
                "SELECT id, session_date, opened_at, closed_at, opening_cash, actual_closing_cash, status, notes
                 FROM daily_sessions WHERE session_date = ?1 AND deleted_at IS NULL
                 ORDER BY opened_at DESC LIMIT 1",
                params![date],
                |r| {
                    Ok(DailySession {
                        id: r.get(0)?,
                        session_date: r.get(1)?,
                        opened_at: r.get(2)?,
                        closed_at: r.get(3)?,
                        opening_cash: r.get(4)?,
                        actual_closing_cash: r.get(5)?,
                        status: r.get(6)?,
                        notes: r.get(7)?,
                    })
                },
            )
            .optional()?;

        let (total_expenses_today, cash_drawer_expenses): (i64, i64) = self.conn.query_row(
            "SELECT COALESCE(SUM(amount), 0),
                    COALESCE(SUM(CASE WHEN paid_from_cash_drawer = 1 THEN amount ELSE 0 END), 0)
             FROM expenses WHERE deleted_at IS NULL AND expense_date = ?1",
            params![date],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )?;

        let Some(sess) = session else {
            return Ok(DailySummary {
                session: None,
                total_revenue: 0,
                cash_revenue: 0,
                qris_revenue: 0,
                total_discount: 0,
                paid_tx_count: 0,
                pending_wa_count: 0,
                walk_in_count: 0,
                wa_count: 0,
                estimated_hpp_total: 0,
                estimated_hpp_profit: 0,
                total_expenses_today,
                cash_drawer_expenses,
                expected_cash_in_drawer: -cash_drawer_expenses,
                peanut_sauce_used_ml: 0,
                work_duration_minutes: 0,
                suggestions: Vec::new(),
            });
        };

        let (
            total_revenue,
            cash_revenue,
            qris_revenue,
            total_discount,
            paid_tx_count,
            pending_wa_count,
            walk_in_count,
            wa_count,
        ): (i64, i64, i64, i64, i64, i64, i64, i64) = self.conn.query_row(
            "SELECT
                COALESCE(SUM(CASE WHEN status = 'PAID' THEN total_amount ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'PAID' AND payment_method = 'CASH' THEN total_amount ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'PAID' AND payment_method = 'QRIS' THEN total_amount ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'PAID' THEN discount_amount ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'PAID' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'PENDING' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'PAID' AND channel = 'WALK_IN' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN status = 'PAID' AND channel = 'WHATSAPP' THEN 1 ELSE 0 END), 0)
             FROM transactions WHERE session_id = ?1 AND deleted_at IS NULL",
            params![sess.id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                ))
            },
        )?;

        let estimated_hpp_total: i64 = self.conn.query_row(
            "SELECT COALESCE(SUM(COALESCE(ti.unit_cost_snapshot, 0) * ti.qty), 0)
             FROM transaction_items ti
             JOIN transactions t ON t.id = ti.transaction_id
             WHERE t.session_id = ?1 AND t.status = 'PAID' AND t.deleted_at IS NULL",
            params![sess.id],
            |r| r.get(0),
        )?;

        let peanut_sauce_used_ml: i64 = self.conn.query_row(
            "SELECT COALESCE(SUM(COALESCE(ss.used_volume_ml, 0)), 0)
             FROM session_supplies ss
             JOIN supplies s ON s.id = ss.supply_id
             WHERE ss.session_id = ?1 AND LOWER(s.group_name) LIKE '%kacang%'",
            params![sess.id],
            |r| r.get(0),
        )?;

        let suggestions = self.build_offline_suggestions(&sess.id, peanut_sauce_used_ml)?;
        let expected_cash_in_drawer = sess.opening_cash + cash_revenue - cash_drawer_expenses;
        let work_duration_minutes = calc_duration_minutes(&sess.opened_at, sess.closed_at.as_deref());

        Ok(DailySummary {
            session: Some(sess),
            total_revenue,
            cash_revenue,
            qris_revenue,
            total_discount,
            paid_tx_count,
            pending_wa_count,
            walk_in_count,
            wa_count,
            estimated_hpp_total,
            estimated_hpp_profit: total_revenue - estimated_hpp_total,
            total_expenses_today,
            cash_drawer_expenses,
            expected_cash_in_drawer,
            peanut_sauce_used_ml,
            work_duration_minutes,
            suggestions,
        })
    }

    fn build_offline_suggestions(&self, session_id: &str, peanut_used_ml: i64) -> PosResult<Vec<String>> {
        let mut out = Vec::new();
        let stocks = self.get_session_stocks(session_id)?;
        for st in &stocks {
            let total_in = st.initial_qty + st.restocked_qty;
            if total_in > 0 && st.remaining_system_qty == 0 {
                let suggested = ((total_in as f64) * 1.2).ceil() as i64;
                out.push(format!(
                    "{} habis terjual ({total_in} biji). Pertimbangkan bawa ~{suggested} biji besok.",
                    st.product_name
                ));
            }
        }
        if peanut_used_ml > 0 {
            let suggested_ml = ((peanut_used_ml as f64) * 1.1).ceil() as i64;
            let est_large_bottles = ((suggested_ml as f64) / 600.0).ceil() as i64;
            out.push(format!(
                "Pemakaian bumbu kacang {peanut_used_ml} ml. Siapkan ~{suggested_ml} ml (~{est_large_bottles} botol besar 600 ml)."
            ));
        }
        Ok(out)
    }

    /// Unified period analytics for 7 Hari, Bulan Ini, or any custom date range (100% offline SQLite!)
    pub fn get_period_summary(&self, start_date: &str, end_date: &str) -> PosResult<PeriodSummary> {
        let open_days: i64 = self.conn.query_row(
            "SELECT COUNT(DISTINCT session_date) FROM daily_sessions
             WHERE deleted_at IS NULL AND session_date >= ?1 AND session_date <= ?2",
            params![start_date, end_date],
            |r| r.get(0),
        )?;

        let (total_revenue, cash_revenue, qris_revenue, paid_tx_count, walk_in_count, wa_count): (
            i64,
            i64,
            i64,
            i64,
            i64,
            i64,
        ) = self.conn.query_row(
            "SELECT
                COALESCE(SUM(CASE WHEN t.status = 'PAID' THEN t.total_amount ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN t.status = 'PAID' AND t.payment_method = 'CASH' THEN t.total_amount ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN t.status = 'PAID' AND t.payment_method = 'QRIS' THEN t.total_amount ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN t.status = 'PAID' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN t.status = 'PAID' AND t.channel = 'WALK_IN' THEN 1 ELSE 0 END), 0),
                COALESCE(SUM(CASE WHEN t.status = 'PAID' AND t.channel = 'WHATSAPP' THEN 1 ELSE 0 END), 0)
             FROM transactions t
             JOIN daily_sessions ds ON ds.id = t.session_id
             WHERE t.deleted_at IS NULL AND ds.deleted_at IS NULL
               AND ds.session_date >= ?1 AND ds.session_date <= ?2",
            params![start_date, end_date],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
        )?;

        let (expense_bahan_produksi, expense_stok_awet, expense_operasional): (i64, i64, i64) =
            self.conn.query_row(
                "SELECT
                    COALESCE(SUM(CASE WHEN category = 'BAHAN_PRODUKSI' THEN amount ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN category = 'STOK_AWET' THEN amount ELSE 0 END), 0),
                    COALESCE(SUM(CASE WHEN category = 'OPERASIONAL' THEN amount ELSE 0 END), 0)
                 FROM expenses
                 WHERE deleted_at IS NULL AND expense_date >= ?1 AND expense_date <= ?2",
                params![start_date, end_date],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?)),
            )?;
        let total_expenses = expense_bahan_produksi + expense_stok_awet + expense_operasional;

        let peanut_sauce_total_ml: i64 = self.conn.query_row(
            "SELECT COALESCE(SUM(COALESCE(ss.used_volume_ml, 0)), 0)
             FROM session_supplies ss
             JOIN supplies s ON s.id = ss.supply_id
             JOIN daily_sessions ds ON ds.id = ss.session_id
             WHERE ds.deleted_at IS NULL AND ds.session_date >= ?1 AND ds.session_date <= ?2
               AND LOWER(s.group_name) LIKE '%kacang%'",
            params![start_date, end_date],
            |r| r.get(0),
        )?;

        let total_stock_shrinkage: i64 = self.conn.query_row(
            "SELECT COALESCE(SUM(
                ss.reduced_qty +
                CASE
                    WHEN ss.actual_remaining_qty IS NOT NULL
                    THEN MAX(0, (ss.initial_qty + ss.restocked_qty - ss.sold_qty - ss.reduced_qty) - ss.actual_remaining_qty)
                    ELSE 0
                END
             ), 0)
             FROM session_stocks ss
             JOIN daily_sessions ds ON ds.id = ss.session_id
             WHERE ds.deleted_at IS NULL AND ds.session_date >= ?1 AND ds.session_date <= ?2",
            params![start_date, end_date],
            |r| r.get(0),
        )?;

        // Top menus ranking
        let mut stmt = self.conn.prepare(
            "SELECT ti.product_name_snapshot, SUM(ti.qty) AS total_qty, SUM(ti.line_total) AS total_rev
             FROM transaction_items ti
             JOIN transactions t ON t.id = ti.transaction_id
             JOIN daily_sessions ds ON ds.id = t.session_id
             WHERE t.status = 'PAID' AND t.deleted_at IS NULL AND ds.deleted_at IS NULL
               AND ds.session_date >= ?1 AND ds.session_date <= ?2
             GROUP BY ti.product_name_snapshot
             ORDER BY total_qty DESC",
        )?;
        let top_menus = stmt
            .query_map(params![start_date, end_date], |r| {
                Ok(MenuRankingItem {
                    product_name: r.get(0)?,
                    qty_sold: r.get(1)?,
                    revenue: r.get(2)?,
                })
            })?
            .collect::<Result<Vec<_>, _>>()?;

        // Weekday vs Weekend pattern (Sen..Min)
        let mut day_stmt = self.conn.prepare(
            "SELECT ds.session_date, COALESCE(SUM(CASE WHEN t.status = 'PAID' THEN t.total_amount ELSE 0 END), 0)
             FROM daily_sessions ds
             LEFT JOIN transactions t ON t.session_id = ds.id AND t.deleted_at IS NULL
             WHERE ds.deleted_at IS NULL AND ds.session_date >= ?1 AND ds.session_date <= ?2
             GROUP BY ds.session_date",
        )?;
        let mut buckets: [(i64, i64); 7] = [(0, 0); 7]; // (sum_rev, days_count)
        let day_rows = day_stmt.query_map(params![start_date, end_date], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))
        })?;
        for row in day_rows {
            let (d_str, rev) = row?;
            if let Ok(nd) = NaiveDate::parse_from_str(&d_str, "%Y-%m-%d") {
                let idx = nd.weekday().num_days_from_monday() as usize;
                buckets[idx].0 += rev;
                buckets[idx].1 += 1;
            }
        }
        let labels = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
        let weekday_stats = labels
            .iter()
            .enumerate()
            .map(|(i, lbl)| {
                let (sum, cnt) = buckets[i];
                DayOfWeekStat {
                    day_label: (*lbl).to_string(),
                    is_weekend: i >= 5,
                    avg_revenue: if cnt > 0 { sum / cnt } else { 0 },
                    days_count: cnt,
                }
            })
            .collect();

        let mut dur_stmt = self.conn.prepare(
            "SELECT opened_at, closed_at FROM daily_sessions
             WHERE deleted_at IS NULL AND status != 'CANCELLED'
               AND session_date >= ?1 AND session_date <= ?2",
        )?;
        let dur_rows = dur_stmt.query_map(params![start_date, end_date], |r| {
            Ok((r.get::<_, String>(0)?, r.get::<_, Option<String>>(1)?))
        })?;
        let mut total_work_minutes: i64 = 0;
        for row in dur_rows {
            let (opened_at, closed_at) = row?;
            total_work_minutes += calc_duration_minutes(&opened_at, closed_at.as_deref());
        }
        let avg_daily_work_minutes = if open_days > 0 {
            total_work_minutes / open_days
        } else {
            0
        };

        Ok(PeriodSummary {
            start_date: start_date.to_string(),
            end_date: end_date.to_string(),
            open_days,
            total_revenue,
            cash_revenue,
            qris_revenue,
            total_expenses,
            expense_bahan_produksi,
            expense_stok_awet,
            expense_operasional,
            net_profit: total_revenue - total_expenses,
            avg_daily_revenue: if open_days > 0 { total_revenue / open_days } else { 0 },
            paid_tx_count,
            walk_in_count,
            wa_count,
            peanut_sauce_total_ml,
            total_stock_shrinkage,
            total_work_minutes,
            avg_daily_work_minutes,
            top_menus,
            weekday_stats,
        })
    }

    // =========================================================================
    // MANAJEMEN DATABASE: HEALTH, WEEKLY BACKUP REMINDER, BACKUP/RESTORE, CSV
    // =========================================================================

    pub fn get_db_health(&self) -> PosResult<DbHealthInfo> {
        let total_transactions: i64 = self.conn.query_row(
            "SELECT COUNT(*) FROM transactions WHERE deleted_at IS NULL",
            [],
            |r| r.get(0),
        )?;
        let total_sessions: i64 = self.conn.query_row(
            "SELECT COUNT(*) FROM daily_sessions WHERE deleted_at IS NULL",
            [],
            |r| r.get(0),
        )?;
        let file_size_bytes = std::fs::metadata(&self.db_path).map(|m| m.len()).unwrap_or(0);
        let settings = self.get_settings()?;

        let days_since_backup = settings.last_backup_at.as_deref().and_then(|ts| {
            DateTime::parse_from_rfc3339(ts)
                .ok()
                .map(|dt| (Utc::now() - dt.with_timezone(&Utc)).num_days().max(0))
        });

        let needs_weekly_backup = match days_since_backup {
            Some(days) => days >= 7,
            None => total_transactions > 0, // remind once user starts recording real sales
        };

        Ok(DbHealthInfo {
            db_path: self.db_path.to_string_lossy().to_string(),
            file_size_bytes,
            total_transactions,
            total_sessions,
            last_backup_at: settings.last_backup_at,
            days_since_backup,
            needs_weekly_backup,
        })
    }

    /// Safe online SQLite backup (works even while WAL mode is active) + updates `last_backup_at`!
    pub fn backup_to_file<P: AsRef<Path>>(&mut self, dest_path: P) -> PosResult<PathBuf> {
        let dest = dest_path.as_ref().to_path_buf();
        if let Some(parent) = dest.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent)?;
            }
        }
        let mut dst_conn = Connection::open(&dest)?;
        let backup = Backup::new(&self.conn, &mut dst_conn)?;
        backup.run_to_completion(100, Duration::from_millis(10), None)?;
        drop(backup);
        drop(dst_conn);

        let now = now_iso();
        self.set_setting("last_backup_at", &now)?;
        Ok(dest)
    }

    /// Safely restores from a backup `.db` file (automatically takes a safety snapshot first!)
    pub fn restore_from_file<P: AsRef<Path>>(&mut self, backup_src: P) -> PosResult<()> {
        let src = backup_src.as_ref();
        if !src.exists() {
            return Err(PosError::NotFound(format!("Berkas backup {}", src.display())));
        }
        // Validate SQLite magic header ("SQLite format 3\0") before touching active DB
        let header = std::fs::read(src)?;
        if header.len() < 16 || &header[..16] != b"SQLite format 3\0" {
            return Err(PosError::InvalidInput(
                "Berkas yang dipilih bukan database SQLite (.db) yang valid".into(),
            ));
        }
        // Take safety snapshot before replacing if on disk
        if self.db_path != Path::new(":memory:") && self.db_path.exists() {
            let safety_path = self.db_path.with_extension("pre_restore.bak.db");
            let _ = self.backup_to_file(&safety_path);
        }
        let src_conn = Connection::open(src)?;
        let backup = Backup::new(&src_conn, &mut self.conn)?;
        backup.run_to_completion(100, Duration::from_millis(10), None)?;
        drop(backup);
        init_schema(&self.conn)?;
        Ok(())
    }

    pub fn export_transactions_csv(&self, start_date: &str, end_date: &str) -> PosResult<String> {
        let mut stmt = self.conn.prepare(
            "SELECT ds.session_date, t.receipt_no, t.channel, t.status,
                    COALESCE(t.payment_method, '-'), t.subtotal, t.discount_amount, t.total_amount,
                    COALESCE(t.customer_name, '')
             FROM transactions t
             JOIN daily_sessions ds ON ds.id = t.session_id
             WHERE t.deleted_at IS NULL AND ds.session_date >= ?1 AND ds.session_date <= ?2
             ORDER BY ds.session_date ASC, t.created_at ASC",
        )?;
        let mut csv = String::from(
            "Tanggal,NoStruk,Saluran,Status,MetodeBayar,Subtotal,Diskon,Total,Pelanggan\n",
        );
        let rows = stmt.query_map(params![start_date, end_date], |r| {
            Ok((
                r.get::<_, String>(0)?,
                r.get::<_, String>(1)?,
                r.get::<_, String>(2)?,
                r.get::<_, String>(3)?,
                r.get::<_, String>(4)?,
                r.get::<_, i64>(5)?,
                r.get::<_, i64>(6)?,
                r.get::<_, i64>(7)?,
                r.get::<_, String>(8)?,
            ))
        })?;
        for row in rows {
            let (dt, no, ch, st, pm, sub, disc, tot, cust) = row?;
            let safe_cust = sanitize_csv_cell(&cust);
            csv.push_str(&format!(
                "{dt},{no},{ch},{st},{pm},{sub},{disc},{tot},\"{safe_cust}\"\n"
            ));
        }
        Ok(csv)
    }

    /// Clears test sessions, transactions, adjustments, and expenses while preserving
    /// Master Menu, Presets, Botol Bumbu (ml), and Shop Settings!
    pub fn clear_test_data(&mut self) -> PosResult<()> {
        let tx = self.conn.transaction()?;
        tx.execute("DELETE FROM transaction_items", [])?;
        tx.execute("DELETE FROM transactions", [])?;
        tx.execute("DELETE FROM stock_adjustments", [])?;
        tx.execute("DELETE FROM session_stocks", [])?;
        tx.execute("DELETE FROM session_supplies", [])?;
        tx.execute("DELETE FROM expenses", [])?;
        tx.execute("DELETE FROM daily_sessions", [])?;
        tx.commit()?;
        Ok(())
    }
}

fn calc_duration_minutes(opened_at: &str, closed_at: Option<&str>) -> i64 {
    let Ok(start) = DateTime::parse_from_rfc3339(opened_at) else {
        return 0;
    };
    let end = closed_at
        .and_then(|s| DateTime::parse_from_rfc3339(s).ok())
        .map(|dt| dt.with_timezone(&Utc))
        .unwrap_or_else(Utc::now);
    let secs = (end - start.with_timezone(&Utc)).num_seconds().max(0);
    secs / 60
}

fn constant_time_eq(a: &[u8], b: &[u8]) -> bool {
    if a.len() != b.len() {
        return false;
    }
    let mut diff = 0u8;
    for (&x, &y) in a.iter().zip(b.iter()) {
        diff |= x ^ y;
    }
    diff == 0
}

/// Pure-Rust FIPS 180-4 SHA-256 (zero external crate dependency, offline-safe)
fn sha256_hex(data: &[u8]) -> String {
    const K: [u32; 64] = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
    ];
    let mut h: [u32; 8] = [
        0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
        0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
    ];
    let bit_len = (data.len() as u64) * 8;
    let mut msg = data.to_vec();
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());
    for chunk in msg.chunks_exact(64) {
        let mut w = [0u32; 64];
        for i in 0..16 {
            w[i] = u32::from_be_bytes([chunk[4 * i], chunk[4 * i + 1], chunk[4 * i + 2], chunk[4 * i + 3]]);
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let [mut a, mut b, mut c, mut d, mut e, mut f, mut g, mut hh] = h;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ ((!e) & g);
            let t1 = hh.wrapping_add(s1).wrapping_add(ch).wrapping_add(K[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & b) ^ (a & c) ^ (b & c);
            let t2 = s0.wrapping_add(maj);
            hh = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = b;
            b = a;
            a = t1.wrapping_add(t2);
        }
        h[0] = h[0].wrapping_add(a);
        h[1] = h[1].wrapping_add(b);
        h[2] = h[2].wrapping_add(c);
        h[3] = h[3].wrapping_add(d);
        h[4] = h[4].wrapping_add(e);
        h[5] = h[5].wrapping_add(f);
        h[6] = h[6].wrapping_add(g);
        h[7] = h[7].wrapping_add(hh);
    }
    h.iter().map(|v| format!("{v:08x}")).collect()
}

fn sanitize_csv_cell(raw: &str) -> String {
    let trimmed = raw.replace('\n', " ");
    let neutralized = match trimmed.chars().next() {
        Some('=' | '+' | '-' | '@' | '\t' | '\r') => format!("'{trimmed}"),
        _ => trimmed,
    };
    neutralized.replace('"', "\"\"")
}

fn format_rupiah(n: i64) -> String {
    let s = n.abs().to_string();
    let mut out = String::new();
    for (i, ch) in s.chars().rev().enumerate() {
        if i > 0 && i % 3 == 0 {
            out.push('.');
        }
        out.push(ch);
    }
    let formatted: String = out.chars().rev().collect();
    if n < 0 {
        format!("-{formatted}")
    } else {
        formatted
    }
}
