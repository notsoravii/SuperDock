# Changelog

## Unreleased

### Changed
- SuperDock is now licensed under the Apache License 2.0

## 1.2.0

### Removed
- The built-in assistant, and Translate, which needed it. Their saved address, key, settings and conversations are deleted at the first start

### Added
- A new logo, in the app, the installer, the taskbar and the tray
- Documents for installing, configuration, problems and contributing

### Changed
- Less work at rest: only programs that use the camera or microphone right now are looked up, and the file index no longer reads pictures and programs whole to find out they are not text
- Pictures that replace each other, such as covers and the desktop behind the glass, no longer pile up in memory
- Copied pictures and temporary results that no list names any more are cleared after a week

### Fixed
- Pressing a tool right after dropping a file did nothing. It now runs as soon as the file is known
- When an update did not start and was taken back, the faulty version kept running until the next start
- A trial copy with its own data shared the web view's storage with the installed one
- An app that an update took away kept its place among the six in the Nook
- Uninstalling left a version behind that had been set aside

## 1.1.0

### Added
- A button in the Nook and a shortcut, Ctrl+Alt+H, that hide the island and bring it back
- **View** beside each live activity in the Nook opens its full page
- MCP server: AI tools on this PC can search files and code, understand projects, change files and use the desktop, each only as far as you allow. Off until you turn it on. Works over STDIO and HTTP, only on this PC
- File index that follows changes, with search in names, code, PDF and Office documents
- Settings for Claude Code, Codex, Cursor, Windsurf, OpenCode, Cline, Continue and Gemini CLI, written for you or as text to copy

- Control panel: Wi-Fi, Bluetooth, mobile data, dark mode, do not disturb, keep awake, screen casting, brightness, volume and music in one small panel
- Password manager: encrypted on this PC and opened with a PIN. It locks by itself, waits longer after wrong tries, and can save an encrypted copy
- Graphs in System stats for the processor, memory, graphics, disk and Wi-Fi
- A side column in the Nook with live activity, agent usage and recent apps. All three are also Nook sections
- Usage in Coding agents: tokens for today, five hours and seven days, counted on this PC from the files the agents keep, and plan limits when an agent writes them down
- Shortcuts for each kind of screenshot, for pausing a recording and for any tool. Print Screen works, and a key that is taken can be moved
- The tools on the ring can be chosen
- Ten tools: Space finder, File in use, File checksum, Running apps, Startup apps, Screen ruler, QR codes, Compare text, Password maker and Contrast checker
- Recordings with the sound of the PC, a microphone or both, and with or without the pointer
- A wait before a screenshot, a longest side when converting, removing PDF pages, and more text and data tools

### Changed
- Pointing at the island or clicking it always opens the Nook, whatever the island shows
- A hidden island stays hidden when you switch windows or take a screenshot
- Opening a smaller page no longer closes it because the pointer is suddenly outside
- Less work while SuperDock rests: screens, brightness and the glass picture are only looked at when needed, almost nothing runs behind the lock screen, and the web view is asked to give memory back when the panel stays closed
- HEIC and AVIF pictures work in every picture tool that can read them
- Background removal works for any picture and any background, not only plain ones. It needs Windows 11. The installer is larger because of its model

## 1.0.0

First version as a Windows desktop app.

### Added
- A Rust program behind the original design: tray icon, start with Windows, shortcuts in every app, one or more monitors, saved settings, crash reports, backup and recovery
- An island that can be a notch, a floating panel or a circle, dragged anywhere and remembered
- Real work behind every app that showed sample data in the prototype: text capture, PDF, zip, video, sound for each app, window layouts, network, displays, drives, storage, notifications and more
- An optional assistant, taken out again in 1.2.0
- Package library with checked `.sdpkg` files, and a documented format
- Updates from a signed file, with a way back
- Frosted Glass look, and Soft Depth in place of an earlier look
- Installer and uninstaller for one user

- A Nook you can arrange: up to four of thirteen sections, their width and order, cards or lines, a tall size, and named arrangements to switch between
- Coding agents on this PC are found by themselves, open with one press in the folder you choose, and connect with another
- Search that understands other words for a thing and small typing mistakes, with arrow keys to choose
- Up to two more activities beside the closed notch, and popups that wait for each other
- Keyboard control in Clips and the Tray, and a large look at any clip with Space
- Words inside copied pictures can be searched
- Selected text: change or replace the text you selected in any app
- Twelve more shortcuts, each with a combination that is ready to use
- Saved window layouts
- Events in plain words, such as "tomorrow 3pm call"
- The Tray comes to the pointer when you shake a file you are dragging
- Search over 1,376 emoji
- Focus sessions of any length up to three hours, and notifications that wait until the session ends
- A simple look when the battery is low, and three opening speeds
- A welcome page for the first start

### Changed
- Coding agents connect through one general interface. The person names them
- Lyrics come from `.lrc` files in the Music folder. Nothing is looked up online
- Rename works on the real files and can be undone
- Names of commercial products were removed from the interface

### Removed
- Sample desktop, sample window, state switcher and logo picker, which were for showing the design
- Token counts and status lines of coding agents, because each stores them in a private format
- Hiding the pointer when it rests, because Windows offers no safe way to do it for every app
