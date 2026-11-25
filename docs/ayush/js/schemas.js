// Action descriptions and input schemas shared by the page's actions (site-actions.js)
// and the actions this site shares with other agent sites (bridge/bridge-actions.js).
// Same names, same inputs, so the network's instructions fit both.

export class CandidateSchemas {
  static EMPTY = {
    type: "object",
    properties: {},
    additionalProperties: false,
  };

  static PROFILE_DESCRIPTION = "Read the candidate's public résumé: headline, summary, education, experience, projects with links, achievements, most evidenced skills, availability windows and today's date. Changes nothing. Call it before answering about the candidate's background, and again in each turn that needs it.";

  static MATCH_DESCRIPTION = "Check how the résumé fits a role, in code: for each requested skill it returns the evidence (job or project, organisation, dates, link) or lists it under notFound. Changes nothing. Call it for any question about fit, skills or a job post, with the job text or a short skills list. Report coverage, matched evidence and notFound exactly as returned.";

  static MATCH_INPUT = {
    type: "object",
    additionalProperties: false,
    properties: {
      role: {
        type: "string",
        maxLength: 120,
        description: "The role's title, such as AI Engineer Intern, if known.",
      },
      jobText: {
        type: "string",
        maxLength: 6000,
        description: "The job post or a sentence about the role, as the visitor or calling agent gave it.",
      },
      skills: {
        type: "array",
        maxItems: 20,
        items: { type: "string", maxLength: 60 },
        description: "Skills to check, such as [\"Python\", \"MCP\", \"React\"]. Give this or jobText.",
      },
    },
  };

  static AVAILABILITY_DESCRIPTION = "Check whether the candidate is available for a role that starts (and may end) on given dates. Returns fits, a one-line answer, the published windows and today's date. Changes nothing. Work out dates such as 'next January' from today's date in website_get_profile first.";

  static AVAILABILITY_INPUT = {
    type: "object",
    additionalProperties: false,
    required: ["start"],
    properties: {
      kind: {
        type: "string",
        enum: ["internship", "full-time", "any"],
        description: "The kind of role. Use any when unknown.",
      },
      start: {
        type: "string",
        format: "date",
        description: "Start date as YYYY-MM-DD.",
      },
      end: {
        type: "string",
        format: "date",
        description: "End date as YYYY-MM-DD, for a fixed-length role such as an internship. Leave out otherwise.",
      },
    },
  };

  static INTERVIEW_INPUT = {
    type: "object",
    additionalProperties: false,
    required: ["role"],
    properties: {
      role: {
        type: "string",
        minLength: 1,
        maxLength: 120,
        description: "The role the interview is for.",
      },
      start: {
        type: "string",
        format: "date",
        description: "Proposed start date as YYYY-MM-DD, if the visitor gave one.",
      },
      message: {
        type: "string",
        maxLength: 1000,
        description: "A short note from the visitor for the candidate, only if they wrote one. Never put their name, email or phone here.",
      },
    },
  };
}
