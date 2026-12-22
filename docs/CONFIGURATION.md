# Configuration

Everything is set inside SuperDock, under the gear and in each app. There is no settings file to edit.

## Where things are kept

`%APPDATA%\app.superdock.desktop`. What each file holds is in [ARCHITECTURE.md](ARCHITECTURE.md#data). **About SuperDock** opens the folder and makes a backup.

SuperDock clears by itself, once a day: files in `work` and `clips` that are older than a week and that no saved list names any more. It clears nothing while a damaged database is set aside.

## Environment variables

| Name | When | What it does |
|---|---|---|
| `SUPERDOCK_DATA` | Running | Another data folder. A copy started with it runs beside the installed one and does not touch its data or take over its links |
| `SUPERDOCK_PUBLIC_KEY` | Building | The key that signed updates and licences are checked against. Without it both are refused |

## Start options

| Option | Who uses it |
|---|---|
| `superdock:` link | Scripts, to show a message or progress. See the [user guide](USER_GUIDE.md#packages-and-scripts) |
| `--mcp <client>` | AI tools, to reach the running SuperDock. See [MCP.md](MCP.md) |

## Start again from nothing

Quit SuperDock from the tray, then rename `%APPDATA%\app.superdock.desktop`. The next start makes a new folder. Rename it back to have everything as it was.
