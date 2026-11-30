# Devpost submission: AgentCV

**Site URL:** https://ayusharyakashyap.github.io/agentcv/
**Agentic site to judge:** https://ayusharyakashyap.github.io/agentcv/ayush/ (network `.../ayush/agentcv`)
**Second origin (cross-site demo):** https://agentcv-shortlist.netlify.app/shortlist/ ← replace with your real Netlify URL
**Code:** https://github.com/ayusharyakashyap/agentcv

## Tagline
A résumé that recruiters' agents can call, and that can't exaggerate.

## Inspiration
I'm a student applying to a lot of roles right now, and both sides of hiring are turning
into AI agents: candidates mass-generate tailored résumés, and recruiters run AI screeners
over the pile. Neither side can trust what the other's AI says. On the open agentic web,
your résumé can be an agent that a recruiter's agent asks directly. But that only helps if
it can't inflate you.

## What it does
- **AgentCV (candidate side):** an open agentic website built from one `cv.json`. A
  two-agent network (`cv_guide` + `fit_checker`) answers questions about experience,
  projects and availability. Fit is computed by deterministic code that returns evidence
  (job or project, organisation, dates, link) for each requested skill, or lists it under
  "not found". The model only phrases the result.
- **Shortlist (recruiter side, a second origin):** paste a job post. The assistant asks every
  candidate's AgentCV, each after a consent card that shows the exact request. It runs each
  network in the recruiter's browser on the recruiter's key, then fills a board. The page
  re-runs the matcher on each candidate's published data and marks every row
  **✓ Verified** or **⚠ Differs**, so a misreport anywhere in the agent chain is caught.
- **Interview requests stay human:** the request opens a window on the candidate's own
  site, where the recruiter types their own details. The chat only gets a reference.
- **No key needed to try it:** "Check fit" and "Compare without AI" run entirely in page
  code. For the assistants, a free Google AI Studio key or Connect with OpenRouter works.
- **A résumé checker for everyone:** paste any résumé and job post to see skills shown, only listed or missing, line by line. A share link carries the résumé in its #fragment (never uploaded), so a recruiter can check it or talk to it with the `resume_check` agent.
- **A building block anyone can use:** fork, fill in one `cv.json`, run one command, and
  publish your own callable résumé on GitHub Pages for free.

## How we built it
Static HTML, CSS and ES modules on GitHub Pages, using the challenge repository's browser
runtime unchanged. Each AgentCV publishes `agent-manifest.json`, `agentcv.network.json` and
`links.json`, plus an action bridge. The bridge shares three read actions with every site
and the interview request only with recruiter origins the candidate lists. A Node build tool
generates every bundle from `cv.json` and runs the repository's own `build_network.mjs`
`--check` on each one. A Playwright suite (28 checks) runs both sites on two origins
against a scripted OpenAI-compatible fake LLM. It covers consent cards, cross-origin peer
networks, a deliberately misreported row being flagged, the interview window, and server
logs proving no key or cookie reaches the candidate site.

## Spec conformance (Profile 0.2, section 6)
- Two-agent network and manifest published from an ordinary HTTPS host ✔
- Runs with the site's default router and model (Gemini Flash, free tier), plus BYOK ✔
- Calls an internal agent (`fit_checker`) and registered local actions ✔
- Loads an exact named network from a second origin after approval (Shortlist → AgentCV) ✔
- The peer never gets the key and can't change the router: candidate networks run on the recruiter's router (verified in test logs) ✔
- No private context passes to the peer: requests carry only the role and skills, and contact details are typed only in the candidate's window ✔

## Challenges
- Keeping each request to a candidate within the 140 characters a consent card shows. The
  desk computes the exact request in code, so the visitor sees everything that is sent.
- The repository's local server only adds CORS to a site served at its root, so I wrote one
  that behaves like GitHub Pages to test several sites in one folder.

## What's next
Signed `cv.json` files (so verification can prove who published them), listing AgentCVs in
the NANDA Index, and recruiter-side job posts as agents that candidates' AgentCVs can query
in return.

## Built with
javascript, html, css, open-agentic-web, neuro-san, mcp, gemini, github-pages, playwright, node.js
