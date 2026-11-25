// The actions this résumé shares with other agent sites, through its action bridge.
// The build names this file in bridge/agent-manifest.json. When another site's assistant
// calls this résumé's network, the bridge loads it in a hidden frame on this site's
// origin, which has no page. Only the names in the manifest's "actions.agentTools" reach
// a partner's agents.
import { CvStore } from "../js/cv-store.js";
import { CandidateSchemas } from "../js/schemas.js";
import { InterviewWindow } from "./interview-window.js";
import { matchRole, checkAvailability, publicProfile, isoToday } from "../lib/matcher.js";

/**
 * Shares the résumé's reads with every site, and the interview request with the sites
 * listed in agentcv-config.js.
 */
class BridgeActions {
  /**
   * Every site on the web. The three reads return only what this public page shows, so
   * they are shared with any agent site, such as a recruiter's desk or a job board.
   */
  static EVERY_SITE = ["*"];

  /**
   * Register the shared reads and the interview request.
   *
   * :param actions: The runtime registry facade with a register(definition) method.
   */
  static registerActions(actions) {
    actions.register({
      name: "get_profile",
      description: CandidateSchemas.PROFILE_DESCRIPTION,
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: CandidateSchemas.EMPTY,
      execute: async () => publicProfile(await CvStore.load(), isoToday()),
    });
    actions.register({
      name: "match_role",
      description: CandidateSchemas.MATCH_DESCRIPTION,
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: CandidateSchemas.MATCH_INPUT,
      execute: async (args) => matchRole(await CvStore.load(), args),
    });
    actions.register({
      name: "check_availability",
      description: CandidateSchemas.AVAILABILITY_DESCRIPTION,
      effect: "read",
      availability: "bridge",
      callerOrigins: BridgeActions.EVERY_SITE,
      inputSchema: CandidateSchemas.AVAILABILITY_INPUT,
      execute: async (args) => checkAvailability(await CvStore.load(), args, isoToday()),
    });
    if (InterviewWindow.CALLERS.length) {
      actions.register(InterviewWindow.definition());
    }
  }
}

// The bridge calls the module's registerActions export.
export const registerActions = BridgeActions.registerActions;
