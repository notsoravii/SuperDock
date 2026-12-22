// SuperDock agent hook. It must never get in an agent's way: if SuperDock is closed it prints nothing and exits 0.
//   node hook.mjs <agent>                      hook mode, reads the event as JSON on stdin
//   node hook.mjs status                       Claude Code status line, shares its usage limits
//   node hook.mjs run "<name>" <command...>    runs any agent and reports when it starts and ends
//   node hook.mjs say "<name>" <working|waiting|done|error> [text]
import { request } from 'node:http';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { join } from 'node:path';

const [mode, ...args] = process.argv.slice(2);
const conf = () => { try { return JSON.parse(readFileSync(join(process.env.SUPERDOCK_HOME || homedir(), '.superdock', 'bridge.json'), 'utf8')); } catch { return null; } };

function post(path, data, wait) {
  const c = conf(); if (!c) return Promise.resolve('');
  return new Promise(done => {
    const r = request({ host: '127.0.0.1', port: c.port, path, method: 'POST', headers: { 'x-superdock': c.token, 'content-type': 'application/json' } }, s => {
      let b = ''; s.setEncoding('utf8').on('data', d => b += d).on('end', () => done(s.statusCode === 200 ? b : '')).on('error', () => done(''));
    });
    r.on('error', () => done(''));
    if (!wait) r.setTimeout(1500, () => { r.destroy(); done(''); });
    r.end(JSON.stringify(data));
  });
}
const stdin = async () => { let b = ''; process.stdin.setEncoding('utf8'); for await (const d of process.stdin) b += d; try { return JSON.parse(b.replace(/^\uFEFF/, '')); } catch { return {}; } };

if (mode === 'run') {
  const [name, cmd, ...rest] = args;
  if (!cmd) { console.error('Usage: node hook.mjs run "Agent name" command [arguments]'); process.exit(2); }
  const id = 'run-' + process.pid, send = (hook_event_name, x) => post('/hook?agent=' + encodeURIComponent(name), { hook_event_name, session_id: id, cwd: process.cwd(), ...x });
  await send('UserPromptSubmit', { prompt: [cmd, ...rest].join(' ') });
  // npm installs agents as .cmd files on Windows, and those only start through the shell
  const win = process.platform === 'win32', quote = a => /^[\w./:\\=@-]+$/.test(a) ? a : `"${a.replace(/"/g, '""')}"`;
  const child = win ? spawn([cmd, ...rest].map(quote).join(' '), { stdio: 'inherit', shell: true }) : spawn(cmd, rest, { stdio: 'inherit' });
  process.on('SIGINT', () => {}); // Ctrl+C belongs to the agent
  const beat = setInterval(() => send('Heartbeat'), 60_000);
  const code = await new Promise(r => child.on('error', e => { console.error(e.message); r(127); }).on('exit', c => r(c ?? 1)));
  clearInterval(beat);
  await send(code ? 'StopFailure' : 'Stop', code ? { error: 'Ended with code ' + code } : {});
  process.exit(code);
} else if (mode === 'say') {
  const [name, state, ...text] = args, ev = { working: 'UserPromptSubmit', waiting: 'Notification', done: 'Stop', error: 'StopFailure' }[state];
  if (!ev) { console.error('Usage: node hook.mjs say "Agent name" working|waiting|done|error [text]'); process.exit(2); }
  const t = text.join(' ');
  await post('/hook?agent=' + encodeURIComponent(name), { hook_event_name: ev, session_id: 'say-' + name, cwd: process.cwd(), prompt: t, message: t, error: t, last_assistant_message: t });
} else if (mode === 'status') {
  const e = await stdin(), l = e.rate_limits || {};
  await post('/limits?agent=claude', l);
  const p = k => l[k]?.used_percentage == null ? '' : `, ${k === 'five_hour' ? '5 hour' : 'weekly'} limit ${Math.round(l[k].used_percentage)}% used`;
  console.log((e.model?.display_name || 'Claude') + p('five_hour') + p('seven_day'));
} else if (mode) {
  const e = await stdin();
  // tool results can be huge and are never shown
  for (const k of ['tool_response', 'tool_output', 'tool_result', 'toolResult', 'llm_response', 'llm_request']) delete e[k];
  e.cwd ||= process.env.DEVIN_PROJECT_DIR || process.env.GEMINI_PROJECT_DIR || process.cwd();
  const agent = process.env.GROK_SESSION_ID ? 'grok' : mode; // Grok also runs Claude's hooks
  // a question or approval waits for a person, so only those wait without a limit
  const asks = e.hook_event_name === 'PermissionRequest' || e.hook_event_name === 'PreToolUse' && e.tool_name === 'AskUserQuestion';
  const out = await post('/hook?agent=' + encodeURIComponent(agent), e, asks);
  if (out) process.stdout.write(out);
}
