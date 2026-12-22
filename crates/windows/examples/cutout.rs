//! Runs the cutout model on raw floats: `cutout model.onnx in.raw out.raw`. Used to check the model on a new PC.
fn main() {
    let a: Vec<String> = std::env::args().skip(1).collect();
    let b = std::fs::read(&a[1]).expect("input");
    let v: Vec<f32> = b.chunks_exact(4).map(|c| f32::from_le_bytes([c[0], c[1], c[2], c[3]])).collect();
    let t = std::time::Instant::now();
    let m = superdock_windows::cutout::mask(std::path::Path::new(&a[0]), &v, 1024).expect("mask");
    println!("{:.1?}", t.elapsed());
    std::fs::write(&a[2], m.iter().flat_map(|f| f.to_le_bytes()).collect::<Vec<u8>>()).expect("output");
}
