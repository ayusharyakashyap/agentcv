// The interview request this résumé shares with recruiter sites. bridge-actions.js
// registers it.
//
// It runs in a window on this résumé's own site, which the recruiter sees, not in the
// recruiter site's page. The window shows who asked and what for, and a form for the
// recruiter's own details. The calling assistant gets back only a reference and what was
// done, never what the recruiter typed. A static site has no server, so nothing is sent
// from here: the recruiter's own email app opens with the message drafted.
import { CvStore } from "../js/cv-store.js";
import { CandidateSchemas } from "../js/schemas.js";
import { InterviewEmail } from "../js/interview-email.js";
import { AgentCvConfig } from "../agentcv-config.js";
import { withWeekday } from "../lib/matcher.js";

export class InterviewWindow {
  /**
   * The sites allowed to open this window, as exact origins. Never "*": a write is
   * shared only with sites the candidate chose. Set in agentcv.config.json.
   */
  static CALLERS = AgentCvConfig.INTERVIEW_CALLERS;

  /** The recruiter's own details, which the agents never see. */
  static FIELDS = [
    { name: "recruiterName", label: "Your name", type: "text", autocomplete: "name", maxLength: 80, required: true },
    { name: "company", label: "Company (optional)", type: "text", autocomplete: "organization", maxLength: 80, required: false },
    { name: "recruiterEmail", label: "Your email", type: "email", autocomplete: "email", maxLength: 120, required: true },
    { name: "message", label: "Message (optional)", type: "textarea", autocomplete: "off", maxLength: 1000, required: false },
  ];

  /**
   * Describe the shared write.
   *
   * :return: The action definition.
   */
  static definition() {
    return {
      name: "request_interview",
      description: "Ask the candidate for an interview, in one call, only when the visitor asks for it. A window opens on the candidate's site, where the visitor types their own name, company and email, so never ask for them. It returns once they confirm or cancel there: with ok true, their own email app opened with the request drafted, and the result has a reference. Returns ok false with the reason, such as the visitor cancelling or the candidate being a fictional sample.",
      effect: "irreversible",
      availability: "bridge",
      callerOrigins: InterviewWindow.CALLERS,
      confirmsInWindow: true,
      inputSchema: CandidateSchemas.INTERVIEW_INPUT,
      execute: InterviewWindow.start,
    };
  }

  /**
   * Check the request, then ask the recruiter in this window.
   *
   * :param args: The validated request: role, start?, message?.
   * :param context: The bridge's call details, with the calling site's origin.
   * :return: A refusal now, or a promise of the result or the recruiter's cancel.
   */
  static async start(args, context) {
    const cv = await CvStore.load();
    const problem = InterviewEmail.requestProblem(cv, args);
    if (problem) {
      return { ok: false, reason: problem };
    }
    const state = {
      cv,
      request: args,
      caller: InterviewWindow.hostOf(context?.callerOrigin),
      done: false,
    };
    return new Promise(InterviewWindow.showForm.bind(null, state));
  }

  /**
   * Show what will happen and the details form, and wait for the recruiter.
   */
  static showForm(state, resolve) {
    state.resolve = resolve;
    document.title = `Interview request · ${state.cv.name} · AgentCV`;
    InterviewWindow.addStyles();
    const box = InterviewWindow.el("main", "", "window-main");
    box.append(InterviewWindow.intro(state), InterviewWindow.summary(state), InterviewWindow.form(state, box));
    document.body.append(InterviewWindow.header(state), box);
    state.form.elements.recruiterName.focus();
  }

  static addStyles() {
    const sheet = document.createElement("link");
    sheet.rel = "stylesheet";
    sheet.href = new URL("../styles.css", import.meta.url).href;
    const icon = document.createElement("link");
    icon.rel = "icon";
    icon.href = new URL("../favicon.svg", import.meta.url).href;
    document.head.append(sheet, icon);
  }

  static header(state) {
    const header = document.createElement("header");
    header.className = "topbar";
    const brand = InterviewWindow.el("span", "", "brand");
    brand.append("Agent", InterviewWindow.el("span", "CV"));
    header.append(brand, InterviewWindow.el("span", `Interview request for ${state.cv.name}`, "muted"));
    return header;
  }

  static intro(state) {
    const intro = InterviewWindow.el("section", "", "intro");
    intro.append(
      InterviewWindow.el("h1", "Request an interview"),
      InterviewWindow.el("p", `The assistant on ${state.caller} asked to request an interview with ${state.cv.name}. Type your details here, not in the chat. Your own email app opens with the request drafted, and nothing is sent until you press Send there. The chat on ${state.caller} gets only a reference, not your details.`),
    );
    return intro;
  }

  static summary(state) {
    const card = InterviewWindow.el("section", "", "panel");
    card.setAttribute("aria-label", "What you are requesting");
    card.append(
      InterviewWindow.line("Candidate", state.cv.name),
      InterviewWindow.line("Role", state.request.role),
    );
    if (state.request.start) {
      card.append(InterviewWindow.line("Proposed start", withWeekday(state.request.start)));
    }
    card.append(InterviewWindow.line("Asked by", `the assistant on ${state.caller}`));
    return card;
  }

  static line(label, value) {
    const p = document.createElement("p");
    p.append(InterviewWindow.el("strong", `${label}: `), value);
    return p;
  }

  static form(state, box) {
    const form = InterviewWindow.el("form", "", "panel");
    form.noValidate = true;
    state.form = form;
    state.messages = {};
    const fieldset = document.createElement("fieldset");
    fieldset.append(InterviewWindow.el("legend", "Your details"));
    for (const field of InterviewWindow.FIELDS) {
      fieldset.append(InterviewWindow.field(state, field));
    }
    if (state.request.message) {
      state.form.prefill = state.request.message;
    }
    const confirm = InterviewWindow.el("button", `Draft the email to ${state.cv.name.split(" ")[0]}`);
    confirm.type = "submit";
    const cancel = InterviewWindow.el("button", "Cancel", "secondary");
    cancel.type = "button";
    const actions = InterviewWindow.el("div", "", "row");
    actions.append(confirm, cancel);
    form.append(fieldset, actions);
    form.addEventListener("submit", InterviewWindow.submit.bind(null, state, box));
    cancel.addEventListener("click", InterviewWindow.cancel.bind(null, state, box));
    if (state.request.message) {
      form.elements.message.value = state.request.message;
    }
    return form;
  }

  static field(state, field) {
    const id = `write-${field.name}`;
    const wrap = InterviewWindow.el("div", "", "field");
    const label = InterviewWindow.el("label", field.label);
    label.htmlFor = id;
    const input = document.createElement(field.type === "textarea" ? "textarea" : "input");
    input.id = id;
    input.name = field.name;
    if (field.type !== "textarea") input.type = field.type;
    input.autocomplete = field.autocomplete;
    input.maxLength = field.maxLength;
    input.required = field.required;
    const error = InterviewWindow.el("p", "", "field-error");
    error.id = `${id}-error`;
    error.hidden = true;
    state.messages[field.name] = error;
    input.setAttribute("aria-describedby", error.id);
    wrap.append(label, input, error);
    return wrap;
  }

  static submit(state, box, event) {
    event.preventDefault();
    if (state.done) return;
    const details = {};
    for (const field of InterviewWindow.FIELDS) {
      details[field.name] = state.form.elements[field.name].value;
    }
    const errors = InterviewEmail.detailErrors(details);
    let first = null;
    for (const [name, line] of Object.entries(state.messages)) {
      line.textContent = errors[name] || "";
      line.hidden = !errors[name];
      state.form.elements[name].setAttribute("aria-invalid", errors[name] ? "true" : "false");
      if (errors[name] && !first) first = state.form.elements[name];
    }
    if (first) {
      first.focus();
      return;
    }
    const draft = InterviewEmail.draft(state.cv, state.request, details, `requested through ${state.caller}`);
    state.done = true;
    const done = InterviewWindow.el("section", "", "panel done");
    const again = InterviewWindow.el("a", "open the draft again");
    again.href = draft.mailto;
    const p2 = document.createElement("p");
    p2.append("Your email app should open now. Nothing is sent until you press Send there. No email app? ", again, ", or copy the text below.");
    done.append(
      InterviewWindow.el("h2", `Drafted, reference ${draft.reference}`),
      p2,
      InterviewWindow.el("pre", `To: ${state.cv.contactEmail}\nSubject: ${draft.subject}\n\n${draft.body}`, "draft"),
      InterviewWindow.el("p", `You can close this window. The chat on ${state.caller} shows the reference too.`, "muted"),
    );
    box.replaceChildren(done);
    window.location.href = draft.mailto;
    state.resolve({
      ok: true,
      reference: draft.reference,
      summary: draft.summary,
      note: "Done. The recruiter typed their own details in the candidate's window and their email app opened with the request drafted. They send it themselves.",
    });
  }

  static cancel(state, box) {
    if (state.done) return;
    state.done = true;
    const notice = InterviewWindow.el("section", "", "panel");
    notice.append(
      InterviewWindow.el("h2", "Cancelled"),
      InterviewWindow.el("p", `Nothing was drafted. You can close this window; the chat on ${state.caller} carries on.`),
    );
    box.replaceChildren(notice);
    state.resolve({ ok: false, reason: "The visitor cancelled in the candidate's window. Nothing was drafted." });
  }

  static hostOf(origin) {
    try {
      return new URL(origin).host;
    } catch {
      return "another site";
    }
  }

  static el(tag, text, className = "") {
    const element = document.createElement(tag);
    element.textContent = text;
    if (className) element.className = className;
    return element;
  }
}
