# Prototype audit

What was in `prototype/` before the desktop app was made. The folder is kept unchanged.

## What it is

- One HTML page with 11 script files, two theme scripts and three style sheets. No framework, no build step, no Rust.
- A helper program for coding agents in `agents/`, built separately.
- Everything ran in a browser tab. A page there cannot see other windows, the clipboard history, system sound, files by their place, or keys typed elsewhere.
- Almost all state was in memory and was lost when the page closed.
- It drew a sample desktop, a sample window and a bar for switching between states. These were for showing the design.

## Result

| Class | Apps |
|---|---|
| Fully functional | 36 |
| Partially functional | 27 |
| Mock | 31 |
| Missing | 3 |
| Non-functional (a control that did nothing at all) | 0 |

Outside the app list, the following were missing: a window on the real desktop, tray icon, starting with Windows, more than one monitor, saved settings, crash handling, installer and updates.

## Every app

| App | Group | Class | Why |
|---|---|---|---|
| App launcher | Tools | Partially functional | Found only its own pages, no Windows apps or files |
| Screenshot | Capture | Partially functional | Used the browser's screen picker each time |
| Screen recording | Capture | Partially functional | Used the browser's screen picker, saved WebM |
| Text capture | Capture | Mock | Showed sample data or a message that it would work in the desktop app |
| Colour picker | Capture | Partially functional | Worked in the browser only |
| Voice transcription | Capture | Mock | Showed sample data or a message that it would work in the desktop app |
| Background removal | Files | Mock | Showed sample data or a message that it would work in the desktop app |
| Convert and compress | Files | Fully functional | Worked, but its data was kept only in the page |
| Zip | Files | Mock | Showed sample data or a message that it would work in the desktop app |
| PDF tools | Files | Mock | Showed sample data or a message that it would work in the desktop app |
| Video tools | Files | Mock | Showed sample data or a message that it would work in the desktop app |
| Volume and brightness | System | Mock | Showed sample data or a message that it would work in the desktop app |
| Per-app volume | System | Mock | Showed sample data or a message that it would work in the desktop app |
| Keep awake | System | Partially functional | Worked while the page was open |
| System stats | System | Mock | Showed sample data or a message that it would work in the desktop app |
| Window snapping | System | Mock | Showed sample data or a message that it would work in the desktop app |
| Notes | Tools | Fully functional | Worked, but its data was kept only in the page |
| Calculator | Tools | Fully functional | Worked, but its data was kept only in the page |
| Ring menu | Tools | Fully functional | Worked, but its data was kept only in the page |
| Global shortcuts | Tools | Partially functional | Worked only while the page had focus |
| Custom widgets | Tools | Fully functional | Worked, but its data was kept only in the page |
| Floating player | Media | Partially functional | Showed sample songs |
| Play queue | Media | Partially functional | Showed sample songs |
| Output device | Media | Mock | Showed sample data or a message that it would work in the desktop app |
| Idle screen player | Media | Partially functional | Showed sample songs |
| Floating tray | Files | Partially functional | Only inside the page |
| Watched folders | Files | Mock | Showed sample data or a message that it would work in the desktop app |
| Batch rename | Files | Partially functional | Made copies under new names, never renamed the real file |
| Duplicate finder | Files | Partially functional | Only files dropped into the page |
| Folder tidy | Files | Mock | Showed sample data or a message that it would work in the desktop app |
| Wi-Fi sharing | Files | Mock | Showed sample data or a message that it would work in the desktop app |
| Camera mirror | Capture | Fully functional | Worked, but its data was kept only in the page |
| Teleprompter | Capture | Fully functional | Worked, but its data was kept only in the page |
| Magnifier | Capture | Partially functional | Changed the page only, or needed a helper program |
| Screenshot markup | Capture | Fully functional | Worked, but its data was kept only in the page |
| Tasks | Work | Fully functional | Worked, but its data was kept only in the page |
| Bookmarks | Work | Fully functional | Worked, but its data was kept only in the page |
| Licence keys | Work | Mock | Showed sample data or a message that it would work in the desktop app |
| Meeting controls | Work | Mock | Showed sample data or a message that it would work in the desktop app |
| Notifications | Work | Mock | Showed sample data or a message that it would work in the desktop app |
| Translate | Work | Mock | Showed sample data or a message that it would work in the desktop app |
| Text tools | Work | Fully functional | Worked, but its data was kept only in the page |
| Developer tools | Work | Fully functional | Worked, but its data was kept only in the page |
| Coding agents | Work | Partially functional | Changed the page only, or needed a helper program |
| App uninstaller | System | Mock | Showed sample data or a message that it would work in the desktop app |
| Keyboard cleaning lock | System | Partially functional | Only blocked keys typed into the page |
| Devices | System | Partially functional | Changed the page only, or needed a helper program |
| Open windows | System | Mock | Showed sample data or a message that it would work in the desktop app |
| Mini terminal | System | Mock | Showed sample data or a message that it would work in the desktop app |
| Background dimming | System | Partially functional | Changed the page only, or needed a helper program |
| Break reminders | Extras | Fully functional | Worked, but its data was kept only in the page |
| Keyboard sounds | Extras | Partially functional | Only for keys typed into the page |
| Desktop pet | Extras | Fully functional | Worked, but its data was kept only in the page |
| Appearance | Extras | Fully functional | Worked, but its data was kept only in the page |
| Project queue | Work | Fully functional | Worked, but its data was kept only in the page |
| Sketch for agents | Work | Fully functional | Worked, but its data was kept only in the page |
| Dictation rules | Capture | Fully functional | Worked, but its data was kept only in the page |
| Focus goals | Work | Fully functional | Worked, but its data was kept only in the page |
| Storage cleanup | System | Mock | Showed sample data or a message that it would work in the desktop app |
| Notch layout | Extras | Fully functional | Worked, but its data was kept only in the page |
| Lyrics | Media | Fully functional | Worked, but its data was kept only in the page |
| Image editor | Files | Fully functional | Worked, but its data was kept only in the page |
| Sound editor | Media | Fully functional | Worked, but its data was kept only in the page |
| Video editor | Media | Fully functional | Worked, but its data was kept only in the page |
| Document converter | Files | Fully functional | Worked, but its data was kept only in the page |
| Clipboard tools | Work | Fully functional | Worked, but its data was kept only in the page |
| File actions | Files | Mock | Showed sample data or a message that it would work in the desktop app |
| Windows controls | System | Partially functional | Changed the page only, or needed a helper program |
| Pomodoro | Work | Fully functional | Worked, but its data was kept only in the page |
| Stopwatch and timers | Work | Fully functional | Worked, but its data was kept only in the page |
| Focus sounds | Work | Fully functional | Worked, but its data was kept only in the page |
| Event alerts | Work | Fully functional | Worked, but its data was kept only in the page |
| Text snippets | Work | Partially functional | Only in boxes on the page |
| World clock | Tools | Fully functional | Worked, but its data was kept only in the page |
| Pointer effects | Tools | Partially functional | Only over the page |
| Keyboard helpers | Tools | Partially functional | Only keys typed into the page |
| Pin to screen | Capture | Partially functional | Only over the page |
| Window watch | Capture | Partially functional | Needed a shared window each time |
| Listening history | Media | Partially functional | Showed sample songs |
| Equaliser | Media | Mock | Showed sample data or a message that it would work in the desktop app |
| Opening and closing | System | Fully functional | Worked, but its data was kept only in the page |
| Network | System | Mock | Showed sample data or a message that it would work in the desktop app |
| Battery | System | Partially functional | Changed the page only, or needed a helper program |
| Displays | System | Mock | Showed sample data or a message that it would work in the desktop app |
| Camera and mic guard | System | Mock | Showed sample data or a message that it would work in the desktop app |
| Drives and downloads | System | Mock | Showed sample data or a message that it would work in the desktop app |
| App updates | System | Mock | Showed sample data or a message that it would work in the desktop app |
| Desktops | System | Mock | Showed sample data or a message that it would work in the desktop app |
| Screen time | Extras | Mock | Showed sample data or a message that it would work in the desktop app |
| Desktop widgets | Extras | Fully functional | Worked, but its data was kept only in the page |
| Popups from scripts | Extras | Partially functional | Links were only read when pasted into the page |
| Habits | Extras | Fully functional | Worked, but its data was kept only in the page |
| Trips | Extras | Fully functional | Worked, but its data was kept only in the page |
| Live activities | Extras | Fully functional | Worked, but its data was kept only in the page |
| Docky | Work | Missing | Not in the prototype |
| Package library | Extras | Missing | Not in the prototype |
| About SuperDock | Extras | Missing | Not in the prototype |

## Other findings

- Sample content and several labels used names of commercial products. All were removed from the app.
- The page allowed inline scripts and contacted two lyrics services when Lyrics was turned on. The app allows neither.
- The desktop picture was read from one fixed Windows folder. The app uses the person's own.
- The same words were used for two things in a few places, for example the tick on a widget and the logo shared one style name. Fixed.
