//! Read-only twin of the heavy public GET routes in backend/ (catalog, detail,
//! search). Same SQL, same JSON. Express keeps every write and stays the
//! fallback; nginx decides which one answers. test/reader-parity.pg.test.js
//! compares the two on every change.

mod params;
mod search;

use axum::{
    Router,
    extract::{Path, RawQuery, State},
    http::{StatusCode, header},
    response::{IntoResponse, Response},
    routing::get,
};
use chrono::{DateTime, Utc};
use params::{Param, int_in_range, js_trim, param, truncate_utf16};
use serde::{Serialize, Serializer};
use serde_json::{Value, json};
use sqlx::{
    FromRow, PgPool,
    postgres::{PgConnectOptions, PgPoolOptions},
};
use std::{
    collections::HashMap,
    env,
    hash::{DefaultHasher, Hash, Hasher},
    io::{Read, Write},
    sync::{Arc, LazyLock, Mutex},
    time::{Duration, Instant},
};

/// How long search may use its in-memory copy of the catalog.
const SEARCH_TTL: Duration = Duration::from_secs(15);
const READ_COUNT_FLUSH: Duration = Duration::from_secs(5);

static R2_BASE: LazyLock<String> = LazyLock::new(|| env::var("R2_PUBLIC_URL").unwrap_or_default());

struct App {
    db: PgPool,
    catalog: tokio::sync::Mutex<Option<(Instant, Arc<Catalog>)>>,
    /// Pending read_count increments, written in one batch.
    reads: Mutex<HashMap<i32, i32>>,
}

// ---------- rows; field order is the JSON key order of the Express routes ----------

#[derive(FromRow, Serialize)]
struct Content {
    id: i32,
    sub_field_id: Option<i32>,
    title: String,
    author: Option<String>,
    description: Option<String>,
    content_type: Option<String>,
    source_url: Option<String>,
    #[serde(serialize_with = "public_url")]
    file_url: Option<String>,
    #[serde(serialize_with = "public_url")]
    cover_url: Option<String>,
    #[serde(serialize_with = "tag_list")]
    tags: Option<String>,
    language: Option<String>,
    page_count: Option<i32>,
    duration: Option<i32>,
    difficulty_score: Option<i32>,
    is_featured: Option<bool>,
    read_count: Option<i32>,
    #[serde(serialize_with = "iso_date")]
    created_at: Option<DateTime<Utc>>,
    #[serde(serialize_with = "iso_date")]
    updated_at: Option<DateTime<Utc>>,
    license: Option<String>,
    source_name: Option<String>,
    kind: Option<String>,
    doi: Option<String>,
    publication: Option<String>,
}

#[derive(FromRow, Serialize)]
struct ContentDetail {
    #[sqlx(flatten)]
    #[serde(flatten)]
    content: Content,
    sub_field_name: Option<String>,
    sub_field_slug: Option<String>,
    field_name: Option<String>,
    field_slug: Option<String>,
}

#[derive(FromRow, Serialize)]
struct Hit {
    id: i32,
    title: String,
    author: Option<String>,
    description: Option<String>,
    content_type: Option<String>,
    #[serde(serialize_with = "public_url")]
    cover_url: Option<String>,
    #[serde(serialize_with = "public_url")]
    file_url: Option<String>,
    source_url: Option<String>,
    sub_field_name: Option<String>,
    field_name: Option<String>,
}

struct Catalog {
    hits: Vec<Hit>,
    index: search::Index,
}

fn public_url<S: Serializer>(value: &Option<String>, s: S) -> Result<S::Ok, S::Error> {
    match value.as_deref() {
        None | Some("") => s.serialize_none(),
        Some(url) if url.starts_with("http://") || url.starts_with("https://") => {
            s.serialize_str(url)
        }
        Some(path) => s.serialize_str(&format!("{}{path}", *R2_BASE)),
    }
}

/// `tags` holds a JSON string; a broken one must not fail the whole list.
fn tag_list<S: Serializer>(value: &Option<String>, s: S) -> Result<S::Ok, S::Error> {
    let tags = value.as_deref().and_then(|raw| {
        serde_json::from_str::<Value>(raw)
            .ok()
            .filter(Value::is_array)
    });
    tags.unwrap_or_else(|| json!([])).serialize(s)
}

fn iso_date<S: Serializer>(value: &Option<DateTime<Utc>>, s: S) -> Result<S::Ok, S::Error> {
    match value {
        Some(date) => s.serialize_str(&date.format("%Y-%m-%dT%H:%M:%S%.3fZ").to_string()),
        None => s.serialize_none(),
    }
}

// ---------- responses ----------

/// Message for the client; the cause only goes to the log.
struct Failure(StatusCode, &'static str);

fn bad_request(message: &'static str) -> Failure {
    Failure(StatusCode::BAD_REQUEST, message)
}

fn internal<E: std::fmt::Display>(message: &'static str) -> impl FnOnce(E) -> Failure {
    move |cause| {
        eprintln!("[reader] {message}: {cause}");
        Failure(StatusCode::INTERNAL_SERVER_ERROR, message)
    }
}

impl IntoResponse for Failure {
    fn into_response(self) -> Response {
        let body = json!({ "status": "error", "message": self.1 }).to_string();
        (self.0, [(header::CONTENT_TYPE, JSON)], body).into_response()
    }
}

const JSON: &str = "application/json; charset=utf-8";

#[derive(Serialize)]
struct Success<T> {
    status: &'static str,
    data: T,
    meta: Value,
}

fn success<T: Serialize>(data: T, meta: Value) -> Result<Response, Failure> {
    let body = serde_json::to_vec(&Success {
        status: "success",
        data,
        meta,
    })
    .map_err(internal("Internal server error"))?;
    // nginx answers If-None-Match from this.
    let mut hasher = DefaultHasher::new();
    body.hash(&mut hasher);
    let etag = format!("W/\"{:x}-{:016x}\"", body.len(), hasher.finish());
    Ok((
        [
            (header::CONTENT_TYPE, JSON.to_string()),
            (header::ETAG, etag),
        ],
        body,
    )
        .into_response())
}

type Reply = Result<Response, Failure>;
type Shared = State<Arc<App>>;

// ---------- routes ----------

/// GET /api/contents?page=&limit=&field_id=&kind=
async fn list(State(app): Shared, RawQuery(query): RawQuery) -> Reply {
    let query = query.unwrap_or_default();
    let page = int_in_range(&param(&query, "page"), 1, 100_000)
        .map_err(|()| bad_request("page harus bilangan bulat ≥ 1"))?
        .unwrap_or(1);
    let limit = int_in_range(&param(&query, "limit"), 1, 100)
        .map_err(|()| bad_request("limit harus bilangan bulat 1-100"))?
        .unwrap_or(20);
    let field_id = int_in_range(&param(&query, "field_id"), 1, 1_000_000)
        .map_err(|()| bad_request("field_id tidak valid"))?
        .map(|id| id as i32);
    let kind = match param(&query, "kind") {
        Param::Missing => None,
        Param::Text(kind) if kind.is_empty() => None,
        Param::Text(kind) if kind == "book" || kind == "journal" => Some(kind),
        _ => return Err(bad_request("kind tidak valid")),
    };
    let offset = (page - 1) * limit;

    let result = async {
        if let Some(field_id) = field_id {
            let total: i64 = sqlx::query_scalar(
                "SELECT count(*) FROM contents c JOIN sub_fields s ON c.sub_field_id = s.id \
                 WHERE s.field_id = $1 AND ($2::text IS NULL OR c.kind = $2)",
            )
            .bind(field_id)
            .bind(&kind)
            .fetch_one(&app.db)
            .await?;
            let rows: Vec<Content> = sqlx::query_as(
                "SELECT c.* FROM contents c JOIN sub_fields s ON c.sub_field_id = s.id \
                 WHERE s.field_id = $1 AND ($4::text IS NULL OR c.kind = $4) ORDER BY c.id LIMIT $2 OFFSET $3",
            )
            .bind(field_id)
            .bind(limit)
            .bind(offset)
            .bind(&kind)
            .fetch_all(&app.db)
            .await?;
            Ok::<_, sqlx::Error>((total, rows))
        } else {
            let total: i64 = sqlx::query_scalar(
                "SELECT count(*) FROM contents WHERE ($1::text IS NULL OR kind = $1)",
            )
            .bind(&kind)
            .fetch_one(&app.db)
            .await?;
            let rows: Vec<Content> = sqlx::query_as(
                "SELECT * FROM contents WHERE ($3::text IS NULL OR kind = $3) ORDER BY id LIMIT $1 OFFSET $2",
            )
            .bind(limit)
            .bind(offset)
            .bind(&kind)
            .fetch_all(&app.db)
            .await?;
            Ok((total, rows))
        }
    };
    let (total, rows) = result.await.map_err(internal("Gagal mengambil konten"))?;
    let total_pages = (total + limit - 1) / limit;
    success(
        rows,
        json!({ "page": page, "limit": limit, "total": total, "total_pages": total_pages }),
    )
}

/// GET /api/contents/search?q=&limit=
async fn keyword_search(State(app): Shared, RawQuery(query): RawQuery) -> Reply {
    let query = query.unwrap_or_default();
    let q = match param(&query, "q") {
        Param::Text(q) if !q.is_empty() => q,
        _ => return Err(bad_request("Parameter q diperlukan")),
    };
    let term = truncate_utf16(js_trim(&q), 100);
    if term.is_empty() {
        return Err(bad_request("Parameter q diperlukan"));
    }
    let limit = int_in_range(&param(&query, "limit"), 1, 100)
        .map_err(|()| bad_request("limit harus bilangan bulat 1-100"))?
        .unwrap_or(50);

    let rows: Vec<Content> = sqlx::query_as(
        "SELECT * FROM contents WHERE (title ILIKE $1 OR author ILIKE $1 OR tags ILIKE $1) \
         ORDER BY id LIMIT $2",
    )
    .bind(format!("%{term}%"))
    .bind(limit)
    .fetch_all(&app.db)
    .await
    .map_err(internal("Gagal melakukan pencarian"))?;
    let total = rows.len();
    success(rows, json!({ "total": total }))
}

/// GET /api/contents/{id}
async fn detail(State(app): Shared, Path(id): Path<String>) -> Reply {
    // PostgreSQL parses the id, as it does for Express: "abc" is a 500 there too.
    let row: Option<ContentDetail> = sqlx::query_as(
        "SELECT c.*, s.name AS sub_field_name, s.slug AS sub_field_slug, f.name AS field_name, f.slug AS field_slug \
         FROM contents c LEFT JOIN sub_fields s ON c.sub_field_id = s.id LEFT JOIN fields f ON s.field_id = f.id \
         WHERE c.id = $1::text::int4",
    )
    .bind(id)
    .fetch_optional(&app.db)
    .await
    .map_err(internal("Gagal mengambil konten"))?;
    let Some(row) = row else {
        return Err(Failure(StatusCode::NOT_FOUND, "Konten tidak ditemukan"));
    };
    if let Ok(mut reads) = app.reads.lock() {
        *reads.entry(row.content.id).or_insert(0) += 1;
    }
    success(row, json!({}))
}

/// GET /api/search?q=
async fn fuzzy_search(State(app): Shared, RawQuery(query): RawQuery) -> Reply {
    const FAILED: &str = "Gagal mencari konten";
    let variants = match param(&query.unwrap_or_default(), "q") {
        Param::Text(q) => search::query_variants(&q),
        _ => Vec::new(),
    };
    if variants.is_empty() {
        return Err(bad_request("Parameter q diperlukan"));
    }
    let catalog = app.catalog().await.map_err(internal(FAILED))?;
    // CPU-bound: keep it off the threads that serve the other requests.
    tokio::task::spawn_blocking(move || {
        let data: Vec<&Hit> = catalog
            .index
            .search(&variants)
            .into_iter()
            .map(|i| &catalog.hits[i])
            .collect();
        let total = data.len();
        success(data, json!({ "query": variants[0], "total": total }))
    })
    .await
    .map_err(internal(FAILED))?
}

async fn health(State(app): Shared) -> StatusCode {
    match sqlx::query("SELECT 1").execute(&app.db).await {
        Ok(_) => StatusCode::OK,
        Err(_) => StatusCode::SERVICE_UNAVAILABLE,
    }
}

impl App {
    /// Holding the lock while loading lets one request load for all waiters.
    async fn catalog(&self) -> Result<Arc<Catalog>, sqlx::Error> {
        let mut slot = self.catalog.lock().await;
        if let Some((loaded, catalog)) = slot.as_ref()
            && loaded.elapsed() < SEARCH_TTL
        {
            return Ok(catalog.clone());
        }
        let mut hits: Vec<Hit> = sqlx::query_as(
            "SELECT c.id, c.title, c.author, c.description, c.content_type, c.cover_url, c.file_url, \
             c.source_url, s.name AS sub_field_name, f.name AS field_name \
             FROM contents c LEFT JOIN sub_fields s ON c.sub_field_id = s.id LEFT JOIN fields f ON s.field_id = f.id \
             ORDER BY c.id",
        )
        .fetch_all(&self.db)
        .await?;
        for hit in &mut hits {
            let parts = [&hit.description, &hit.sub_field_name, &hit.field_name];
            let parts: Vec<&str> = parts
                .into_iter()
                .filter_map(|p| p.as_deref().filter(|p| !p.is_empty()))
                .collect();
            hit.description = Some(parts.join(" "));
        }
        let index = search::Index::new(hits.iter().map(|hit| {
            [
                Some(hit.title.as_str()),
                hit.author.as_deref(),
                hit.description.as_deref(),
            ]
        }));
        let catalog = Arc::new(Catalog { hits, index });
        *slot = Some((Instant::now(), catalog.clone()));
        Ok(catalog)
    }

    /// Best effort, like the fire-and-forget increment in Express.
    async fn flush_reads(&self) {
        let pending = match self.reads.lock() {
            Ok(mut reads) => std::mem::take(&mut *reads),
            Err(_) => return,
        };
        if pending.is_empty() {
            return;
        }
        let (ids, counts): (Vec<i32>, Vec<i32>) = pending.into_iter().unzip();
        let result = sqlx::query(
            "UPDATE contents c SET read_count = c.read_count + d.n \
             FROM unnest($1::int4[], $2::int4[]) AS d(id, n) WHERE c.id = d.id",
        )
        .bind(ids)
        .bind(counts)
        .execute(&self.db)
        .await;
        if let Err(cause) = result {
            eprintln!("[reader] read_count: {cause}");
        }
    }
}

/// `edulib-reader healthcheck`: the image has no curl.
fn healthcheck(port: u16) -> bool {
    let probe = || -> std::io::Result<bool> {
        let mut stream = std::net::TcpStream::connect(("127.0.0.1", port))?;
        stream.set_read_timeout(Some(Duration::from_secs(4)))?;
        stream
            .write_all(b"GET /healthz HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n")?;
        let mut status = [0; 12];
        stream.read_exact(&mut status)?;
        Ok(&status == b"HTTP/1.1 200")
    };
    probe().unwrap_or(false)
}

#[tokio::main]
async fn main() -> Result<(), Box<dyn std::error::Error>> {
    let var = |name: &str, default: &str| env::var(name).unwrap_or_else(|_| default.into());
    let port: u16 = var("PORT", "3002").parse()?;
    if env::args().nth(1).as_deref() == Some("healthcheck") {
        std::process::exit(if healthcheck(port) { 0 } else { 1 });
    }

    let options = PgConnectOptions::new()
        .host(&var("DB_HOST", "127.0.0.1"))
        .port(var("DB_PORT", "5432").parse()?)
        .database(&env::var("DB_DATABASE")?)
        .username(&env::var("DB_USER")?)
        .password(&env::var("DB_PASSWORD")?)
        .application_name("edulib-reader");
    let db = PgPoolOptions::new()
        .max_connections(10)
        .acquire_timeout(Duration::from_secs(2))
        .connect_lazy_with(options);
    let app = Arc::new(App {
        db,
        catalog: Default::default(),
        reads: Default::default(),
    });

    let flusher = app.clone();
    tokio::spawn(async move {
        loop {
            tokio::time::sleep(READ_COUNT_FLUSH).await;
            flusher.flush_reads().await;
        }
    });

    // Express ignores a trailing slash.
    let router = Router::new()
        .route("/healthz", get(health))
        .route("/api/contents", get(list))
        .route("/api/contents/", get(list))
        .route("/api/contents/search", get(keyword_search))
        .route("/api/contents/search/", get(keyword_search))
        .route("/api/contents/{id}", get(detail))
        .route("/api/contents/{id}/", get(detail))
        .route("/api/search", get(fuzzy_search))
        .route("/api/search/", get(fuzzy_search))
        .with_state(app.clone());
    let listener = tokio::net::TcpListener::bind((var("HOST", "127.0.0.1"), port)).await?;
    println!("[reader] listening on {}", listener.local_addr()?);

    let mut terminate = tokio::signal::unix::signal(tokio::signal::unix::SignalKind::terminate())?;
    axum::serve(listener, router)
        .with_graceful_shutdown(async move {
            tokio::select! {
                _ = terminate.recv() => {}
                _ = tokio::signal::ctrl_c() => {}
            }
        })
        .await?;
    app.flush_reads().await;
    Ok(())
}
