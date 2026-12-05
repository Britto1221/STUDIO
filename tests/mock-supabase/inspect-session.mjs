// Reads one Vision session and its AI requests from the local stand-in as the test user, through the same
// PostgREST interface and RLS as the app. Writes the analysis and a request summary for evaluation.
//   node tests/mock-supabase/inspect-session.mjs <session-id> <out-dir>
import { mkdirSync, writeFileSync } from "node:fs";

const [sessionId, out = "."] = process.argv.slice(2);
import { mockApi as api } from "./isolated-app.mjs";
const headers = { apikey: "mock-publishable-key-for-local-tests", "content-type": "application/json" };
const token = await fetch(`${api}/auth/v1/token?grant_type=password`, {
  method: "POST", headers, body: JSON.stringify({ email: "studio@example.test", password: "studio-k-test-pass" }),
}).then((r) => r.json());
const auth = { ...headers, authorization: `Bearer ${token.access_token}` };
const get = (path) => fetch(`${api}/rest/v1/${path}`, { headers: auth }).then((r) => r.json());

mkdirSync(out, { recursive: true });
const [session] = await get(`vision_sessions?id=eq.${sessionId}&select=*`);
writeFileSync(`${out}/session.json`, JSON.stringify(session, null, 2));
const requests = await get(`ai_requests?session_id=eq.${sessionId}&select=kind,status,error_code,model,tokens_in,tokens_out,created_at,response&order=created_at.asc`);
writeFileSync(`${out}/requests.json`, JSON.stringify(requests, null, 2));
const sum = (k) => requests.reduce((s, r) => s + (r[k] ?? 0), 0);
console.log(`requests: ${requests.length}; ok ${requests.filter((r) => r.status === "ok").length}; error ${requests.filter((r) => r.status === "error").length}; tokens in ${sum("tokens_in")}, out ${sum("tokens_out")}`);
for (const r of requests) console.log(r.created_at.slice(11, 19), r.kind, r.status, r.error_code ?? "", r.tokens_in ?? "", r.tokens_out ?? "", r.response ? Object.keys(r.response).slice(0, 6).join(",") : "");
