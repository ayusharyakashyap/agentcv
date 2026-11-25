// Registers the Shortlist desk's operations with the agent runtime. Only the names in
// agent-manifest.json "actions.agentTools" become model tools, called website_<name>.
// Each action wraps a method of the desk in js/desk.js, which the page's own buttons use.
import { App } from "./js/desk.js";
import { AgentCvConfig } from "./agentcv-config.js";

class SiteActions {
  static registerActions(actions) {
    const ids = AgentCvConfig.POOL.map((c) => c.id);
    actions.register({
      name: "get_job_post",
      description: "Read the job post on this page (title, kind, start date, the skills found in it, and requestSkills: the ones to ask candidates about), the candidate pool with each candidate's AgentCV tool name and résumé link, and a summary of the board. Changes nothing. Call it first in every turn that needs the job or the candidates.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getJobPost(),
    });
    actions.register({
      name: "set_job_post",
      description: "Call it only when the visitor asks, or pastes a job post and asks you to use it. Saves the job post in this page's form and finds its skills. It clears the board. Returns the new job post state, or ok false with a reason.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["title", "jobText"],
        properties: {
          title: { type: "string", minLength: 1, maxLength: 120, description: "The role's title." },
          jobText: { type: "string", minLength: 1, maxLength: 6000, description: "The job post text, as the visitor gave it." },
          company: { type: "string", maxLength: 80, description: "The company, if the visitor gave one." },
          start: { type: "string", format: "date", description: "Start date as YYYY-MM-DD, if given." },
          kind: { type: "string", enum: ["internship", "full-time", "any"], description: "The kind of role." },
        },
      },
      execute: (args) => App.page.setJobPost(args),
    });
    actions.register({
      name: "record_match",
      description: "Call it only after a candidate's AgentCV tool answered, to put its answer on the shortlist board, once per candidate. Copy the skills exactly as that answer gave them. The page then checks the row against the candidate's published résumé and returns the check: verified, differs (with notes) or unchecked. Report a 'differs' check to the visitor.",
      effect: "write",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        required: ["candidateId", "coverage", "matched", "notFound"],
        properties: {
          candidateId: { type: "string", enum: ids, description: "The candidate's id from the pool in website_get_job_post." },
          coverage: { type: "string", maxLength: 60, description: "The coverage line the AgentCV gave, such as '6 of 8 requested skills have evidence'." },
          matched: { type: "array", maxItems: 20, items: { type: "string", maxLength: 60 }, description: "Skills the AgentCV gave evidence for." },
          notFound: { type: "array", maxItems: 20, items: { type: "string", maxLength: 60 }, description: "Skills the AgentCV said its résumé does not mention." },
          availability: { type: "string", maxLength: 200, description: "The AgentCV's availability answer, if it gave one." },
          summary: { type: "string", maxLength: 600, description: "One or two sentences with the best evidence and links, in the AgentCV's own terms." },
        },
      },
      execute: (args) => App.page.recordMatch(args),
    });
    actions.register({
      name: "get_shortlist",
      description: "Read the whole shortlist board: each candidate's coverage, evidence, not-found skills, availability and the page's check. Changes nothing. Call it before summarising or comparing the board.",
      effect: "read",
      inputSchema: { type: "object", properties: {}, additionalProperties: false },
      execute: () => App.page.getShortlist(),
    });
  }
}

export const registerActions = SiteActions.registerActions;
