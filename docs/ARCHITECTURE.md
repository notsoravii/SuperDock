# Architecture

SuperDock is one Windows program. The interface from the prototype is kept as the view layer, and Rust does all the work behind it.

```
ui/ (page files, built into the program)
   call(name, args)  put(bytes)         "sd" events
            |                               ^
            v                               |
app/      windows, tray, command table, watchers, sharing, agents, Docky, MCP server
            |                    |
            v                    v
crates/core                 crates/windows
settings, files, images,    clipboard, capture, sound, input, displays,
PDF, packages, updates,     media, network, windows, apps, power,
licences, agent rules       text recognition, video, Bluetooth, drives
```

| Part | Job | Rule |
|---|---|---|
| `crates/core` | Logic that needs no window and no Windows call, apart from encrypting secrets | Tested without a desktop |
| `crates/windows` | Safe functions over the native Windows API | The only library with `unsafe` Windows calls; no settings, no interface text beyond errors |
| `app` | Joins the two, owns the windows, checks every argument from the page | The page can reach nothing except its command table |
| `ui` | Draws, and keeps what is only true right now | Reaches Windows only through `call()` and `put()` in `ui/host.js` |

## Windows on screen

The main window covers one monitor and is see-through. The page tells Rust which rectangles it draws on (`shape`), and Rust cuts the window to those rectangles, so clicks everywhere else reach the app below. A second window for pointer effects never takes clicks and exists only while an effect is on.

The island has three forms: a notch on the top edge, a floating panel that can be dragged anywhere, and a circle. Its place is stored as a fraction of the screen, so it stays sensible when the resolution, scale or monitor changes. It is always kept inside the screen, and opens upwards when it sits low.

Glass themes blur a picture of the desktop behind the panel. The picture is taken only while a glass theme is on: every 2.5 seconds while the panel is open and every 15 seconds while it is closed.

## Messages

- Page to Rust: two commands. `call` takes a name and arguments and is answered on a worker thread. `put` takes the bytes of something the page made.
- Rust to page: one event named `sd`, with the kind of message in `t`.
- Pictures, sound and video reach the page through a private address that serves only files Rust has registered in this run, never a path the page made up.
- Long work reports progress and checks for cancellation between steps.

## Data

Everything is in `%APPDATA%\app.superdock.desktop`:

| File | Holds |
|---|---|
| `superdock.db` | Settings, lists, history, conversations, app index, packages, counted days |
| `files.db` | The file index for MCP clients. It can be deleted, and is made again |
| `superdock.backup` | The last full copy of the database |
| `logs` | `superdock.log` and `crash.log`, limited in size |
| `clips`, `work`, `packages` | Copied pictures, temporary results, installed packages |

The database uses numbered migrations, each inside its own transaction. If the file is damaged at start, it is set aside, the last backup takes its place, and the log says so.

## Start and end

1. One copy runs per Windows account. A second start hands its link or request to the first.
2. The update marker is checked: an update that failed to start twice is taken back.
3. The database opens, then the window, the tray and the watchers.
4. A marker file says SuperDock is running. If it is still there at the next start in the same Windows session, the person is told that SuperDock closed unexpectedly.

## MCP server

```
client --stdio--> SuperDock.exe --mcp <client> --local line--> server.rs --> tools.rs --> access.rs
client --HTTP 127.0.0.1/mcp + key----------------------------^                  |            index.rs
                                                                  question to the person     projects.rs
```

`server.rs` speaks the protocol through the official Rust library. `tools.rs` has every tool in one table, and one function that all calls go through: it checks the permission, runs the tool and writes the call down. `keeper.rs` keeps the index on one low-priority thread. While the server is off, none of this runs.

## Optional parts

There is no online server and no account. These reach outside the PC, only after the person acts:

| Part | When | Where to |
|---|---|---|
| Docky | An address and model are typed in | That address. It can be this PC |
| App updates | "Check" is pressed | The package manager in Windows |
| Sharing | "Share" is pressed | Listens on the local network until stopped |
