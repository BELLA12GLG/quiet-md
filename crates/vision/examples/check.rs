//! Compares this crate's vectors with PyTorch's: `cargo run -p quiet_vision --release --example check -- <model dir> <ref.json>`,
//! ref.json holding {"images": {path: vec}, "texts": {query: vec}} (tools/experiments/image-search/reference.py).
fn main() {
    let a: Vec<String> = std::env::args().collect();
    let t = std::time::Instant::now();
    let m = quiet_vision::Model::load(std::path::Path::new(&a[1])).unwrap();
    eprintln!("load {:?}", t.elapsed());
    let r: serde_json::Value = serde_json::from_slice(&std::fs::read(&a[2]).unwrap()).unwrap();
    let dot = |x: &[f32], y: &serde_json::Value| x.iter().zip(y.as_array().unwrap()).map(|(a, b)| a * b.as_f64().unwrap() as f32).sum::<f32>();
    let imgs: Vec<_> = r["images"].as_object().unwrap().iter().collect();
    let pics: Vec<_> = imgs.iter().map(|(p, _)| quiet_vision::open(std::path::Path::new(p.as_str())).unwrap()).collect();
    let t = std::time::Instant::now();
    let v = m.embed_images(&pics).unwrap();
    eprintln!("{} pictures {:?} ({:?} each)", pics.len(), t.elapsed(), t.elapsed() / pics.len() as u32);
    for ((p, want), got) in imgs.iter().zip(&v) { println!("image {:.4} {p}", dot(got, want)) }
    for (q, want) in r["texts"].as_object().unwrap() {
        let t = std::time::Instant::now();
        let got = m.embed_text(q).unwrap();
        eprintln!("{:?}", &m.tokens(q).unwrap()[..6]);
        println!("text {:.4} {q} ({:?})", dot(&got, want), t.elapsed());
    }
}
