# Siomay Uhuy POS (Offline-First Android & Desktop)

Aplikasi kasir mandiri **offline-first** berbasis **Tauri v2 + Rust + SQLite lokal + React/TypeScript** yang dirancang khusus untuk operasional **lapak motor Siomay Ikan Tenggiri** (buka lapak di lokasi, jualan sampai habis, tanpa ketergantungan internet).

- **Versi Terbaru:** `v2.3.1`
- **APK Rilis:** [GitHub Releases](https://github.com/miftahrjierd/POS-/releases/latest)
- **Target Utama:** Android HP (`aarch64`, 390×844) & responsif Tablet (`>= 700px`)

---

## Pembaruan Terbaru (`v2.3.1`)

- **Tombol Hapus Lengkap di Pengaturan:** Kini bisa hapus **Menu**, **Paket Campur**, **Botol Bumbu**, serta **Hapus Logo Kustom** & **Hapus Foto QRIS** dengan konfirmasi 2× ketuk (*soft-delete* aman, riwayat nota lama tetap utuh).
- **Tombol Pintas `Update` di Header Pengaturan:** Langsung terlihat di pojok kanan atas layar Pengaturan tanpa perlu menggeser tab ke kanan.

### Fitur Utama (`v2.3.0`)
- **Update Otomatis dari Dalam Aplikasi (Tanpa Install Ulang):** Buka **Keuangan → Pengaturan → Database & Update → Cek Update Sekarang**. Unduh APK langsung dari GitHub Releases dan update timpa tanpa menghapus data SQLite.
- **Tab & Tombol Khusus QRIS (1 Ketuk):** Navigasi bawah 5 tab (`Kasir | Stok | [QRIS] | Riwayat | Keuangan`). Saat tab QRIS dibuka, layar otomatis tetap menyala (*keep screen on*) dan kecerahan naik sementara agar mudah discan pembeli.
- **Tahan Pesanan / Antrian (Hold Order):** Ketuk tombol **Tahan** di keranjang untuk menyimpan pesanan Pembeli A sementara, layani Pembeli B, lalu lanjutkan lagi Pembeli A dengan 1 ketuk.
- **Simpan Otomatis Stok Bawaan Dandang & Bumbu:** Angka stok bawaan dandang dan botol bumbu non-carry-over otomatis tersimpan untuk buka lapak hari berikutnya (tersedia juga tombol **Simpan Default**).
- **Opsi Botol 1 Liter (`1000 ml`):** Otomatis tersedia di **Buka Lapak → 3. Bawaan Bumbu di Motor** dan pilihan cepat (`300 ml | 500 ml | 600 ml | 1 Liter | 1.5 Liter`) di **Pengaturan → Botol Bumbu**.
- **Variasi Nominal Uang Pembeli:** Tambah, hapus, atau reset tombol pecahan uang cepat di **Pengaturan → Kasir & Stok**.
- **Peringatan Stok Dandang Menipis:** Banner peringatan + tombol `+ Restock`, sorotan kuning kartu menu, badge `!` di tab Stok, serta toast peringatan otomatis setelah transaksi (batas bisa diatur di Pengaturan).
- **Edit & Hapus Catatan Belanja:** Bisa ubah nominal/keterangan atau hapus catatan pengeluaran langsung di tab **Keuangan**.
- **Backup & Restore Praktis di HP Android:** 1 tap **Backup & Kirim ke WA / Google Drive (`.db` / `.csv`)** lewat Android Share Sheet, dan **Restore** langsung pilih file `.db` dari penyimpanan HP (tanpa ketik path manual).
- **Fix Tombol Back & Gestur Geser Samping Android:** Menutup popup → kembali ke halaman/tab sebelumnya → minta tekan 2× dalam 2 detik sebelum keluar aplikasi.
- **Fix Tab Strip Pengaturan:** Tab navigasi di layar Pengaturan tidak lagi kolaps/gepeng.

### Keamanan (`Security-by-Default`)
- **Strict GitHub HTTPS Host Allowlist + Verifikasi SHA-256:** In-App Updater hanya mengizinkan unduhan APK dari domain resmi GitHub HTTPS (`github.com` & `*.githubusercontent.com`), memvalidasi *magic bytes* APK (`PK\x03\x04`), memeriksa hash `SHA-256`, membatasi ukuran maksimal 100 MB, dan menghapus otomatis file rusak.
- **PIN Pengaman 4 Angka (Opsional):** Lindungi akses **Pengaturan** dan **Batalkan Shift** dengan PIN 4 angka (disimpan sebagai *salted SHA-256* + *constant-time comparison*), sementara layar **Kasir** tetap tanpa login agar cepat saat ramai.
- **Proteksi Database & Ekspor:** `android:allowBackup="false"`, validasi header `SQLite format 3` sebelum Restore, sanitasi *CSV formula injection* (`=`, `+`, `-`, `@`), validasi panjang input sisi Rust, dan **Content Security Policy (CSP)** ketat di `tauri.conf.json`.
- **Automated Tests:** 3 unit test di `crates/pos-core` mencakup alur harian/bulanan, validasi input & anti-CSV injection, PIN hashing, CRUD pengeluaran, dan siklus shift.

---

## Struktur Proyek

```text
POS/
├── crates/pos-core/        # Mesin database SQLite lokal (11 tabel UUID v7 siap cloud sync)
├── apps/kasir-tauri/       # Frontend React/TypeScript + host Tauri v2 + bridge Android Kotlin
├── UI/                     # Desain & prototype interaktif FigCraft (pos-siomay-v2.figcraft)
└── release-apk.ps1         # Script 1 perintah untuk bump versi, build, sign, & hitung SHA-256 APK
```

---

## Cara Build & Rilis Versi Baru

1. Jalankan pengujian Rust & build frontend:
   ```powershell
   cargo test --workspace --offline
   npm --prefix apps/kasir-tauri run build
   ```
2. Build, zipalign, tanda tangan, dan hitung `SHA-256` APK rilis (`aarch64`):
   ```powershell
   .\release-apk.ps1 -Version "2.3.1" -Notes "Ringkasan perubahan"
   ```
3. Upload `Siomay-Uhuy-POS.apk` beserta baris `SHA256: ...` ke **GitHub Releases** dengan tag `v2.3.1`. HP yang sudah terpasang aplikasi akan otomatis mendeteksi pembaruan saat terhubung internet.
