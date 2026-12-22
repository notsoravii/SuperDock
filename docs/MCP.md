# The MCP server

SuperDock can let AI tools on this PC search files, understand projects and use the desktop, through the Model Context Protocol (MCP). It is off until you turn it on, and works without an account or the internet.

What an AI tool reads through SuperDock goes to the model that tool uses. If that model is online, so is what it read. Give each tool only the folders it needs.

## Set it up

1. Open Settings, then **Developer: MCP server**, and turn it on.
2. Under **Folders**, choose the folders or drives clients may use. They are read only until you allow changes.
3. Under **Clients**, press the name of your AI tool. It starts with permission to read and search.
4. Press **Add to its settings**, or **Show the text** and paste it yourself. SuperDock keeps a copy of the old settings next to them.
5. Press **Test**, then start the AI tool again.

## Clients

| Client | Settings file | Address form |
|---|---|---|
| Claude Code | its own `claude mcp` command, or `~/.claude.json` | `type: http`, `url` |
| OpenAI Codex | `~/.codex/config.toml` | `url`, `http_headers` |
| Cursor | `~/.cursor/mcp.json` | `url` |
| Windsurf (now Devin Desktop) | `~/.codeium/windsurf/mcp_config.json` | `serverUrl` |
| OpenCode | `~/.config/opencode/opencode.json` | `type: remote`, `url` |
| Cline | its settings in VS Code | `type: streamableHttp`, `url` |
| Continue | `~/.continue/mcpServers/superdock.json` | `type: streamable-http`, `url` |
| Gemini CLI | `~/.gemini/settings.json` | `httpUrl` |
| Another client | shown as text to copy | `type: http`, `url` |

[TESTING.md](TESTING.md) says which of these were tried with the real program. The others follow their published format.

**STDIO** is the simple choice. The client starts `SuperDock.exe --mcp <client>`, which only passes lines to the SuperDock that is running, and starts SuperDock when it is not.
**HTTP** is Streamable HTTP at `http://127.0.0.1:7411/mcp` with the client's own key. The port can be changed.

## Permissions

| Permission | What it allows |
|---|---|
| Read files | Read, list and inspect files, projects, drives, apps and this PC |
| Search | Search names, text, projects and SuperDock's tools |
| Change files | Make, write, copy, move, rename and delete, in folders where you allow changes |
| Use the desktop | Start apps, open a project in a code editor, move windows, read and set the clipboard |
| Close apps and see system details | Close a window, and see environment variables without secret values |

Replacing a file, deleting one and closing an app ask you each time. No answer within 50 seconds means no. Deleted files go to the Recycle Bin.

## Tools

All names begin with `superdock.` and the short name works too.

| Group | Tools |
|---|---|
| Always | get_app_status |
| Search | search_everything, search_files, search_code, search_projects, search_tools |
| Read | get_file_metadata, list_directory, read_file, get_drives, get_system_info, get_running_apps, get_installed_apps, discover_repositories, inspect_project, get_project_structure, get_dependencies, get_git_status, find_development_tools, get_installed_tools |
| Change files | create_file, write_file, create_folder, copy_file, move_file, rename_file, delete_file |
| Desktop | launch_app, get_window_info, manage_window, get_clipboard, set_clipboard, launch_tool |
| Close and details | close_app |

There are also two resources, `superdock://status` and `superdock://projects`, and three prompts: find_code, explain_project and find_key_use.

There is no tool that runs a command, and none can be added from outside.

## The file index

SuperDock keeps a list of names and words in `files.db`, in its data folder. It is made in the background at low priority. After that only what Windows reports as changed is read again. Removing a folder removes it from the list.

- Folders that tools fill, such as `node_modules`, `target` and `.git`, are listed by name and not opened.
- Text up to 2 MB is searchable: code, text, PDF, Word, Excel and PowerPoint. Pictures and videos are found by name.
- A word is found from its start. `User` does not find `getUser`, but `getUser` does.
- Drives that can be taken out are looked through when SuperDock starts, not watched, so Windows can eject them.

## When it does not work

| What you see | What to do |
|---|---|
| "The MCP server is off" | Turn it on in Settings |
| "This client was removed" | Add it again, then add it to the client's settings |
| Error 401 | The key is old. Press Add to its settings again |
| The port is used by another program | Change the port under Status, then update the clients that use HTTP |
| Nothing is found | Look under Status whether the index is ready, and whether the client has the folder |
| Settings "have comments or a mistake" | Press Show the text and add it yourself. SuperDock leaves such files alone |
