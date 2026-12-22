# Packages

A package adds an independent program to SuperDock. It is a zip file whose name ends in `.sdpkg`.

```
manifest.json    required
manifest.sig     optional, Ed25519 signature of manifest.json in Base64
app/Clock.exe    the files named in the manifest
```

## manifest.json

```json
{
  "format": 1,
  "id": "example.clock",
  "name": "Big clock",
  "version": "1.0.0",
  "category": "Tools",
  "summary": "Shows a large clock.",
  "publisher": "Example",
  "start": "app/Clock.exe",
  "permissions": ["notch"],
  "files": { "app/Clock.exe": "sha-256 of the file, in hex" }
}
```

Unknown fields are refused. `start` must be an `.exe` that is listed in `files`. Every file in the zip must be listed, and every listed file must match its hash. Paths may not leave the package. The limit is 512 MB unpacked.

| Permission | What the person reads |
|---|---|
| `files` | Read and write your files |
| `clipboard` | Use the clipboard |
| `network` | Use the network |
| `notch` | Show messages in the notch |

**Permissions are a declaration, not a sandbox.** A package runs as a normal Windows program with the rights of the person who starts it. SuperDock shows this before installing a package from an unknown publisher.

## Life of a package

- **Install:** choose the file, read the details, agree. The agreement covers the exact file that was shown; a file changed in between is refused.
- **Start:** the program's hash is checked again. A changed program does not start.
- **Update:** install a file with the same `id`.
- **Remove:** its folder and its entry are deleted.

A package can show a message in the notch by opening a link:

```
superdock://show?title=Done&message=Export%20finished&seconds=5
superdock://progress?title=Export&percent=40
```

## Make one

```powershell
$hash = (Get-FileHash app\Clock.exe -Algorithm SHA256).Hash.ToLower()   # put it in manifest.json
Compress-Archive manifest.json, app big-clock.zip
Rename-Item big-clock.zip big-clock.sdpkg
```
