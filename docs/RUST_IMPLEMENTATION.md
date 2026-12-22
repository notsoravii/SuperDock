# Rust implementation

## Choices

| Choice | Reason |
|---|---|
| The interface runs in the web view that is part of Windows 11 | It keeps the prototype's look and behaviour exactly, and nothing extra is shipped. Cost: its helper processes use memory, see [PERFORMANCE.md](PERFORMANCE.md) |
| One command table (`app/src/api.rs`) | One place to check what a page may ask for |
| Threads, not an async runtime | Most calls are blocking Windows calls. Each watcher sleeps between checks. Only the MCP connections are async, on the runtime the window library already has |
| The cutout model runs in Windows' own machine learning part | No runtime has to be shipped, only the model |
| Windows does text recognition, speech, video coding and picture codecs where it can | No large downloads, and it works offline |
| Files are never overwritten | Results get a new name (`Report (2).pdf`), and file moves can be undone |

## Errors

Every library function returns `Result`. Errors that reach a person are plain sentences without paths or internals they did not ask for. The page shows them where the action was started. A panic is written to `crash.log`, and one failed worker does not end the program.

## Modules

| File | Contents |
|---|---|
| `core/store.rs` | Database, migrations, backup, recovery, search index |
| `core/files.rs` | Safe names, zip, unzip with path checks, duplicates, rename, tidy, undo |
| `core/images.rs`, `core/pdf.rs` | Convert, resize, cutting out the subject, codes; merge, split, sign, protect, extract |
| `core/packages.rs`, `core/update.rs`, `core/license.rs`, `core/signing.rs` | Signed files and hashes |
| `core/private.rs` | What must not enter clipboard history, and one-time codes in notifications |
| `core/access.rs` | Which files an MCP client may reach, and their text without secrets |
| `core/index.rs`, `core/projects.rs`, `core/mcp_clients.rs` | File index and search, what a code folder is, settings of AI tools |
| `core/agents.rs` | Rules for coding agents. No agent is known by name |
| `windows/*.rs` | One file for each Windows area: sound, capture, clipboard, displays, input, media, network, windows |
| `app/api.rs`, `app/tools.rs` | Command table |
| `app/watch.rs` | Clipboard, song, volume, battery, drives, notifications, devices, screen time |
| `app/shell.rs` | Windows, tray, snapshots behind the glass, private file address |
| `app/agents.rs`, `app/share.rs`, `app/upkeep.rs`, `app/vault.rs` | Agent hooks, sharing, cleanup and terminal, password manager |
| `app/mcp/*.rs` | MCP server, its tools, the thread that keeps the index |

## Adding an app to the interface

1. Add a line to the list in the file it belongs to: `id, name, icon, group, '', description, body`.
2. Put its buttons in `FA` and its forms in `FORM`.
3. If it needs Windows, add a command to `app/src/api.rs` and check every argument there.
4. If it shows something that changes, add it to `LOAD` in `ui/native.js`.
