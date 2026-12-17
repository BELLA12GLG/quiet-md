//! The text Vision finds in pictures: `cargo run -p quiet_vision --example ocr -- <picture>...`.
fn main() {
    for p in std::env::args().skip(1) {
        let t = std::time::Instant::now();
        let s = quiet_vision::ocr::read(std::path::Path::new(&p));
        println!("== {p} ({:?})\n{s}", t.elapsed());
    }
}
