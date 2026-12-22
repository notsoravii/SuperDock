//! What a folder of code is: its languages, what it depends on, its scripts and its shape. Files are read, nothing is run.

use crate::access::{Access, Need};
use crate::index::Rules;
use crate::Result;
use regex::Regex;
use serde_json::Value;
use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::LazyLock;

/// Files that say a folder is a project, and in what.
pub const MANIFESTS: &[(&str, &str)] = &[
    ("Cargo.toml", "Rust"),
    ("package.json", "JavaScript"),
    ("deno.json", "JavaScript"),
    ("pyproject.toml", "Python"),
    ("requirements.txt", "Python"),
    ("setup.py", "Python"),
    ("go.mod", "Go"),
    ("pom.xml", "Java"),
    ("build.gradle", "Java"),
    ("build.gradle.kts", "Kotlin"),
    ("composer.json", "PHP"),
    ("Gemfile", "Ruby"),
    ("pubspec.yaml", "Dart"),
    ("CMakeLists.txt", "C and C++"),
];
/// The same, by ending.
pub const ENDINGS: &[(&str, &str)] =
    &[("sln", "C#"), ("slnx", "C#"), ("csproj", "C#"), ("fsproj", "F#"), ("vcxproj", "C and C++")];

/// The language a file name stands for.
pub fn language(name: &str) -> Option<&'static str> {
    let ext = name.rsplit_once('.').map_or("", |n| n.1);
    MANIFESTS
        .iter()
        .find(|m| m.0.eq_ignore_ascii_case(name))
        .or_else(|| ENDINGS.iter().find(|m| m.0.eq_ignore_ascii_case(ext)))
        .map(|m| m.1)
}

#[derive(Debug, Clone, PartialEq)]
pub struct Dependency {
    pub name: String,
    /// What the project asks for.
    pub wants: String,
    /// What the lock file says is used.
    pub locked: Option<String>,
    pub group: String,
    pub file: String,
}

/// Reads a small file of the project. Every one is checked, because a link could lead out of the folder.
fn read(a: &Access, dir: &Path, name: &str) -> Option<String> {
    let p = a.check(&dir.join(name).to_string_lossy(), Need::Read).ok()?;
    let small = std::fs::metadata(&p).ok()?.len() <= 20 << 20;
    small.then(|| std::fs::read_to_string(p).ok()).flatten().map(|t| t.trim_start_matches('\u{feff}').to_string())
}
fn names(dir: &Path) -> Vec<String> {
    let mut v: Vec<String> =
        std::fs::read_dir(dir).into_iter().flatten().flatten().map(|e| e.file_name().to_string_lossy().into_owned()).collect();
    v.sort_by_key(|n| n.to_lowercase());
    v
}

#[derive(Debug, Default)]
pub struct Project {
    pub name: String,
    pub languages: Vec<&'static str>,
    pub manifests: Vec<String>,
    /// Settings of tools: compilers, linters, containers and builds.
    pub settings: Vec<String>,
    /// Named commands the project offers. They are only read.
    pub scripts: BTreeMap<String, String>,
    pub git: bool,
    /// The first lines of its read-me file.
    pub about: Option<String>,
}

pub fn inspect(a: &Access, dir: &Path) -> Result<Project> {
    let all = names(dir);
    let mut p = Project { name: dir.file_name().unwrap_or_default().to_string_lossy().into_owned(), ..Default::default() };
    for n in &all {
        let low = n.to_lowercase();
        if let Some(l) = language(n) {
            p.manifests.push(n.clone());
            if !p.languages.contains(&l) {
                p.languages.push(l);
            }
        } else if low == ".git" {
            p.git = true;
        } else if low.contains(".config.")
            || [
                "dockerfile",
                "makefile",
                "justfile",
                "vercel.json",
                "turbo.json",
                "nx.json",
                "global.json",
                "rust-toolchain.toml",
                ".editorconfig",
                ".github",
            ]
            .contains(&low.as_str())
            || [
                "tsconfig",
                "docker-compose",
                "compose.",
                ".eslintrc",
                ".prettierrc",
                "rustfmt",
                "clippy",
                "pytest",
                "tox",
                ".gitlab-ci",
                "tauri.conf",
            ]
            .iter()
            .any(|s| low.starts_with(s))
        {
            p.settings.push(n.clone());
        }
    }
    if let Some(v) = read(a, dir, "package.json").and_then(|t| t.parse::<Value>().ok()) {
        for (k, s) in v["scripts"].as_object().into_iter().flatten() {
            p.scripts.insert(k.clone(), crate::private::hide_values(s.as_str().unwrap_or("")));
        }
        if all.iter().any(|n| n == "tsconfig.json") {
            p.languages.push("TypeScript");
        }
        if let Some(n) = v["name"].as_str() {
            p.name = n.into();
        }
    }
    if let Some(n) = read(a, dir, "Cargo.toml")
        .and_then(|t| t.parse::<toml::Table>().ok())
        .and_then(|t| Some(t.get("package")?.get("name")?.as_str()?.to_string()))
    {
        p.name = n;
    }
    p.about = all.iter().find(|n| n.to_lowercase().starts_with("readme")).and_then(|n| read(a, dir, n)).map(|t| {
        let t = crate::private::hide_values(&t);
        t.lines().filter(|l| !l.trim().is_empty()).take(12).collect::<Vec<_>>().join("\n").chars().take(1200).collect()
    });
    Ok(p)
}

static CSPROJ: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"<PackageReference\s+[^>]*?Include="([^"]+)"(?:[^>]*?Version="([^"]*)")?"#).expect("fixed pattern")
});
static PIP: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"^([A-Za-z0-9][\w.-]*)(?:\[[^\]]*\])?\s*([^;#]*)").expect("fixed pattern"));

/// What a project asks for, and which versions its lock file names. Reads the manifests directly in this folder.
pub fn dependencies(a: &Access, dir: &Path) -> Result<Vec<Dependency>> {
    let mut out: Vec<Dependency> = Vec::new();
    let mut add = |name: &str, wants: &str, group: &str, file: &str| {
        out.push(Dependency {
            name: name.into(),
            wants: wants.trim().into(),
            locked: None,
            group: group.into(),
            file: file.into(),
        })
    };
    let table = |n: &str| read(a, dir, n).and_then(|t| t.parse::<toml::Table>().ok());
    // a version is a text, or a table that has one, or says where it comes from
    let version = |v: &toml::Value| match v {
        toml::Value::String(s) => s.clone(),
        v => {
            let t = |k: &str| {
                v.get(k).and_then(|x| x.as_str().map(|s| if k == "version" { s.to_string() } else { format!("{k}: {s}") }))
            };
            let shared = v.get("workspace").and_then(toml::Value::as_bool) == Some(true);
            if shared {
                "workspace".into()
            } else {
                t("version").or_else(|| t("git")).or_else(|| t("path")).unwrap_or_default()
            }
        }
    };
    if let Some(t) = table("Cargo.toml") {
        let mut from = |t: &toml::Table, before: &str| {
            for g in ["dependencies", "dev-dependencies", "build-dependencies"] {
                for (n, v) in t.get(g).and_then(toml::Value::as_table).into_iter().flatten() {
                    add(
                        v.get("package").and_then(toml::Value::as_str).unwrap_or(n),
                        &version(v),
                        &format!("{before}{g}"),
                        "Cargo.toml",
                    );
                }
            }
        };
        from(&t, "");
        if let Some(w) = t.get("workspace").and_then(toml::Value::as_table) {
            from(w, "workspace ");
        }
        for (name, t) in t.get("target").and_then(toml::Value::as_table).into_iter().flatten() {
            if let Some(t) = t.as_table() {
                from(t, &format!("{name} "));
            }
        }
    }
    if let Some(v) = read(a, dir, "package.json").and_then(|t| t.parse::<Value>().ok()) {
        for g in ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"] {
            for (n, v) in v[g].as_object().into_iter().flatten() {
                add(n, v.as_str().unwrap_or(""), g, "package.json");
            }
        }
    }
    if let Some(v) = read(a, dir, "composer.json").and_then(|t| t.parse::<Value>().ok()) {
        for g in ["require", "require-dev"] {
            for (n, v) in v[g].as_object().into_iter().flatten() {
                add(n, v.as_str().unwrap_or(""), g, "composer.json");
            }
        }
    }
    let pip = |l: &str| PIP.captures(l.trim()).map(|c| (c[1].to_string(), c[2].trim().to_string()));
    if let Some(t) = table("pyproject.toml") {
        let list = |v: Option<&toml::Value>| {
            v.and_then(toml::Value::as_array).into_iter().flatten().filter_map(|v| pip(v.as_str()?)).collect::<Vec<_>>()
        };
        let project = t.get("project");
        for (n, v) in list(project.and_then(|p| p.get("dependencies"))) {
            add(&n, &v, "dependencies", "pyproject.toml");
        }
        for key in [project.and_then(|p| p.get("optional-dependencies")), t.get("dependency-groups")] {
            for (g, v) in key.and_then(toml::Value::as_table).into_iter().flatten() {
                for (n, v) in list(Some(v)) {
                    add(&n, &v, g, "pyproject.toml");
                }
            }
        }
        for (n, v) in t.get("tool").and_then(|t| t.get("poetry")?.get("dependencies")?.as_table()).into_iter().flatten() {
            add(n, &version(v), "dependencies", "pyproject.toml");
        }
    }
    for l in read(a, dir, "requirements.txt").unwrap_or_default().lines() {
        if let Some((n, v)) = pip(l) {
            add(&n, &v, "dependencies", "requirements.txt");
        }
    }
    let mut inside = false;
    for l in read(a, dir, "go.mod").unwrap_or_default().lines().map(str::trim) {
        let one = l.strip_prefix("require ").filter(|r| !r.starts_with('('));
        if l.starts_with("require (") {
            inside = true;
        } else if l == ")" {
            inside = false;
        } else if let Some((n, v)) = one.or(inside.then_some(l)).and_then(|l| l.split_once(' ')) {
            let through = v.contains("// indirect");
            add(n, v.split("//").next().unwrap_or(""), if through { "indirect" } else { "dependencies" }, "go.mod");
        }
    }
    for n in names(dir).iter().filter(|n| n.to_lowercase().ends_with("proj")) {
        for c in CSPROJ.captures_iter(&read(a, dir, n).unwrap_or_default()) {
            add(&c[1], c.get(2).map_or("", |v| v.as_str()), "dependencies", n);
        }
    }

    // the lock file of a workspace is in a folder above
    let above = |n: &str| dir.ancestors().take(5).find_map(|d| read(a, d, n));
    let mut locked: HashMap<(&str, String), String> = HashMap::new();
    if out.iter().any(|d| d.file == "Cargo.toml") {
        let t = above("Cargo.lock").and_then(|t| t.parse::<toml::Table>().ok()).unwrap_or_default();
        for p in t.get("package").and_then(toml::Value::as_array).into_iter().flatten() {
            if let (Some(n), Some(v)) =
                (p.get("name").and_then(toml::Value::as_str), p.get("version").and_then(toml::Value::as_str))
            {
                // more than one version of a crate can be in use, and all of them are said
                locked.entry(("Cargo.toml", n.into())).and_modify(|x| *x = format!("{x}, {v}")).or_insert(v.into());
            }
        }
    }
    if out.iter().any(|d| d.file == "package.json") {
        let v = above("package-lock.json").and_then(|t| t.parse::<Value>().ok()).unwrap_or_default();
        for (k, p) in v["packages"].as_object().into_iter().flatten() {
            if let (Some(n), Some(v)) =
                (k.strip_prefix("node_modules/").filter(|n| !n.contains("node_modules/")), p["version"].as_str())
            {
                locked.insert(("package.json", n.into()), v.into());
            }
        }
    }
    for d in &mut out {
        d.locked = locked.get(&(d.file.as_str(), d.name.clone())).cloned();
    }
    Ok(out)
}

/// The shape of a project as indented lines. Folders of tools are named but not opened. Also answers whether some was left out.
pub fn tree(r: &Rules, dir: &Path, depth: usize, most: usize) -> (Vec<String>, bool) {
    fn walk(r: &Rules, dir: &Path, level: usize, depth: usize, most: usize, out: &mut Vec<String>) -> bool {
        let mut list: Vec<(bool, String, PathBuf)> = std::fs::read_dir(dir)
            .into_iter()
            .flatten()
            .flatten()
            .filter(|e| !r.skipped(&e.path()))
            .filter_map(|e| {
                let t = e.file_type().ok()?;
                (!t.is_symlink()).then(|| (t.is_dir(), e.file_name().to_string_lossy().into_owned(), e.path()))
            })
            .collect();
        list.sort_by_key(|(d, n, _)| (!d, n.to_lowercase()));
        let mut cut = false;
        for (is_dir, name, p) in list {
            if out.len() >= most {
                return true;
            }
            out.push(format!("{}{name}{}", "  ".repeat(level), if is_dir { "/" } else { "" }));
            if is_dir && !Rules::closed(&p) {
                cut |= if level + 1 < depth { walk(r, &p, level + 1, depth, most, out) } else { true };
            }
        }
        cut
    }
    let mut out = Vec::new();
    let cut = walk(r, dir, 0, depth, most, &mut out);
    (out, cut)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::access::{real, Place};
    use std::fs;

    fn set(files: &[(&str, &str)]) -> (tempfile::TempDir, PathBuf, Access) {
        let d = tempfile::tempdir().unwrap();
        let root = real(d.path()).unwrap();
        for (n, t) in files {
            fs::create_dir_all(root.join(n).parent().unwrap()).unwrap();
            fs::write(root.join(n), t).unwrap();
        }
        let a = Access::new(&[Place { path: root.clone(), write: false }], &[]);
        (d, root, a)
    }

    #[test]
    fn dependencies_of_every_kind_with_their_locked_versions() {
        let (_d, root, a) = set(&[
            ("Cargo.toml", "[package]\nname='x'\n[dependencies]\nserde={version='1',features=['derive']}\nown={path='../own'}\n[dev-dependencies]\ntempfile='3'\n[target.'cfg(windows)'.dependencies]\nwindows='0.6'"),
            ("Cargo.lock", "[[package]]\nname='serde'\nversion='1.0.9'\n[[package]]\nname='serde'\nversion='0.9.0'"),
            ("package.json", r#"{"name":"web","scripts":{"dev":"vite"},"dependencies":{"react":"^19"},"devDependencies":{"vite":"7"}}"#),
            ("package-lock.json", r#"{"packages":{"":{},"node_modules/react":{"version":"19.2.0"},"node_modules/a/node_modules/react":{"version":"1.0.0"}}}"#),
            ("requirements.txt", "# c\nflask[async]>=3 ; python_version>'3'\n-r other.txt\nnumpy"),
            ("pyproject.toml", "[project]\ndependencies=['httpx~=0.27']\n[project.optional-dependencies]\ntest=['pytest']"),
            ("go.mod", "module x\nrequire github.com/a/b v1.2.3\nrequire (\n\tgithub.com/c/d v0.1.0 // indirect\n)"),
            ("App.csproj", r#"<Project><ItemGroup><PackageReference Include="Serilog" Version="4.0" /></ItemGroup></Project>"#),
        ]);
        let all = dependencies(&a, &root).unwrap();
        let get = |n: &str| {
            all.iter().find(|d| d.name == n).map(|d| (d.wants.as_str(), d.locked.as_deref(), d.group.as_str())).unwrap()
        };
        assert_eq!(get("serde"), ("1", Some("1.0.9, 0.9.0"), "dependencies"));
        assert_eq!(get("own").0, "path: ../own");
        assert_eq!(get("windows").2, "cfg(windows) dependencies");
        assert_eq!(get("react"), ("^19", Some("19.2.0"), "dependencies"));
        assert_eq!((get("flask").0, get("numpy").0, get("httpx").0, get("pytest").2), (">=3", "", "~=0.27", "test"));
        assert_eq!((get("github.com/a/b").0, get("github.com/c/d").2, get("Serilog").0), ("v1.2.3", "indirect", "4.0"));
        assert_eq!(all.len(), 13, "{all:#?}");
        let p = inspect(&a, &root).unwrap();
        assert!(p.languages.contains(&"Rust") && p.languages.contains(&"Python") && p.scripts["dev"] == "vite");
        assert!(dependencies(&Access::default(), &root).unwrap().is_empty(), "nothing is read without access");
    }

    #[test]
    fn a_tree_names_tool_folders_and_stops_in_time() {
        let (_d, root, a) = set(&[("src/deep/x.rs", ""), ("target/y", ""), ("a.txt", "")]);
        let r = Rules { access: a, skip: vec![] };
        assert_eq!(
            tree(&r, &root, 9, 99),
            (vec!["src/".into(), "  deep/".into(), "    x.rs".into(), "target/".into(), "a.txt".into()], false)
        );
        let (t, cut) = tree(&r, &root, 1, 99);
        assert_eq!((t.len(), cut), (3, true));
        assert_eq!(tree(&r, &root, 9, 2).0.len(), 2);
    }
}
