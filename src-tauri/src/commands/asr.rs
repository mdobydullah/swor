//! On-device speech-to-text with TinyASR: model downloads and transcription.

use std::borrow::Cow;
use std::collections::hash_map::Entry;
use std::collections::HashMap;
use std::fs::{self, File};
use std::io::{self, BufReader, BufWriter, Write};
use std::path::{Path, PathBuf};
use std::sync::{mpsc, Mutex, MutexGuard, PoisonError};
use std::time::{Duration, Instant};

use flate2::read::MultiGzDecoder;
use serde::Serialize;
use sha2::{Digest, Sha256};
use tauri::async_runtime::{channel, spawn_blocking, Sender};
use tauri::ipc::{InvokeBody, Request};
use tauri::{command, AppHandle, Emitter, Manager};

use super::asr_packs::PACKS;

// ---------------------------------------------------------------------------
// Catalog
// ---------------------------------------------------------------------------

/// Pinned to a revision so the sizes and hashes below stay valid when upstream
/// publishes new models.
const BASE_URL: &str = "https://huggingface.co/TelegramMessenger/TinyASR/resolve/0b8ad96c026b90e3d47e20fa2b3d7b0c87a68239/models";

/// A file published gzipped and stored uncompressed (TinyASR cannot read gzip).
pub(super) struct Asset {
    /// Name on disk; the published name is this plus `.gz`.
    pub(super) file: &'static str,
    pub(super) gz_bytes: u64,
    pub(super) gz_sha256: &'static str,
}

pub(super) struct Pack {
    pub(super) id: &'static str,
    pub(super) label: &'static str,
    pub(super) languages: &'static [&'static str],
    pub(super) asset: Asset,
}

/// Voice activity detection, needed by every pack.
const VAD: Asset = Asset {
    file: "silero_vad.onnx",
    gz_bytes: 1_936_861,
    gz_sha256: "4f4fd094f7d05a852d037c5c190c91fd2c0b87047f4f788da63ad7322e7fbc13",
};

/// Spoken language identification, needed to resolve `auto`.
const LID: Asset = Asset {
    file: "tinylid.bin",
    gz_bytes: 3_877_996,
    gz_sha256: "40237963d6012b31ac8a62a3efe887f0a1a1a07ed6dd99bf0b3e48b739029876",
};

const SHARED_ASSETS: &[&Asset] = &[&VAD, &LID];

const AUTO: &str = "auto";
const LANGUAGE_HEADER: &str = "x-asr-language";
/// Comma-separated codes `auto` may choose from: the user's languages. Any other
/// candidate would only add wrong guesses.
const CANDIDATES_HEADER: &str = "x-asr-candidates";
/// The user's dictionary terms: a JSON array with everything but ASCII escaped, as headers can't
/// hold it.
const TERMS_HEADER: &str = "x-asr-terms";
const PROGRESS_EVENT: &str = "asr-download-progress";
const PROGRESS_INTERVAL: Duration = Duration::from_millis(100);

/// Codes the models spell differently.
const MODEL_CODES: &[(&str, &str)] = &[("nn", "no-Nynorsk")];

/// One code for languages that only the audio can tell apart: Kurmanji and Sorani.
const HEARD_LANGUAGES: &[&str] = &["ku"];

/// 0.2 s: anything shorter is an accidental tap, not speech.
const MIN_SAMPLES: usize = tinyasr::SAMPLE_RATE as usize / 5;

fn find_pack(id: &str) -> Result<&'static Pack, String> {
    PACKS
        .iter()
        .find(|p| p.id == id)
        .ok_or_else(|| format!("Unknown on-device model \"{id}\"."))
}

fn models_dir(app: &AppHandle) -> Result<PathBuf, String> {
    app.path()
        .app_data_dir()
        .map(|dir| dir.join("models").join("tinyasr"))
        .map_err(|e| format!("Could not locate the app data folder: {e}"))
}

fn is_installed(dir: &Path, asset: &Asset) -> bool {
    dir.join(asset.file).is_file()
}

// ---------------------------------------------------------------------------
// Pure helpers
// ---------------------------------------------------------------------------

/// The request body as bytes. Tauri sends a raw body as-is over its custom IPC
/// protocol, but as a JSON array of numbers where that protocol is unavailable
/// (the postMessage fallback), so both forms are accepted.
fn body_bytes(body: &InvokeBody) -> Result<Cow<'_, [u8]>, String> {
    let invalid = || "Invalid audio data: expected raw bytes.".to_string();
    match body {
        InvokeBody::Raw(bytes) => Ok(Cow::Borrowed(bytes)),
        InvokeBody::Json(serde_json::Value::Array(values)) => values
            .iter()
            .map(|v| v.as_u64().and_then(|n| u8::try_from(n).ok()))
            .collect::<Option<Vec<u8>>>()
            .map(Cow::Owned)
            .ok_or_else(invalid),
        InvokeBody::Json(_) => Err(invalid()),
    }
}

fn decode_pcm(bytes: &[u8]) -> Result<Vec<f32>, String> {
    if bytes.len() % 4 != 0 {
        return Err("Invalid audio data: expected 32-bit float samples.".into());
    }
    Ok(bytes
        .chunks_exact(4)
        .map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]]))
        // A stray NaN would spread through the whole decode
        .map(|s| if s.is_finite() { s } else { 0.0 })
        .collect())
}

/// A hint must never stand in the way of a transcription, so an unreadable one is no hint.
fn parse_terms(header: Option<&str>) -> Vec<String> {
    header
        .and_then(|json| serde_json::from_str(json).ok())
        .unwrap_or_default()
}

/// `join` marks a word written without a space before it.
fn join_words<'a>(words: impl IntoIterator<Item = (&'a str, bool)>) -> String {
    let mut text = String::new();
    for (word, join) in words {
        if !join && !text.is_empty() {
            text.push(' ');
        }
        text.push_str(word);
    }
    text.trim().to_string()
}

#[derive(Debug, PartialEq)]
enum Resolution {
    Use {
        pack_id: &'static str,
        language: &'static str,
    },
    /// Several languages are possible: the audio has to decide.
    Detect(Vec<&'static str>),
}

/// `candidates` only matter for `auto`. Those no installed pack covers are ignored,
/// which includes codes this app doesn't know.
fn resolve_language(
    requested: &str,
    candidates: &[String],
    installed: &[&str],
) -> Result<Resolution, String> {
    if requested != AUTO {
        return find_language(requested, installed)
            .map(|(pack_id, language)| Resolution::Use { pack_id, language })
            .ok_or_else(|| {
                format!("No on-device model installed for \"{requested}\". Download one in Settings → Transcription.")
            });
    }

    let mut usable: Vec<(&'static str, &'static str)> = Vec::new();
    for found in candidates
        .iter()
        .filter_map(|c| find_language(c, installed))
    {
        if !usable.contains(&found) {
            usable.push(found);
        }
    }
    match usable[..] {
        [] => Err("No on-device model installed. Download one in Settings → Transcription.".into()),
        [(pack_id, language)] => Ok(Resolution::Use { pack_id, language }),
        _ => Ok(Resolution::Detect(
            usable.iter().map(|(_, language)| *language).collect(),
        )),
    }
}

/// What the models call a language of the catalog.
fn model_code(language: &'static str) -> &'static str {
    MODEL_CODES
        .iter()
        .find(|(code, _)| *code == language)
        .map_or(language, |(_, model_code)| model_code)
}

/// Which of `candidates` a detected code stands for. It can be more exact than the
/// candidate, such as "ku-Sorani" for "ku".
fn find_detected(detected: &str, candidates: &[&'static str]) -> Option<&'static str> {
    candidates.iter().copied().find(|language| {
        detected
            .strip_prefix(model_code(language))
            .is_some_and(|variant| variant.is_empty() || variant.starts_with('-'))
    })
}

fn installed_packs(dir: &Path) -> Vec<&'static str> {
    PACKS
        .iter()
        .filter(|p| is_installed(dir, &p.asset))
        .map(|p| p.id)
        .collect()
}

fn normalize_language(language: &str) -> String {
    language.trim().to_ascii_lowercase()
}

fn normalize_candidates<'a>(candidates: impl IntoIterator<Item = &'a str>) -> Vec<String> {
    candidates.into_iter().map(normalize_language).collect()
}

/// Whether transcribing `language` can start, without loading any model.
fn check_ready(dir: &Path, language: &str, candidates: &[String]) -> Result<(), String> {
    resolve_language(
        &normalize_language(language),
        candidates,
        &installed_packs(dir),
    )
    .map(|_| ())
}

/// The installed pack to use for a language and the catalog's copy of its code. When
/// several cover it, the first in the catalog's order of preference.
fn find_language(code: &str, installed: &[&str]) -> Option<(&'static str, &'static str)> {
    PACKS
        .iter()
        .filter(|p| installed.contains(&p.id))
        .find_map(|p| {
            let language = p.languages.iter().find(|l| **l == code)?;
            Some((p.id, *language))
        })
}

// ---------------------------------------------------------------------------
// Worker thread
// ---------------------------------------------------------------------------

enum Job {
    Transcribe {
        dir: PathBuf,
        pcm: Vec<f32>,
        language: String,
        candidates: Vec<String>,
        terms: Vec<String>,
        reply: Sender<Result<AsrTranscript, String>>,
    },
    /// Runs on the worker so no transcription can reload the pack between
    /// dropping it from memory and deleting its file.
    Delete {
        dir: PathBuf,
        pack: &'static Pack,
        reply: Sender<Result<(), String>>,
    },
}

/// Every TinyASR call happens on this one thread: it owns the loaded models and
/// decoding never occupies the async runtime.
static WORKER: Mutex<Option<mpsc::Sender<Job>>> = Mutex::new(None);

/// The guarded values are never left half-updated, so a poisoned lock is usable.
fn lock<T>(mutex: &Mutex<T>) -> MutexGuard<'_, T> {
    mutex.lock().unwrap_or_else(PoisonError::into_inner)
}

/// Queue a job, starting the worker on first use (or again if it died).
fn send_job(job: Job) -> Result<(), String> {
    let mut worker = lock(&WORKER);
    let job = match worker.as_ref() {
        Some(sender) => match sender.send(job) {
            Ok(()) => return Ok(()),
            Err(mpsc::SendError(job)) => job,
        },
        None => job,
    };

    let (sender, jobs) = mpsc::channel();
    std::thread::Builder::new()
        .name("asr-worker".into())
        .spawn(move || run_worker(jobs))
        .map_err(|e| format!("Could not start on-device transcription: {e}"))?;
    let sent = sender.send(job);
    *worker = Some(sender);
    sent.map_err(|_| "On-device transcription stopped unexpectedly.".into())
}

/// Send a job and wait for its reply without blocking the async runtime.
async fn run_job<T>(make_job: impl FnOnce(Sender<Result<T, String>>) -> Job) -> Result<T, String> {
    let (reply, mut result) = channel(1);
    send_job(make_job(reply))?;
    result
        .recv()
        .await
        .unwrap_or_else(|| Err("On-device transcription stopped unexpectedly.".into()))
}

fn run_worker(jobs: mpsc::Receiver<Job>) {
    let mut engine = Engine::default();
    // A failed reply only means the caller is gone
    for job in jobs {
        match job {
            Job::Transcribe {
                dir,
                pcm,
                language,
                candidates,
                terms,
                reply,
            } => {
                let result = engine.transcribe(&dir, &pcm, &language, &candidates, &terms);
                let _ = reply.blocking_send(result);
            }
            Job::Delete { dir, pack, reply } => {
                let _ = reply.blocking_send(engine.delete(&dir, pack));
            }
        }
    }
}

#[derive(Default)]
struct Engine {
    packs: HashMap<&'static str, tinyasr::Models>,
    lid: Option<tinyasr::lid::Model>,
}

impl Engine {
    fn transcribe(
        &mut self,
        dir: &Path,
        pcm: &[f32],
        requested: &str,
        candidates: &[String],
        terms: &[String],
    ) -> Result<AsrTranscript, String> {
        let installed = installed_packs(dir);

        let mut resolution = resolve_language(requested, candidates, &installed)?;
        let possible = match &resolution {
            Resolution::Detect(languages) => languages.clone(),
            Resolution::Use { language, .. } if HEARD_LANGUAGES.contains(language) => {
                vec![*language]
            }
            Resolution::Use { .. } => vec![],
        };
        let mut detected = None;
        if !possible.is_empty() {
            let codes: Vec<&str> = possible.iter().map(|l| model_code(l)).collect();
            let Some((code, _)) = self.lid(dir)?.detect(pcm, &codes) else {
                return Ok(AsrTranscript::empty(requested));
            };
            let language =
                find_detected(&code, &possible).ok_or("Could not detect the spoken language.")?;
            resolution = resolve_language(language, &[], &installed)?;
            detected = Some(code);
        }
        let Resolution::Use { pack_id, language } = resolution else {
            return Err("Could not detect the spoken language.".into());
        };
        let spoken = detected.as_deref().unwrap_or(model_code(language));

        let models = self.models(dir, find_pack(pack_id)?)?;
        let mut transcription = tinyasr::Transcription::new(models, spoken, tinyasr::DEFAULT_BEAM)
            .map_err(|e| format!("On-device transcription failed: {e}"))?;
        // Makes the decoder prefer these where they fit the sound. Scores for complete phrases
        // only, so an empty or unknown one changes nothing
        let terms: Vec<&str> = terms.iter().map(String::as_str).collect();
        transcription.set_context_phrases(&terms, tinyasr::DEFAULT_CONTEXT_SCORE);
        transcription.push(pcm);
        transcription.finish();
        let words: Vec<tinyasr::Word> = transcription.flatten().collect();

        Ok(AsrTranscript {
            text: join_words(words.iter().map(|w| (w.text.as_str(), w.join))),
            language: language.into(),
        })
    }

    fn delete(&mut self, dir: &Path, pack: &'static Pack) -> Result<(), String> {
        self.packs.remove(pack.id);
        match fs::remove_file(dir.join(pack.asset.file)) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => {
                Err(format!("Could not delete the {} model: {e}", pack.label))
            }
            _ => Ok(()),
        }
    }

    fn models(&mut self, dir: &Path, pack: &'static Pack) -> Result<&tinyasr::Models, String> {
        match self.packs.entry(pack.id) {
            Entry::Occupied(entry) => Ok(entry.into_mut()),
            Entry::Vacant(entry) => {
                let mut models =
                    tinyasr::Models::load_file(dir.join(pack.asset.file), dir.join(VAD.file))
                        .map_err(load_error)?;
                models.set_threads(thread_count());
                Ok(entry.insert(models))
            }
        }
    }

    fn lid(&mut self, dir: &Path) -> Result<&tinyasr::lid::Model, String> {
        match &mut self.lid {
            Some(lid) => Ok(lid),
            slot => {
                let vad = fs::read(dir.join(VAD.file)).map_err(load_error)?;
                let mut lid =
                    tinyasr::lid::Model::from_file(dir.join(LID.file)).map_err(load_error)?;
                lid.set_vad(&vad).map_err(load_error)?;
                lid.set_threads(thread_count());
                Ok(slot.insert(lid))
            }
        }
    }
}

fn load_error(e: impl std::fmt::Display) -> String {
    format!("Could not load the on-device model ({e}). Delete it and download it again in Settings → Transcription.")
}

fn thread_count() -> usize {
    std::thread::available_parallelism().map_or(1, |n| n.get().min(4))
}

// ---------------------------------------------------------------------------
// Downloads
// ---------------------------------------------------------------------------

static ACTIVE_DOWNLOADS: Mutex<Vec<&'static str>> = Mutex::new(Vec::new());

/// Marks a pack as downloading until dropped, whichever way the download ends.
struct DownloadSlot(&'static str);

impl DownloadSlot {
    fn claim(id: &'static str) -> Result<Self, String> {
        let mut active = lock(&ACTIVE_DOWNLOADS);
        if active.contains(&id) {
            return Err("This model is already downloading.".into());
        }
        active.push(id);
        Ok(Self(id))
    }
}

impl Drop for DownloadSlot {
    fn drop(&mut self) {
        lock(&ACTIVE_DOWNLOADS).retain(|id| *id != self.0);
    }
}

/// Deletes the file when dropped, so no failure path leaves a partial behind.
/// Harmless after a successful rename: the path no longer exists.
struct TempFile(PathBuf);

impl Drop for TempFile {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}

struct Progress<'a> {
    report: &'a (dyn Fn(AsrDownloadProgress) + Send + Sync),
    id: &'static str,
    downloaded: u64,
    total: u64,
    last_emit: Option<Instant>,
}

impl Progress<'_> {
    fn add(&mut self, bytes: u64) {
        self.downloaded += bytes;
        if self
            .last_emit
            .is_none_or(|at| at.elapsed() >= PROGRESS_INTERVAL)
        {
            self.emit();
        }
    }

    fn emit(&mut self) {
        self.last_emit = Some(Instant::now());
        (self.report)(AsrDownloadProgress {
            id: self.id,
            downloaded_bytes: self.downloaded,
            total_bytes: self.total,
        });
    }
}

async fn download_asset(
    client: &reqwest::Client,
    dir: &Path,
    asset: &'static Asset,
    progress: &mut Progress<'_>,
) -> Result<(), String> {
    // Named per pack: two packs downloading at once may both fetch a shared asset
    let part = TempFile(dir.join(format!("{}.{}.gz.part", asset.file, progress.id)));
    let unpacked = TempFile(dir.join(format!("{}.{}.tmp", asset.file, progress.id)));

    let mut response = client
        .get(format!("{BASE_URL}/{}.gz", asset.file))
        .send()
        .await
        .and_then(reqwest::Response::error_for_status)
        .map_err(describe_download_error)?;

    let mut file = File::create(&part.0).map_err(describe_save_error)?;
    let mut hasher = Sha256::new();
    let mut received = 0;
    while let Some(chunk) = response.chunk().await.map_err(describe_download_error)? {
        received += chunk.len() as u64;
        if received > asset.gz_bytes {
            return Err(CORRUPT_DOWNLOAD.into());
        }
        hasher.update(&chunk);
        file.write_all(&chunk).map_err(describe_save_error)?;
        progress.add(chunk.len() as u64);
    }
    drop(file);

    if format!("{:x}", hasher.finalize()) != asset.gz_sha256 {
        return Err(CORRUPT_DOWNLOAD.into());
    }

    let target = dir.join(asset.file);
    spawn_blocking(move || {
        gunzip(&part.0, &unpacked.0)?;
        fs::rename(&unpacked.0, &target)
    })
    .await
    .map_err(|_| "Unpacking the model stopped unexpectedly. Try again.")?
    .map_err(describe_save_error)
}

/// Download a pack together with any shared asset still missing. The pack comes
/// last, so "installed" implies everything it needs is there too.
async fn download_pack(
    dir: &Path,
    pack: &'static Pack,
    report: &(dyn Fn(AsrDownloadProgress) + Send + Sync),
) -> Result<(), String> {
    fs::create_dir_all(dir).map_err(describe_save_error)?;

    let missing: Vec<&'static Asset> = SHARED_ASSETS
        .iter()
        .copied()
        .chain([&pack.asset])
        .filter(|asset| !is_installed(dir, asset))
        .collect();
    if missing.is_empty() {
        return Ok(());
    }

    // No overall timeout (slow connections are fine), only one for stalls.
    // The hashes are of the gzipped files, so they must arrive undecoded.
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(30))
        .read_timeout(Duration::from_secs(60))
        .no_gzip()
        .build()
        .map_err(describe_download_error)?;

    let mut progress = Progress {
        report,
        id: pack.id,
        downloaded: 0,
        total: missing.iter().map(|asset| asset.gz_bytes).sum(),
        last_emit: None,
    };
    for asset in missing {
        download_asset(&client, dir, asset, &mut progress).await?;
    }
    progress.emit();
    Ok(())
}

const CORRUPT_DOWNLOAD: &str =
    "The downloaded model is damaged, so it wasn't installed. Try again.";

/// Explain a failed download to the user. The technical reason only goes to the terminal.
fn describe_download_error(error: reqwest::Error) -> String {
    eprintln!("[asr] model download: {error:?}");
    if let Some(status) = error.status() {
        return format!(
            "Hugging Face couldn't deliver the model (error {}). Try again in a few minutes.",
            status.as_u16()
        );
    }
    // Before the timeout: not being able to connect in time is a connection problem
    if error.is_connect() {
        return "Couldn't reach Hugging Face. Check your internet connection and try again.".into();
    }
    if error.is_timeout() {
        return "Hugging Face stopped responding during the download. Try again in a few minutes."
            .into();
    }
    "The download was interrupted. Check your internet connection and try again.".into()
}

/// Explain why a model couldn't be written to the disk.
fn describe_save_error(error: io::Error) -> String {
    eprintln!("[asr] saving a model: {error:?}");
    match error.kind() {
        io::ErrorKind::StorageFull | io::ErrorKind::QuotaExceeded => {
            "There isn't enough free disk space for the model. Free some up and try again.".into()
        }
        io::ErrorKind::PermissionDenied | io::ErrorKind::ReadOnlyFilesystem => {
            "Swor isn't allowed to write to its models folder, so the model wasn't saved.".into()
        }
        _ => "Couldn't save the model on this computer. Try again.".into(),
    }
}

fn gunzip(from: &Path, to: &Path) -> io::Result<()> {
    let mut reader = MultiGzDecoder::new(BufReader::new(File::open(from)?));
    let mut writer = BufWriter::new(File::create(to)?);
    io::copy(&mut reader, &mut writer)?;
    // On disk before the rename makes the model count as installed
    writer.into_inner()?.sync_all()
}

// ---------------------------------------------------------------------------
// Commands
// ---------------------------------------------------------------------------

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AsrModelInfo {
    pub id: String,
    pub label: String,
    pub languages: Vec<String>,
    pub size_bytes: u64,
    pub installed: bool,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AsrTranscript {
    pub text: String,
    pub language: String,
}

impl AsrTranscript {
    fn empty(language: &str) -> Self {
        Self {
            text: String::new(),
            language: language.into(),
        }
    }
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
struct AsrDownloadProgress {
    id: &'static str,
    downloaded_bytes: u64,
    total_bytes: u64,
}

#[command]
pub async fn asr_list_models(app: AppHandle) -> Result<Vec<AsrModelInfo>, String> {
    let dir = models_dir(&app)?;
    Ok(PACKS
        .iter()
        .map(|pack| AsrModelInfo {
            id: pack.id.into(),
            label: pack.label.into(),
            languages: pack.languages.iter().map(|l| l.to_string()).collect(),
            size_bytes: pack.asset.gz_bytes,
            installed: is_installed(&dir, &pack.asset),
        })
        .collect())
}

#[command]
pub async fn asr_download_model(app: AppHandle, id: String) -> Result<(), String> {
    let pack = find_pack(&id)?;
    let _slot = DownloadSlot::claim(pack.id)?;
    download_pack(&models_dir(&app)?, pack, &|progress| {
        let _ = app.emit(PROGRESS_EVENT, progress);
    })
    .await
}

/// Shared assets stay: they are small and every other pack needs them.
#[command]
pub async fn asr_delete_model(app: AppHandle, id: String) -> Result<(), String> {
    let pack = find_pack(&id)?;
    let dir = models_dir(&app)?;
    run_job(|reply| Job::Delete { dir, pack, reply }).await
}

/// Fails with the error `asr_transcribe` would give for a missing model, so callers
/// can report it before recording anything.
#[command]
pub async fn asr_check_ready(
    app: AppHandle,
    language: String,
    candidates: Vec<String>,
) -> Result<(), String> {
    let candidates = normalize_candidates(candidates.iter().map(String::as_str));
    check_ready(&models_dir(&app)?, &language, &candidates)
}

fn header<'a>(request: &'a Request<'_>, name: &str) -> Result<Option<&'a str>, String> {
    request
        .headers()
        .get(name)
        .map(|value| value.to_str())
        .transpose()
        .map_err(|_| "Invalid transcription language.".into())
}

/// Transcribe raw little-endian f32 PCM (16 kHz mono) sent as the request body, in the
/// language of `x-asr-language`. For `auto`, in one of those in `x-asr-candidates`. Words in
/// `x-asr-terms` are more likely to be recognised.
#[command]
pub async fn asr_transcribe(app: AppHandle, request: Request<'_>) -> Result<AsrTranscript, String> {
    let pcm = decode_pcm(&body_bytes(request.body())?)?;
    let language = normalize_language(header(&request, LANGUAGE_HEADER)?.unwrap_or(AUTO));
    let candidates = normalize_candidates(
        header(&request, CANDIDATES_HEADER)?
            .unwrap_or("")
            .split(','),
    );
    let terms = parse_terms(header(&request, TERMS_HEADER)?);

    if pcm.len() < MIN_SAMPLES {
        return Ok(AsrTranscript::empty(&language));
    }

    let dir = models_dir(&app)?;
    run_job(|reply| Job::Transcribe {
        dir,
        pcm,
        language,
        candidates,
        terms,
        reply,
    })
    .await
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_little_endian_samples() {
        let bytes: Vec<u8> = [0.5f32, -1.0, f32::NAN]
            .iter()
            .flat_map(|s| s.to_le_bytes())
            .collect();
        assert_eq!(decode_pcm(&bytes), Ok(vec![0.5, -1.0, 0.0]));
        assert_eq!(decode_pcm(&[]), Ok(vec![]));
    }

    #[test]
    fn accepts_raw_and_json_array_bodies() {
        let raw = InvokeBody::Raw(vec![1, 2, 255]);
        assert_eq!(body_bytes(&raw).as_deref(), Ok(&[1u8, 2, 255][..]));
        let json = InvokeBody::Json(serde_json::json!([1, 2, 255]));
        assert_eq!(body_bytes(&json).as_deref(), Ok(&[1u8, 2, 255][..]));
        assert!(body_bytes(&InvokeBody::Json(serde_json::json!([256]))).is_err());
        assert!(body_bytes(&InvokeBody::Json(serde_json::json!({ "a": 1 }))).is_err());
    }

    #[test]
    fn rejects_partial_samples() {
        assert!(decode_pcm(&[0; 5]).is_err());
    }

    #[test]
    fn reads_terms() {
        assert_eq!(
            parse_terms(Some(r#"["Swor","\u09b8\u09cd\u09ac\u09b0"]"#)),
            ["Swor", "স্বর"]
        );
        for unusable in [None, Some(""), Some("[]"), Some("Swor"), Some("[1]")] {
            assert!(parse_terms(unusable).is_empty());
        }
    }

    #[test]
    fn joins_words() {
        assert_eq!(
            join_words([("Hello", false), ("wor", false), ("ld.", true)]),
            "Hello world."
        );
        assert_eq!(join_words([(" hi ", true)]), "hi");
        assert_eq!(join_words([]), "");
    }

    fn uses(pack_id: &'static str, language: &'static str) -> Result<Resolution, String> {
        Ok(Resolution::Use { pack_id, language })
    }

    fn resolve_auto(candidates: &str, installed: &[&str]) -> Result<Resolution, String> {
        let candidates = normalize_candidates(candidates.split(','));
        resolve_language(AUTO, &candidates, installed)
    }

    const BOTH: [&str; 2] = ["bn", "en-es-it-pt"];

    #[test]
    fn resolves_concrete_language() {
        assert_eq!(resolve_language("bn", &[], &BOTH), uses("bn", "bn"));
        assert_eq!(
            resolve_language("es", &[], &BOTH),
            uses("en-es-it-pt", "es")
        );
        // The user asked for it, whether or not it is a candidate for auto
        assert_eq!(
            resolve_language("es", &["bn".into()], &BOTH),
            uses("en-es-it-pt", "es")
        );
        assert_eq!(
            resolve_language("en", &["en".into()], &["bn"]),
            Err("No on-device model installed for \"en\". Download one in Settings → Transcription.".into())
        );
    }

    #[test]
    fn resolves_auto() {
        // One usable candidate needs no language identification
        assert_eq!(resolve_auto("en,bn", &["bn"]), uses("bn", "bn"));
        assert_eq!(
            resolve_auto("en,bn", &["en-es-it-pt"]),
            uses("en-es-it-pt", "en")
        );
        assert_eq!(resolve_auto("bn", &BOTH), uses("bn", "bn"));
        // Installed languages the user didn't list are not candidates
        assert_eq!(
            resolve_auto("en,bn", &BOTH),
            Ok(Resolution::Detect(vec!["en", "bn"]))
        );
        assert_eq!(
            resolve_auto("bn,pt,en,es,it", &BOTH),
            Ok(Resolution::Detect(vec!["bn", "pt", "en", "es", "it"]))
        );
    }

    #[test]
    fn resolves_auto_with_unusable_candidates() {
        // Unknown, custom, repeated, untidy and empty codes
        assert_eq!(
            resolve_auto(" BN ,fr,benglish,,bn,bn-IN,auto", &BOTH),
            uses("bn", "bn")
        );
        let none = Err(
            "No on-device model installed. Download one in Settings → Transcription.".to_string(),
        );
        assert_eq!(resolve_auto("en,bn", &[]), none);
        assert_eq!(resolve_auto("", &BOTH), none);
        assert_eq!(resolve_auto("fr,benglish", &BOTH), none);
        assert_eq!(resolve_auto("en,es", &["bn"]), none);
    }

    /// The pack used for a language when all of these are installed.
    fn preferred(code: &str, installed: &[&str]) -> Option<&'static str> {
        find_language(code, installed).map(|(pack_id, _)| pack_id)
    }

    #[test]
    fn prefers_one_pack_for_shared_languages() {
        let all: Vec<&str> = PACKS.iter().map(|p| p.id).collect();
        assert_eq!(preferred("bn", &all), Some("bn"));
        assert_eq!(preferred("fa", &all), Some("fa"));
        assert_eq!(preferred("en", &all), Some("en-ru-uk"));
        // Without the preferred one, the next
        assert_eq!(
            preferred("bn", &["gu-bn-pa-si-or-as"]),
            Some("gu-bn-pa-si-or-as")
        );
        assert_eq!(preferred("fa", &["en-fa"]), Some("en-fa"));
        assert_eq!(
            preferred("en", &["en-fa", "en-km", "en-es-it-pt"]),
            Some("en-es-it-pt")
        );
        assert_eq!(preferred("en", &["en-fa", "en-km"]), Some("en-km"));
        // The order they are given in changes nothing
        assert_eq!(
            preferred("en", &["en-es-it-pt", "en-ru-uk"]),
            Some("en-ru-uk")
        );

        // Only these are shared, so no other language needs a preference
        let mut shared: Vec<&str> = PACKS
            .iter()
            .flat_map(|p| p.languages)
            .copied()
            .filter(|l| PACKS.iter().filter(|p| p.languages.contains(l)).count() > 1)
            .collect();
        shared.sort_unstable();
        shared.dedup();
        assert_eq!(shared, ["bn", "en", "fa"]);
    }

    #[test]
    fn auto_uses_the_packs_of_all_candidates() {
        assert_eq!(
            resolve_auto("ku,en,ja,sw", &["ku", "en-es-it-pt", "ja", "ko"]),
            Ok(Resolution::Detect(vec!["ku", "en", "ja"]))
        );
    }

    #[test]
    fn matches_detected_codes_to_candidates() {
        assert_eq!(find_detected("ku-Sorani", &["en", "ku"]), Some("ku"));
        assert_eq!(find_detected("no-Nynorsk", &["nn", "sv"]), Some("nn"));
        assert_eq!(find_detected("no", &["nn", "no"]), Some("no"));
        assert_eq!(find_detected("kum", &["ku"]), None);
    }

    #[test]
    fn catalog_is_consistent() {
        let mut ids: Vec<&str> = PACKS.iter().map(|p| p.id).collect();
        ids.sort_unstable();
        ids.dedup();
        assert_eq!(ids.len(), PACKS.len());
        for Pack {
            id,
            languages,
            asset,
            ..
        } in PACKS
        {
            assert_eq!(asset.file, format!("{id}.tzf"));
            assert!(asset.gz_bytes > 0 && asset.gz_sha256.len() == 64, "{id}");
            assert!(!languages.is_empty(), "{id}");
        }
    }

    #[test]
    fn check_ready_matches_transcription_errors() -> io::Result<()> {
        let dir = std::env::temp_dir().join(format!("swor-asr-ready-{}", std::process::id()));
        fs::create_dir_all(&dir)?;
        let candidates = normalize_candidates(["en", "bn"]);
        let transcribe_error = |language: &str| {
            Engine::default()
                .transcribe(&dir, &[0.0; MIN_SAMPLES], language, &candidates, &[])
                .map(|_| ())
        };

        for language in ["bn", "en", AUTO] {
            let ready = check_ready(&dir, language, &candidates);
            assert!(ready.is_err());
            assert_eq!(ready, transcribe_error(language));
        }

        // Not a real model, so this also proves the check never loads one
        let model = TempFile(dir.join("bn.tzf"));
        fs::write(&model.0, b"not a model")?;
        assert_eq!(check_ready(&dir, " BN ", &candidates), Ok(()));
        assert_eq!(check_ready(&dir, AUTO, &candidates), Ok(()));
        assert_eq!(check_ready(&dir, "en", &candidates), transcribe_error("en"));

        drop(model);
        fs::remove_dir(&dir)
    }

    #[test]
    fn download_slot_is_exclusive_until_dropped() {
        let slot = DownloadSlot::claim("test-slot");
        assert!(slot.is_ok());
        assert!(DownloadSlot::claim("test-slot").is_err());
        drop(slot);
        assert!(DownloadSlot::claim("test-slot").is_ok());
    }

    #[test]
    fn gunzips_and_cleans_up_temp_files() -> io::Result<()> {
        let dir = std::env::temp_dir();
        let name = format!("swor-asr-test-{}", std::process::id());
        let gz = TempFile(dir.join(format!("{name}.gz")));
        let out = TempFile(dir.join(name));

        let mut encoder =
            flate2::write::GzEncoder::new(File::create(&gz.0)?, flate2::Compression::fast());
        encoder.write_all(b"model")?;
        encoder.finish()?;

        gunzip(&gz.0, &out.0)?;
        assert_eq!(fs::read(&out.0)?, b"model");

        let path = out.0.clone();
        drop(out);
        assert!(!path.exists());
        Ok(())
    }

    /// What the user is told when a server answers with `reply` and closes the connection.
    fn download_error(reply: &'static str) -> String {
        let listener = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let url = format!("http://{}/", listener.local_addr().unwrap());
        let server = std::thread::spawn(move || {
            let (mut stream, _) = listener.accept().unwrap();
            let _ = io::Read::read(&mut stream, &mut [0; 4096]);
            let _ = stream.write_all(reply.as_bytes());
        });
        let error = tauri::async_runtime::block_on(async {
            reqwest::get(url).await?.error_for_status()?.bytes().await
        })
        .unwrap_err();
        server.join().unwrap();
        describe_download_error(error)
    }

    #[test]
    fn explains_failed_downloads() {
        assert!(
            download_error("HTTP/1.1 503 Busy\r\nContent-Length: 0\r\n\r\n")
                .contains("(error 503)")
        );
        assert!(
            download_error("HTTP/1.1 200 OK\r\nContent-Length: 100\r\n\r\nhalf")
                .starts_with("The download was interrupted.")
        );

        let refused = tauri::async_runtime::block_on(reqwest::get("http://127.0.0.1:1/"));
        assert!(describe_download_error(refused.unwrap_err()).starts_with("Couldn't reach"));
        assert!(describe_save_error(io::ErrorKind::StorageFull.into()).contains("disk space"));
    }

    /// End-to-end check against real models, which are too large to keep in the repo:
    /// `SWOR_ASR_MODELS_DIR=<dir with unpacked models> SWOR_ASR_PCM=<16 kHz mono f32le file>
    /// SWOR_ASR_LANG=en cargo test --lib -- --ignored transcribes_real_audio --nocapture`.
    /// With `SWOR_ASR_LANG=auto`, `SWOR_ASR_CANDIDATES=en,bn` sets what it chooses from.
    /// `SWOR_ASR_TERMS=Tauri,Zustand` are dictionary terms.
    #[test]
    #[ignore = "needs downloaded models and an audio file"]
    fn transcribes_real_audio() -> Result<(), String> {
        let var = |name: &str| std::env::var(name).map_err(|_| format!("{name} is not set"));
        let dir = PathBuf::from(var("SWOR_ASR_MODELS_DIR")?);
        let bytes = fs::read(var("SWOR_ASR_PCM")?).map_err(|e| e.to_string())?;
        let language = var("SWOR_ASR_LANG").unwrap_or_else(|_| AUTO.into());
        let candidates = var("SWOR_ASR_CANDIDATES").unwrap_or_else(|_| "en,bn".into());
        let candidates = normalize_candidates(candidates.split(','));
        let terms = var("SWOR_ASR_TERMS").unwrap_or_default();
        let terms: Vec<String> = terms.split(',').map(String::from).collect();

        let started = Instant::now();
        let pcm = decode_pcm(&bytes)?;
        let result = Engine::default().transcribe(&dir, &pcm, &language, &candidates, &terms)?;
        println!(
            "[{}] {} ({:?})",
            result.language,
            result.text,
            started.elapsed()
        );
        assert!(!result.text.is_empty());
        Ok(())
    }

    /// Downloads for real and loads the result. Use a folder that isn't the app's:
    /// `SWOR_ASR_MODELS_DIR=<empty dir> SWOR_ASR_PACK=en-fa
    /// cargo test --lib -- --ignored downloads_and_loads_a_pack --nocapture`.
    #[test]
    #[ignore = "downloads a model"]
    fn downloads_and_loads_a_pack() -> Result<(), String> {
        let var = |name: &str| std::env::var(name).map_err(|_| format!("{name} is not set"));
        let dir = PathBuf::from(var("SWOR_ASR_MODELS_DIR")?);
        let pack = find_pack(&var("SWOR_ASR_PACK")?)?;

        let last = Mutex::new((0, 0));
        tauri::async_runtime::block_on(download_pack(&dir, pack, &|progress| {
            *lock(&last) = (progress.downloaded_bytes, progress.total_bytes);
        }))?;
        let (downloaded, total) = *lock(&last);
        assert_eq!(downloaded, total);

        let mut engine = Engine::default();
        engine.lid(&dir)?;
        let models = engine.models(&dir, pack)?;
        println!("{}: {downloaded} bytes, {:?}", pack.id, models.langs());
        for language in pack.languages {
            tinyasr::Transcription::new(models, model_code(language), tinyasr::DEFAULT_BEAM)
                .map_err(|e| format!("{language}: {e}"))?;
        }
        Ok(())
    }

    #[test]
    fn transcribing_without_models_is_an_error() {
        let dir = Path::new("/nonexistent/swor-models");
        let result = Engine::default().transcribe(dir, &[0.0; MIN_SAMPLES], "bn", &[], &[]);
        assert!(result.is_err_and(|e| e.contains("for \"bn\"")));
    }
}
