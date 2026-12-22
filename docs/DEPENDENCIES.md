# Dependencies

The only place, besides the manifests, where third-party names appear. Made from `cargo metadata`.

## Used directly

| Crate | Version | Licence | Used by | Why |
|---|---|---|---|---|
| base64 | 0.22.1 | MIT OR Apache-2.0 | superdock-core | Text form of signatures |
| criterion | 0.7.0 | Apache-2.0 OR MIT | superdock-core | Benchmarks only |
| ed25519-dalek | 3.0.0 | BSD-3-Clause | superdock-core | Signatures |
| getrandom | 0.3.4 | MIT OR Apache-2.0 | superdock-core | Random secrets |
| image | 0.25.10 | MIT OR Apache-2.0 | superdock-core | Picture formats |
| lopdf | 0.48.0 | MIT | superdock-core | PDF files |
| qrcode | 0.14.1 | MIT OR Apache-2.0 | superdock-core | Makes QR codes |
| quick-xml | 0.42.0 | MIT | superdock-core | Notification contents |
| regex | 1.13.2 | MIT OR Apache-2.0 | superdock-core | Private text and codes |
| rqrr | 0.11.0 | (MIT OR Apache-2.0) AND ISC | superdock-core | Reads QR codes |
| rusqlite | 0.44.0 | MIT | superdock-core | Database, compiled in |
| serde | 1.0.230 | MIT OR Apache-2.0 | superdock, superdock-core, superdock-windows | Reading and writing structured data |
| serde_json | 1.0.157 | MIT OR Apache-2.0 | superdock, superdock-core, superdock-windows | JSON |
| sha2 | 0.10.9 | MIT OR Apache-2.0 | superdock-core | File hashes |
| tauri | 2.13.1 | Apache-2.0 OR MIT | superdock | Window, tray and page host |
| tauri-build | 2.8.1 | Apache-2.0 OR MIT | superdock | Embeds the page, icon and version |
| tempfile | 3.27.0 | MIT OR Apache-2.0 | superdock-core | Tests only |
| tracing | 0.1.45 | MIT | superdock, superdock-core, superdock-windows | Log messages |
| tracing-subscriber | 0.3.24 | MIT | superdock | Writes the log file |
| webp | 0.3.1 | MIT OR Apache-2.0 | superdock-core | WebP with a quality setting |
| webview2-com | 0.39.1 | MIT | superdock | Settings of the web view, real file places, camera permission |
| windows | 0.62.2 | MIT OR Apache-2.0 | superdock, superdock-windows | Native Windows API |
| windows-collections | 0.3.2 | MIT OR Apache-2.0 | superdock-windows | Lists returned by Windows |
| windows-core | 0.62.2 | MIT OR Apache-2.0 | superdock, superdock-windows | Types used by the Windows API |
| windows-future | 0.3.2 | MIT OR Apache-2.0 | superdock-windows | Waiting for Windows results |
| zip | 9.10.0 | MIT | superdock-core | Zip files, packages, documents |

## All crates in the Windows build

327 crates. Licences are checked with `cargo deny check` against the list in `deny.toml`.

| Licence | Crates |
|---|---|
| MIT OR Apache-2.0 | 160 |
| MIT | 52 |
| Apache-2.0 OR MIT | 32 |
| Unicode-3.0 | 18 |
| MIT/Apache-2.0 | 14 |
| BSD-3-Clause | 7 |
| Unlicense OR MIT | 5 |
| Apache-2.0 | 5 |
| MPL-2.0 | 5 |
| MIT OR Apache-2.0 OR Zlib | 4 |
| (MIT OR Apache-2.0) AND Unicode-3.0 | 3 |
| BSD-3-Clause/MIT | 2 |
| Zlib OR Apache-2.0 OR MIT | 2 |
| CC0-1.0 OR MIT-0 OR Apache-2.0 | 2 |
| Zlib | 2 |
| MIT OR Zlib OR Apache-2.0 | 2 |
| BSD-3-Clause OR Apache-2.0 | 2 |
| Unlicense/MIT | 2 |
| BSD-2-Clause OR Apache-2.0 OR MIT | 2 |
| 0BSD OR MIT OR Apache-2.0 | 1 |
| BSD-3-Clause AND MIT | 1 |
| Apache-2.0 AND MIT | 1 |
| (Apache-2.0 OR MIT) AND BSD-3-Clause | 1 |
| Apache-2.0 / MIT | 1 |
| (MIT OR Apache-2.0) AND ISC | 1 |

## Not crates

| Part | Source | Licence |
|---|---|---|
| Interface icons | Phosphor Icons | MIT |
| Earbuds icon | Craftwork icon 3227 | Craftwork Commercial License |
| Page host | WebView2 Runtime, part of Windows 11 | Microsoft, not shipped with SuperDock |
| Typeface | Segoe UI, part of Windows | Microsoft, not shipped with SuperDock |
| Installer | NSIS, used when packaging | zlib |

SuperDock ships no sounds, photos or fonts, and one model:

| Model | Source | Licence |
|---|---|---|
| `app/models/cutout.onnx`, 44 MB | IS-Net general use, from the DIS project (github.com/xuebinqin/DIS), stored with 8-bit weights | The project's code and weights are published under Apache-2.0. It was trained on the DIS5K pictures, which have their own terms. **Read those before selling SuperDock** |
