// The Shortlist page: the job post, the candidate pool and the shortlist board.
// site-actions.js wraps these same methods, so the assistant follows the page's rules.
//
// Trust feature: every board row, whoever wrote it, is checked by this page's own code
// against the candidate's published cv.json, with the same matcher the candidate's
// AgentCV runs. A row the assistant got wrong is flagged, not hidden.
import { AgentCvConfig } from "../agentcv-config.js";
import { matchRole, checkAvailability, isIsoDate, isoToday, validateCv } from "../lib/matcher.js";
import { skillsInText, skillLabel } from "../lib/skills.js";

/** At most this many skills go into a request to a candidate. */
export const MAX_REQUEST_SKILLS = 8;

/** The consent card shows the first 140 characters of a request; keep it all visible. */
export const MAX_REQUEST_CHARS = 140;

/** "MCP (Model Context Protocol)" → "MCP": short names keep requests on the card. */
export function shortLabel(id) {
  return skillLabel(id).replace(/\s*\(.*\)$/, "");
}

function h(tag, attrs, ...children) {
  const [name, ...classes] = tag.split(".");
  const el = document.createElement(name);
  if (classes.length) el.className = classes.join(" ");
  for (const [key, value] of Object.entries(attrs || {})) {
    if (value === false || value == null) continue;
    if (key === "text") el.textContent = value;
    else el.setAttribute(key, value === true ? "" : String(value));
  }
  for (const child of children.flat()) {
    if (child == null || child === false) continue;
    el.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return el;
}

/**
 * The desk's page object.
 */
export class Desk {
  constructor() {
    this.version = 0;
    this.job = null;
    this.skills = [];
    this.rows = new Map();
    this.cvCache = new Map();
  }

  /** The candidates this desk can ask, from agentcv-config.js. */
  pool() {
    return AgentCvConfig.POOL.map((c) => ({
      candidateId: c.id,
      name: c.name,
      sample: c.sample,
      tool: c.toolName,
      profileUrl: c.folderUrl,
      networkUrl: c.networkUrl,
    }));
  }

  /**
   * The exact request to send each candidate, and the skills in it. It fits on the
   * consent card, so the visitor sees all of what is sent.
   *
   * :return: {text, skillIds}, or null with no job post.
   */
  requestPlan() {
    if (!this.job) return null;
    const head = `Match role ${this.job.title.slice(0, 50)}. Skills: `;
    const kind = { internship: "Internship", "full-time": "Full-time" }[this.job.kind];
    const when = this.job.start ? `${kind || "Start"} from ${this.job.start}` : kind || "";
    const tail = when ? `. ${when}.` : ".";
    const ids = [];
    for (const id of this.skills.slice(0, MAX_REQUEST_SKILLS)) {
      const next = [...ids, id];
      if (`${head}${next.map(shortLabel).join(", ")}${tail}`.length > MAX_REQUEST_CHARS) break;
      ids.push(id);
    }
    return { text: `${head}${ids.map(shortLabel).join(", ")}${tail}`, skillIds: ids };
  }

  // ---- State and operations (shared with the assistant) ---------------------------

  /**
   * The job post, the skills picked from it, the pool and a short board summary.
   *
   * :return: Plain JSON.
   */
  getJobPost() {
    return {
      version: this.version,
      today: isoToday(),
      job: this.job
        ? {
          title: this.job.title,
          company: this.job.company,
          kind: this.job.kind,
          start: this.job.start,
          skills: this.skills.map(skillLabel),
          requestText: this.requestPlan().text,
          excerpt: this.job.jobText.slice(0, 600),
        }
        : null,
      pool: this.pool().map(({ networkUrl, ...rest }) => rest),
      board: [...this.rows.values()].map((r) => ({ candidateId: r.candidateId, coverage: r.coverage, check: r.check.status })),
    };
  }

  /**
   * Save a job post, as the page's own form does.
   *
   * :param args: {title, jobText, company?, start?, kind?}.
   * :return: The new job post state, or {ok: false, reason, field}.
   */
  setJobPost(args) {
    const title = String(args.title || "").trim();
    const jobText = String(args.jobText || "").trim();
    if (!title) return { ok: false, reason: "Give the role's title.", field: "title" };
    if (!jobText) return { ok: false, reason: "Paste the job post.", field: "jobText" };
    if (args.start && !isIsoDate(args.start)) return { ok: false, reason: "Give the start date as YYYY-MM-DD.", field: "start" };
    const skills = skillsInText(`${title} ${jobText}`);
    if (!skills.length) {
      return { ok: false, reason: "No known skills were found in that post. Add the skills it needs, such as Python, MCP or React.", field: "jobText" };
    }
    this.job = {
      title: title.slice(0, 120),
      company: String(args.company || "").trim().slice(0, 80),
      start: args.start || "",
      kind: ["internship", "full-time"].includes(args.kind) ? args.kind : "any",
      jobText: jobText.slice(0, 6000),
    };
    this.skills = skills;
    this.rows.clear();
    this.version += 1;
    this.renderJob();
    this.renderBoard();
    return { ok: true, ...this.getJobPost() };
  }

  /**
   * Put what a candidate's AgentCV answered on the board. The page then checks it against
   * the candidate's own published data.
   *
   * :param args: {candidateId, coverage, matched, notFound, availability?, summary?}.
   * :return: {ok: true, row} with the page's check, or {ok: false, reason}.
   */
  async recordMatch(args) {
    if (!this.job) return { ok: false, reason: "Save a job post first.", field: "candidateId" };
    const candidate = this.pool().find((c) => c.candidateId === args.candidateId);
    if (!candidate) return { ok: false, reason: `No candidate "${args.candidateId}" in the pool.`, field: "candidateId" };
    const row = {
      candidateId: candidate.candidateId,
      name: candidate.name,
      sample: candidate.sample,
      profileUrl: candidate.profileUrl,
      source: "assistant",
      coverage: String(args.coverage || "").slice(0, 60),
      matched: (args.matched || []).map(String).slice(0, 20),
      notFound: (args.notFound || []).map(String).slice(0, 20),
      availability: String(args.availability || "").slice(0, 200),
      summary: String(args.summary || "").slice(0, 600),
    };
    row.check = await this.verify(row);
    this.rows.set(row.candidateId, row);
    this.version += 1;
    this.renderBoard();
    return { ok: true, version: this.version, row: { candidateId: row.candidateId, coverage: row.coverage, check: row.check } };
  }

  /**
   * The whole board, with each row's check.
   */
  getShortlist() {
    return {
      version: this.version,
      job: this.job ? { title: this.job.title, skills: this.skills.map(skillLabel) } : null,
      rows: [...this.rows.values()].map((r) => ({
        candidateId: r.candidateId,
        name: r.name,
        sample: r.sample,
        source: r.source,
        coverage: r.coverage,
        matched: r.matched,
        notFound: r.notFound,
        availability: r.availability,
        check: r.check,
        profileUrl: r.profileUrl,
      })),
    };
  }

  // ---- The page's own matcher (no AI) ----------------------------------------------

  /**
   * Read a candidate's published cv.json, once per page load.
   */
  async candidateCv(candidate) {
    if (!this.cvCache.has(candidate.candidateId)) {
      this.cvCache.set(candidate.candidateId, (async () => {
        const response = await fetch(new URL("cv.json", candidate.profileUrl), { cache: "no-cache" });
        if (!response.ok) throw new Error(`${candidate.name}'s cv.json answered ${response.status}.`);
        const cv = await response.json();
        const problems = validateCv(cv);
        if (problems.length) throw new Error(`${candidate.name}'s cv.json fails its checks.`);
        return cv;
      })());
    }
    return this.cvCache.get(candidate.candidateId);
  }

  /** Run the matcher for one candidate on this job post. */
  async expected(candidate) {
    const cv = await this.candidateCv(candidate);
    const match = matchRole(cv, { role: this.job.title, skills: this.requestPlan().skillIds });
    const availability = this.job.start
      ? checkAvailability(cv, { kind: this.job.kind, start: this.job.start }, isoToday())
      : null;
    return { cv, match, availability };
  }

  /**
   * Check a row against the candidate's published data.
   *
   * :return: {status: "verified"|"differs"|"unchecked", notes: [...]}.
   */
  async verify(row) {
    const candidate = this.pool().find((c) => c.candidateId === row.candidateId);
    let truth;
    try {
      truth = await this.expected(candidate);
    } catch (error) {
      return { status: "unchecked", notes: [`Could not read the published résumé: ${error.message}`] };
    }
    if (!truth.match.ok) {
      return { status: "unchecked", notes: [truth.match.reason] };
    }
    const notes = [];
    // Every skill the row claims has evidence must have evidence in the résumé, asked
    // about or not. Every skill it calls "not found" must really be absent.
    if (row.matched.length) {
      const claimed = matchRole(truth.cv, { skills: row.matched });
      for (const miss of claimed.ok ? claimed.notFound : []) {
        notes.push(`Says "${miss.label}" has evidence, but the résumé does not mention it.`);
      }
    }
    if (row.notFound.length) {
      const gaps = matchRole(truth.cv, { skills: row.notFound });
      for (const hit of gaps.ok ? gaps.matched : []) {
        notes.push(`Says "${hit.label}" was not found, but the résumé has evidence for it.`);
      }
    }
    const reported = String(row.coverage).match(/(\d+)\s*of\s*(\d+)/);
    const { matched: m, requested: r } = truth.match.coverage;
    if (reported && (Number(reported[1]) !== m || Number(reported[2]) !== r)) {
      notes.push(`Says ${reported[1]} of ${reported[2]}, but the résumé gives ${m} of ${r} for this job's skills.`);
    }
    const expectedCoverage = `${truth.match.coverage.matched} of ${truth.match.coverage.requested}`;
    return notes.length
      ? { status: "differs", notes, expectedCoverage }
      : { status: "verified", notes: [`Matches the published résumé (${expectedCoverage} skills with evidence).`], expectedCoverage };
  }

  /**
   * Fill the board with this page's own matcher, with no AI and no key.
   */
  async quickCompare() {
    if (!this.job) {
      return { ok: false, reason: "Save a job post first." };
    }
    for (const candidate of this.pool()) {
      try {
        const truth = await this.expected(candidate);
        if (!truth.match.ok) continue;
        const row = {
          candidateId: candidate.candidateId,
          name: candidate.name,
          sample: candidate.sample,
          profileUrl: candidate.profileUrl,
          source: "page (no AI)",
          coverage: truth.match.coverage.text,
          matched: truth.match.matched.map((m) => m.label),
          notFound: truth.match.notFound.map((m) => m.label),
          availability: truth.availability ? truth.availability.answer : truth.match.availability.map((a) => a.text).join("; "),
          summary: "",
          evidence: truth.match.matched,
        };
        row.check = { status: "verified", notes: ["Computed by this page from the published résumé."] };
        this.rows.set(row.candidateId, row);
      } catch (error) {
        this.rows.set(candidate.candidateId, {
          candidateId: candidate.candidateId, name: candidate.name, sample: candidate.sample, profileUrl: candidate.profileUrl,
          source: "page (no AI)", coverage: "", matched: [], notFound: [], availability: "",
          check: { status: "unchecked", notes: [error.message] },
        });
      }
    }
    this.version += 1;
    this.renderBoard();
    return { ok: true };
  }

  // ---- Rendering --------------------------------------------------------------------

  render() {
    this.renderPool();
    this.renderJob();
    this.renderBoard();
    this.bind();
  }

  renderPool() {
    const list = document.querySelector("#pool-list");
    list.replaceChildren(...this.pool().map((c) => h("article.card", { id: `pool-${c.candidateId}` },
      c.sample ? h("p.card-kicker", { text: "Fictional sample" }) : h("p.card-kicker", { text: "Candidate" }),
      h("h3", { text: c.name }),
      h("p.small.muted", {}, "Agent tool: ", h("code", { text: c.tool })),
      h("p.card-link", {}, h("a", { href: c.profileUrl, target: "_blank", rel: "noopener noreferrer", text: "Open AgentCV ↗" })))));
  }

  renderJob() {
    const box = document.querySelector("#job-skills");
    const form = document.querySelector("#job-form");
    if (!this.job) {
      box.replaceChildren();
      return;
    }
    form.elements.title.value = this.job.title;
    form.elements.company.value = this.job.company;
    form.elements.start.value = this.job.start;
    form.elements.kind.value = this.job.kind;
    form.elements.jobText.value = this.job.jobText;
    const plan = this.requestPlan();
    box.replaceChildren(
      h("p", {}, h("strong", { text: "Skills found in the post: " }), `${this.skills.length}. The highlighted ones are asked of each candidate.`),
      h("p", {}, ...this.skills.map((id) => h(`span.chip${plan.skillIds.includes(id) ? "" : ".chip-dim"}`, { text: skillLabel(id) }))),
      h("p.small.muted", {}, "Request each AgentCV gets: ", h("code", { text: plan.text })),
    );
  }

  renderBoard() {
    const body = document.querySelector("#board-body");
    const rows = [...this.rows.values()];
    document.querySelector("#board-empty").hidden = rows.length > 0;
    body.replaceChildren(...rows.map((r) => h("tr", { id: `row-${r.candidateId}` },
      h("th", { scope: "row" },
        h("a", { href: r.profileUrl, target: "_blank", rel: "noopener noreferrer", text: r.name }),
        h("div.muted.small", { text: `from ${r.source}` })),
      h("td", { text: r.coverage || "–" }),
      h("td", {}, ...r.matched.map((s) => h("span.chip", { text: s }))),
      h("td", {}, ...r.notFound.map((s) => h("span.chip.chip-missing", { text: s }))),
      h("td.small", { text: r.availability || "–" }),
      h("td", {},
        h(`span.check.check-${r.check.status}`, { text: { verified: "✓ Verified", differs: "⚠ Differs", unchecked: "? Unchecked" }[r.check.status] }),
        h("div.muted.small", { text: r.check.notes.join(" ") })))));
  }

  bind() {
    const form = document.querySelector("#job-form");
    const error = document.querySelector("#job-error");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const result = this.setJobPost({
        title: form.elements.title.value,
        company: form.elements.company.value,
        start: form.elements.start.value,
        kind: form.elements.kind.value,
        jobText: form.elements.jobText.value,
      });
      error.hidden = result.ok !== false;
      error.textContent = result.ok === false ? result.reason : "";
      if (result.ok === false) form.elements[result.field]?.focus();
    });
    document.querySelector("#job-example").addEventListener("click", () => {
      form.elements.title.value = "AI Engineer Intern";
      form.elements.company.value = "Example Labs";
      form.elements.kind.value = "internship";
      form.elements.start.value = "2027-01-18";
      form.elements.jobText.value = "Build LLM agents with tool calling and the Model Context Protocol (MCP). You'll write Python and TypeScript services with FastAPI and React, ship them with Docker on AWS, and help us keep them secure. Nice to have: RAG, vector databases, Kubernetes.";
      form.requestSubmit();
    });
    document.querySelector("#quick-compare").addEventListener("click", async () => {
      const result = await this.quickCompare();
      if (result.ok === false) {
        error.hidden = false;
        error.textContent = result.reason;
      }
    });
  }
}

export class App {
  /** @type {Desk} */
  static page = new Desk();
}

if (typeof document !== "undefined" && document.querySelector("#board")) {
  App.page.render();
}
