// SuperDock helper. Serves the prototype on this PC only and connects it to coding agents.
// Nothing here talks to the internet. Start it with "Start agents.cmd", or: node agents/bridge.mjs
// Agent hook formats follow Nano (MIT, valenxi).
import { createServer } from 'node:http';
import * as fs from 'node:fs';
import { readdir, stat, open } from 'node:fs/promises';
import { createInterface } from 'node:readline';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { join, resolve, dirname, basename, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = dirname(HERE), WIN = process.platform === 'win32';
const HOME = process.env.SUPERDOCK_HOME || homedir(), DIR = join(HOME, '.superdock'), PORT = +(process.env.SUPERDOCK_PORT || 47600);
const at = (...p) => join(HOME, ...p), slash = p => p.replaceAll('\\', '/');
const HOOK = slash(join(DIR, 'hook.mjs')), TOKEN = randomBytes(24).toString('hex');
const LOCAL = process.env.LOCALAPPDATA || at('AppData/Local'), ROAM = process.env.APPDATA || at('AppData/Roaming');
const CLAUDE = process.env.CLAUDE_CONFIG_DIR || at('.claude'), CODEX = process.env.CODEX_HOME || at('.codex');
const json = p => { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; } };

/* ---------- the agents ---------- */
const cmd = a => `node "${HOOK}" ${a}`, LONG = 86400;
const nest = (a, list, unit = 1) => list.map(([ev, t = 5, matcher]) => [ev, { ...(matcher && { matcher }), hooks: [{ type: 'command', command: cmd(a), timeout: t * unit }] }]);
const flat = (a, list, x = {}) => list.map(([ev, matcher]) => [ev, { ...x, command: cmd(a), timeout: 5, ...(matcher && { matcher }) }]);
const names = s => s.split(' ').map(n => [n]);
const FULL = 'Activity, approvals and questions', SEE = 'Activity and finished turns';
const AGENTS = {
  claude: { name: 'Claude Code', dir: CLAUDE, file: join(CLAUDE, 'settings.json'), can: FULL, hooks: nest('claude', [['PermissionRequest', LONG], ['PreToolUse', LONG, 'AskUserQuestion'], ...names('Notification SessionEnd UserPromptSubmit PostToolUse SubagentStart SubagentStop PreCompact PostCompact Stop StopFailure')]) },
  codex: { name: 'Codex', dir: CODEX, file: join(CODEX, 'hooks.json'), can: 'Activity and approvals', note: 'Then type /hooks in Codex and approve them', hooks: nest('codex', [['PermissionRequest', LONG, '*'], ...names('UserPromptSubmit PostToolUse Stop SessionEnd')]) },
  opencode: { name: 'OpenCode', dir: at('.config/opencode'), file: at('.config/opencode/plugins/superdock.js'), can: FULL, copy: 'opencode-plugin.js' },
  cursor: { name: 'Cursor', dir: at('.cursor'), file: at('.cursor/hooks.json'), can: SEE, root: { version: 1 }, hooks: flat('cursor', [...names('beforeSubmitPrompt postToolUse postToolUseFailure beforeShellExecution stop subagentStart subagentStop')]), watch: [at('.cursor/projects')] },
  gemini: { name: 'Gemini CLI', dir: at('.gemini'), file: at('.gemini/settings.json'), can: SEE, hooks: nest('gemini', names('BeforeAgent AfterTool AfterAgent'), 1000), watch: [at('.gemini/tmp')] }, // Gemini counts in milliseconds
  copilot: { name: 'GitHub Copilot', dir: at('.copilot'), file: at('.copilot/hooks/superdock.json'), can: SEE, root: { version: 1 }, own: true, watch: [at('.copilot/session-state')],
    // Copilot's payload does not name its event, so each hook passes it along
    hooks: names('userPromptSubmitted preToolUse postToolUse agentStop errorOccurred sessionEnd').map(([ev]) => [ev, { type: 'command', command: cmd('copilot:' + ev), timeoutSec: 5 }]) },
  grok: { name: 'Grok', dir: at('.grok'), file: at('.grok/hooks/superdock.json'), can: SEE, own: true, hooks: nest('grok', names('UserPromptSubmit PreToolUse PostToolUse Stop StopFailure Notification SubagentStart SubagentStop SessionEnd')), watch: [at('.grok/sessions')] },
  kimi: { name: 'Kimi', dir: at('.kimi-code'), file: at('.kimi-code/config.toml'), can: SEE, toml: 'UserPromptSubmit PreToolUse PostToolUse Stop'.split(' '), watch: [at('.kimi-code/sessions')] },
  devin: { name: 'Devin', dir: at('.config/devin'), file: at('.config/devin/config.json'), can: 'Activity and approvals', hooks: nest('devin', [['PermissionRequest', LONG], ...names('UserPromptSubmit PostToolUse Stop SessionEnd')]) },
  pi: { name: 'Pi', dir: at('.pi/agent'), file: at('.pi/agent/extensions/superdock.ts'), can: SEE, copy: 'pi-extension.ts', watch: [at('.pi/agent/sessions')] },
  // no hook of their own that is known to work: seen through their log files, or through "hook.mjs run"
  qwen: { name: 'Qwen Code', dir: at('.qwen'), watch: [at('.qwen/projects'), at('.qwen/tmp')] },
  cline: { name: 'Cline', dir: join(ROAM, 'Code/User/globalStorage/saoudrizwan.claude-dev'), watch: [join(ROAM, 'Code/User/globalStorage/saoudrizwan.claude-dev/tasks')] },
  kilo: { name: 'Kilo', dir: at('.local/share/kilo'), watch: [at('.local/share/kilo')] },
  goose: { name: 'Goose', dir: join(ROAM, 'Block/goose'), watch: [join(ROAM, 'Block/goose/data/sessions')] },
  amp: { name: 'Amp', dir: at('.local/share/amp'), watch: [at('.local/share/amp/threads')] },
  antigravity: { name: 'Antigravity', dir: at('.gemini/antigravity'), watch: [at('.gemini/antigravity/conversations'), at('.gemini/antigravity-cli/conversations')] }
};
const MARK = '.superdock/hook.mjs', ours = e => JSON.stringify(e).includes(MARK);
const BLOCK = /\r?\n?# superdock start[\s\S]*?# superdock end\r?\n?/;

function connected(a) {
  if (!a.file) return false;
  try { const t = fs.readFileSync(a.file, 'utf8'); return a.copy ? true : t.includes(MARK); } catch { return false; }
}
// These files belong to the user: keep one copy from before SuperDock, write next to the file, then swap.
function save(file, text) {
  let real = file; try { real = fs.realpathSync(file); } catch {}
  fs.mkdirSync(dirname(real), { recursive: true });
  if (fs.existsSync(real) && !fs.existsSync(real + '.superdock-bak')) fs.copyFileSync(real, real + '.superdock-bak');
  const tmp = real + '.superdock-tmp'; fs.writeFileSync(tmp, text, { mode: 0o600 }); fs.renameSync(tmp, real);
}
function readConfig(file) {
  if (!fs.existsSync(file)) return {};
  const o = json(file), list = v => v == null || typeof v === 'object' && !Array.isArray(v) && Object.values(v).every(Array.isArray);
  if (!o || typeof o !== 'object' || Array.isArray(o) || !list(o.hooks)) throw Error(`${basename(file)} has comments or an unusual layout, so it was left as it is`);
  return o;
}
const without = e => e?.hooks ? (h => h.length ? { ...e, hooks: h } : null)(e.hooks.filter(x => !ours(x))) : ours(e) ? null : e;
function connect(id, on) {
  const a = AGENTS[id]; if (!a?.file) throw Error('This agent has no hooks to connect');
  if (on && !fs.existsSync(a.dir)) throw Error(a.name + ' is not installed here');
  if (a.copy) { if (on) { fs.mkdirSync(dirname(a.file), { recursive: true }); fs.copyFileSync(join(HERE, a.copy), a.file); } else fs.rmSync(a.file, { force: true }); return; }
  if (a.own && !on) return fs.rmSync(a.file, { force: true });
  if (a.toml) {
    const t = (fs.existsSync(a.file) ? fs.readFileSync(a.file, 'utf8') : '').replace(BLOCK, '');
    const add = a.toml.map(ev => `[[hooks]]\nevent = "${ev}"\ncommand = ${JSON.stringify(cmd(id))}\ntimeout = 5\n`).join('\n');
    return save(a.file, on ? `${t}\n# superdock start\n${add}# superdock end\n` : t);
  }
  const root = { ...a.root, ...readConfig(a.file) }, hooks = {};
  for (const [ev, list] of Object.entries(root.hooks || {})) { const keep = list.map(without).filter(Boolean); if (keep.length) hooks[ev] = keep; }
  if (on) for (const [ev, e] of a.hooks) (hooks[ev] ||= []).push(e);
  if (Object.keys(hooks).length) root.hooks = hooks; else delete root.hooks;
  save(a.file, JSON.stringify(root, null, 2) + '\n');
}
function statusLine(on) {
  const f = AGENTS.claude.file, root = readConfig(f), mine = root.statusLine && ours(root.statusLine);
  if (on && root.statusLine && !mine) throw Error('You already have a Claude status line, so it was left as it is');
  if (on) root.statusLine = { type: 'command', command: cmd('status') }; else if (mine) delete root.statusLine;
  save(f, JSON.stringify(root, null, 2) + '\n');
}

/* ---------- live state ---------- */
const sessions = new Map(), pending = new Map(), limits = {}, watchers = new Set();
let pushT;
const push = () => { pushT ||= setTimeout(() => { pushT = 0; const m = `data: ${JSON.stringify(snapshot())}\n\n`; for (const r of watchers) r.write(m); }, 120); };
const clip = (s, n = 160) => { s = String(s ?? '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const snapshot = () => ({
  home: slash(HOME), hook: HOOK, limits, statusLine: !!json(AGENTS.claude.file)?.statusLine && ours(json(AGENTS.claude.file).statusLine),
  agents: Object.entries(AGENTS).map(([id, a]) => ({ id, name: a.name, found: fs.existsSync(a.dir), on: connected(a), can: a.can || 'Shows when it is active', hooks: !!a.file, note: a.note || '', file: a.file ? slash(a.file) : '' })),
  sessions: [...sessions.values()].filter(s => Date.now() - s.at < 12 * 36e5).sort((a, b) => b.at - a.at).slice(0, 30).map(({ subs, files, ...s }) => ({ ...s, subs: subs.size, files: files.size })),
  pending: [...pending.values()].map(({ res, encode, ...p }) => p)
});

const EVENT = { beforeSubmitPrompt: 'UserPromptSubmit', userPromptSubmitted: 'UserPromptSubmit', BeforeAgent: 'UserPromptSubmit', preToolUse: 'PreToolUse', beforeShellExecution: 'PreToolUse', AfterTool: 'PostToolUse', postToolUse: 'PostToolUse',
  postToolUseFailure: 'PostToolUse', PostToolUseFailure: 'PostToolUse', AfterAgent: 'Stop', stop: 'Stop', agentStop: 'Stop', errorOccurred: 'StopFailure', sessionEnd: 'SessionEnd', subagentStart: 'SubagentStart', subagentStop: 'SubagentStop', SubagentEnd: 'SubagentStop', PostCompaction: 'PostCompact' };
const camel = s => s.includes('_') ? s.split('_').map(w => w[0].toUpperCase() + w.slice(1)).join('') : s; // Grok sends post_tool_use
const isShell = t => /^(bash|shell|exec|powershell|run_shell_command|execute|local_shell)$/i.test(t);
function label(tool, inp = {}) {
  const f = inp.file_path || inp.filePath || inp.path, n = f && basename(slash(String(f)));
  if (isShell(tool) || typeof inp.command === 'string') return 'Running ' + clip(inp.command, 90);
  if (/edit|write|patch|replace/i.test(tool)) return 'Editing ' + (n || 'files');
  if (/read|view/i.test(tool)) return 'Reading ' + (n || 'files');
  if (/grep|glob|search|find|list/i.test(tool)) return 'Searching' + (inp.pattern ? ' for ' + clip(inp.pattern, 60) : '');
  if (/^(task|agent)$/i.test(tool)) return 'Handing work to another agent';
  return 'Using ' + clip(String(tool).replace(/^mcp__(.+?)__/, '$1 ').replaceAll('_', ' '), 60);
}
const lines = s => typeof s === 'string' && s ? s.replace(/\n$/, '').split('\n') : [];
function preview(tool, inp = {}) {
  if (tool === 'ExitPlanMode') return { kind: 'plan', text: String(inp.plan || '').slice(0, 20000) };
  if (typeof inp.command === 'string' && inp.command) return { kind: 'command', text: inp.command.slice(0, 20000), cut: inp.command.length > 20000 };
  const file = inp.file_path || inp.filePath || inp.path;
  if (/edit|write/i.test(tool)) { const e = inp.edits || [inp]; const del = e.flatMap(x => lines(x.old_string ?? x.oldString)), add = e.flatMap(x => lines(x.new_string ?? x.newString ?? x.content)); return { kind: 'diff', file: slash(String(file || '')), del: del.slice(0, 200), add: add.slice(0, 200), more: Math.max(0, del.length - 200) + Math.max(0, add.length - 200) }; }
  return { kind: 'fields', text: Object.entries(inp).slice(0, 8).map(([k, v]) => `${k}: ${clip(typeof v === 'string' ? v : JSON.stringify(v), 300)}`).join('\n') };
}
function session(agent, id, cwd) {
  const k = agent + ':' + id; let s = sessions.get(k);
  if (!s) sessions.set(k, s = { key: k, agent, name: AGENTS[agent]?.name || agent, cwd: '', project: '', state: 'idle', task: '', doing: '', reply: '', model: '', start: 0, at: 0, add: 0, del: 0, steps: 0, subs: new Set(), files: new Set() });
  if (cwd) { s.cwd = slash(String(cwd)); s.project = basename(s.cwd) || s.cwd; }
  if (sessions.size > 200) sessions.delete([...sessions.values()].sort((a, b) => a.at - b.at)[0].key);
  return s;
}
const drop = f => { for (const [id, p] of pending) if (f(p)) { pending.delete(id); p.res.end(); } };

function onHook(agentArg, e, res) {
  const [agent, named] = agentArg.split(':'); // "copilot:preToolUse"
  const raw = named || e.hook_event_name || e.hookEventName || 'Unknown', ev = EVENT[raw] || camel(raw);
  const s = session(agent, clip(e.session_id || e.sessionId || e.conversation_id || 'main', 100), e.cwd || e.workspace_roots?.[0]);
  let args = e.tool_input ?? e.toolArgs ?? e.toolInput ?? (e.command ? { command: e.command } : {}); if (typeof args === 'string') try { args = JSON.parse(args); } catch { args = { command: args }; }
  const tool = e.tool_name || e.toolName || (e.command ? 'shell' : ''), sub = !!e.agent_id;
  s.at = Date.now(); s.hooked = true; if (e.model) s.model = String(e.model.display_name || e.model);
  const end = (state, text) => { s.state = state; s.doing = ''; s.subs.clear(); if (text) s.reply = clip(text, 4000); drop(p => p.session === s.key); };
  const typed = typeof e.prompt === 'string' ? e.prompt : Array.isArray(e.prompt) ? e.prompt.map(p => p.text || '').join(' ') : '';
  if (ev === 'UserPromptSubmit') { Object.assign(s, { state: 'working', doing: 'Thinking', reply: '', start: Date.now(), add: 0, del: 0, steps: 0 }); s.files.clear(); if (typed && !/^\s*(<|\[SYSTEM NOTIFICATION)/.test(typed)) s.task = clip(typed); }
  else if (ev === 'PreToolUse') { s.state = 'working'; s.doing = label(tool, args); }
  else if (ev === 'PostToolUse') {
    s.state = 'working'; s.doing = label(tool, args); s.steps++; s.start ||= Date.now();
    if (/edit|write/i.test(tool)) { const p = preview(tool, args); if (p.file) s.files.add(p.file); s.add += p.add?.length || 0; s.del += p.del?.length || 0; }
    if (agent !== 'opencode') drop(p => p.session === s.key && p.sub === (e.agent_id || '') && p.tool === tool); // it was answered in the agent
  }
  else if (ev === 'SubagentStart') s.subs.add(e.agent_id || s.subs.size);
  else if (ev === 'SubagentStop') { if (!s.subs.delete(e.agent_id)) s.subs.delete([...s.subs][0]); }
  else if (ev === 'PreCompact') s.doing = 'Tidying its memory';
  else if (ev === 'Stop') end('done', e.last_assistant_message || e.prompt_response);
  else if (ev === 'StopFailure') end('error', e.error_details || e.error?.message || e.error || 'Stopped on an error');
  else if (ev === 'SessionEnd') { if (s.state !== 'done') end('idle'); }
  else if (ev === 'Answered') drop(p => p.request === e.request_id);
  else if (ev === 'Notification' && (!e.notification_type || /permission|elicitation/.test(e.notification_type))) { s.state = 'waiting'; s.doing = clip(e.message || 'Waiting for you'); }

  const question = ev === 'PreToolUse' && tool === 'AskUserQuestion', asks = question || ev === 'PermissionRequest' && tool !== 'AskUserQuestion';
  // With nobody watching, stay silent so the agent asks in its own window.
  if (!asks || !watchers.size) { res.end(); return push(); }
  const id = randomBytes(8).toString('hex');
  const edits = agent === 'claude' && (e.permission_suggestions || []).some(x => x.type === 'setMode' && x.mode === 'acceptEdits' && x.destination === 'session');
  pending.set(id, { id, session: s.key, sub: e.agent_id || '', request: e.request_id, agent, name: s.name, project: s.project, tool, at: Date.now(), kind: question ? 'question' : 'permission', fromSub: sub, edits,
    questions: question ? (args.questions || []).map(x => ({ q: String(x.question), many: !!(x.multiSelect ?? x.multiple), options: (x.options || []).map(o => ({ label: String(o.label), info: String(o.description || '') })) })) : null,
    preview: question ? null : preview(tool, args), res, encode: encoder(agent, question, args) });
  s.state = 'waiting'; s.doing = question ? 'Has a question' : 'Needs your approval';
  // the agent gives up waiting, or it was answered there
  res.on('close', () => { if (pending.delete(id)) { if (s.state === 'waiting') s.state = 'working'; push(); } });
  push();
}
const encoder = (agent, question, args) => a => {
  if (question) {
    if (agent === 'opencode') return { answers: a.answers };
    const answers = Object.fromEntries(args.questions.map((q, n) => [q.question, a.answers[n].join(', ')]));
    return { hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'allow', updatedInput: { ...args, answers } } };
  }
  const allow = a.choice !== 'deny', message = a.message || undefined;
  if (agent === 'opencode') return { permissionDecision: allow ? 'allow' : 'deny', message };
  if (agent === 'devin') return { decision: allow ? 'approve' : 'block', reason: message };
  const decision = { behavior: allow ? 'allow' : 'deny' };
  if (!allow) decision.message = message || 'Denied from SuperDock';
  if (allow && agent === 'claude') decision.updatedInput = args; // Claude ignores an approved plan without it
  if (a.choice === 'edits') decision.updatedPermissions = [{ type: 'setMode', mode: 'acceptEdits', destination: 'session' }]; // fixed values, never what the agent sent
  return { hookSpecificOutput: { hookEventName: 'PermissionRequest', decision } };
};
const LOG = join(DIR, 'decisions.log');
function answer(a) {
  const p = pending.get(a.id); if (!p) throw Error('That request was already answered');
  if (a.choice === 'edits' && !p.edits) throw Error('Not offered for this request');
  if (p.kind === 'question' && a.choice !== 'skip' && !(Array.isArray(a.answers) && a.answers.length === p.questions.length && a.answers.every(x => Array.isArray(x) && x.length && x.every(y => typeof y === 'string')))) throw Error('Pick an answer first');
  pending.delete(a.id);
  const s = sessions.get(p.session); if (s) { s.state = a.choice === 'skip' ? 'waiting' : 'working'; s.doing = a.choice === 'skip' ? 'Waiting in its own window' : 'Carrying on'; }
  if (a.choice === 'skip') p.res.end(); else p.res.end(JSON.stringify(p.encode({ ...a, message: clip(a.message, 2000) })));
  const row = { at: Date.now(), agent: p.name, project: p.project, did: a.choice === 'skip' ? 'Left to the agent' : p.kind === 'question' ? 'Answered' : a.choice === 'deny' ? 'Denied' : a.choice === 'edits' ? 'Allowed edits this session' : 'Allowed', what: clip(p.preview?.file || p.preview?.text || p.questions?.[0]?.q || p.tool, 200) };
  fs.appendFile(LOG, JSON.stringify(row) + '\n', () => {}); push();
}

/* ---------- agents found without any setup, by reading the logs they already keep ---------- */
async function tail(file, n = 131072) {
  const h = await open(file); try { const { size } = await h.stat(), len = Math.min(size, n), b = Buffer.alloc(len); await h.read(b, 0, len, size - len); const t = b.toString('utf8'); return size > len ? t.slice(t.indexOf('\n') + 1) : t; } finally { await h.close(); }
}
const rowsOf = t => t.split('\n').flatMap(l => { try { return [JSON.parse(l)]; } catch { return []; } });
const ls = d => readdir(d, { withFileTypes: true }).catch(() => []);
const RECENT = 15 * 6e4;
async function recent(dir, depth, test, budget = { n: 4000 }) {
  const out = [];
  for (const e of await ls(dir)) {
    if (--budget.n < 0) break; const p = join(dir, e.name);
    if (e.isDirectory()) { if (depth) out.push(...await recent(p, depth - 1, test, budget)); }
    else if (test.test(e.name)) { const t = (await stat(p).catch(() => null))?.mtimeMs; if (t && Date.now() - t < RECENT) out.push([p, t]); }
  }
  return out;
}
const seen = new Map(); // file -> time last read, so an unchanged log is not parsed again
async function passive(agent, files, read) {
  for (const [p, t] of files) {
    if (seen.get(p) === t) continue; seen.set(p, t);
    const id = read.id(p); if (sessions.get(agent + ':' + id)?.hooked) continue; // hooks know better
    const d = read.parse(rowsOf(await tail(p).catch(() => ''))); if (!d.cwd) continue;
    const s = session(agent, id, d.cwd), was = s.state; Object.assign(s, d.set, { at: t }); if (s.state === 'working' && was !== 'working') s.start = t;
  }
  // a log that stopped moving in the middle of a turn: the agent was closed, or it waits in its own window
  for (const s of sessions.values()) if (s.agent === agent && !s.hooked && s.state === 'working' && Date.now() - s.at > 5 * 6e4) { s.state = 'idle'; s.doing = ''; }
}
const textOf = c => typeof c === 'string' ? c : (c || []).filter(x => x.type === 'text').map(x => x.text).join('\n');
const CLAUDE_LOG = { id: p => basename(p, '.jsonl'), parse(rows) {
  const set = { state: 'idle', doing: '' }; let cwd, title;
  for (const r of rows) {
    if (r.cwd) cwd = r.cwd; if (r.aiTitle) title = r.aiTitle; if (r.isSidechain || !r.message) continue;
    if (r.type === 'user') { set.state = 'working'; set.doing ||= 'Thinking'; }
    if (r.type === 'assistant') {
      set.model = r.message.model; const use = (r.message.content || []).findLast?.(x => x.type === 'tool_use'), done = /end_turn|stop_sequence/.test(r.message.stop_reason || '');
      if (use) { set.state = 'working'; set.doing = label(use.name, use.input); } if (done) { set.state = 'done'; set.doing = ''; set.reply = clip(textOf(r.message.content), 4000) || set.reply || ''; }
    }
  }
  if (title) set.task = clip(title); return { cwd, set };
} };
const CODEX_LOG = { id: p => basename(p, '.jsonl').slice(-36), parse(rows) {
  const set = { state: 'idle', doing: '' }; let cwd;
  for (const r of rows) {
    const p = r.payload || {}; if (p.cwd) cwd = p.cwd; if (p.model) set.model = p.model;
    if (p.type === 'task_started' || p.type === 'user_message') { set.state = 'working'; set.doing = 'Thinking'; if (p.type === 'user_message' && p.message) set.task = clip(p.message); }
    if (/function_call$|custom_tool_call$/.test(p.type || '')) { let a = {}; try { a = JSON.parse(p.arguments); } catch {} if (Array.isArray(a.command)) a.command = a.command.join(' '); if (a.cmd) a.command = a.cmd; set.state = 'working'; set.doing = label(p.name || 'tool', a); }
    if (p.type === 'task_complete' || p.type === 'turn_aborted') { set.state = p.type === 'task_complete' ? 'done' : 'idle'; set.doing = ''; set.reply = clip(p.last_agent_message, 4000); }
    if (p.rate_limits) for (const [k, w] of Object.entries({ first: p.rate_limits.primary, second: p.rate_limits.secondary })) if (w?.used_percent != null) (limits.codex ||= {})[k] = { name: w.window_minutes > 1440 ? 'Weekly' : Math.round(w.window_minutes / 60) + ' hour', used: w.used_percent, resets: (w.resets_at || 0) * 1000 };
  }
  return { cwd, set };
} };
let DB; const opencodeDb = async () => { const f = at('.local/share/opencode/opencode.db'); if (!fs.existsSync(f)) return null; if (!DB) { const { DatabaseSync } = await import('node:sqlite'); DB = new DatabaseSync(f, { readOnly: true }); } return DB; };
async function opencode() {
  const db = await opencodeDb(); if (!db) return;
  for (const r of db.prepare('select id,title,directory,time_updated t from session where parent_id is null and time_updated>? order by time_updated desc limit 10').all(Date.now() - RECENT)) {
    if (sessions.get('opencode:' + r.id)?.hooked) continue;
    const m = JSON.parse(db.prepare('select data from message where session_id=? order by time_created desc limit 1').get(r.id)?.data || '{}'), s = session('opencode', r.id, r.directory);
    const busy = m.role === 'user' || m.role === 'assistant' && !m.time?.completed; Object.assign(s, { task: clip(r.title), model: m.modelID || '', at: r.t, state: busy && Date.now() - r.t < 3e5 ? 'working' : busy ? 'idle' : 'done', doing: busy ? 'Thinking' : '' });
  }
}
let turn = 0;
async function discover() {
  const day = n => { const d = new Date(Date.now() - n * 864e5); return join(CODEX, 'sessions', String(d.getFullYear()), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')); };
  await passive('claude', await recent(join(CLAUDE, 'projects'), 1, /\.jsonl$/), CLAUDE_LOG);
  await passive('codex', (await Promise.all([0, 1].map(n => recent(day(n), 0, /\.jsonl$/)))).flat(), CODEX_LOG);
  await opencode().catch(() => {});
  if (turn++ % 5 === 0) for (const [id, a] of Object.entries(AGENTS)) {
    if (!a.watch || [...sessions.values()].some(s => s.agent === id && s.hooked)) continue;
    const t = Math.max(0, ...(await Promise.all(a.watch.map(d => recent(d, 4, /\.(jsonl?|db(-wal)?|txt|pb)$/)))).flat().map(x => x[1]));
    if (t) { const s = session(id, 'log'), on = Date.now() - t < 6e4; Object.assign(s, { at: t, state: on ? 'working' : 'idle', doing: on ? 'Active' : '', project: '' }); }
  }
  push();
}

/* ---------- tokens, counted from the agents' own logs ---------- */
const dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
async function eachLine(file, test, f) { for await (const l of createInterface({ input: fs.createReadStream(file), crlfDelay: Infinity })) if (l.includes(test)) try { f(JSON.parse(l)); } catch {} }
async function allLogs(dir, since, out = []) { for (const e of await ls(dir)) { const p = join(dir, e.name); if (e.isDirectory()) await allLogs(p, since, out); else if (e.name.endsWith('.jsonl') && (await stat(p).catch(() => ({ mtimeMs: 0 }))).mtimeMs > since) out.push(p); } return out; }
// shortcut: reads every log of the last 30 days again when asked, kept for a minute; remember file positions if that gets slow
let usageMemo;
async function usage() {
  if (usageMemo && Date.now() - usageMemo.at < 6e4) return usageMemo.data;
  const since = new Date().setHours(0, 0, 0, 0) - 29 * 864e5, rows = new Map(), turns = new Map(); let cost = 0;
  const add = (t, agent, model, fresh, cached, out) => { if (!(t >= since) || !(fresh + cached + out)) return; const k = [dayOf(t), agent, model || 'unknown'].join('|'), r = rows.get(k) || [0, 0, 0]; r[0] += fresh; r[1] += cached; r[2] += out; rows.set(k, r); };
  // Claude repeats a message while it streams and when a session is resumed: the last one per message counts
  for (const f of await allLogs(join(CLAUDE, 'projects'), since)) await eachLine(f, '"usage"', r => { const u = r.type === 'assistant' && r.message?.usage; if (u && r.message.model !== '<synthetic>') turns.set(r.message.id || r.uuid, [Date.parse(r.timestamp), r.message.model, (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0), u.cache_read_input_tokens || 0, u.output_tokens || 0]); });
  for (const [t, m, a, b, c] of turns.values()) add(t, 'Claude Code', m, a, b, c);
  for (const f of await allLogs(join(CODEX, 'sessions'), since)) { let model; await eachLine(f, '"payload"', r => { if (r.payload?.model) model = r.payload.model; const u = r.payload?.type === 'token_count' && r.payload.info?.last_token_usage; if (u) add(Date.parse(r.timestamp), 'Codex', model, u.input_tokens - (u.cached_input_tokens || 0), u.cached_input_tokens || 0, u.output_tokens); }); }
  try { for (const r of (await opencodeDb())?.prepare('select data from message where time_created>?').iterate(since) || []) { const m = JSON.parse(r.data), k = m.tokens; if (k && m.role === 'assistant') { add(m.time?.created, 'OpenCode', m.modelID, (k.input || 0) + (k.cache?.write || 0), k.cache?.read || 0, (k.output || 0) + (k.reasoning || 0)); cost += m.cost || 0; } } } catch {}
  const days = Array.from({ length: 30 }, (_, n) => { const d = new Date(since); d.setDate(d.getDate() + n); return { day: dayOf(d), n: 0 }; }), by = { agent: {}, model: {} }, sum = [0, 0, 0];
  for (const [k, r] of rows) { const [d, a, m] = k.split('|'), n = r[0] + r[1] + r[2], x = days.find(y => y.day === d); if (!x) continue; x.n += n; by.agent[a] = (by.agent[a] || 0) + n; by.model[m] = (by.model[m] || 0) + n; r.forEach((v, j) => sum[j] += v); }
  const top = o => Object.entries(o).sort((a, b) => b[1] - a[1]);
  usageMemo = { at: Date.now(), data: { days, agents: top(by.agent), models: top(by.model).slice(0, 5), fresh: sum[0], cached: sum[1], out: sum[2], cost } };
  return usageMemo.data;
}

/* ---------- storage: measures, never deletes ---------- */
const AGAIN = 'Downloaded again when needed', BUILT = 'Rebuilt when needed';
const CACHES = [['npm cache', AGAIN, join(LOCAL, 'npm-cache'), at('.npm/_cacache')], ['pnpm store', AGAIN, join(LOCAL, 'pnpm/store'), join(LOCAL, 'pnpm-cache')], ['Yarn cache', AGAIN, join(LOCAL, 'Yarn/Cache')], ['Bun cache', AGAIN, at('.bun/install/cache')],
  ['Cargo downloads', AGAIN, at('.cargo/registry/cache'), at('.cargo/registry/src'), at('.cargo/git/checkouts')], ['Rust toolchain downloads', AGAIN, at('.rustup/downloads'), at('.rustup/tmp')], ['Gradle', AGAIN, at('.gradle/caches'), at('.gradle/wrapper/dists')], ['Maven', AGAIN, at('.m2/repository')], ['NuGet packages', AGAIN, at('.nuget/packages')],
  ['Go build cache', BUILT, join(LOCAL, 'go-build')], ['Go modules', AGAIN, at('go/pkg/mod')], ['pip cache', AGAIN, join(LOCAL, 'pip/cache')], ['uv cache', AGAIN, join(LOCAL, 'uv/cache')], ['Playwright browsers', AGAIN, join(LOCAL, 'ms-playwright')], ['Electron downloads', AGAIN, join(LOCAL, 'electron/Cache'), join(LOCAL, 'electron-builder/Cache')],
  ['VS Code caches', AGAIN, join(ROAM, 'Code/CachedData'), join(ROAM, 'Code/CachedExtensionVSIXs')], ['Chrome cache', AGAIN, join(LOCAL, 'Google/Chrome/User Data/Default/Cache')], ['Edge cache', AGAIN, join(LOCAL, 'Microsoft/Edge/User Data/Default/Cache')], ['Temporary files', 'Left behind by apps. Close them first', join(LOCAL, 'Temp')]];
async function du(dir) {
  let n = 0; const todo = [dir];
  while (todo.length) { // a batch at a time, so a huge folder cannot open thousands of files at once
    await Promise.all(todo.splice(-32).map(async d => { for (const e of await ls(d)) { const p = join(d, e.name); if (e.isSymbolicLink()) continue; if (e.isDirectory()) todo.push(p); else n += (await stat(p).catch(() => ({ size: 0 }))).size; } }));
  }
  return n;
}
let found = new Set(), scan;
const storage = () => scan ||= (async () => {
  const f = fs.statfsSync(HOME), items = [];
  for (const [name, info, ...dirs] of CACHES) { const here = dirs.filter(d => fs.existsSync(d)); let bytes = 0; for (const d of here) bytes += await du(d); if (bytes > 5e7) items.push({ name, info, bytes, path: slash(here[0]) }); }
  found = new Set(items.map(x => x.path));
  return { drive: resolve(HOME).slice(0, 2), free: f.bavail * f.bsize, total: f.blocks * f.bsize, items: items.sort((a, b) => b.bytes - a.bytes) };
})().finally(() => { scan = null; });
function reveal(path) {
  if (!found.has(path) && ![...sessions.values()].some(s => s.cwd === path)) throw Error('That folder is not on the list');
  if (!fs.existsSync(path) || !fs.statSync(path).isDirectory()) throw Error('That folder is gone');
  spawn(WIN ? 'explorer.exe' : 'xdg-open', [resolve(path)], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}

/* ---------- Bluetooth: runs only while a SuperDock page is open ---------- */
let eyes, devices = '';
const sayDevices = res => res.write(`event: devices\ndata: ${devices}\n\n`);
function watchDevices() {
  if (!WIN || eyes) return;
  const me = eyes = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', join(HERE, 'devices.ps1'), '-Parent', String(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
  const tell = l => { if (eyes === me) { devices = l; watchers.forEach(sayDevices); } };
  createInterface({ input: me.stdout }).on('line', tell);
  for (const ev of ['error', 'exit']) me.on(ev, () => { if (eyes === me) { tell('null'); eyes = null; } });
}
const restDevices = () => { const e = eyes; eyes = null; devices = ''; e?.kill(); };

/* ---------- server ---------- */
const TYPE = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.jpg': 'image/jpeg', '.png': 'image/png' };
const same = t => { const a = Buffer.from(String(t || '')), b = Buffer.from(TOKEN); return a.length === b.length && timingSafeEqual(a, b); };
async function readBody(req) { let b = '', n = 0; req.setEncoding('utf8'); for await (const d of req) { if ((n += d.length) > 8e6) throw Error('Too large'); b += d; } const o = JSON.parse(b || '{}'); if (!o || typeof o !== 'object') throw Error('Expected an object'); return o; }
function page(path, res) {
  const [base, rel] = path.startsWith('/windows/') ? ['C:\\Windows\\Web', path.slice(9)] : [ROOT, path === '/' ? 'index.html' : path.slice(1)], file = resolve(base, rel), type = TYPE[extname(file).toLowerCase()];
  if (!type || !file.startsWith(base + sep) || !fs.existsSync(file)) { res.statusCode = 404; return res.end(); }
  res.setHeader('content-type', type + (/text/.test(type) ? '; charset=utf-8' : ''));
  if (!/text/.test(type)) return fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
  let t = fs.readFileSync(file, 'utf8').replaceAll('file:///C:/Windows/Web/', '/windows/');
  if (extname(file) === '.html') t = t.replace('<script src="features.js">', `<script>window.BRIDGE="${TOKEN}"</script>\n<script src="features.js">`);
  res.end(t);
}
const API = {
  '/answer': answer, '/connect': b => { connect(b.agent, !!b.on); push(); }, '/statusline': b => { statusLine(!!b.on); push(); }, '/usage': usage, '/storage': storage, '/reveal': b => reveal(b.path),
  '/forget': b => { sessions.delete(b.key); push(); }, '/log': () => fs.existsSync(LOG) ? rowsOf(fs.readFileSync(LOG, 'utf8')).slice(-40).reverse() : []
};
const server = createServer(async (req, res) => {
  // A website could point its own name at this port, or frame this page to steal a click on Allow.
  if (![`127.0.0.1:${PORT}`, `localhost:${PORT}`].includes(req.headers.host)) { res.statusCode = 403; return res.end(); }
  res.setHeader('x-frame-options', 'DENY'); res.setHeader('cache-control', 'no-store'); res.setHeader('x-content-type-options', 'nosniff');
  const u = new URL(req.url, 'http://x');
  try {
    if (req.method === 'GET' && u.pathname !== '/events') return page(decodeURIComponent(u.pathname), res);
    if (!same(req.headers['x-superdock'] || u.pathname === '/events' && u.searchParams.get('t'))) { res.statusCode = 401; return res.end(); }
    if (u.pathname === '/events') { res.setHeader('content-type', 'text/event-stream'); res.write(`data: ${JSON.stringify(snapshot())}\n\n`); watchers.add(res); if (devices) sayDevices(res); watchDevices(); return res.on('close', () => { watchers.delete(res); if (!watchers.size) { drop(() => true); restDevices(); } }); }
    const b = await readBody(req), agent = clip(u.searchParams.get('agent') || 'Agent', 40);
    if (u.pathname === '/hook') return onHook(agent, b, res);
    if (u.pathname === '/limits') { const w = (k, name) => b[k]?.used_percentage != null && { name, used: b[k].used_percentage, resets: (b[k].resets_at || 0) * 1000 }; const l = { first: w('five_hour', '5 hour'), second: w('seven_day', 'Weekly') }; if (l.first || l.second) { limits[agent] = Object.fromEntries(Object.entries(l).filter(x => x[1])); push(); } return res.end(); }
    const f = Object.hasOwn(API, u.pathname) && API[u.pathname]; if (!f) { res.statusCode = 404; return res.end(); }
    const out = await f(b); res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(out ?? { ok: true }));
  } catch (e) { res.statusCode = 400; res.end(JSON.stringify({ error: e.message })); }
});
server.requestTimeout = 0; // an approval can wait for hours
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? `SuperDock is already running. Open http://127.0.0.1:${PORT}/` : e.message); process.exit(1); });
server.listen(PORT, '127.0.0.1', () => {
  fs.mkdirSync(DIR, { recursive: true }); fs.copyFileSync(join(HERE, 'hook.mjs'), join(DIR, 'hook.mjs'));
  fs.writeFileSync(join(DIR, 'bridge.json'), JSON.stringify({ port: PORT, token: TOKEN }), { mode: 0o600 });
  const url = `http://127.0.0.1:${PORT}/`; console.log(`SuperDock is running at ${url}\nKeep this window open. Close it to stop.`);
  if (!process.argv.includes('--quiet')) spawn(WIN ? 'explorer.exe' : 'xdg-open', [url], { detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
  const loop = () => discover().catch(e => console.error('Reading agent logs:', e.message)).finally(() => setTimeout(loop, 3000)); loop();
});
