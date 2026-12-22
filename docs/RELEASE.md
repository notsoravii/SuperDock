# Release

## Steps

1. Set the version in `Cargo.toml` under `[workspace.package]` and add it to `CHANGELOG.md`.
2. Run every check in [TESTING.md](TESTING.md).
3. Set `SUPERDOCK_PUBLIC_KEY` and run `cargo tauri build` in `app\`.
4. Sign `superdock.exe` and the installer with your own code-signing certificate. Without one, Windows warns people the first time.
5. Test the installer: install, first start, offline start, restart, uninstall, install again, and install over the version before.

## Update file

People update from a file; SuperDock looks for nothing online. An update is a zip named `SuperDock-<version>.sdupdate`:

| Name | Contents |
|---|---|
| `superdock.exe` | The new program |
| `update.json` | `{"version":"1.1.0","notes":"...","sha256":"<hash of superdock.exe>"}` |
| `update.sig` | Ed25519 signature of the exact bytes of `update.json`, in Base64 |

SuperDock checks the signature, then that the version is newer, then the hash. The old program is kept. If the new one fails to start twice, the old one comes back by itself, and **About SuperDock** has a button to go back.

## Licences

`payload.signature`, both in URL-safe Base64. The payload is `{"holder":"...","plan":"...","ends":null}`; `ends` is milliseconds since 1970 or null. It is checked on the PC. In this version every feature works without a licence.

## What the installer does

- Installs for the current user in `%LOCALAPPDATA%\SuperDock`. No administrator rights.
- Adds a Start menu entry and an entry in Windows' list of installed apps.
- If the web view runtime is missing, which is rare on Windows 11, the installer downloads it from Microsoft. This is the only time it uses the internet.
- Uninstalling removes the program, its startup entry, its link type and the desktop shortcut. Your data stays unless you tick the box.
