# When something is wrong

| What you see | What to do |
|---|---|
| Nothing at the top of the screen | Press Ctrl+Alt+H, or use the tray icon. The island may be hidden |
| Glass looks plain | Turn transparency on in Windows Settings, Personalisation, Colours. Effects may also be on Low power in **Appearance** |
| A shortcut does nothing | **Global shortcuts** says which keys another program already uses |
| Print Screen is in use | Turn off its screen capture in Windows Settings, Accessibility, Keyboard |
| Text capture finds nothing | Add your language with its text recognition in Windows Settings, Time and language |
| Transcription is not available | Turn on speech for your language in the same place |
| SuperDock is slow on a small PC | Choose Low power under Effects in **Appearance**. If you share whole drives with AI tools, the first reading takes long: share only the folders you need, or press Pause in **MCP server** |
| An AI tool cannot connect | See [MCP.md](MCP.md) |

## After a crash

SuperDock says so at the next start. `logs\crash.log` and `logs\superdock.log` in the data folder say what happened. They stay on your PC.

## Damaged data

A damaged database is set aside at the start as `superdock.damaged-<number>`, and the last backup takes its place. While that file is there, SuperDock clears no old files, so nothing more is lost. Delete it when you no longer need it. To go back to the backup yourself, quit SuperDock, delete `superdock.db`, `superdock.db-wal` and `superdock.db-shm`, and rename `superdock.backup` to `superdock.db`.
