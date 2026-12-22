# Coding agents

SuperDock can show what coding agents are doing and let the person approve or answer from the notch. It works with any agent that runs command hooks with JSON on standard input. SuperDock contains no agent names; the person adds one with a name and its settings file.

## Agents on this PC

SuperDock looks for agents by itself and says once when a new one appears. It has no list of products. A folder counts as an agent when it is a dot folder in the home folder, or a folder in `.config` or the app data folders, and one of these is true:

- Its JSON or TOML settings have hooks or tool servers. Outside the home folder a command with the same name is needed too
- It has a `skills` folder and another part agents keep, such as `sessions`, `agents`, `commands` or `plugins`, or a command with the same name

The name shown is the name of that folder. Only file names and those settings files are read, on this PC, and nothing is sent anywhere.

- **Open** starts the agent's command in a new terminal window, in the folder you choose.
- **Connect** adds the hooks below. "Ready to connect" means the settings already use events SuperDock knows. "It may not support this" means nothing there says so. A file that only uses unknown events is left alone.

An agent that lives only inside an editor, or keeps its settings somewhere else, is not found. Add it by hand below. An agent installed while SuperDock runs shows its command after SuperDock starts again.

## Connect

To add one by hand, open **Coding agents**, press **Connect**, type a name and choose the agent's JSON settings file. SuperDock saves a copy next to it (`*.before-superdock`), then adds its own entries under `hooks` beside the ones that are there. **Disconnect** removes only those entries.

Each entry runs `SuperDock.exe --superdock-hook <name>`. The hook passes the event to the running SuperDock over an address that only this PC can reach, with a random secret stored in the data folder. If SuperDock is closed or fails, the hook says nothing and the agent carries on as usual.

## Events

| Event | Use |
|---|---|
| `UserPromptSubmit`, `PostToolUse`, `SubagentStart`, `SubagentStop`, `Stop`, `SessionEnd` | Activity |
| `Notification` | Shown in the notch |
| `PermissionRequest`, `PreToolUse` | May wait for an answer: allow, refuse, always allow, or an answer to a question |

Input fields that are used: `session_id`, `cwd`, `tool_name`, `tool_input`, `message`, `last_assistant_message`. Answers use the agent's own `hookSpecificOutput` form.

Risky commands are marked before they can be approved, and need a held press. SuperDock never approves by itself.

## Not included

Status lines. Every agent stores these in its own private format.

## Usage

SuperDock counts tokens in the session files that agents keep in their own folders on this PC. It reads numbers and times only, sends nothing, and stores nothing of the conversations. The numbers can differ from what the provider bills. A plan limit only shows when the agent writes it into those files. The format can change with any update of an agent, and then its usage is missing until SuperDock learns the new one.
