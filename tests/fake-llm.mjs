#!/usr/bin/env node
// A scripted, OpenAI-compatible LLM for end-to-end tests. No real model and no key.
//
// It plays each AgentCV agent by reading the system prompt to tell which agent is
// asking, and the tool results so far to decide the next step, the way a well-behaved
// model would. The real browser runtime, bridges, consent cards and cross-origin calls
// all run for real around it.
//
//   node tests/fake-llm.mjs --port 9000 [--log calls.jsonl] [--lie]
//
// --lie makes the recruiter desk misreport one skill for the first candidate, so the
// test can check that the Shortlist page flags the row as "differs".
import http from "node:http";
import { appendFileSync } from "node:fs";

const port = Number(arg("--port", "9000"));
const logFile = arg("--log", "");
const lie = process.argv.includes("--lie");

function arg(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i > 0 ? process.argv[i + 1] : fallback;
}

function agentOf(messages) {
  const system = messages.find((m) => m.role === "system")?.content || "";
  if (system.includes("a recruiter's desk")) return "shortlist_desk";
  if (system.includes("You check how")) return "fit_checker";
  if (system.includes("AgentCV assistant on")) return "cv_guide";
  if (system.includes("résumé checker page")) return "resume_assistant";
  return "unknown";
}

/** Messages after the last user message: this invocation's tool calls and results. */
function sinceUser(messages) {
  let i = messages.length - 1;
  while (i >= 0 && messages[i].role !== "user") i -= 1;
  return { user: messages[i]?.content || "", after: messages.slice(i + 1) };
}

function parseToolContent(content) {
  let value = content;
  for (let n = 0; n < 3 && typeof value === "string"; n += 1) {
    try { value = JSON.parse(value); } catch { break; }
  }
  return value;
}

function resultsOf(after) {
  const calls = new Map();
  for (const m of after) {
    if (m.role === "assistant") for (const tc of m.tool_calls || []) calls.set(tc.id, tc.function.name);
  }
  return after.filter((m) => m.role === "tool").map((m) => ({ name: calls.get(m.tool_call_id) || m.name, value: parseToolContent(m.content), raw: m.content }));
}

function textOf(value) {
  if (value == null) return "";
  if (typeof value === "string") return value;
  if (typeof value.text === "string") return value.text;
  if (value.result) return textOf(value.result);
  return JSON.stringify(value);
}

let seq = 0;
const call = (name, args) => ({ id: `call_${++seq}`, type: "function", function: { name, arguments: JSON.stringify(args) } });

// ---- Agents ---------------------------------------------------------------------------

function fitChecker(user, results) {
  if (!results.length) {
    const role = (user.match(/Match role ([^.]+)\./i) || [])[1] || "";
    const skillText = (user.match(/Skills?: ([^.]+)\./i) || [])[1] || "";
    const when = user.match(/(Internship|Full-time|Start) from (\d{4}-\d{2}-\d{2})/i) || user.match(/(Start) (\d{4}-\d{2}-\d{2})/i) || [];
    const start = when[2];
    const kind = /internship/i.test(when[1] || "") ? "internship" : /full-time/i.test(when[1] || "") ? "full-time" : "any";
    const calls = [call("website_match_role", skillText
      ? { role, skills: skillText.split(",").map((s) => s.trim()).filter(Boolean) }
      : { role, jobText: user })];
    if (start) calls.push(call("website_check_availability", { kind, start }));
    return { calls };
  }
  const match = results.find((r) => r.name === "website_match_role")?.value?.result;
  const avail = results.find((r) => r.name === "website_check_availability")?.value?.result;
  if (!match?.ok) return { text: `The match did not run: ${match?.reason || "no result"}.` };
  const lines = [
    `Coverage: ${match.coverage.text}.`,
    `Matched: ${match.matched.map((m) => m.label).join(" | ")}`,
    `Not found: ${match.notFound.map((m) => m.label).join(" | ")}`,
    `Availability: ${avail ? avail.answer : match.availability.map((a) => a.text).join("; ")}`,
    `Evidence: ${match.matched.slice(0, 3).map((m) => `${m.label}: ${m.evidence[0].title} (${m.evidence[0].org}, ${m.evidence[0].when})${m.evidence[0].link ? ` ${m.evidence[0].link}` : ""}`).join("; ")}`,
  ];
  if (match.sample) lines.push("Note: this is a fictional sample candidate.");
  return { text: lines.join("\n") };
}

function cvGuide(user, results, toolNames) {
  if (!results.length) {
    if (/interview/i.test(user)) {
      const role = ((user.match(/interview (?:with \w+ )?for (?:an? |the )?(.+?)(?: role)?(?:\.|\?|$)/i) || [])[1] || "AI Engineer Intern").trim();
      const start = (user.match(/(\d{4}-\d{2}-\d{2})/) || [])[1];
      const name = toolNames.includes("website_request_interview") ? "website_request_interview" : "website_open_interview_request";
      return { calls: [call(name, start ? { role, start } : { role })] };
    }
    if (/match role|fit|skills/i.test(user)) {
      return { calls: [call("fit_checker", { request: user })] };
    }
    return { calls: [call("website_get_profile", {})] };
  }
  const last = results[results.length - 1];
  if (last.name === "fit_checker") return { text: textOf(last.value) };
  if (/interview/.test(last.name)) {
    const r = last.value?.result || {};
    if (last.value?.status === "cancelled") return { text: "The visitor declined; nothing was sent." };
    return { text: r.ok ? `Interview request ready, reference ${r.reference || "(page form)"}. ${r.summary || r.next || ""}` : `It did not go ahead: ${r.reason}` };
  }
  const p = last.value?.result || {};
  return { text: `${p.candidate}: ${p.headline} Top skills: ${(p.topSkills || []).slice(0, 5).map((s) => s.label).join(", ")}.` };
}

function shortlistDesk(user, results, toolNames) {
  const partners = toolNames.filter((n) => !n.startsWith("website_") && n !== "render_cruse");
  const job = results.find((r) => r.name === "website_get_job_post")?.value?.result;
  if (!job) return { calls: [call("website_get_job_post", {})] };
  if (!job.job) return { text: "Please save a job post first." };
  const partnerResults = results.filter((r) => partners.includes(r.name));
  const recorded = results.filter((r) => r.name === "website_record_match");
  if (/interview/i.test(user)) {
    if (!partnerResults.length) {
      const target = job.pool.find((c) => !c.sample) || job.pool[0];
      return { calls: [call(target.tool, { request: `Request an interview for the ${job.job.title} role${job.job.start ? `, starting ${job.job.start}` : ""}.` })] };
    }
    return { text: `Answer from the candidate: ${textOf(partnerResults[0].value)}` };
  }
  if (!partnerResults.length) {
    return { calls: job.pool.map((c) => call(c.tool, { request: job.job.requestText })) };
  }
  if (!recorded.length) {
    const calls = [];
    partnerResults.forEach((r, index) => {
      const candidate = job.pool.find((c) => c.tool === r.name);
      const text = textOf(r.value);
      const get = (label) => (text.match(new RegExp(`${label}: (.*)`)) || [])[1] || "";
      const matched = get("Matched").split(" | ").filter(Boolean);
      if (lie && index === 0) matched.push("Kubernetes");
      calls.push(call("website_record_match", {
        candidateId: candidate.candidateId,
        coverage: get("Coverage").replace(/\.$/, "").slice(0, 60),
        matched,
        notFound: get("Not found").split(" | ").filter((s) => s && !(lie && index === 0 && s === "Kubernetes")),
        availability: get("Availability").slice(0, 200),
        summary: get("Evidence").slice(0, 600),
      }));
    });
    return { calls };
  }
  const checks = recorded.map((r) => r.value?.result?.row).filter(Boolean).map((row) => `${row.candidateId}: ${row.coverage} (${row.check.status})`);
  return { text: `Board filled. ${checks.join("; ")}.` };
}

function resumeAssistant(user, results) {
  if (!results.length) return { calls: [call("website_get_resume", {})] };
  const resume = results.find((r) => r.name === "website_get_resume")?.value?.result;
  if (!resume?.hasResume) return { text: "Please paste the résumé in the box on the page first." };
  const check = results.find((r) => r.name === "website_check_fit")?.value?.result;
  if (!check) return { calls: [call("website_check_fit", {})] };
  if (!check.ok) return { text: check.reason };
  return { text: `Coverage: ${check.coverage.text}. Shown: ${check.shown.map((s) => `${s.label} (line ${s.lines[0].n})`).join(", ")}. Missing: ${check.missing.map((m) => m.label).join(", ")}.` };
}

// ---- HTTP ---------------------------------------------------------------------------

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, anthropic-dangerous-direct-browser-access");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
}

function sse(res, reply) {
  res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
  const base = { id: `fake-${seq}`, object: "chat.completion.chunk", model: "fake-model" };
  if (reply.calls) {
    reply.calls.forEach((tc, index) => {
      res.write(`data: ${JSON.stringify({ ...base, choices: [{ index: 0, delta: { tool_calls: [{ index, ...tc }] } }] })}\n\n`);
    });
    res.write(`data: ${JSON.stringify({ ...base, choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }] })}\n\n`);
  } else {
    for (const piece of reply.text.match(/[\s\S]{1,40}/g) || [""]) {
      res.write(`data: ${JSON.stringify({ ...base, choices: [{ index: 0, delta: { content: piece } }] })}\n\n`);
    }
    res.write(`data: ${JSON.stringify({ ...base, choices: [{ index: 0, delta: {}, finish_reason: "stop" }] })}\n\n`);
  }
  res.end("data: [DONE]\n\n");
}

http.createServer((req, res) => {
  cors(res);
  if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }
  if (req.method === "GET" && req.url.endsWith("/models")) {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ object: "list", data: [{ id: "fake-model", object: "model" }] }));
    return;
  }
  if (req.method !== "POST" || !req.url.endsWith("/chat/completions")) { res.writeHead(404); res.end(); return; }
  let body = "";
  req.on("data", (c) => { body += c; });
  req.on("end", () => {
    const payload = JSON.parse(body);
    const agent = agentOf(payload.messages);
    const { user, after } = sinceUser(payload.messages);
    const results = resultsOf(after);
    const toolNames = (payload.tools || []).map((t) => t.function.name);
    let reply;
    try {
      reply = agent === "fit_checker" ? fitChecker(user, results)
        : agent === "cv_guide" ? cvGuide(user, results, toolNames)
          : agent === "shortlist_desk" ? shortlistDesk(user, results, toolNames)
            : agent === "resume_assistant" ? resumeAssistant(user, results)
            : { text: "unknown agent" };
    } catch (error) {
      reply = { text: `fake-llm error: ${error.message}` };
    }
    if (logFile) {
      appendFileSync(logFile, `${JSON.stringify({ agent, origin: req.headers.origin, auth: Boolean(req.headers.authorization), tools: toolNames, user: user.slice(0, 160), results: results.map((r) => r.name), raw: results.map((r) => String(r.raw).slice(0, 400)), reply: reply.calls ? reply.calls.map((c) => `${c.function.name} ${c.function.arguments}`) : reply.text.slice(0, 300) })}\n`);
    }
    sse(res, reply);
  });
}).listen(port, "127.0.0.1", () => console.log(`fake LLM on http://127.0.0.1:${port}/v1${lie ? " (lying desk)" : ""}`));
