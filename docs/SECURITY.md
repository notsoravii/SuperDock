# Security

## Boundaries

| Boundary | Protection |
|---|---|
| Page to Rust | One command table. Every argument is checked in Rust. Windows other than the main one can only receive messages |
| Page content | A content policy allows only SuperDock's own scripts, and no address outside the PC. Text from clips, files, songs, windows and agents is escaped before it is drawn. The page cannot navigate away |
| Files to the page | A private address serves only files Rust registered in this run, by number |
| File names and archives | Names are cleaned, paths may not leave the target folder, unpacked size is limited, links inside folders are not followed when clearing or tidying |
| Destructive actions | The Recycle Bin is used, existing files are never overwritten, moves and renames can be undone. Clearing, closing programs and removing packages need a second press |
| Local network sharing | Off until started, only the chosen files, a random 192-bit address, at most 8 connections, stops when SuperDock closes. It is not encrypted, so others on the same network could read the traffic |
| Coding agents | Local address only, random secret, limited message size. Nothing is approved without the person |
| MCP clients | See the next section |
| Packages | Every file is hashed and listed. The agreement covers the exact file shown. The hash is checked again before each start |
| Updates and licences | Ed25519 signatures checked against a key built into the release. Without a key every signed file is refused |

## Secrets

The Docky key, the keys of MCP clients, licence keys and licence are encrypted by Windows for the current account (DPAPI) before they are stored. They are never written to the log and never returned to the page, except for a licence key the person asks to see. Copying one keeps it out of clipboard history, SuperDock's own and the one in Windows.

The password manager encrypts its list with AES-256-GCM. The key is made from the PIN with PBKDF2-SHA-256, 600,000 rounds, and the result is encrypted again by Windows for the current account. The page gets names, and a password only when the person presses Show. After five wrong tries there is a wait of 30 seconds that doubles up to an hour. What remains: a program that runs as the same person can get past the Windows part and the wait, and then try PINs as fast as the PC allows, so a longer PIN with letters is safer. A program like that could also read the list while it is unlocked. A saved copy has only its own password to protect it, so that needs 12 letters or more.

Clipboard history itself is **not** encrypted. It skips what other programs mark as private, card numbers and common key formats, and any app the person lists. It can be turned off in Settings.

## Docky

- Off until an address and model are entered. An unencrypted address on another computer is refused when a key is set.
- Each action is shown with its details and waits for an answer. "Always allow" can be set for each action, except for running commands.
- File contents that Docky reads are passed to the model as material, but a model can still be misled by them. That is why actions ask first.

## MCP clients

The MCP server is off until it is turned on, and has no folders until one is chosen. See [MCP.md](MCP.md).

| Risk | Protection |
|---|---|
| Another computer connects | The server listens on 127.0.0.1 only |
| A web page or another program connects | Every client has its own random key. Requests with a web page's origin or another host name are refused |
| A client sees too much | Each client has its own permissions and folders. A new one can only read and search. Every call is checked against the settings as they are at that moment |
| A path leads out of a folder | The real place of every path is looked up first. `..`, links, junctions, device paths, streams and short names cannot get out |
| Windows and programs are changed | Windows, Program Files, ProgramData and AppData are closed unless one is chosen by name, and then read only. SuperDock's own data is always closed |
| Keys and passwords are read | Key files are never opened. In `.env` files only names are shown. Values that look like secrets are replaced by `[hidden]` in every answer, and such a text is never written back |
| Something is lost | Replacing, deleting and closing ask the person each time. Without an answer nothing happens. Nothing else overwrites |
| A client runs commands | There is no tool for it. Apps start by their Start menu name without arguments, and only known code editors are given a folder. Files that run by themselves, such as Git hooks and PowerShell profiles, cannot be changed |
| Nobody knows what happened | The last 5,000 calls are in the log, without secret values |

What remains:

- Hiding secrets works by names and patterns. A secret in a plain sentence can be missed, so do not share a folder that holds such notes.
- What a client reads goes to its model. SuperDock cannot see or limit that.
- `find_development_tools` starts known tools with `--version`, and `get_git_status` starts Git with its hooks and file monitor off. A repository with its own filter programs can still make Git run them, as any use of Git would.
- A program that runs as the same Windows user can read a client's settings, with its key.

## Checks

| Check | How |
|---|---|
| Known problems in dependencies | `cargo audit`, `cargo deny check` |
| Path rules, changed packages, wrong signatures, secrets round trip, share addresses | Unit tests, see [TESTING.md](TESTING.md) |

## Known limits

- Packages are not sandboxed. See [PACKAGES.md](PACKAGES.md).
- The program is not code-signed, so Windows shows a warning the first time the installer runs. A certificate has to be bought by the publisher.
- Any program running as the same Windows user can read the data folder. Only the encrypted values need more effort, and not much more, because Windows decrypts them for that user.

## Reading what you select, and what you drag

- **Selected text** is read only when you press its shortcut or its button. SuperDock presses Ctrl+C once, reads the text, and puts back what you had copied. Nothing is kept unless you save it.
- **Shake to bring the Tray** needs a pointer listener. It looks only at sideways movement while the left button is down, keeps nothing, and is not installed when the setting is off.
- **Words inside copied pictures** are read by Windows on this PC and stored with the picture in the same database. Turn it off in **Clipboard tools**, Rules.
- **Clear clips when you lock this PC** is off at first. Favourites stay.

## One connection that is not ours

SuperDock opens no connection unless you use a feature that needs one, such as Docky with a service or app updates. The web view of Windows, which draws the page, does open one: when it starts, its main process connects to a Microsoft server (the certificate covers Outlook and Office addresses). It was seen on every start on the test PC.

- What it sends is encrypted and was not read. It comes from the web view's own code, most likely its account library, and not from the page
- These did not stop it: a blocked proxy, blocked name lookups, and the web view's switches for background traffic, sign-in and account details
- SuperDock works without it. To stop it, block `msedgewebview2.exe` in the Windows firewall, which also affects other apps that use it

