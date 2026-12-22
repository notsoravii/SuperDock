// SuperDock plugin for OpenCode: reports activity, and lets you approve and answer from the notch.
// Does nothing when SuperDock is closed. Event shapes follow Nano's plugin (MIT, valenxi).
import { request } from "node:http";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const conf = () => { try { return JSON.parse(readFileSync(join(process.env.SUPERDOCK_HOME || homedir(), ".superdock", "bridge.json"), "utf8")); } catch { return null; } };
function post(event, wait) {
  const c = conf();
  if (!c) return Promise.resolve(null);
  return new Promise((done) => {
    const r = request({ host: "127.0.0.1", port: c.port, path: "/hook?agent=opencode", method: "POST", headers: { "x-superdock": c.token, "content-type": "application/json" } }, (s) => {
      let b = "";
      s.setEncoding("utf8").on("data", (d) => (b += d)).on("end", () => { try { done(JSON.parse(b)); } catch { done(null); } }).on("error", () => done(null));
    });
    r.on("error", () => done(null));
    if (!wait) r.setTimeout(1500, () => { r.destroy(); done(null); });
    r.end(JSON.stringify(event));
  });
}

/* ---------- OpenCode 2 ---------- */
async function setup(ctx) {
  const stop = new AbortController(), tools = new Map(), here = ctx.location.directory;
  await ctx.session.hook("prompt", (e) => { post({ hook_event_name: "UserPromptSubmit", session_id: e.sessionID, cwd: here, prompt: e.prompt?.text }); });
  (async () => {
    for await (const { type, data: d, location } of ctx.event.subscribe({ signal: stop.signal })) {
      const base = { session_id: d?.sessionID, cwd: location?.directory ?? here };
      if (type === "session.tool.input.started") tools.set(d.id, { name: d.name });
      else if (type === "session.tool.called") { const t = tools.get(d.id) ?? {}; t.input = d.input; tools.set(d.id, t); post({ ...base, hook_event_name: "PreToolUse", tool_name: t.name, tool_input: d.input }); }
      else if (type === "session.tool.success" || type === "session.tool.failed") { const t = tools.get(d.id) ?? {}; tools.delete(d.id); post({ ...base, hook_event_name: "PostToolUse", tool_name: t.name, tool_input: t.input }); }
      else if (type === "session.text.ended") tools.set("text" + d.sessionID, d.text);
      else if (type === "session.execution.succeeded" || type === "session.execution.interrupted") { post({ ...base, hook_event_name: "Stop", last_assistant_message: tools.get("text" + d.sessionID) }); tools.delete("text" + d.sessionID); }
      else if (type === "session.execution.failed") post({ ...base, hook_event_name: "StopFailure", error: d.error?.message });
      else if (type === "permission.replied") post({ ...base, hook_event_name: "Answered", request_id: d.requestID });
      else if (type === "form.replied" || type === "form.cancelled") post({ ...base, hook_event_name: "Answered", request_id: d.id });
      // Not awaited: an answer takes as long as the person does, and OpenCode's own prompt stays usable meanwhile.
      else if (type === "permission.asked") {
        const input = tools.get(d.source?.id)?.input ?? { ...d.metadata, ...(/bash|shell/.test(d.action) ? { command: d.resources.join("\n") } : { what: d.resources.join(", ") }) };
        post({ ...base, hook_event_name: "PermissionRequest", request_id: d.id, tool_name: d.action, tool_input: input }, true)
          .then((r) => r?.permissionDecision && ctx.permission.reply({ sessionID: d.sessionID, requestID: d.id, decision: r.permissionDecision === "allow" ? "once" : "reject", ...(r.message && { message: r.message }) })).catch(() => {});
      } else if (type === "form.created") {
        const f = d.form, qs = f.fields.filter((x) => x.options?.length);
        if (!qs.length || qs.length !== f.fields.length) continue; // free text is answered in OpenCode
        post({ ...base, session_id: f.sessionID, hook_event_name: "PreToolUse", request_id: f.id, tool_name: "AskUserQuestion", tool_input: { questions: qs.map((x) => ({ question: x.description || x.title || x.key, multiple: x.type === "multiselect", options: x.options })) } }, true)
          .then((r) => { if (!r?.answers) return; const value = (x, l) => x.options.find((o) => o.label === l).value;
            return ctx.session.form.reply({ sessionID: f.sessionID, formID: f.id, answer: Object.fromEntries(qs.map((x, n) => [x.key, x.type === "multiselect" ? r.answers[n].map((l) => value(x, l)) : value(x, r.answers[n][0])])) }); }).catch(() => {});
      }
    }
  })().catch(() => {}); // unsubscribed on unload
  return () => stop.abort();
}

/* ---------- OpenCode 1 ---------- */
const server = async ({ directory, client, serverUrl }) => {
  const cwd = directory ?? process.cwd();
  const reply = async (url, path, body) => {
    const http = client?._client;
    if (http?.post) return http.post({ url, path, query: { directory: cwd }, body, headers: { "Content-Type": "application/json" } });
    const u = new URL(url.replace(/\{(\w+)\}/g, (_, k) => encodeURIComponent(path[k])), serverUrl);
    u.searchParams.set("directory", cwd);
    return fetch(u, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  };
  return {
    "chat.message": async (input, output) => {
      const text = (output?.parts ?? []).map((p) => p.text).filter(Boolean).join("\n");
      post({ hook_event_name: "UserPromptSubmit", session_id: input.sessionID, cwd, model: input.model?.modelID, prompt: text });
    },
    "tool.execute.after": async (input) => {
      post({ hook_event_name: "PostToolUse", session_id: input.sessionID, cwd, tool_name: input.tool, tool_input: input.args ?? {} });
    },
    event: async ({ event }) => {
      const p = event?.properties ?? {}, session_id = p.sessionID;
      if (event?.type === "session.idle") post({ hook_event_name: "Stop", session_id, cwd });
      if (event?.type === "session.error") post({ hook_event_name: "StopFailure", session_id, cwd, error: p.error?.data?.message ?? p.error?.name });
      // Not awaited: an answer takes as long as the person does, and OpenCode's own prompt stays usable meanwhile.
      if (event?.type === "permission.asked") {
        const command = p.metadata?.command ?? (p.patterns ?? []).join("\n");
        post({ hook_event_name: "PermissionRequest", request_id: p.id, session_id, cwd, tool_name: p.permission ?? "permission", tool_input: { ...p.metadata, command } }, true)
          .then((r) => { const d = r?.permissionDecision; if (d) return reply("/permission/{requestID}/reply", { requestID: p.id }, { reply: d === "allow" ? "once" : "reject", message: r.message }); })
          .catch(() => {});
      }
      if (event?.type === "question.asked") {
        post({ hook_event_name: "PreToolUse", request_id: p.id, session_id, cwd, tool_name: "AskUserQuestion", tool_input: { questions: p.questions ?? [] } }, true)
          .then((r) => { if (r?.answers) return reply("/question/{requestID}/reply", { requestID: p.id }, { answers: r.answers }); })
          .catch(() => {});
      }
      if (/^(permission|question)\.(replied|rejected)$/.test(event?.type ?? "")) post({ hook_event_name: "Answered", request_id: p.requestID ?? p.permissionID, session_id, cwd });
    },
  };
};
// OpenCode 2 reads id and setup. OpenCode 1.18.29 and newer runs server.
export default { id: "superdock.agents", setup, server };
