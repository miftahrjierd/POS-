pub mod db;
pub mod error;
pub mod models;
pub mod schema;

pub use db::PosDb;
pub use error::{PosError, PosResult};
pub use models::*;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn full_siomay_uhuy_daily_and_monthly_flow() {
        let mut db = PosDb::open_in_memory().expect("open in-memory db");

        // 1. Default seed check (Siomay Uhuy!)
        let products = db.list_products(false).unwrap();
        assert_eq!(products.len(), 6);
        assert_eq!(db.list_presets().unwrap().len(), 3);
        let supplies = db.list_supplies().unwrap();
        assert_eq!(supplies.len(), 5);
        assert!(supplies.iter().any(|s| s.id == "bumbu-kacang-1l" && s.unit_volume_ml == 1000));
        assert_eq!(db.get_settings().unwrap().shop_name, "Siomay Uhuy");

        // 2. Record flexible expense BEFORE opening stall (at home/market)
        let exp1 = db
            .record_expense(RecordExpenseInput {
                expense_date: "2026-12-03".into(),
                category: "BAHAN_PRODUKSI".into(),
                description: "Ikan, tepung, telur".into(),
                amount: 340_000,
                paid_from_cash_drawer: false,
            })
            .unwrap();
        assert!(exp1.session_id.is_none());

        // 3. Open Stall (Buka Lapak)
        let sess = db
            .open_session(OpenSessionInput {
                session_date: "2026-12-03".into(),
                opening_cash: 150_000,
                stocks: vec![
                    OpenSessionStockInput { product_id: "siomay".into(), initial_qty: 100 },
                    OpenSessionStockInput { product_id: "tahu-putih".into(), initial_qty: 40 },
                    OpenSessionStockInput { product_id: "kentang".into(), initial_qty: 30 },
                    OpenSessionStockInput { product_id: "telur".into(), initial_qty: 20 },
                ],
                supplies: vec![
                    OpenSessionSupplyInput { supply_id: "bumbu-kacang-besar".into(), opening_qty: 4.0, backup_qty: 0.0 },
                    OpenSessionSupplyInput { supply_id: "bumbu-kacang-kecil".into(), opening_qty: 4.0, backup_qty: 0.0 },
                    OpenSessionSupplyInput { supply_id: "kecap-manis".into(), opening_qty: 0.75, backup_qty: 0.0 },
                    OpenSessionSupplyInput { supply_id: "saos-sambal".into(), opening_qty: 1.0, backup_qty: 1.0 },
                ],
                notes: None,
            })
            .unwrap();
        assert_eq!(sess.status, "OPEN");

        // 4. Cash sale with rounding (-500) -> stock auto-deducted
        let tx1 = db
            .create_transaction(CreateTransactionInput {
                channel: "WALK_IN".into(),
                customer_name: None,
                is_pending: false,
                payment_method: Some("CASH".into()),
                discount_amount: 500,
                cash_received: Some(20_000),
                order_tags: vec!["Bungkus Campur".into(), "Sedang".into()],
                notes: None,
                items: vec![
                    CartItemInput { product_id: "siomay".into(), qty: 3 },
                    CartItemInput { product_id: "tahu-putih".into(), qty: 2 },
                    CartItemInput { product_id: "kentang".into(), qty: 1 },
                ],
            })
            .unwrap();
        assert_eq!(tx1.subtotal, 12_500);
        assert_eq!(tx1.total_amount, 12_000);
        assert_eq!(tx1.change_amount, Some(8_000));

        // 5. Pending WA order reserves stock & generates formatted WhatsApp receipt
        let wa_tx = db
            .create_transaction(CreateTransactionInput {
                channel: "WHATSAPP".into(),
                customer_name: Some("Ibu Rina".into()),
                is_pending: true,
                payment_method: None,
                discount_amount: 0,
                cash_received: None,
                order_tags: vec!["Bungkus Pisah".into(), "Pedas".into()],
                notes: None,
                items: vec![
                    CartItemInput { product_id: "siomay".into(), qty: 4 },
                    CartItemInput { product_id: "telur".into(), qty: 2 },
                ],
            })
            .unwrap();
        assert_eq!(wa_tx.status, "PENDING");
        let nota = db.format_whatsapp_receipt(&wa_tx.id).unwrap();
        assert!(nota.contains("*NOTA SIOMAY UHUY*"));
        assert!(nota.contains("Ibu Rina"));

        // Cancel WA order -> stock MUST be restored automatically!
        db.cancel_transaction(&wa_tx.id, "Pembeli batal").unwrap();
        let stocks_after_cancel = db.get_session_stocks(&sess.id).unwrap();
        let siomay_st = stocks_after_cancel.iter().find(|s| s.product_id == "siomay").unwrap();
        assert_eq!(siomay_st.remaining_system_qty, 97); // 100 - 3 (tx1 only)

        // 6. Mid-shift restock (40 siomay + 2 big peanut sauce bottles) & 1 damaged siomay
        db.restock_product("siomay", 40, Some("Ambil sore dari rumah".into())).unwrap();
        db.restock_supply("bumbu-kacang-besar", 2.0, None).unwrap();
        db.reduce_product_stock("siomay", 1, "DAMAGED", None).unwrap();

        // 7. Operational expense from cash drawer + Stok Awet (> 1 month) outside drawer
        db.record_expense(RecordExpenseInput {
            expense_date: "2026-12-03".into(),
            category: "OPERASIONAL".into(),
            description: "Gas & limau".into(),
            amount: 20_000,
            paid_from_cash_drawer: true,
        })
        .unwrap();
        db.record_expense(RecordExpenseInput {
            expense_date: "2026-12-03".into(),
            category: "STOK_AWET".into(),
            description: "Kecap, saos, plastik".into(),
            amount: 185_000,
            paid_from_cash_drawer: false,
        })
        .unwrap();

        // 8. Close Stall (Opname sisa dandang + sisa botol bumbu -> auto computes used ml!)
        db.close_session(CloseSessionInput {
            actual_closing_cash: 142_000, // 150k + 12k cash - 20k drawer exp
            stocks: vec![CloseStockOpnameInput {
                product_id: "siomay".into(),
                actual_remaining_qty: 135, // system has 136 -> -1 selisih
            }],
            supplies: vec![
                CloseSupplyOpnameInput { supply_id: "bumbu-kacang-besar".into(), closing_qty: 1.0 }, // 6 - 1 = 5 * 600 = 3000ml
                CloseSupplyOpnameInput { supply_id: "bumbu-kacang-kecil".into(), closing_qty: 0.5 }, // 4 - 0.5 = 3.5 * 300 = 1050ml
                CloseSupplyOpnameInput { supply_id: "kecap-manis".into(), closing_qty: 0.5 },
            ],
            notes: None,
        })
        .unwrap();

        // 9. Verify Carry-Over for next day (Kecap = 0.5!)
        let carry = db.get_carry_over_suggestions().unwrap();
        assert_eq!(carry.get("kecap-manis"), Some(&0.5));

        // 10. Verify Daily Summary & Monthly Period Summary
        let daily = db.get_daily_summary("2026-12-03").unwrap();
        assert_eq!(daily.total_revenue, 12_000);
        assert_eq!(daily.expected_cash_in_drawer, 142_000);
        assert_eq!(daily.peanut_sauce_used_ml, 4_050); // 3000 + 1050

        let period = db.get_period_summary("2026-12-01", "2026-12-31").unwrap();
        assert_eq!(period.expense_bahan_produksi, 340_000);
        assert_eq!(period.expense_stok_awet, 185_000);
        assert_eq!(period.expense_operasional, 20_000);
        assert_eq!(period.peanut_sauce_total_ml, 4_050);
        assert_eq!(period.total_stock_shrinkage, 2); // 1 damaged + 1 opname selisih

        // 11. Verify CSV Export & Clear Test Data preserves master menu!
        let csv = db.export_transactions_csv("2026-12-01", "2026-12-31").unwrap();
        assert!(csv.contains("#001,WALK_IN,PAID,CASH"));

        db.clear_test_data().unwrap();
        assert_eq!(db.list_products(false).unwrap().len(), 6);
        assert_eq!(db.get_db_health().unwrap().total_transactions, 0);
    }

    #[test]
    fn security_validation_and_csv_injection_test() {
        let mut db = PosDb::open_in_memory().expect("open in-memory db");

        // 1. Reject oversized product name (> 80 chars)
        let long_name = "A".repeat(81);
        assert!(db
            .upsert_product(UpsertProductInput {
                id: None,
                name: long_name,
                price: 2000,
                cost_price: None,
                sort_order: None,
                is_active: Some(true),
            })
            .is_err());

        // 2. Reject oversized non-image setting (> 16 KB)
        let huge_val = "x".repeat(20_000);
        assert!(db.set_setting("shop_name", &huge_val).is_err());

        // 3. Reject oversized expense description (> 200 chars)
        let long_desc = "B".repeat(201);
        assert!(db
            .record_expense(RecordExpenseInput {
                expense_date: "2026-12-22".into(),
                category: "OPERASIONAL".into(),
                description: long_desc,
                amount: 10_000,
                paid_from_cash_drawer: false,
            })
            .is_err());

        // 4. Neutralize CSV formula injection in customer_name
        db.open_session(OpenSessionInput {
            session_date: "2026-12-22".into(),
            opening_cash: 50_000,
            stocks: vec![OpenSessionStockInput {
                product_id: "siomay".into(),
                initial_qty: 20,
            }],
            supplies: vec![],
            notes: None,
        })
        .unwrap();

        db.create_transaction(CreateTransactionInput {
            channel: "WALK_IN".into(),
            customer_name: Some("=CMD|' /C calc'!A0".into()),
            is_pending: false,
            payment_method: Some("CASH".into()),
            discount_amount: 0,
            cash_received: Some(10_000),
            order_tags: vec![],
            notes: None,
            items: vec![CartItemInput {
                product_id: "siomay".into(),
                qty: 2,
            }],
        })
        .unwrap();

        let csv = db.export_transactions_csv("2026-12-22", "2026-12-22").unwrap();
        assert!(csv.contains("\"'=CMD|' /C calc'!A0\""));
    }

    #[test]
    fn expense_crud_pin_and_session_lifecycle_test() {
        let mut db = PosDb::open_in_memory().expect("open in-memory db");

        // 1. Admin PIN hashing & verification (constant-time salted SHA-256)
        assert!(!db.get_settings().unwrap().has_admin_pin);
        assert!(db.set_admin_pin(Some("12a4")).is_err()); // non-digit rejected
        assert!(db.set_admin_pin(Some("123")).is_err()); // < 4 digits rejected
        db.set_admin_pin(Some("2580")).unwrap();
        assert!(db.get_settings().unwrap().has_admin_pin);
        assert!(db.verify_admin_pin("2580").unwrap());
        assert!(!db.verify_admin_pin("0000").unwrap());
        db.set_admin_pin(None).unwrap();
        assert!(!db.get_settings().unwrap().has_admin_pin);

        // 2. Expense update & soft-delete
        let exp = db
            .record_expense(RecordExpenseInput {
                expense_date: "2026-12-22".into(),
                category: "OPERASIONAL".into(),
                description: "Bensin salah ketik".into(),
                amount: 350_000,
                paid_from_cash_drawer: false,
            })
            .unwrap();
        let updated = db
            .update_expense(
                &exp.id,
                RecordExpenseInput {
                    expense_date: "2026-12-22".into(),
                    category: "OPERASIONAL".into(),
                    description: "Bensin motor".into(),
                    amount: 35_000,
                    paid_from_cash_drawer: true,
                },
            )
            .unwrap();
        assert_eq!(updated.amount, 35_000);
        assert_eq!(updated.description, "Bensin motor");
        assert!(updated.paid_from_cash_drawer);

        db.delete_expense(&exp.id).unwrap();
        assert!(db.list_expenses("2026-12-01", "2026-12-31").unwrap().is_empty());

        // 3. Pending WA -> Mark Paid + Cancel Session + Auto-Close Session
        db.open_session(OpenSessionInput {
            session_date: "2026-12-22".into(),
            opening_cash: 100_000,
            stocks: vec![OpenSessionStockInput {
                product_id: "siomay".into(),
                initial_qty: 30,
            }],
            supplies: vec![],
            notes: None,
        })
        .unwrap();

        let pending_tx = db
            .create_transaction(CreateTransactionInput {
                channel: "WHATSAPP".into(),
                customer_name: Some("Bu Sari".into()),
                is_pending: true,
                payment_method: None,
                discount_amount: 0,
                cash_received: None,
                order_tags: vec!["Bungkus".into()],
                notes: None,
                items: vec![CartItemInput {
                    product_id: "siomay".into(),
                    qty: 5,
                }],
            })
            .unwrap();
        assert_eq!(pending_tx.status, "PENDING");

        let paid_tx = db
            .mark_transaction_paid(&pending_tx.id, "QRIS", None)
            .unwrap();
        assert_eq!(paid_tx.status, "PAID");
        assert_eq!(paid_tx.payment_method.as_deref(), Some("QRIS"));

        let auto_closed = db
            .auto_close_session(Some("Auto tutup 22:00".to_string()))
            .unwrap();
        assert_eq!(auto_closed.status, "CLOSED");
        assert!(db.get_active_session().unwrap().is_none());

        // Re-open & cancel session cleanly
        db.open_session(OpenSessionInput {
            session_date: "2026-12-23".into(),
            opening_cash: 100_000,
            stocks: vec![],
            supplies: vec![],
            notes: None,
        })
        .unwrap();
        let cancelled = db.cancel_session(Some("Salah buka".to_string())).unwrap();
        assert_eq!(cancelled.status, "CANCELLED");
        assert!(db.get_active_session().unwrap().is_none());

        // 4. Soft-delete Product, Preset, Supply, and delete_setting
        let prod = db
            .upsert_product(UpsertProductInput {
                id: None,
                name: "Otak-otak Tes".into(),
                price: 3000,
                cost_price: Some(1500),
                sort_order: Some(99),
                is_active: Some(true),
            })
            .unwrap();
        db.delete_product(&prod.id).unwrap();
        assert!(!db.list_products(true).unwrap().iter().any(|p| p.id == prod.id));

        let preset = db
            .save_preset(BundlePreset {
                id: "".into(),
                name: "Paket Tes".into(),
                target_price: 25000,
                items: vec![],
                sort_order: 99,
                is_active: true,
            })
            .unwrap();
        db.delete_preset(&preset.id).unwrap();
        assert!(!db.list_presets().unwrap().iter().any(|p| p.id == preset.id));

        let sup = db
            .upsert_supply(UpsertSupplyInput {
                id: None,
                group_name: "Pelengkap".into(),
                label: "Botol Tes".into(),
                unit_volume_ml: 500,
                carry_over: false,
                is_active: Some(true),
            })
            .unwrap();
        db.delete_supply(&sup.id).unwrap();
        assert!(!db.list_supplies().unwrap().iter().any(|s| s.id == sup.id));

        db.set_setting("qris_image_path", "data:image/png;base64,AAAA").unwrap();
        assert!(db.get_settings().unwrap().qris_image_path.is_some());
        db.delete_setting("qris_image_path").unwrap();
        assert!(db.get_settings().unwrap().qris_image_path.is_none());
    }
}
