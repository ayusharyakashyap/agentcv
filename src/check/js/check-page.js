// The "Check a résumé" page. Everything stays in this browser tab: the check runs in
// code, and a share link carries the résumé inside the URL's #fragment, which browsers
// never send to any server.
//
// site-actions.js wraps these same methods for the assistant.
import { checkResume, parseResume, stripContacts, markupResume, RESUME_LIMIT } from "../lib/resume-text.js";
import { ResumeFile } from "./resume-file.js";

const EXAMPLE_RESUME = `Alex Rivera (example)
Bengaluru · alex@example.com
SUMMARY
Backend developer who likes turning messy data into simple tools.
EXPERIENCE
Software Engineer, Example Payments (2023 – present)
• Built REST APIs in Python with FastAPI and PostgreSQL for 2M monthly transactions
• Moved services to Docker on AWS and set up GitHub Actions CI/CD
• Added an LLM step that summarises failed-payment logs for the support team
Intern, Example Analytics (2022)
• Wrote SQL reports and Power BI dashboards for the sales team
PROJECTS
Receipt reader – extracts totals from receipt photos with OCR and a small Flask API
EDUCATION
B.Tech, Computer Science, 2019 – 2023
SKILLS
Python, SQL, FastAPI, Docker, AWS, React, Kubernetes, Git`;

const EXAMPLE_JOB = `Backend Engineer (AI products)
We are looking for an engineer to build Python APIs (FastAPI) for our LLM features: retrieval (RAG), tool calling and evaluation. You will deploy with Docker and Kubernetes on AWS, keep CI/CD healthy, and work closely with product. Nice to have: React, vector databases, TypeScript.`;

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

/** Compress text into a URL-safe string, and back. */
export class LinkCodec {
  static async encode(text) {
    const stream = new Blob([text]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    let binary = "";
    for (const b of bytes) binary += String.fromCharCode(b);
    return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  static async decode(code) {
    const base64 = code.replace(/-/g, "+").replace(/_/g, "/");
    const binary = atob(base64 + "===".slice((base64.length + 3) % 4));
    const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
    return (await new Response(stream).text()).slice(0, RESUME_LIMIT);
  }
}

/**
 * The page object.
 */
export class CheckPage {
  constructor() {
    this.version = 0;
    this.shared = false;
    this.last = null;
  }

  get form() {
    return document.querySelector("#check-form");
  }

  resumeText() {
    return this.form.elements.resume.value;
  }

  jobText() {
    return this.form.elements.job.value;
  }

  extraSkills() {
    return this.form.elements.extra.value.split(",").map((s) => s.trim()).filter(Boolean).slice(0, 20);
  }

  // ---- Operations shared with the assistant -------------------------------------------

  /**
   * The résumé as numbered lines, with the job post on the page.
   */
  getResume() {
    const resume = parseResume(this.resumeText());
    return {
      version: this.version,
      hasResume: resume.lines.length >= 3,
      openedFromSharedLink: this.shared,
      nameGuess: resume.name,
      lines: resume.lines.slice(0, 220).map((l) => `${l.n}. [${l.section}] ${l.text}`),
      truncated: resume.lines.length > 220,
      jobPost: this.jobText().slice(0, 3000),
      extraSkills: this.extraSkills(),
      lastCheck: this.last ? { coverage: this.last.coverage.text } : null,
    };
  }

  /**
   * Run the check. Reads only: the page's result panel is not changed.
   *
   * :param args: {jobText?, skills?}. Without either, the page's job post and extra skills.
   */
  checkFit(args = {}) {
    const jobText = args.jobText ?? this.jobText();
    const skills = args.skills ?? this.extraSkills();
    return checkResume(this.resumeText(), { jobText, skills });
  }

  /**
   * Put a job post into the page's form, then show the check.
   */
  setJobPost(args) {
    const text = String(args.jobText || "").trim();
    if (!text) return { ok: false, reason: "Give the job post text.", field: "jobText" };
    this.form.elements.job.value = text.slice(0, 6000);
    this.version += 1;
    const result = this.checkFit();
    if (result.ok) {
      this.last = result;
      this.renderResult(result);
    }
    return { ok: true, version: this.version, check: result };
  }

  // ---- Rendering --------------------------------------------------------------------

  async init() {
    this.bind();
    await this.loadSharedLink();
    this.updateCount();
  }

  async loadSharedLink() {
    const match = location.hash.match(/^#r=([A-Za-z0-9_-]+)$/);
    if (!match) return;
    const banner = document.querySelector("#shared-banner");
    try {
      const text = await LinkCodec.decode(match[1]);
      this.form.elements.resume.value = text;
      this.shared = true;
      const name = parseResume(text).name;
      banner.replaceChildren(
        h("strong", { text: `Someone shared ${name ? `${name}'s` : "a"} résumé with you.` }),
        " It is already filled in below. Paste your job post and press Check, or ask the assistant about it. This résumé was not uploaded anywhere: it lives in the link.",
      );
      banner.hidden = false;
    } catch {
      banner.textContent = "This share link looks broken or cut off. Ask the sender for it again.";
      banner.classList.add("notice-error");
      banner.hidden = false;
    }
  }

  updateCount() {
    const n = this.resumeText().length;
    document.querySelector("#resume-count").textContent = n ? `${n.toLocaleString()} of ${RESUME_LIMIT.toLocaleString()} characters` : "";
  }

  bind() {
    const form = this.form;
    const error = document.querySelector("#check-error");
    form.elements.resume.addEventListener("input", () => {
      this.updateCount();
      this.version += 1;
    });
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const result = this.checkFit();
      error.hidden = result.ok;
      error.textContent = result.ok ? "" : result.reason;
      if (result.ok) {
        this.last = result;
        this.version += 1;
        this.renderResult(result);
        document.querySelector("#result").scrollIntoView({ behavior: "smooth", block: "start" });
      }
    });
    document.querySelector("#check-example").addEventListener("click", () => {
      if (!this.shared || !form.elements.resume.value.trim()) form.elements.resume.value = EXAMPLE_RESUME;
      form.elements.job.value = EXAMPLE_JOB;
      this.updateCount();
      form.requestSubmit();
    });
    document.querySelector("#check-clear").addEventListener("click", () => {
      form.reset();
      this.last = null;
      this.shared = false;
      document.querySelector("#result").hidden = true;
      document.querySelector("#shared-banner").hidden = true;
      document.querySelector("#share-out").hidden = true;
      history.replaceState(null, "", location.pathname);
      this.updateCount();
    });
    document.querySelector("#make-link").addEventListener("click", () => this.makeLink());
    const fileInput = document.querySelector("#resume-file");
    fileInput.addEventListener("change", () => {
      if (fileInput.files[0]) this.loadFile(fileInput.files[0]);
      fileInput.value = "";
    });
    const box = form.elements.resume;
    box.addEventListener("dragover", (event) => {
      if ([...event.dataTransfer.types].includes("Files")) {
        event.preventDefault();
        box.classList.add("drop-on");
      }
    });
    box.addEventListener("dragleave", () => box.classList.remove("drop-on"));
    box.addEventListener("drop", (event) => {
      box.classList.remove("drop-on");
      const file = event.dataTransfer.files[0];
      if (file) {
        event.preventDefault();
        this.loadFile(file);
      }
    });
    document.querySelector("#copy-link").addEventListener("click", async () => {
      const input = document.querySelector("#share-url");
      const button = document.querySelector("#copy-link");
      try {
        await navigator.clipboard.writeText(input.value);
        button.textContent = "Copied";
      } catch {
        input.select();
        button.textContent = "Press Ctrl/Cmd+C";
      }
      setTimeout(() => { button.textContent = "Copy"; }, 2000);
    });
  }

  /**
   * Read an uploaded or dropped résumé file into the text box.
   */
  async loadFile(file) {
    const status = document.querySelector("#file-status");
    status.hidden = false;
    status.classList.remove("error");
    status.textContent = `Reading ${file.name}…`;
    try {
      const result = await ResumeFile.read(file);
      const text = result.text.slice(0, RESUME_LIMIT);
      this.form.elements.resume.value = text;
      this.shared = false;
      document.querySelector("#shared-banner").hidden = true;
      this.version += 1;
      this.updateCount();
      const pages = result.kind === "pdf"
        ? ` (${result.pages} page${result.pages === 1 ? "" : "s"}${result.totalPages > result.pages ? `, first ${result.pages} of ${result.totalPages}` : ""})`
        : "";
      status.textContent = `Read ${file.name}${pages}. Glance over the text below and fix anything that came out jumbled, then press Check.${result.text.length > RESUME_LIMIT ? " It was long, so only the start was kept." : ""}`;
    } catch (error) {
      status.classList.add("error");
      status.textContent = error.message;
    }
  }

  async makeLink() {
    const out = document.querySelector("#share-out");
    const note = document.querySelector("#share-note");
    const error = document.querySelector("#check-error");
    let text = this.resumeText().trim();
    if (parseResume(text).lines.length < 3) {
      error.hidden = false;
      error.textContent = "Paste the résumé first, then create the link.";
      this.form.elements.resume.focus();
      return;
    }
    let removed = 0;
    if (document.querySelector("#strip-contacts").checked) {
      ({ text, removed } = stripContacts(text));
    }
    const code = await LinkCodec.encode(text);
    const url = `${location.origin}${location.pathname}#r=${code}`;
    document.querySelector("#share-url").value = url;
    const parts = [
      removed ? `Removed ${removed} email address${removed === 1 ? "" : "es"} or phone number${removed === 1 ? "" : "s"}.` : "No email addresses or phone numbers were found to remove.",
      "Anyone with this link can read the résumé, so share it only with people you choose.",
    ];
    if (url.length > 8000) {
      parts.push("This link is long; some apps cut long links. If it breaks, shorten the résumé or send the link by email.");
    }
    note.textContent = parts.join(" ");
    out.hidden = false;
  }

  renderResult(result) {
    const out = document.querySelector("#result");
    out.hidden = false;
    const lines = markupResume(this.resumeText(), result);
    const sheet = h("div.sheet.resume", { "aria-label": "The résumé, marked up" },
      ...lines.map((line) => h(`div.resume-line${line.heading ? ".heading" : ""}${line.notes.length ? ".has-note" : ""}`, { id: `line-${line.n}` },
        h("span.ln", { "aria-hidden": "true", text: String(line.n) }),
        h("span.txt", {},
          ...line.pieces.map((piece) => (piece.mark
            ? h(`mark.hl-${piece.mark}`, { title: `${piece.label}: ${piece.mark === "shown" ? "shown in work" : "only listed"}` }, piece.text)
            : piece.text)),
          line.notes.length
            ? h("span.notes", {}, ...line.notes.map((note) => h("span", { text: note.label })))
            : null))));
    const c = result.coverage;
    const tally = h("aside.tally", { "aria-label": "Summary" },
      h("p.big", {}, `${c.shown + c.listed}`, h("small", { text: ` of ${c.requested} skills found` })),
      h("div.key", {},
        h("span", {}, h("mark.hl-shown", { text: `${c.shown} shown` }), " in work"),
        h("span", {}, h("mark.hl-listed", { text: `${c.listed} only listed` }))),
      h("h3", { text: `Not on the résumé (${result.missing.length})` }),
      result.missing.length
        ? h("ul", {}, ...result.missing.map((m) => h("li", {},
          h("span.chip.chip-missing", { text: m.label }),
          m.related ? h("span.related", { text: `Related: ${m.related.map((r) => `${r.label}, line ${r.line.n}`).join("; ")}` }) : null)))
        : h("p.small.muted", { text: "Nothing missing." }),
      result.listed.length
        ? h("div", {}, h("h3", { text: "Only listed" }),
          h("ul", {}, ...result.listed.map((m) => h("li", {}, h("span.chip.chip-listed", { text: m.label })))))
        : null);
    out.replaceChildren(
      h("h2", { text: "Your résumé, marked up" }),
      h("p.small.muted", { text: "Green: the skill appears in work, projects or study. Yellow: it appears only in a skills list. Margin notes name the skills each line proves." }),
      h("div.markup", {}, sheet, tally),
      h("div.tips", {}, h("h3", { text: "What to do next" }), h("ul.bullets", {}, ...result.tips.map((t) => h("li", { text: t })))),
      h("p.honesty", { text: result.note }),
    );
  }
}

export class App {
  /** @type {CheckPage} */
  static page = new CheckPage();
}

if (typeof document !== "undefined" && document.querySelector("#check-form")) {
  await App.page.init();
}
