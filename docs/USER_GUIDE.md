# User guide

## Open and close

Point at the island or click it, and the Nook opens. The shortcuts below open other pages. Move away and it closes. The pin keeps an app within reach on the Pinned page. The tray icon in the taskbar opens, hides and quits SuperDock.

To hide the island, press the crossed-out eye in the Nook or Ctrl+Alt+H. The same keys or the tray icon bring it back. While it is hidden, shortcuts and questions from coding agents still open their page, and it is hidden again when that closes.

| Shortcut | Opens |
|---|---|
| Ctrl+Space | App launcher |
| Ctrl+Shift+V | Clipboard history |
| Ctrl+Shift+Y | Tray |
| Ctrl+Shift+S | Screenshot |
| Ctrl+Shift+E | Ring menu around the pointer |
| Ctrl+Alt+H | Hides or shows the island |

Change them in **Global shortcuts**. If another program already uses a key, SuperDock says so there.

## Keys inside the panel

| Where | Keys |
|---|---|
| Any page | 1 to 6 change the tab, Escape closes |
| Apps and App launcher | Type, then the arrow keys and Enter. Small typing mistakes are fine |
| Clips and Tray | Left and Right move, Enter copies or opens, Space shows it large, P pins, Delete removes. Down goes from the search box to the cards |

Shortcuts for every app are in **Global shortcuts**. Most are off until you choose keys or press **Turn on every suggestion**.

## Arrange the Nook

Press **Edit** in the Nook. Press a section to change it, then:

- Choose what it shows: music, calendar, widgets, apps, tasks, notes, clips, timers, clock, world clock, PC stats, switches or devices
- Make it small, medium or large, move it with the arrows or by dragging, or remove it
- **Add section** puts another one beside it, up to four

**Whole Nook** has a tall size and a cards look. Under **Arrangements** are six ready-made ones, and you can save up to eight of your own by name. **Bring back the last one** undoes a change of arrangement or a removal.

The column at the side shows live activity, agent usage and your recent apps. Press **View** beside an activity, such as a working agent or a timer, to open its full page. Turn it off with Edit.

## Control panel

Press the sliders beside the gear, or give it a shortcut. Press a round button to turn Wi-Fi, Bluetooth and the others on or off. Do not disturb holds the notification popups of SuperDock, not those of Windows.

## Passwords

Open Password manager and choose a PIN of at least six numbers or letters. The list locks after five minutes without use, when the PC locks and when SuperDock closes. After five wrong tries you have to wait, longer each time.

SuperDock cannot bring back a forgotten PIN. The list is also tied to your Windows account, so save a copy under "PIN and copies" before you install Windows again.

## Shortcuts and the ring

Open Global shortcuts, press the keys beside a name and then the new ones. Search below to give any tool a shortcut. If Print Screen is said to be in use, turn off its own screen capture in Windows Settings, under Accessibility and Keyboard. The tools on the ring are chosen in the Ring menu app.

## Selected text

Select text in any app and press the shortcut for **Selected text**. You can change it, translate it, save it, or put it back in place. SuperDock presses Ctrl+C for you to read it, and then puts back the text or files you had copied. A copied picture does not come back, but it is still in Clips.

## Move it

Drag the closed island. Away from the top edge it becomes a floating panel, and it remembers where you left it on each screen size. **Notch layout** has the circle, the small size, and buttons to put it back or move it to another screen.

## Files

While you drag a file, shake it left and right: the Tray appears next to the pointer. If you drop nothing on it, it leaves after five seconds. Turn this off in **Floating tray**.

Drop files on the island to keep them in the Tray, or choose what to do with them. Results are saved as new files in Downloads and appear in Clips; your own files are not changed. Rename, move and tidy have an Undo button.

**Background removal** cuts the subject out of any picture: people, animals, products and drawings, before any background. It works on this PC and takes a few seconds. **Automatic** chooses the way. For a logo or drawing on one colour, **Flat colour** gives the sharpest edge.

## AI tools on this PC

Settings, then **Developer: MCP server**, lets tools such as Claude Code or Cursor search the folders you choose and use SuperDock. [MCP.md](MCP.md) explains it.

## Docky

Docky needs a model. Open **Docky**, then **Setup**, and enter an address that ends in `/v1`, a model name, and a key if the service needs one.

- On this PC: start any model program that offers a chat completions address, then enter it, for example `http://127.0.0.1:8080/v1`. A small model needs about 4 GB of free memory and a good one 8 GB or more. SuperDock does not download models.
- Elsewhere: use the https address of the service. What you ask is sent there.

Docky asks before each action.

## Your data

Settings, clips, notes and history are in `%APPDATA%\app.superdock.desktop`. **About SuperDock** opens that folder and makes a backup. To go back to a backup, quit SuperDock, delete `superdock.db`, `superdock.db-wal` and `superdock.db-shm`, and rename `superdock.backup` to `superdock.db`.

Uninstalling keeps this folder, so a new installation finds everything again. Tick "Delete the application data" in the uninstaller to remove it.

## Packages and scripts

**Package library** installs `.sdpkg` files. [PACKAGES.md](PACKAGES.md) shows how to make one. Any script can show a message:

```powershell
start "superdock://show?title=Backup&message=Finished"
start "superdock://progress?title=Export&percent=40"
```

## When something is wrong

- **Glass looks plain:** transparency is off in Windows, or Effects is on Low power in **Appearance**.
- **Text capture finds nothing:** add your language with its text recognition in Windows Settings, Time and language.
- **Transcription is unavailable:** turn on speech for your language in the same place.
- **A crash:** `logs\crash.log` in the data folder says what happened. It stays on your PC.
