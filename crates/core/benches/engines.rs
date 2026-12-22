//! The work a person waits for. Run with: cargo bench -p superdock-core
use criterion::{criterion_group, criterion_main, Criterion};
use std::hint::black_box;
use std::time::Duration;
use superdock_core::{files, image, images, pdf, store::Store};

/// A picture the size of a 4K screen with soft colour and some detail, so the coders have real work.
fn screen() -> image::DynamicImage {
    image::RgbImage::from_fn(3840, 2160, |x, y| {
        let n = (x.wrapping_mul(31) ^ y.wrapping_mul(17)) as u8 & 15;
        image::Rgb([(x / 16) as u8 ^ n, (y / 9) as u8, 128 + n])
    })
    .into()
}

fn engines(c: &mut Criterion) {
    let im = screen();
    c.bench_function("4K picture to JPG", |b| b.iter(|| images::encode(black_box(&im), images::Format::Jpg, 80).unwrap()));
    c.bench_function("4K picture to PNG", |b| b.iter(|| images::encode(black_box(&im), images::Format::Png, 100).unwrap()));

    let d = tempfile::tempdir().unwrap();
    let s = Store::open(&d.path().join("a.db")).unwrap();
    let rows: Vec<_> =
        (0..30_000).map(|n| (format!("Report {n} spring plan.docx"), format!("C:\\Work\\{n}\\Report {n}.docx"))).collect();
    s.index_replace("file", &rows).unwrap();
    c.bench_function("search 30,000 names", |b| b.iter(|| s.find(black_box("report 2999"), 20).unwrap()));

    let same: Vec<_> = (0..200)
        .map(|n| {
            let p = d.path().join(format!("{n}.bin"));
            std::fs::write(&p, vec![(n / 2) as u8; 100_000]).unwrap();
            p
        })
        .collect();
    c.bench_function("duplicates in 200 files of 100 KB", |b| {
        b.iter(|| files::duplicates(black_box(&same), &mut |_| true).unwrap())
    });

    let text: Vec<_> = (0..3000).map(|n| pdf::Para { h: 0, t: format!("Line {n} of a long report") }).collect();
    let one = pdf::save(pdf::from_text(&text).unwrap(), &d.path().join("one.pdf")).unwrap();
    let both = [one.clone(), one];
    c.bench_function("join two long PDFs", |b| b.iter(|| pdf::merge(black_box(&both), &mut |_| true).unwrap()));
}

criterion_group! {
    name = all;
    config = Criterion::default().sample_size(10).warm_up_time(Duration::from_millis(500)).measurement_time(Duration::from_secs(4));
    targets = engines
}
criterion_main!(all);
