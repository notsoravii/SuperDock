# Install, update and remove

## What you need

- Windows 11, or Windows 10 version 22H2. Background removal needs Windows 11
- 4 GB of memory
- The web view runtime of Windows. Windows 11 has it. If it is missing, the installer downloads it from Microsoft, which is the only time it goes online

## Install

Run `SuperDock_<version>_x64-setup.exe`. It installs for your account in `%LOCALAPPDATA%\SuperDock` and asks for no administrator rights. The installer is not code-signed, so Windows may show a warning the first time.

To install without questions, for example from a script:

```powershell
Start-Process .\SuperDock_<version>_x64-setup.exe -ArgumentList '/S' -Wait
```

## Update

Run the newer installer over the old one. It closes a running SuperDock first, and your settings and data stay. A database made by an older version is changed to the new form at the first start.

A build made with a release key can also update from a signed `.sdupdate` file in **About SuperDock**, and go back to the version before. See [RELEASE.md](RELEASE.md).

## Remove

Use Windows Settings, Apps, Installed apps. The program, its Start menu entry, desktop shortcut, startup entry and `superdock:` links go. Your data stays in `%APPDATA%\app.superdock.desktop`, so a new installation finds it again. Tick "Delete the application data" in the uninstaller to remove it too.
