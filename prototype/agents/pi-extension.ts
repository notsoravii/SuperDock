// SuperDock extension for Pi: reports activity. Does nothing when SuperDock is closed. After Nano's extension (MIT, valenxi).
import { request } from "node:http";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join } from "node:path";

function post(event: Record<string, unknown>) {
  try {
    const c = JSON.parse(readFileSync(join(process.env.SUPERDOCK_HOME || homedir(), ".superdock", "bridge.json"), "utf8"));
    const r = request({ host: "127.0.0.1", port: c.port, path: "/hook?agent=pi", method: "POST", headers: { "x-superdock": c.token, "content-type": "application/json" } }, (s) => s.resume());
    r.on("error", () => {});
    r.setTimeout(1500, () => r.destroy());
    r.end(JSON.stringify(event));
  } catch {}
}

export default function superdock(pi: any) {
  const base = (ctx: any) => ({ session_id: basename(ctx?.sessionManager?.getSessionFile?.() ?? "pi").replace(/\.[^.]+$/, ""), cwd: ctx?.cwd });
  pi.on("input", async (e: any, ctx: any) => post({ hook_event_name: "UserPromptSubmit", prompt: e?.text, ...base(ctx) }));
  pi.on("tool_call", async (e: any, ctx: any) => post({ hook_event_name: "PreToolUse", tool_name: e?.toolName, tool_input: e?.input ?? {}, ...base(ctx) }));
  pi.on("tool_result", async (e: any, ctx: any) => post({ hook_event_name: "PostToolUse", tool_name: e?.toolName, tool_input: e?.input ?? {}, ...base(ctx) }));
  pi.on("agent_settled", async (_e: any, ctx: any) => post({ hook_event_name: "Stop", ...base(ctx) }));
}
