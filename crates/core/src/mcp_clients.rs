//! How each AI tool is told about SuperDock's MCP server: where its settings are and what goes in them. This is only text about
//! other products. The server itself treats every client the same.

use crate::{files, Error, Result};
use serde_json::{json, Map, Value};
use std::path::{Path, PathBuf};

/// The argument that starts SuperDock as the bridge between a client's standard input and output and the running server.
pub const MARK: &str = "--mcp";
/// The name of the server in every client's settings.
const NAME: &str = "superdock";

#[derive(Clone, Copy, PartialEq, Debug)]
enum Shape {
    /// `mcpServers` in a JSON file.
    Json,
    /// `mcp` in a JSON file, with the command as one list.
    OpenCode,
    /// `[mcp_servers.superdock]` in a TOML file.
    Toml,
}

pub struct Kind {
    pub id: &'static str,
    pub name: &'static str,
    /// Where its settings are, from the home folder (`~`) or the app data folder (`%`).
    file: &'static str,
    shape: Shape,
    /// The name of the address, and of the kind of connection when the client wants one.
    url: (&'static str, Option<&'static str>),
    /// What to do after the settings are in place.
    pub then: &'static str,
}

pub const KINDS: &[Kind] = &[
    Kind {
        id: "claude-code",
        name: "Claude Code",
        file: "~/.claude.json",
        shape: Shape::Json,
        url: ("url", Some("http")),
        then: "Start Claude Code again, then type /mcp to see SuperDock.",
    },
    Kind {
        id: "codex",
        name: "OpenAI Codex",
        file: "~/.codex/config.toml",
        shape: Shape::Toml,
        url: ("url", None),
        then: "Start Codex again, then type /mcp to see SuperDock.",
    },
    Kind {
        id: "cursor",
        name: "Cursor",
        file: "~/.cursor/mcp.json",
        shape: Shape::Json,
        url: ("url", None),
        then: "In Cursor, open Settings, then MCP, and turn SuperDock on.",
    },
    Kind {
        id: "windsurf",
        name: "Windsurf",
        file: "~/.codeium/windsurf/mcp_config.json",
        shape: Shape::Json,
        url: ("serverUrl", None),
        then: "In Windsurf, open the MCP list and press refresh.",
    },
    Kind {
        id: "opencode",
        name: "OpenCode",
        file: "~/.config/opencode/opencode.json",
        shape: Shape::OpenCode,
        url: ("url", Some("remote")),
        then: "Start OpenCode again. The command opencode mcp list shows SuperDock.",
    },
    Kind {
        id: "cline",
        name: "Cline",
        file: "%/Code/User/globalStorage/saoudrizwan.claude-dev/settings/cline_mcp_settings.json",
        shape: Shape::Json,
        url: ("url", Some("streamableHttp")),
        then: "In VS Code, open Cline, then MCP Servers. SuperDock is under Installed.",
    },
    Kind {
        id: "continue",
        name: "Continue",
        file: "~/.continue/mcpServers/superdock.json",
        shape: Shape::Json,
        url: ("url", Some("streamable-http")),
        then: "Open Continue again and choose Agent mode, which is where it uses tools.",
    },
    Kind {
        id: "gemini",
        name: "Gemini CLI",
        file: "~/.gemini/settings.json",
        shape: Shape::Json,
        url: ("httpUrl", None),
        then: "Start Gemini CLI again, then type /mcp to see SuperDock.",
    },
    Kind {
        id: "other",
        name: "Another client",
        file: "",
        shape: Shape::Json,
        url: ("url", Some("http")),
        then: "Put this in the client's own MCP settings. Most clients use this form.",
    },
];
pub fn kind(id: &str) -> Result<&'static Kind> {
    KINDS.iter().find(|k| k.id == id).ok_or_else(|| "SuperDock does not know that client".into())
}

/// How a client reaches the server.
pub enum Way<'a> {
    /// It starts this program with the client's own number.
    Program {
        exe: &'a Path,
        client: &'a str,
    },
    Address {
        url: &'a str,
        key: &'a str,
    },
}

impl Kind {
    pub fn file(&self, home: &Path, data: &Path) -> Option<PathBuf> {
        let (from, rest) = self.file.split_at_checked(1)?;
        Some(if from == "~" { home } else { data }.join(rest.trim_start_matches('/').replace('/', "\\")))
    }

    fn entry(&self, w: &Way) -> Value {
        match (w, self.shape) {
            (Way::Program { exe, client }, Shape::OpenCode) => {
                json!({"type": "local", "command": [exe, MARK, client], "enabled": true})
            }
            (Way::Program { exe, client }, _) => {
                let mut v = json!({"command": exe, "args": [MARK, client]});
                if self.id == "claude-code" || self.id == "other" {
                    v["type"] = json!("stdio");
                }
                v
            }
            (Way::Address { url, key }, _) => {
                let mut v = json!({"headers": {"Authorization": format!("Bearer {key}")}});
                v[self.url.0] = json!(url);
                if let Some(t) = self.url.1 {
                    v["type"] = json!(t);
                }
                v
            }
        }
    }

    /// The text a person can paste into the client's settings.
    pub fn snippet(&self, w: &Way) -> String {
        let text = |v: Value| serde_json::to_string_pretty(&v).unwrap_or_default();
        match self.shape {
            Shape::Json => text(json!({"mcpServers": {NAME: self.entry(w)}})),
            Shape::OpenCode => text(json!({"mcp": {NAME: self.entry(w)}})),
            Shape::Toml => {
                let q = |s: &str| toml::Value::from(s).to_string();
                match w {
                    Way::Program { exe, client } => {
                        format!(
                            "[mcp_servers.{NAME}]\ncommand = {}\nargs = [\"{MARK}\", {}]\ntool_timeout_sec = 120\n",
                            q(&exe.to_string_lossy()),
                            q(client)
                        )
                    }
                    Way::Address { url, key } => format!(
                        "[mcp_servers.{NAME}]\nurl = {}\nhttp_headers = {{ Authorization = {} }}\ntool_timeout_sec = 120\n",
                        q(url),
                        q(&format!("Bearer {key}"))
                    ),
                }
            }
        }
    }

    /// The settings with SuperDock added, or taken out when there is no way. Everything else in them stays.
    fn merged(&self, old: &str, w: Option<&Way>) -> Result<String> {
        let old = old.trim_start_matches('\u{feff}');
        if self.shape == Shape::Toml {
            old.parse::<toml::Table>().map_err(|_| Error("Those settings could not be read, so they were left alone".into()))?;
            let mut keep = String::new();
            let mut ours = false;
            for l in old.lines() {
                if l.trim_start().starts_with('[') {
                    let t = l.trim().trim_matches(['[', ']']).replace(['"', '\'', ' '], "");
                    ours = t == format!("mcp_servers.{NAME}") || t.starts_with(&format!("mcp_servers.{NAME}."));
                }
                if !ours {
                    keep += l;
                    keep.push('\n');
                }
            }
            if let Some(w) = w {
                keep = format!("{}\n\n{}", keep.trim_end(), self.snippet(w)).trim_start().to_string();
            }
            // a form this simple edit does not understand must not leave broken settings behind
            keep.parse::<toml::Table>().map_err(|_| {
                Error("SuperDock is already in those settings in another form. Use the text to copy instead".into())
            })?;
            return Ok(keep);
        }
        let mut v: Value = if old.trim().is_empty() {
            json!({})
        } else {
            serde_json::from_str(old).map_err(|_| {
                Error(
                    "Those settings have comments or a mistake in them, so they were left alone. Use the text to copy instead"
                        .into(),
                )
            })?
        };
        let other = || Error("Those settings have another shape, so they were left alone".into());
        let key = if self.shape == Shape::OpenCode { "mcp" } else { "mcpServers" };
        let list = v
            .as_object_mut()
            .ok_or_else(other)?
            .entry(key)
            .or_insert_with(|| Value::Object(Map::new()))
            .as_object_mut()
            .ok_or_else(other)?;
        match w {
            Some(w) => list.insert(NAME.into(), self.entry(w)),
            None => list.remove(NAME),
        };
        Ok(serde_json::to_string_pretty(&v)? + "\n")
    }

    /// Writes SuperDock into the client's settings file, or takes it out. A copy of the first version is kept next to it.
    pub fn write(&self, file: &Path, w: Option<&Way>) -> Result<()> {
        let old = match std::fs::read_to_string(file) {
            Ok(t) => t,
            Err(e) if e.kind() == std::io::ErrorKind::NotFound => String::new(),
            Err(e) => return Err(e.into()),
        };
        if old.is_empty() && w.is_none() {
            return Ok(());
        }
        let new = self.merged(&old, w)?;
        if let Some(d) = file.parent() {
            std::fs::create_dir_all(d)?;
        }
        if !old.is_empty() {
            let mut b = file.as_os_str().to_owned();
            b.push(".before-superdock-mcp");
            if !Path::new(&b).exists() {
                std::fs::write(&b, &old)?;
            }
        }
        // settings that are a link into a folder of dotfiles stay one
        files::write_whole(&crate::access::real(file).unwrap_or_else(|_| file.into()), new.as_bytes())
    }

    /// Whether the client's settings name SuperDock.
    pub fn is_set(&self, file: &Path) -> bool {
        std::fs::read_to_string(file).is_ok_and(|t| match self.shape {
            Shape::Toml => t.parse::<toml::Table>().is_ok_and(|t| t.get("mcp_servers").is_some_and(|s| s.get(NAME).is_some())),
            s => serde_json::from_str::<Value>(&t)
                .is_ok_and(|v| v[if s == Shape::OpenCode { "mcp" } else { "mcpServers" }][NAME].is_object()),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_client_gets_settings_and_loses_only_ours() {
        let d = tempfile::tempdir().unwrap();
        let (home, data) = (d.path().join("home"), d.path().join("data"));
        let exe = Path::new(r"C:\Program Files\Super Dock\SuperDock.exe");
        let ways = [Way::Program { exe, client: "ab12" }, Way::Address { url: "http://127.0.0.1:7411/mcp", key: "k\"1" }];
        for k in KINDS.iter().filter(|k| k.id != "other") {
            let f = k.file(&home, &data).unwrap();
            let before = if k.shape == Shape::Toml {
                "# mine\nmodel = \"x\"\n\n[mcp_servers.other]\ncommand = \"o\"\n"
            } else {
                r#"{"theme":"dark","mcpServers":{"other":{"command":"o"}},"mcp":{"other":{"type":"local"}}}"#
            };
            std::fs::create_dir_all(f.parent().unwrap()).unwrap();
            std::fs::write(&f, before).unwrap();
            for w in &ways {
                k.write(&f, Some(w)).unwrap();
                k.write(&f, Some(w)).unwrap();
                assert!(k.is_set(&f), "{}", k.id);
                let t = std::fs::read_to_string(&f).unwrap();
                assert!(t.contains("other") && (t.contains("dark") || t.contains("# mine")), "{t}");
                assert_eq!(t.matches("Super Dock").count() + t.matches("7411").count(), 1, "{t}");
            }
            k.write(&f, None).unwrap();
            let t = std::fs::read_to_string(&f).unwrap();
            assert!(!k.is_set(&f) && t.contains("other") && !t.contains("7411"), "{t}");
        }
    }

    #[test]
    fn settings_that_cannot_be_read_stay_as_they_are() {
        let d = tempfile::tempdir().unwrap();
        let w = Way::Program { exe: Path::new("x.exe"), client: "1" };
        for (id, t) in [
            ("gemini", "{ // note\n \"a\": 1 }"),
            ("codex", "a = = 1"),
            ("cursor", "[1]"),
            ("codex", "mcp_servers = { superdock = { command = 'x' } }"),
        ] {
            let f = d.path().join("s");
            std::fs::write(&f, t).unwrap();
            assert!(kind(id).unwrap().write(&f, Some(&w)).is_err(), "{t}");
            assert_eq!(std::fs::read_to_string(&f).unwrap(), t);
        }
        let new = d.path().join("a/b.json");
        kind("cursor").unwrap().write(&new, Some(&w)).unwrap();
        assert!(kind("cursor").unwrap().is_set(&new));
        assert!(kind("other").unwrap().file(d.path(), d.path()).is_none());
    }
}
