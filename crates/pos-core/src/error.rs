use thiserror::Error;

#[derive(Debug, Error)]
pub enum PosError {
    #[error("Kesalahan database: {0}")]
    Db(#[from] rusqlite::Error),

    #[error("Kesalahan format JSON: {0}")]
    Json(#[from] serde_json::Error),

    #[error("Kesalahan berkas: {0}")]
    Io(#[from] std::io::Error),

    #[error("Lapak belum dibuka. Silakan buka lapak terlebih dahulu.")]
    NoActiveSession,

    #[error("Masih ada sesi lapak yang terbuka. Tutup lapak dulu sebelum membuka sesi baru.")]
    SessionAlreadyOpen,

    #[error("Stok {item} tidak cukup (sisa {available}, diminta {requested}).")]
    InsufficientStock {
        item: String,
        available: i64,
        requested: i64,
    },

    #[error("Data tidak ditemukan: {0}")]
    NotFound(String),

    #[error("Input tidak valid: {0}")]
    InvalidInput(String),
}

pub type PosResult<T> = Result<T, PosError>;
