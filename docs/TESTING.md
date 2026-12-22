# Testing

## Run the checks

```powershell
cargo test --workspace
cargo clippy --workspace --all-targets
cargo fmt --all --check
cargo audit
cargo deny check bans licenses sources
cargo bench -p superdock-core
```

`SUPERDOCK_DATA` points SuperDock at another data folder, so a test copy never touches your own data.

## Results for 1.1.0

Only what is new was checked in the running program. The results for 1.0.0 below were not all repeated.

| Check | Result |
|---|---|
| `cargo test` | 108 passed: 58 core, 30 Windows, 20 app |
| `cargo clippy` | No errors on an earlier state of this version. Not repeated on the final one |
| `cargo fmt --check` | Clean |
| `cargo audit` | No known vulnerabilities in 512 dependencies, against a copy of 1,667 advisories |
| `cargo deny` | Bans, licences and sources are fine |

**New tools, in the release program with its own test data**

| Area | Result |
|---|---|
| Control panel, password manager, graphs | All checks passed. The Wi-Fi and Bluetooth switches were read, not pressed |
| New tools, shortcuts, ring, agent usage, Nook side column | All checks passed, on the page files before the last build |
| Installer 1.1.0 over 1.0.0, silently | Passed. The number of saved entries is the same |
| Not tried by hand | Recording with sound in the program (only its own test), screenshot delay, casting, a full day of use, processor use at rest compared with 1.0.0 |

**MCP server, in the running program**

| Area | Result |
|---|---|
| Automatic test: STDIO, HTTP, tools, permissions, questions, restart | 84 of 85 on the last full run. The other one, a question nobody answers, was answered by a person at the PC. Repeated with the buttons blocked, it ended as no after 50 seconds |
| Paths that must be refused: outside, `..`, junction, device path, stream, Windows, own data, key file | 11 of 11 refused |
| HTTP: no key, wrong key, a web page's origin, another host name | All refused |
| Three connections at once, 50 calls | All answered |
| Index: new file found by itself, changes made while SuperDock was closed, kept after a restart | Passed |
| At rest, test build | About 110 MB for the main process, without the web view |
| Claude Code 2.1, STDIO | Found a function and a key's place through the tools. The value stayed hidden |
| OpenCode 2.5, STDIO | Connects |
| Codex, Cursor, Windsurf, Cline, Continue, Gemini CLI | Not installed on the test PC. Only the settings file was tested |

**Background removal, in the running program**

Ten pictures: animals, people, a drawing, cars, plants, a flat logo, an AVIF file and a 4000 x 2660 photo. 6 to 13 seconds in the test build, 0.2 for the logo. Looked at by eye: nine are clean. The shelf with many small plants has parts missing. HEIC files were not tried.

## Results for 1.0.0

Checked on 21 December 2026 on Windows 11, 4 processor cores, 4 GB of memory, one 1920 x 1080 screen at 150%.

| Check | Result |
|---|---|
| `cargo test` | 66 passed: 35 core, 21 Windows, 10 app |
| `cargo fmt --check` | Clean |
| `cargo audit` | No known vulnerabilities in 490 dependencies, against a copy of 1,667 advisories. The check for withdrawn versions could not reach the registry |
| `cargo deny` | Bans, licences and sources are fine |
| `cargo clippy` | Not run yet for this version |

**In the running program, with real files and real Windows calls**

| Area | Result |
|---|---|
| All 98 apps open | No error, no broken text, nothing too wide |
| Reading Windows: processor, battery, screens, sound, windows, network, ports, drives, search and more | 35 of 35 answers |
| Requests the page must not make: open a system file, start a command prompt, change protected settings and more | 8 of 8 refused |
| Files: convert, cut out, read text, zip, unzip, duplicates, rename, tidy, undo and 17 PDF actions | All passed, including a zip that tries to write outside its folder |
| Screenshot, recording with pause, and five video actions | All passed |
| Selected text: read, replace, and give back the clipboard | Passed |
| Saved window layout | Passed with one window |
| Camera | Picture arrives |
| Notch, floating panel, glass looks | Checked by eye in screen pictures |

**In a page test with stand-in answers from Windows**

| Suite | Result |
|---|---|
| Open every page and app | No errors |
| Press every button | 552 presses, no errors |
| Nook editor | 22 checks passed |
| Search, keys, popups, activities, plain-word dates | Passed |

**The installer, `SuperDock_1.0.0_x64-setup.exe`**

| Step | Result |
|---|---|
| Install with the wizard, and silently | Passed. 4.3 MB file, no administrator rights |
| First start on empty data | Passed, first picture after 1.8 seconds |
| Close and start again | Passed. It closes cleanly and settings come back |
| Start while the page can look up no address | Passed. The network cable itself was not pulled |
| Install over a version that is running | Passed. The old copy is closed and settings stay |
| Uninstall | Passed. Program, Start menu entry, desktop shortcut, link type and list entry go. The data file is unchanged, byte for byte |
| Install again | Passed. Settings are back |
| Ticking "delete my data" while uninstalling | Not tested |
| Update from an `.sdupdate` file | Unit tests only, because it needs a release key |

**Dragging a picture over the tools** (page test, 8 checks): no tile moves and the mark stays under the pointer. With the old fault put back, the same test fails.

**Finding coding agents** (real program): eight found on the test PC, three with a command that can be opened. Opening one and connecting one were not tried there, because connecting changes the agent's own settings.

## Not tested

These need hardware, accounts or people that were not available:

- More than one screen, and screens with different scaling
- Dragging the island by hand, and dragging files in from the file manager by hand
- Song names and controls with a music player running, and changing the volume of single apps by ear
- Copying the text of a notification as it arrives
- Docky with a real model, and a real coding agent connected
- Wi-Fi sharing from a phone
- Bluetooth battery levels
- Windows 10, and PCs with an ARM processor
