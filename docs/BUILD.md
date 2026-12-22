# Build

## What you need

- Windows 11 (or 10, version 22H2) with its web view runtime. Windows 11 has it already.
- Rust 1.88 or newer. Both the `gnu` and `msvc` Windows toolchains work; this project was built with `stable-x86_64-pc-windows-gnu`.
- A C compiler for the database and picture libraries. The `gnu` toolchain needs MinGW-w64 on the path.
- For the installer: `cargo install tauri-cli --version "^2" --locked`, or its prebuilt release. It downloads the installer maker the first time.

No Node, Python or web build step is needed. `ui/` is used as it is. Python is used only by `tools/notices.py`.

## Commands

```powershell
cargo build -p superdock                 # debug
cargo build -p superdock --release       # release: target\release\superdock.exe
cargo tauri build                        # release and installer, run inside app\
python tools/notices.py                  # licence texts, after changing a dependency
```

The installer is written to `target\release\bundle\nsis`.  A copy of the finished one is in `release`.

On a PC with little memory add `-j 2`. The first build takes a while because the Windows bindings and the database are compiled.

## Run without touching your own data

```powershell
$env:SUPERDOCK_DATA = "$env:TEMP\superdock-test"
target\debug\superdock.exe
```

## Signed updates

Set the public key when building, or updates and licences stay off:

```powershell
$env:SUPERDOCK_PUBLIC_KEY = "<32-byte Ed25519 public key in Base64>"
cargo tauri build
```

The private key never belongs in this folder.
