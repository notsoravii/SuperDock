# Feature implementation matrix

Every app in SuperDock, where the work is done, and how far it was checked. All of them open and work with real data. None shows sample data.

**How it was checked**

- **Real files in the app:** test files went through the running app and the results were opened and compared
- **Real capture in the app:** the running app captured this PC's screen and the file was checked
- **Real reading in the app:** the running app asked Windows and the answer was checked for sense
- **Page test:** the page was opened and its buttons were pressed in an automatic test with stand-in answers from Windows. The Windows side was not exercised end to end

| App | Group | Where the work is done | Checked | Limits |
|---|---|---|---|---|
| App launcher | Tools | api find, start; apps.rs | Real reading in the app |  |
| Screenshot | Capture | capture.rs | Real capture in the app |  |
| Screen recording | Capture | capture.rs, video.rs | Real capture in the app |  |
| Text capture | Capture | recognise.rs | Real files in the app |  |
| Colour picker | Capture | capture.rs, input.rs | Page test |  |
| Voice transcription | Capture | recognise.rs | Page test | Uses the speech recogniser in Windows, so it needs speech for your language installed. Reads WAV files |
| Background removal | Files | core images, windows cutout | Real files in the app | Keeps the main subject. Scenes of many small things come out with parts missing |
| Convert and compress | Files | core images | Real files in the app |  |
| Zip | Files | core files | Real files in the app |  |
| PDF tools | Files | core pdf, recognise.rs | Real files in the app |  |
| Video tools | Files | video.rs | Real files in the app |  |
| Volume and brightness | System | audio.rs, system.rs | Real reading in the app |  |
| Per-app volume | System | audio.rs | Real reading in the app |  |
| Keep awake | System | system.rs | Page test |  |
| System stats | System | system.rs | Real reading in the app |  |
| Window snapping | System | wins.rs | Page test |  |
| Notes | Tools | page, saved in the store | Page test |  |
| Calculator | Tools | page, saved in the store | Page test |  |
| Ring menu | Tools | page, saved in the store | Page test |  |
| Global shortcuts | Tools | input.rs | Page test |  |
| Nook editor | Tools | page, saved in the store | Page test |  |
| Floating player | Media | media.rs | Real reading in the app |  |
| Play queue | Media | page player, files through host.rs | Page test |  |
| Output device | Media | audio.rs | Real reading in the app |  |
| Idle screen player | Media | media.rs | Page test |  |
| Floating tray | Files | page, saved in the store | Page test |  |
| Watched folders | Files | drives.rs | Page test |  |
| Batch rename | Files | core files | Real files in the app |  |
| Duplicate finder | Files | core files | Real files in the app |  |
| Folder tidy | Files | core files | Real files in the app |  |
| Wi-Fi sharing | Files | share.rs | Page test |  |
| Camera mirror | Capture | page, saved in the store | Page test |  |
| Teleprompter | Capture | page, saved in the store | Page test |  |
| Magnifier | Capture | overlay.rs | Page test |  |
| Screenshot markup | Capture | page, saved in the store | Page test |  |
| Tasks | Work | page, saved in the store | Page test |  |
| Bookmarks | Work | page, saved in the store | Page test |  |
| Licence keys | Work | store, DPAPI | Page test |  |
| Meeting controls | Work | audio.rs, system.rs | Real reading in the app | Mutes the microphone for every app. Ending a call in another app has no general interface |
| Notifications | Work | core notify | Real reading in the app | Reads and copies. Windows does not let other apps answer a notification |
| Translate | Work | docky.rs | Page test | Needs a model connected in Docky |
| Text tools | Work | page, saved in the store | Page test |  |
| Developer tools | Work | page, saved in the store | Page test |  |
| Coding agents | Work | agents.rs, core agents | Page test | No token counts, because each agent stores them privately |
| App uninstaller | System | apps.rs | Real reading in the app | The app's own uninstaller does the removal |
| Keyboard cleaning lock | System | input.rs | Page test |  |
| Devices | System | bluetooth.rs | Real reading in the app |  |
| Open windows | System | wins.rs, capture.rs | Real reading in the app |  |
| Mini terminal | System | upkeep.rs | Page test |  |
| Background dimming | System | overlay.rs | Page test |  |
| Break reminders | Extras | page, saved in the store | Page test |  |
| Keyboard sounds | Extras | input.rs | Page test |  |
| Desktop pet | Extras | page, saved in the store | Page test |  |
| Appearance | Extras | page, saved in the store | Page test |  |
| Project queue | Work | page, saved in the store | Page test |  |
| Sketch for agents | Work | page, saved in the store | Page test |  |
| Dictation rules | Capture | page, saved in the store | Page test |  |
| Focus goals | Work | page, saved in the store | Page test |  |
| Storage cleanup | System | upkeep.rs | Real reading in the app |  |
| Notch layout | Extras | page, saved in the store | Page test |  |
| Lyrics | Media | api lyrics | Page test | Only from local .lrc files |
| Image editor | Files | page, saved in the store | Page test |  |
| Sound editor | Media | page, saved in the store | Page test | Saves WAV |
| Video editor | Media | page, saved in the store | Page test | Saving takes as long as the clip plays |
| Document converter | Files | core pdf, page readers | Real files in the app | Keeps words and tables, not exact page layout |
| Clipboard tools | Work | clipboard.rs, watch.rs | Page test |  |
| File actions | Files | apps.rs, clipboard.rs | Real files in the app |  |
| Windows controls | System | system.rs | Real reading in the app |  |
| Pomodoro | Work | page, saved in the store | Page test |  |
| Stopwatch and timers | Work | page, saved in the store | Page test |  |
| Focus sounds | Work | page, saved in the store | Page test |  |
| Event alerts | Work | page, saved in the store | Page test |  |
| Text snippets | Work | input.rs, clipboard.rs | Page test |  |
| World clock | Tools | page, saved in the store | Page test |  |
| Pointer effects | Tools | input.rs, effects window | Page test |  |
| Keyboard helpers | Tools | input.rs, effects window | Page test |  |
| Pin to screen | Capture | page, saved in the store | Page test |  |
| Window watch | Capture | wins.rs, capture.rs | Page test |  |
| Listening history | Media | media.rs | Page test |  |
| Equaliser | Media | page, saved in the store | Page test | Shapes the Play queue only. A system-wide equaliser needs an audio driver |
| Opening and closing | System | input.rs, wins.rs | Page test |  |
| Network | System | network.rs | Real reading in the app |  |
| Battery | System | system.rs | Real reading in the app | Charge limits and fan speed are controlled by the PC maker |
| Displays | System | system.rs | Real reading in the app | Brightness only for screens that support it |
| Camera and mic guard | System | system.rs | Real reading in the app |  |
| Drives and downloads | System | drives.rs | Real reading in the app |  |
| App updates | System | upkeep.rs | Page test | Uses the Windows package manager, which goes online when you press the button |
| Desktops | System | system.rs | Real reading in the app |  |
| Screen time | Extras | watch.rs, store | Page test |  |
| Desktop widgets | Extras | page, saved in the store | Page test |  |
| Popups from scripts | Extras | link handler in main.rs | Page test |  |
| Habits | Extras | page, saved in the store | Page test |  |
| Trips | Extras | page, saved in the store | Page test |  |
| Live activities | Extras | page, saved in the store | Page test |  |
| Docky | Work | docky.rs | Page test | Needs a model program or service chosen by you |
| MCP server | Work | app/mcp, core access, index, projects | Real clients and an automatic test on the running app | See [MCP.md](MCP.md) |
| Package library | Extras | core packages | Page test | Packages run as ordinary programs and are not sandboxed |
| About SuperDock | Extras | core update, license, store | Page test | Updates need a build made with a release key |
| Selected text | Tools | watch.rs selection, clipboard.rs | Page test | A copied picture is replaced on the clipboard, but stays in Clips |
| Control panel | System | panel.js, radio.rs, audio.rs | Real reading in the app | Do not disturb only holds the popups of SuperDock. No keyboard light |
| Password manager | Tools | vault.rs, lockbox.rs | Real reading in the app | Does not fill in forms. A forgotten PIN cannot be brought back |
| Space finder | Files | core files | Real files in the app |  |
| File in use | Files | procs.rs | Real files in the app |  |
| File checksum | Files | core files | Real files in the app |  |
| Running apps | System | procs.rs | Real reading in the app |  |
| Startup apps | System | procs.rs | Real reading in the app | Entries for every account can only be seen |
| Screen ruler | Capture | page | Page test |  |
| QR codes | Tools | page, tools.rs | Real files in the app |  |
| Compare text | Tools | page | Page test |  |
| Password maker | Tools | page | Page test |  |
| Contrast checker | Tools | page | Page test |  |

## Parts that are not apps

| Part | Where | Checked |
|---|---|---|
| Nook sections and their editor | `ui/nook.js` | Page test with its own checks |
| Island: notch, floating, circle, drag, screens | `ui/app.js`, `ui/island.js`, `shell.rs` | Notch on the real desktop. See `TESTING.md` for the rest |
| Tray icon, start with Windows, links, one copy at a time | `main.rs`, `wins.rs`, `system.rs` | See `TESTING.md` |
| Six looks, dark and light, accents, motion, low power | `ui/themes` | Page pictures, and two looks on the real desktop |
| Search, keys, side activities, popups in turn, large look | `ui/comfort.js` | `Page test` with 34 checks |
| Saved data, backup, recovery | `store.rs` | Unit tests |

## Not built, and why

| Wish | Reason |
|---|---|
| Weather, shares, currency and sales tickers | Need an online service, and SuperDock works without one until you approve an integration |
| Cloud share links, phone companion | Need a server or a phone app |
| Drawing on the Windows lock screen | Windows gives other programs no way in |
| Artist pages, moving covers, streaming queues | Need accounts with music services |
| System-wide equaliser, charge limits, fan speed | Need a driver or the PC maker's own program |
