// Registers this résumé page's operations with the agent runtime. agent-manifest.json
// loads this module through "actions.module". Only the names in "actions.agentTools"
// become model tools, called website_<name>.
//
// Each action wraps a method of the page object in js/cv-page.js, which the page's own
// forms use too. No business rule lives here.
import { App } from "./js/cv-page.js";
import { CandidateSchemas } from "./js/schemas.js";

/**
 * The résumé's actions for the assistant on this page.
 */
class SiteActions {
  /**
   * Register every site action with the runtime.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register({
      name: "get_profile",
      description: CandidateSchemas.PROFILE_DESCRIPTION + " Also returns what this page's fit panel and interview form show.",
      effect: "read",
      inputSchema: CandidateSchemas.EMPTY,
      execute: () => App.page.getState(),
    });
    actions.register({
      name: "match_role",
      description: CandidateSchemas.MATCH_DESCRIPTION,
      effect: "read",
      inputSchema: CandidateSchemas.MATCH_INPUT,
      execute: (args) => App.page.matchRole(args),
    });
    actions.register({
      name: "check_availability",
      description: CandidateSchemas.AVAILABILITY_DESCRIPTION,
      effect: "read",
      inputSchema: CandidateSchemas.AVAILABILITY_INPUT,
      execute: (args) => App.page.checkAvailability(args),
    });
    actions.register({
      name: "open_interview_request",
      description: "Call it only when the visitor asks to request an interview or contact the candidate. Fills the interview form on this page with the role, an optional start date and an optional message. The visitor then types their own name and email there and drafts the email in their own email app: never ask for their name or email in chat. Returns ok false with a reason when the candidate cannot be contacted. Sends nothing.",
      effect: "write",
      inputSchema: CandidateSchemas.INTERVIEW_INPUT,
      execute: (args) => App.page.openInterviewRequest(args),
    });
  }
}

// The runtime calls the module's registerActions export.
export const registerActions = SiteActions.registerActions;
