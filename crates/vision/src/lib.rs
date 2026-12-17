//! Local picture search's model (docs/design/image-search.md): SigLIP 2 ViT-B/16, multilingual, run
//! with candle on the CPU. A picture and a query each become a unit vector of `DIM`; the nearer the
//! two, the better the picture answers it. What is searched and where the vectors are kept is
//! fdl_core's (`fdl_core::vision`); this crate only turns pictures and words into vectors, and on
//! macOS reads the text in a picture (`ocr`).
//!
//! The weights are downloaded the first time the feature is turned on (`files`), not shipped.

use candle_core::{DType, Device, Tensor};
use candle_nn::VarBuilder;
use candle_transformers::models::siglip;
use std::path::Path;

pub mod ocr;

/// Which model the vectors come from: an index made with another one is thrown away and redone.
pub const MODEL_ID: &str = "siglip2-base-patch16-256";
pub const DIM: usize = 768;
const SIDE: usize = 256;
/// SigLIP is trained on queries padded to 64 tokens and pools the last one, so they are always 64.
const TOKENS: usize = 64;

/// The files the model is made of, as the download lists them (the manifest gives each its size and SHA-256).
pub const FILES: [&str; 3] = ["config.json", "tokenizer.json", "model.safetensors"];

pub struct Model {
    model: siglip::Model,
    tok: tokenizers::Tokenizer,
    pad: u32,
    eos: u32,
    device: Device,
}

impl Model {
    /// The model in `dir` (the `FILES`). Some seconds and about 1.5 GB of memory: load it while it
    /// is used and drop it after.
    pub fn load(dir: &Path) -> Result<Self, String> {
        let cfg: siglip::Config = serde_json::from_slice(&std::fs::read(dir.join("config.json")).map_err(|e| e.to_string())?).map_err(|e| e.to_string())?;
        let mut tok = tokenizers::Tokenizer::from_file(dir.join("tokenizer.json")).map_err(|e| e.to_string())?;
        // its own padding and truncation would put the <eos> after the pads: `tokens` does both
        tok.with_padding(None);
        tok.with_truncation(None).map_err(|e| e.to_string())?;
        let id = |t: &str| tok.token_to_id(t).ok_or_else(|| format!("no {t} in the tokenizer"));
        let (pad, eos) = (id("<pad>")?, id("<eos>")?);
        let device = Device::Cpu;
        // SAFETY: the file is ours, checked against its SHA-256 when it was downloaded, and not written while mapped.
        let vb = unsafe { VarBuilder::from_mmaped_safetensors(&[dir.join("model.safetensors")], DType::F32, &device) }.map_err(|e| e.to_string())?;
        let model = siglip::Model::new(&cfg, vb).map_err(|e| e.to_string())?;
        Ok(Model { model, tok, pad, eos, device })
    }

    /// Pictures' vectors, one each, in order. A batch of 8–16 is quickest on the CPU.
    pub fn embed_images(&self, pics: &[image::DynamicImage]) -> Result<Vec<Vec<f32>>, String> {
        if pics.is_empty() { return Ok(vec![]) }
        let mut px = Vec::with_capacity(pics.len() * 3 * SIDE * SIDE);
        for p in pics { px.extend(pixels(p)) }
        let t = Tensor::from_vec(px, (pics.len(), 3, SIDE, SIDE), &self.device).map_err(|e| e.to_string())?;
        let v = self.model.get_image_features(&t).map_err(|e| e.to_string())?;
        rows(&v)
    }

    /// The token ids a query is fed as.
    pub fn tokens(&self, q: &str) -> Result<Vec<u32>, String> {
        let enc = self.tok.encode(q, false).map_err(|e| e.to_string())?;
        let mut ids: Vec<u32> = enc.get_ids().iter().copied().take(TOKENS - 1).collect();
        ids.push(self.eos);
        ids.resize(TOKENS, self.pad);
        Ok(ids)
    }

    /// A query's vector.
    pub fn embed_text(&self, q: &str) -> Result<Vec<f32>, String> {
        let t = Tensor::new(self.tokens(q)?, &self.device).and_then(|t| t.unsqueeze(0)).map_err(|e| e.to_string())?;
        let v = self.model.get_text_features(&t).map_err(|e| e.to_string())?;
        rows(&v).map(|mut r| r.remove(0))
    }
}

/// A picture as SigLIP sees it: squeezed to 256 × 256 (not cropped), RGB, each channel scaled to −1…1.
fn pixels(p: &image::DynamicImage) -> Vec<f32> {
    let small = p.resize_exact(SIDE as u32, SIDE as u32, image::imageops::FilterType::Triangle).to_rgb8();
    let mut out = vec![0f32; 3 * SIDE * SIDE];
    for (i, px) in small.pixels().enumerate() {
        for c in 0..3 { out[c * SIDE * SIDE + i] = px.0[c] as f32 / 127.5 - 1. }
    }
    out
}

/// Each row scaled to length 1, so a dot product is the cosine.
fn rows(v: &Tensor) -> Result<Vec<Vec<f32>>, String> {
    let mut out: Vec<Vec<f32>> = v.to_dtype(DType::F32).and_then(|v| v.to_vec2()).map_err(|e| e.to_string())?;
    for r in &mut out { unit(r) }
    Ok(out)
}

pub fn unit(r: &mut [f32]) {
    let n = r.iter().map(|x| x * x).sum::<f32>().sqrt();
    if n > 0. { for x in r.iter_mut() { *x /= n } }
}

/// A picture file, decoded, for `embed_images`; `None` for what isn't one or can't be read.
pub fn open(path: &Path) -> Option<image::DynamicImage> {
    image::ImageReader::open(path).ok()?.with_guessed_format().ok()?.decode().ok()
}

/// The calling thread at the system's background priority (CPU and disk), for working out pictures
/// while anything else runs first.
pub fn background_priority() {
    #[cfg(target_os = "macos")]
    // SAFETY: changes only this thread's own priority.
    unsafe { libc::setpriority(libc::PRIO_DARWIN_THREAD, 0, libc::PRIO_DARWIN_BG); }
    #[cfg(target_os = "linux")]
    // SAFETY: as above (on Linux a thread's id names it to setpriority).
    unsafe { libc::setpriority(libc::PRIO_PROCESS, libc::gettid() as libc::id_t, 19); }
}
