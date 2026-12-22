# Contributing

1. Read [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and set up as in [docs/BUILD.md](docs/BUILD.md).
2. Work on a branch, in small commits that each build.
3. Run the checks in [docs/TESTING.md](docs/TESTING.md). Use `SUPERDOCK_DATA` for trial runs, so your own data is safe.
4. Update the document that describes what you changed, and `CHANGELOG.md`.

## Rules

- SuperDock works offline and sends nothing. No telemetry, accounts or cloud storage.
- The page can only use the command table in `app/src/api.rs`. Every argument is checked there, in Rust.
- `unsafe` stays in `crates/windows`, behind safe functions.
- Files are never overwritten or deleted for good. Use a new name, or the Recycle Bin.
- A new dependency needs a reason and a licence that `deny.toml` allows. Run `python tools/notices.py` afterwards.
- A known limit gets a comment: `shortcut: <the limit>, <when to change it>`.
- The logo is `brand/logo.png`. Change it there and run `python tools/make-icons.py`.
- After a change in `ui/`, run `python tools/build-play.py`, so the practice PC on the web page shows the same.
