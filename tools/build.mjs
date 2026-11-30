#!/usr/bin/env node
// Builds every AgentCV site into one static folder.
//
//   node tools/build.mjs                    # production, from agentcv.config.json, into docs/
//   node tools/build.mjs --config agentcv.local.json   # local test URLs, into .local-site/
//
// For each candidate in the config it makes a full open agentic website bundle from
// src/candidate and candidates/<id>/cv.json. It also makes the Shortlist recruiter desk
// and the landing page. Then it runs the agentic-web repository's own build and checks
// (vendor/agentify-website/scripts/build_network.mjs) on every bundle.
//
// No dependencies beyond Node 22.
import { cp, mkdir, readFile, rm, writeFile, readdir, stat } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateCv } from "../src/shared/matcher.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SKILL = path.join(ROOT, "vendor/agentify-website");
const NETWORK = "agentcv";
const SHORTLIST_NETWORK = "shortlist_desk";
const CHECK_NETWORK = "resume_check";
const GEMINI_ROUTER = "https://generativelanguage.googleapis.com/v1beta/openai";

/** The runtime's tool name for a partner network URL (runtime/runner.js, safeName). */
export function toolNameFor(networkUrl) {
  const agentName = new URL(networkUrl).pathname.replace(/^\//, "");
  return agentName.replace(/[^A-Za-z0-9_]/g, "_").replace(/^_+/, "").slice(0, 60) || "tool";
}

function argValue(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i > 0 ? process.argv[i + 1] : fallback;
}

async function readJson(file) {
  return JSON.parse(await readFile(file, "utf8"));
}

async function exists(file) {
  try {
    await stat(file);
    return true;
  } catch {
    return false;
  }
}

/** Copy a folder's files, rendering *.tmpl-free text files with the replacements. */
async function copyTree(from, to, replacements = {}) {
  await mkdir(to, { recursive: true });
  for (const entry of await readdir(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const dst = path.join(to, entry.name);
    if (entry.isDirectory()) {
      await copyTree(src, dst, replacements);
    } else if (entry.name.endsWith(".tmpl")) {
      continue;
    } else if (/\.(html|js|css|json|md|svg)$/.test(entry.name)) {
      let text = await readFile(src, "utf8");
      for (const [key, value] of Object.entries(replacements)) {
        text = text.split(`{{${key}}}`).join(value);
      }
      await writeFile(dst, text);
    } else {
      await cp(src, dst);
    }
  }
}

function render(template, values) {
  let out = template;
  for (const [key, value] of Object.entries(values)) {
    out = out.split(`@@${key}@@`).join(value);
  }
  const left = out.match(/@@[A-Z_]+@@/);
  if (left) {
    throw new Error(`Template value ${left[0]} was not given.`);
  }
  return out;
}

function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function manifest({ brand, front, description, sampleQueries, allowedPeers, agentTools, peerNote, network }) {
  return {
    brand,
    networks: [
      {
        name: network,
        front_man: front,
        hocon: `./${network}.network.json`,
        description,
        tags: ["agentified-website", "agentcv"],
        sample_queries: sampleQueries,
      },
    ],
    llm_router: {
      base_url: GEMINI_ROUTER,
      mock: false,
      byok_router: GEMINI_ROUTER,
    },
    allowed_peers: allowedPeers,
    peer_policy: {
      mode: "closed",
      deny_origins: [],
      note: peerNote,
    },
    agent_mcp: {
      protocol: "nsdeploy-agent-mcp/v1",
      network,
      front_man: front,
      available: false,
      reason: "This is a static bundle; a public MCP facade requires an application host.",
    },
    theme: { primary: "#0d5c63" },
    linking: {
      protocol: "nsdeploy-link/v1",
      exports: [{ network, front_man: front, aliases: [network, front], url: network }],
      imports: [],
      link_updates: { mode: "browser-local" },
    },
    deployment: {
      mode: "static",
      self_contained_runtime: true,
      browser_mock: false,
      direct_byok: true,
      direct_mcp_requires_cors: true,
      public_mcp_facade: false,
    },
    actions: {
      version: 1,
      module: "./site-actions.js",
      bridge: "./bridge/action-bridge.html",
      agentTools,
    },
  };
}

async function commonFiles(out, network) {
  // The runtime, unchanged, and the shared matcher.
  await cp(path.join(SKILL, "runtime"), path.join(out, "runtime"), { recursive: true });
  await mkdir(path.join(out, "lib"), { recursive: true });
  for (const file of ["matcher.js", "skills.js", "resume-text.js"]) {
    await cp(path.join(ROOT, "src/shared", file), path.join(out, "lib", file));
  }
  const css = [
    await readFile(path.join(SKILL, "templates/assistant.css"), "utf8"),
    await readFile(path.join(ROOT, "src/styles/agentcv.css"), "utf8"),
  ].join("\n\n");
  await writeFile(path.join(out, "styles.css"), css);
  await cp(path.join(ROOT, "src/styles/favicon.svg"), path.join(out, "favicon.svg"));
  await cp(path.join(ROOT, "vendor/fonts"), path.join(out, "fonts"), { recursive: true });
  await writeFile(path.join(out, "links.json"), `${JSON.stringify({ version: 1, networks: { [network]: {} } }, null, 2)}\n`);
}

function runBuild(out, network) {
  const hocon = path.join(out, `${network}.hocon`);
  const man = path.join(out, "agent-manifest.json");
  const script = path.join(SKILL, "scripts/build_network.mjs");
  for (const extra of [[], ["--check"]]) {
    const run = spawnSync(process.execPath, [script, hocon, "--manifest", man, ...extra], { encoding: "utf8" });
    const text = `${run.stdout}${run.stderr}`.trim();
    if (run.status !== 0) {
      console.error(text);
      throw new Error(`build_network.mjs failed for ${path.relative(ROOT, out)}`);
    }
    if (extra.length) {
      const warnings = text.split("\n").filter((line) => /warn/i.test(line));
      console.log(`  ✓ ${path.relative(ROOT, out)}: build and --check passed${warnings.length ? ` (${warnings.length} warning lines)` : ""}`);
      for (const w of warnings) console.log(`    ${w}`);
    }
  }
}

function candidateQueries(first) {
  return [
    `What has ${first} built with AI agents and MCP? Give links.`,
    `Check ${first}'s fit for an AI Engineer Intern role that needs Python, LLM agents, MCP, FastAPI and Kubernetes.`,
    `Is ${first} available for an internship from 1 February 2027 to 30 June 2027?`,
    `I'd like to request an interview with ${first} for an AI Security Research Intern role.`,
    `What salary does ${first} expect?`,
  ];
}

function shortlistQueries(firstReal) {
  return [
    "Check all the candidates against the job post and fill the board.",
    "Which candidates have evidence for MCP and FastAPI? Give their links.",
    "Is anyone available for an internship starting 18 January 2027?",
    `Request an interview with ${firstReal} for the AI Engineer Intern role.`,
    "Rank the candidates from best to worst for me.",
  ];
}

async function buildCandidate(config, entry, outRoot) {
  const cv = await readJson(path.join(ROOT, "candidates", entry.id, "cv.json"));
  const problems = validateCv(cv);
  if (problems.length) {
    throw new Error(`candidates/${entry.id}/cv.json: ${problems.join(" ")}`);
  }
  const out = path.join(outRoot, entry.id);
  const first = cv.name.split(" ")[0];
  await copyTree(path.join(ROOT, "src/candidate"), out, { NAME: escapeHtml(cv.name), FIRST_NAME: escapeHtml(first) });
  await commonFiles(out, NETWORK);
  await cp(path.join(ROOT, "candidates", entry.id, "cv.json"), path.join(out, "cv.json"));
  const callers = cv.contactEmail ? config.recruiterOrigins : [];
  await writeFile(path.join(out, "agentcv-config.js"), `// Generated by tools/build.mjs from agentcv.config.json. Do not edit.
export class AgentCvConfig {
  /** This résumé's network name: its URL is this folder, then this name. */
  static NETWORK_NAME = ${JSON.stringify(NETWORK)};
  /** Sites whose assistants may open the interview request window. Never "*". */
  static INTERVIEW_CALLERS = ${JSON.stringify(callers)};
}
`);
  const queries = candidateQueries(first);
  const hocon = render(await readFile(path.join(ROOT, "src/candidate/network.hocon.tmpl"), "utf8"), {
    NAME: cv.name,
    NETWORK: NETWORK,
    SAMPLE_QUERIES: JSON.stringify(queries, null, 12).replace(/\n\s*\]$/, "\n        ]"),
  });
  await writeFile(path.join(out, `${NETWORK}.hocon`), hocon);
  const man = manifest({
    network: NETWORK,
    brand: `${cv.name} · AgentCV`,
    front: "cv_guide",
    description: `Ask about ${cv.name}'s experience, projects, skills and availability, check fit for a role with evidence links, or start an interview request.`,
    sampleQueries: queries,
    allowedPeers: [],
    agentTools: ["get_profile", "match_role", "check_availability", "open_interview_request", "request_interview"],
    peerNote: "Calls no other site. Shares its profile, fit check and availability reads with every site, and the interview request with the recruiter sites in agentcv.config.json.",
  });
  await writeFile(path.join(out, "agent-manifest.json"), `${JSON.stringify(man, null, 2)}\n`);
  runBuild(out, NETWORK);
  return { id: entry.id, name: cv.name, sample: Boolean(cv.sample), folderUrl: new URL(`${entry.id}/`, config.siteBase).href };
}

async function buildShortlist(config, candidates, outRoot) {
  const out = path.join(outRoot, "shortlist");
  await copyTree(path.join(ROOT, "src/shortlist"), out, {});
  await commonFiles(out, SHORTLIST_NETWORK);
  const pool = candidates.map((c) => {
    const networkUrl = new URL(NETWORK, c.folderUrl).href;
    return { ...c, networkUrl, toolName: toolNameFor(networkUrl) };
  });
  await writeFile(path.join(out, "agentcv-config.js"), `// Generated by tools/build.mjs from agentcv.config.json. Do not edit.
export class AgentCvConfig {
  static NETWORK_NAME = ${JSON.stringify(SHORTLIST_NETWORK)};
  /** The candidates this desk can ask: each one's AgentCV network and résumé folder. */
  static POOL = ${JSON.stringify(pool, null, 2)};
}
`);
  const labels = Object.fromEntries(pool.map((c) => [c.networkUrl, `${c.name.replace(/ \(fictional sample\)$/, "")} · AgentCV${c.sample ? " (sample)" : ""}`]));
  const lines = pool.map((c) => `- ${c.toolName} is the AgentCV of ${c.name}${c.sample ? ", a fictional sample" : ""}.`).join("\n");
  const firstReal = (pool.find((c) => !c.sample) || pool[0]).name.split(" ")[0];
  const hocon = render(await readFile(path.join(ROOT, "src/shortlist/network.hocon.tmpl"), "utf8"), {
    LINK_LABELS: JSON.stringify(labels, null, 8).replace(/\n\}$/, "\n    }"),
    PARTNER_LINES: lines,
    PARTNER_TOOLS: JSON.stringify(pool.map((c) => c.networkUrl)),
    SAMPLE_QUERIES: JSON.stringify(shortlistQueries(firstReal), null, 12).replace(/\n\s*\]$/, "\n        ]"),
  });
  await writeFile(path.join(out, `${SHORTLIST_NETWORK}.hocon`), hocon);
  const man = manifest({
    network: SHORTLIST_NETWORK,
    brand: "Shortlist",
    front: "shortlist_desk",
    description: "Check candidates' AgentCV résumés against a job post, with evidence and a page-side check of every answer, and request interviews.",
    sampleQueries: shortlistQueries(firstReal),
    allowedPeers: [...new Set(pool.map((c) => new URL(c.networkUrl).origin))],
    agentTools: ["get_job_post", "set_job_post", "record_match", "get_shortlist"],
    peerNote: "Calls only the AgentCV sites in allowed_peers, each after the visitor agrees on a consent card.",
  });
  await writeFile(path.join(out, "agent-manifest.json"), `${JSON.stringify(man, null, 2)}\n`);
  runBuild(out, SHORTLIST_NETWORK);
  return pool;
}

async function buildCheck(config, outRoot) {
  const out = path.join(outRoot, "check");
  await copyTree(path.join(ROOT, "src/check"), out, {});
  await commonFiles(out, CHECK_NETWORK);
  // Mozilla PDF.js (Apache 2.0), so PDFs are read in the visitor's browser.
  await cp(path.join(ROOT, "vendor/pdfjs"), path.join(out, "vendor/pdfjs"), { recursive: true });
  const queries = [
    "How well does this résumé fit the job post? Cite the lines.",
    "What has this person built with Python?",
    "Which skills in the job post are missing from the résumé?",
    "Suggest clearer wording for the first experience bullet.",
    "Is this candidate better than other applicants?",
  ];
  const hocon = render(await readFile(path.join(ROOT, "src/check/network.hocon.tmpl"), "utf8"), {
    SAMPLE_QUERIES: JSON.stringify(queries, null, 12).replace(/\n\s*\]$/, "\n        ]"),
  });
  await writeFile(path.join(out, `${CHECK_NETWORK}.hocon`), hocon);
  const man = manifest({
    network: CHECK_NETWORK,
    brand: "AgentCV résumé checker",
    front: "resume_assistant",
    description: "Ask about any résumé pasted on this page: fit for a job post with line-by-line evidence, what the person has done, and how to word it better.",
    sampleQueries: queries,
    allowedPeers: [],
    agentTools: ["get_resume", "check_fit", "set_job_post"],
    peerNote: "Calls no other site and shares nothing: the résumé on this page belongs to the visitor.",
  });
  await writeFile(path.join(out, "agent-manifest.json"), `${JSON.stringify(man, null, 2)}\n`);
  runBuild(out, CHECK_NETWORK);
}

async function buildLanding(config, pool, outRoot) {
  const html = await readFile(path.join(ROOT, "src/landing/index.html"), "utf8");
  const cards = pool.map((c) => `          <li><a href="./${c.id}/">${escapeHtml(c.name)}</a><span class="small muted">${c.sample ? "A made-up sample, for the comparison" : "Real candidate"}</span></li>`).join("\n");
  await writeFile(path.join(outRoot, "index.html"), html.replace("<!--CANDIDATES-->", cards));
  const css = await readFile(path.join(ROOT, "src/styles/agentcv.css"), "utf8");
  await writeFile(path.join(outRoot, "styles.css"), css);
  await cp(path.join(ROOT, "src/styles/favicon.svg"), path.join(outRoot, "favicon.svg"));
  await cp(path.join(ROOT, "vendor/fonts"), path.join(outRoot, "fonts"), { recursive: true });
  // GitHub Pages: serve files as they are (no Jekyll), so folders such as .well-known work.
  await writeFile(path.join(outRoot, ".nojekyll"), "");
  // Netlify / Cloudflare Pages headers (GitHub Pages already sends CORS on every file).
  const headerPaths = ["/*/agent-manifest.json", "/*/*.network.json", "/*/links.json", "/*/agent-mcp.json", "/*/cv.json"];
  await writeFile(path.join(outRoot, "_headers"), `${headerPaths.map((p) => `${p}\n  Access-Control-Allow-Origin: *`).join("\n")}\n/*/runtime/sandbox-worker.js\n  Content-Security-Policy: default-src 'none'; script-src blob:; connect-src 'none'; worker-src 'none'\n`);
}

async function main() {
  const configFile = path.resolve(ROOT, argValue("--config", "agentcv.config.json"));
  const config = await readJson(configFile);
  if (!config.siteBase.endsWith("/")) config.siteBase += "/";
  const outRoot = path.resolve(ROOT, config.out || "docs");
  console.log(`Building AgentCV into ${path.relative(ROOT, outRoot)}/ for ${config.siteBase}`);
  if (await exists(outRoot)) {
    await rm(outRoot, { recursive: true });
  }
  await mkdir(outRoot, { recursive: true });
  const candidates = [];
  for (const entry of config.candidates) {
    candidates.push(await buildCandidate(config, entry, outRoot));
  }
  const pool = await buildShortlist(config, candidates, outRoot);
  await buildCheck(config, outRoot);
  await buildLanding(config, pool, outRoot);
  console.log("\nNetwork URLs (give these to other agentic sites):");
  for (const c of pool) console.log(`  ${c.networkUrl}`);
  console.log(`  ${new URL(`shortlist/${SHORTLIST_NETWORK}`, config.siteBase).href}`);
  console.log(`\nInterview requests are shared with: ${config.recruiterOrigins.join(", ")}`);
}

main().catch((error) => {
  console.error(`\nBuild failed: ${error.message}`);
  process.exit(1);
});
