//! Finds text that should not be kept: passwords, access keys and card numbers.

use regex::Regex;
use std::sync::LazyLock;

static SECRET: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?ix)\b(sk-[\w-]{16,}|sk_(live|test)_\w{10,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|xox[abpr]-[\w-]{10,}|AKIA[0-9A-Z]{16}|AIza[\w-]{30,}|eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+)
        |-----BEGIN\ [A-Z\ ]*PRIVATE\ KEY|\bbearer\s+[\w.~+/-]{16,}|\b(password|passcode|pwd|api[_-]?key|secret)\s*[:=]\s*\S+",
    )
    .expect("fixed pattern")
});

pub fn is_card(text: &str) -> bool {
    let t = text.trim();
    if !t.chars().all(|c| c.is_ascii_digit() || c == ' ' || c == '-') {
        return false;
    }
    let d: Vec<u32> = t.chars().filter_map(|c| c.to_digit(10)).collect();
    (13..=19).contains(&d.len())
        && d.iter()
            .rev()
            .enumerate()
            .map(|(k, &v)| {
                if k % 2 == 0 {
                    v
                } else if v > 4 {
                    v * 2 - 9
                } else {
                    v * 2
                }
            })
            .sum::<u32>()
            % 10
            == 0
}

pub fn is_private(text: &str) -> bool {
    SECRET.is_match(text) || is_card(text)
}

/// Used for everything written to a log file.
pub fn redact(text: &str) -> String {
    SECRET.replace_all(text, "[hidden]").into_owned()
}

/// Written in place of a value that was taken out.
pub const HIDDEN: &str = "[hidden]";

/// Keys and passwords in code and settings: known key shapes, whole private keys, passwords in addresses, and values given to
/// a name that says it is a secret.
static KEYS: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"(?x)\b(sk-[\w-]{16,}|(sk|rk|pk|whsec)_(live|test)?_?[A-Za-z0-9]{16,}|gh[pousr]_\w{20,}|github_pat_\w{20,}|glpat-[\w-]{16,}|npm_\w{30,}|xox[abeprs]-[\w-]{10,}|(AKIA|ASIA)[0-9A-Z]{16}|AIza[\w-]{30,}|ya29\.[\w-]{20,}|eyJ[\w-]+\.eyJ[\w-]+\.[\w-]+)
        |-----BEGIN\ [A-Z\ ]*PRIVATE\ KEY[\s\S]*?(-----END\ [A-Z\ ]*-----|\z)",
    )
    .expect("fixed pattern")
});
static LOGIN: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(://[^\s:/@]*:)([^\s@/]{3,})@").expect("fixed pattern"));
static BEARER: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"(?i)\b(bearer|basic)\s+[\w.~+/=-]{16,}").expect("fixed pattern"));
static GIVEN: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r#"(?ix)([\w.-]*(?:api[_-]?key|secret|passw(?:or)?d|passphrase|pwd|token|credential|private[_-]?key|access[_-]?key|auth[_-]?key|encryption[_-]?key|connection[_-]?string))
        ([\w-]*)(["']?\s*(?::=|=>|[:=])\s*)(?:"([^"\r\n]{4,})"|'([^'\r\n]{4,})'|([^\s"'`,;(){}<>\[\]]{8,}))"#,
    )
    .expect("fixed pattern")
});

/// Takes secret values out of a text and leaves everything else, line for line, so code stays readable.
pub fn hide_values(text: &str) -> String {
    let t = KEYS.replace_all(text, |c: &regex::Captures| HIDDEN.to_string() + &"\n".repeat(c[0].matches('\n').count()));
    let t = LOGIN.replace_all(&t, format!("${{1}}{HIDDEN}@"));
    let t = BEARER.replace_all(&t, format!("$1 {HIDDEN}"));
    GIVEN
        .replace_all(&t, |c: &regex::Captures| {
            let (quote, v) = match (c.get(4), c.get(5), c.get(6)) {
                (Some(v), ..) => ("\"", v.as_str()),
                (_, Some(v), _) => ("'", v.as_str()),
                (.., v) => ("", v.map_or("", |v| v.as_str())),
            };
            // a sentence, such as an error message about a password, is not a password. Neither is another name in code
            let sentence = v.contains(' ') && !c[2].is_empty();
            let name =
                quote.is_empty() && (!v.contains(|c: char| c.is_ascii_digit()) || v.contains("::") || v.split('.').count() > 2);
            let from_outside =
                v.starts_with("${") || v.starts_with("{{") || v.starts_with(HIDDEN) || v.starts_with('$') || v.starts_with('%');
            if sentence || name || from_outside {
                return c[0].to_string();
            }
            format!("{}{}{}{quote}{HIDDEN}{quote}", &c[1], &c[2], &c[3])
        })
        .into_owned()
}

/// A settings file such as `.env` with every value taken out. Lines that are not `NAME=value` are left out, because a value
/// can go on over several lines.
pub fn only_names(text: &str) -> String {
    let one = |l: &str| {
        let l = l.trim();
        if l.is_empty() {
            return String::new();
        }
        let name = l.strip_prefix("export ").unwrap_or(l).split(['=', ':']).next().unwrap_or("").trim();
        let good = !name.is_empty() && name.len() < l.len() && name.chars().all(|c| c.is_alphanumeric() || "_.-".contains(c));
        if good {
            format!("{name}={HIDDEN}")
        } else {
            "#".into()
        }
    };
    text.lines().map(one).collect::<Vec<_>>().join("\n")
}

/// Whether a name, such as that of a Windows variable, says its value is a secret.
pub fn is_secret_name(name: &str) -> bool {
    let n = name.to_lowercase();
    ["key", "secret", "pass", "pwd", "token", "credential", "auth", "cookie", "session", "dsn", "connection", "private"]
        .iter()
        .any(|w| n.contains(w))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn values_go_and_code_stays() {
        for (from, to) in [
            (r#"api_key = "abcd1234efgh""#, r#"api_key = "[hidden]""#),
            ("STRIPE_SECRET: 'whatever!'", "STRIPE_SECRET: '[hidden]'"),
            ("DB_PASSWORD=hunter2hunter2", "DB_PASSWORD=[hidden]"),
            (r#"{"clientSecret":"x9y8z7w6"}"#, r#"{"clientSecret":"[hidden]"}"#),
            ("postgres://me:hunter2@host/db", "postgres://me:[hidden]@host/db"),
            ("Authorization: Bearer abcdefghijklmnop1234", "Authorization: Bearer [hidden]"),
            ("let k = \"sk-abcdefghijklmnopqrst\";", "let k = \"[hidden]\";"),
            ("a\n-----BEGIN RSA PRIVATE KEY-----\nxx\nyy\n-----END RSA PRIVATE KEY-----\nb", "a\n[hidden]\n\n\n\nb"),
        ] {
            assert_eq!(hide_values(from), to);
        }
        for same in [
            "let token = tokens.next();",
            "password: string",
            "fn token(&self) -> Option<String>",
            "const apiKey = process.env.STRIPE_API_KEY2;",
            r#"passwordError: "Your password is too short""#,
            "secret: ${VAULT_SECRET_1}",
            "token = self.read_token1.value.inner",
            "if token == other { keyboard = 3 }",
        ] {
            assert_eq!(hide_values(same), same);
        }
    }
    #[test]
    fn settings_files_keep_only_names() {
        assert_eq!(
            only_names("A=1\n# note secret\nexport B_2 = x\nMULTI=\"a\nsecond line\""),
            "A=[hidden]\n#\nB_2=[hidden]\nMULTI=[hidden]\n#"
        );
    }
    #[test]
    fn finds_secrets_and_leaves_normal_text() {
        assert!(is_private("password: hunter2") && is_private("4242 4242 4242 4242"));
        assert!(!is_private("Meet at 3 by the east exit") && !is_private("4242 4242 4242 4241"));
        assert_eq!(redact("x sk-abcdefghijklmnopqrst y"), "x [hidden] y");
    }
}
