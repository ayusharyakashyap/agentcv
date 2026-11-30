// The candidate page. It renders the résumé from cv.json and owns every operation the
// page and its assistant share: the fit check, the availability check and the interview
// request form. site-actions.js wraps these same methods, so the assistant follows the
// same rules as the page's own buttons.
import { CvStore } from "./cv-store.js";
import { InterviewEmail } from "./interview-email.js";
import { AgentCvConfig } from "../agentcv-config.js";
import {
  matchRole, checkAvailability, publicProfile, topSkills, isoToday, withWeekday, isIsoDate,
} from "../lib/matcher.js";
import { skillLabel } from "../lib/skills.js";

/**
 * Make an element. Text is always set with textContent, never as HTML.
 *
 * :param tag: Tag name, optionally with classes: "p.note.small".
 * :param attrs: Attributes, or null.
 * :param children: Strings or nodes.
 * :return: The element.
 */
export function h(tag, attrs, ...children) {
  const [name, ...classes] = tag.split(".");
  const el = document.createElement(name);
  if (classes.length) {
    el.className = classes.join(" ");
  }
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

/** "2027-01-15" → "15 Jan 2027". */
function niceDate(iso) {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function link(href, text) {
  return h("a", { href, target: "_blank", rel: "noopener noreferrer" }, text);
}

/**
 * The page object: state, operations and rendering.
 */
export class CvPage {
  /**
   * :param cv: The candidate's CV from cv.json.
   */
  constructor(cv) {
    this.cv = cv;
    this.version = 0;
    this.lastFit = null;
    this.interview = { role: "", start: "", message: "", openedBy: "" };
  }

  /** The address other agent sites call: this folder, then the network name. */
  networkUrl() {
    return new URL(AgentCvConfig.NETWORK_NAME, new URL("../", import.meta.url)).href;
  }

  // ---- State and operations (shared with the assistant) --------------------------

  /**
   * Everything the assistant may know: the public profile, what this page shows in its
   * fit panel and interview form, and the page's facts. No contact email.
   *
   * :return: Plain JSON.
   */
  getState() {
    return {
      ...publicProfile(this.cv, isoToday()),
      page: {
        version: this.version,
        networkUrl: this.networkUrl(),
        fitPanel: this.lastFit
          ? { role: this.lastFit.role, coverage: this.lastFit.coverage?.text || "" }
          : null,
        interviewForm: { ...this.interview },
        canBeContacted: Boolean(this.cv.contactEmail),
      },
    };
  }

  /**
   * Match a role. Reads only: the page's fit panel is not changed.
   *
   * :param args: {role?, jobText?, skills?}.
   * :return: The matcher's result.
   */
  matchRole(args) {
    return matchRole(this.cv, args);
  }

  /**
   * Check availability for dates. Reads only.
   *
   * :param args: {kind?, start, end?}.
   * :return: The matcher's result.
   */
  checkAvailability(args) {
    return checkAvailability(this.cv, args, isoToday());
  }

  /**
   * Fill the page's interview request form with the role and start date, so the visitor
   * only types their own details. Nothing is sent.
   *
   * :param args: {role, start?, message?}.
   * :return: {ok: true, form} or {ok: false, reason, field}.
   */
  openInterviewRequest(args) {
    const problem = InterviewEmail.requestProblem(this.cv, args);
    if (problem) {
      return { ok: false, reason: problem, field: "role" };
    }
    this.interview = {
      role: String(args.role).trim(),
      start: args.start || "",
      message: String(args.message || "").trim().slice(0, InterviewEmail.LIMITS.message),
      openedBy: "assistant",
    };
    this.version += 1;
    this.renderInterviewForm({ fromAssistant: true });
    return {
      ok: true,
      version: this.version,
      form: { ...this.interview },
      next: "The visitor now types their own name and email in the interview form on this page and presses 'Draft the email'. Their email app opens with the message; nothing is sent until they press Send there.",
    };
  }

  // ---- Rendering ----------------------------------------------------------------

  /** Render every section of the page. */
  render() {
    document.title = `${this.cv.name} · AgentCV`;
    this.renderHero();
    this.renderAvailability();
    this.renderExperience();
    this.renderProjects();
    this.renderAchievements();
    this.renderForAgents();
    this.renderInterviewForm();
    this.bindFitForm();
    this.bindInterviewForm();
  }

  renderHero() {
    const cv = this.cv;
    const hero = document.querySelector("#hero");
    const links = cv.links || {};
    const linkList = [
      links.profile && link(links.profile, "Portfolio"),
      links.github && link(links.github, "GitHub"),
      links.linkedin && link(links.linkedin, "LinkedIn"),
      links.resume && link(links.resume, "Résumé PDF"),
    ].filter(Boolean);
    hero.replaceChildren(...[
      cv.sample ? h("p.sample-badge", { text: "Fictional sample candidate, for demonstration" }) : null,
      h("h1", { id: "candidate-name", text: cv.name }),
      h("p.headline", { text: cv.headline }),
      cv.summary ? h("p.summary", { text: cv.summary }) : null,
      h("p.meta", {}, cv.location ? h("span", { text: cv.location }) : null),
      linkList.length ? h("p.links", {}, ...linkList) : null,
      h("div.top-skills", { "aria-label": "Most evidenced skills" },
        ...topSkills(cv).slice(0, 10).map((s) => h("span.chip", { title: `${s.evidenceCount} items show this`, text: s.label }))),
    ].filter(Boolean));
  }

  renderAvailability() {
    const box = document.querySelector("#availability-list");
    const windows = this.cv.availability || [];
    box.replaceChildren(
      ...(windows.length
        ? windows.map((w) => h("li", {},
          h("strong", { text: w.kind.charAt(0).toUpperCase() + w.kind.slice(1) }), ": ",
          w.to ? `${niceDate(w.from)} to ${niceDate(w.to)}` : `from ${niceDate(w.from)}`,
          w.note ? h("span.muted", { text: ` (${w.note})` }) : null))
        : [h("li", { text: "No availability published." })]),
    );
  }

  renderExperience() {
    const list = document.querySelector("#experience-list");
    list.replaceChildren(...this.cv.experience.map((job) => {
      const profile = publicProfile(this.cv).experience.find((e) => e.id === job.id);
      return h("li.timeline-item", { id: `exp-${job.id}` },
        h("div.when", { text: profile.when }),
        h("div.what", {},
          h("h3", {}, job.role, h("span.org", { text: `, ${job.org}` })),
          h("p", { text: job.summary }),
          job.highlights?.length ? h("ul.highlights", {}, ...job.highlights.map((line) => h("li", { text: line }))) : null,
          h("div.tags", {}, ...(job.skills || []).map((id) => h("span.tag", { text: skillLabel(id) })))));
    }));
  }

  renderProjects() {
    const grid = document.querySelector("#project-grid");
    grid.replaceChildren(...this.cv.projects.map((p) => h("article.card", { id: `proj-${p.id}` },
      h("p.card-kicker", { text: `${p.year}${p.context ? ` · ${p.context}` : ""}` }),
      h("h3", { text: p.name }),
      h("p", { text: p.summary }),
      p.outcome ? h("p.outcome", { text: p.outcome }) : null,
      h("div.tags", {}, ...(p.skills || []).map((id) => h("span.tag", { text: skillLabel(id) }))),
      p.link ? h("p.card-link", {}, link(p.link, "Code ↗")) : h("p.card-link.muted", { text: "No public link" }))));
  }

  renderAchievements() {
    const list = document.querySelector("#achievement-list");
    list.replaceChildren(...(this.cv.achievements || []).map((line) => h("li", { text: line })));
  }

  renderForAgents() {
    const url = this.networkUrl();
    document.querySelector("#network-url").textContent = url;
    const copy = document.querySelector("#copy-network-url");
    copy.addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(url);
        copy.textContent = "Copied";
      } catch {
        copy.textContent = "Select and copy the address";
      }
      setTimeout(() => { copy.textContent = "Copy"; }, 2000);
    });
    const callers = AgentCvConfig.INTERVIEW_CALLERS;
    document.querySelector("#interview-callers").textContent = callers.length
      ? callers.join(", ")
      : "no other site yet";
  }

  // ---- Fit check (no AI needed) ----------------------------------------------------

  bindFitForm() {
    const form = document.querySelector("#fit-form");
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const role = form.elements.role.value;
      const jobText = form.elements.jobText.value;
      const result = this.matchRole({ role, jobText });
      this.lastFit = result.ok ? result : null;
      this.renderFit(result);
    });
    document.querySelector("#fit-example").addEventListener("click", () => {
      form.elements.role.value = "AI Engineer Intern";
      form.elements.jobText.value = "We build LLM agents with tool calling and the Model Context Protocol. You'll write Python and TypeScript (FastAPI, React), ship with Docker on AWS or GCP, and care about security. Nice to have: RAG, vector databases, Kubernetes, Rust.";
      form.requestSubmit();
    });
  }

  /**
   * Show a fit result in the page's fit panel.
   *
   * :param result: The matcher's result.
   */
  renderFit(result) {
    const out = document.querySelector("#fit-result");
    out.hidden = false;
    if (!result.ok) {
      out.replaceChildren(h("p.error", { role: "alert", text: result.reason }));
      return;
    }
    const pct = result.coverage.percent;
    out.replaceChildren(...[
      h("div.coverage", {},
        h("div.meter", { role: "img", "aria-label": `${pct} percent of requested skills have evidence` },
          h("div.meter-fill", { style: `width:${pct}%` })),
        h("p", {}, h("strong", { text: result.coverage.text }), ` for ${result.role}.`)),
      h("h3", { text: "Evidence" }),
      h("ul.evidence", {}, ...result.matched.map((m) => h("li", {},
        h("strong", { text: m.label }), " — ",
        ...m.evidence.flatMap((e, i) => [
          i ? "; " : "",
          e.link ? link(e.link, e.title) : h("span", { text: e.title }),
          h("span.muted", { text: ` (${[e.org, e.when].filter(Boolean).join(", ")})` }),
        ]),
        m.evidenceCount > m.evidence.length ? h("span.muted", { text: ` +${m.evidenceCount - m.evidence.length} more` }) : null))),
      result.notFound.length
        ? h("div", {}, h("h3", { text: "Not found in this résumé" }),
          h("p", {}, ...result.notFound.map((n) => h("span.chip.chip-missing", { text: n.label }))))
        : null,
      h("p.honesty", { text: result.honesty }),
    ].filter(Boolean));
  }

  // ---- Interview request ----------------------------------------------------------

  renderInterviewForm({ fromAssistant = false } = {}) {
    const form = document.querySelector("#interview-form");
    const section = document.querySelector("#interview");
    const note = document.querySelector("#interview-note");
    if (!this.cv.contactEmail) {
      for (const el of form.elements) el.disabled = true;
      note.textContent = this.cv.sample
        ? "This is a fictional sample candidate, so there is no one to email."
        : "This candidate has not published a contact email.";
      return;
    }
    form.elements.role.value = this.interview.role;
    form.elements.start.value = this.interview.start;
    form.elements.message.value = this.interview.message;
    if (fromAssistant) {
      note.textContent = "The assistant filled in the role. Add your own details below, then draft the email.";
      section.classList.add("flash");
      setTimeout(() => section.classList.remove("flash"), 1600);
    }
  }

  bindInterviewForm() {
    const form = document.querySelector("#interview-form");
    if (!this.cv.contactEmail) return;
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const request = { role: form.elements.role.value, start: form.elements.start.value };
      const details = {
        recruiterName: form.elements.recruiterName.value,
        recruiterEmail: form.elements.recruiterEmail.value,
        company: form.elements.company.value,
        message: form.elements.message.value,
      };
      const problem = InterviewEmail.requestProblem(this.cv, request);
      const errors = InterviewEmail.detailErrors(details);
      if (problem) errors.role = problem;
      for (const name of ["role", "start", "recruiterName", "recruiterEmail", "company", "message"]) {
        const line = document.querySelector(`#interview-${name}-error`);
        if (line) {
          line.textContent = errors[name] || "";
          line.hidden = !errors[name];
        }
        form.elements[name]?.setAttribute("aria-invalid", errors[name] ? "true" : "false");
      }
      const first = Object.keys(errors)[0];
      if (first) {
        form.elements[first]?.focus();
        return;
      }
      const draft = InterviewEmail.draft(this.cv, request, details, location.host);
      const done = document.querySelector("#interview-done");
      done.hidden = false;
      done.replaceChildren(
        h("p", {}, h("strong", { text: `Drafted, reference ${draft.reference}.` }), " Your email app should open now. Nothing is sent until you press Send there."),
        h("p", {}, "No email app? ", h("a", { href: draft.mailto, text: "Open the draft again" }), " or copy the text below."),
        h("pre.draft", { text: `To: ${this.cv.contactEmail}\nSubject: ${draft.subject}\n\n${draft.body}` }),
      );
      window.location.href = draft.mailto;
    });
  }
}

/**
 * The single page object for this page. site.js and site-actions.js import it.
 */
export class App {
  /** @type {CvPage} */
  static page = null;
}

// The actions module imports this file too, and must get the same page object, so the
// page object is made here, once.
App.page = new CvPage(await CvStore.load());
if (typeof document !== "undefined" && document.querySelector("#hero")) {
  App.page.render();
}

export { isIsoDate };
