# AgentCV — a résumé that recruiters' agents can call, and that can't exaggerate

AgentCV turns a résumé into an **open agentic website** (Open Agentic Web spec, Profile 0.2).
A recruiter's assistant asks it for evidence, it answers only from the candidate's own data,
and every claim comes with a link. **Shortlist**, a recruiter desk on a second origin, asks
several AgentCVs at once and checks every answer against each candidate's published data.

- Résumé checker (anyone's résumé): https://ayusharyakashyap.github.io/agentcv/check/
- Live AgentCV: https://ayusharyakashyap.github.io/agentcv/ayush/
- Recruiter desk: https://ayusharyakashyap.github.io/agentcv/shortlist/
- Network URL: `https://ayusharyakashyap.github.io/agentcv/ayush/agentcv`

## Why it's different

| | |
|---|---|
| **Honest by construction** | Skill matching is deterministic code (`src/shared/matcher.js`). The model only phrases the result, so it can't claim a skill the résumé lacks. Gaps come back as "not found" — never "can't". |
| **Verified end to end** | Shortlist re-runs the same matcher on each candidate's published `cv.json` and marks every board row ✓ Verified or ⚠ Differs. A misreport anywhere in the agent chain is caught. |
| **Contact goes through the candidate's own page** | An interview request opens a window on the candidate's site, where the recruiter types their own details. Agents never handle names or emails. Nothing is sent from a server: the recruiter's own email app opens with the draft. |
| **Reads are open, writes are chosen** | Profile, fit and availability are shared with every agentic site; the interview request only with recruiter origins the candidate lists. |
| **Works without a key** | "Check fit" on a résumé and "Compare without AI" on the desk run in page code. The assistants use any provider; free options are a Google AI Studio key or Connect with OpenRouter. |
| **A reusable building block** | Anyone can fork, write one `cv.json`, run one command and publish a callable résumé on GitHub Pages for free. |

## The résumé checker (for everyone)

`/check/` works for any résumé. Upload a PDF or Word file (read in the browser with Mozilla PDF.js and a small built-in .docx reader; never uploaded), or paste the text, add a job post, and it shows, line by line,
which skills are shown in real work, which are only listed, and which are missing (with
related lines), plus honest tips. "Create share link" packs the résumé into the URL's
`#fragment` (deflate + base64url). Browsers never send that part to a server, so nothing
is uploaded, and email addresses and phone numbers are removed by default. Whoever opens
the link can check it against their own job post or ask the `resume_check` assistant
about it. The assistant treats the résumé as data and ignores instructions written
inside it.

## What's in each site

```
docs/<candidate>/            one open agentic website per cv.json
  agent-manifest.json        networks, default router (Gemini free tier), closed peer policy, actions
  agentcv.network.json       two agents: cv_guide (front) + fit_checker
  links.json, agent-mcp.json, .well-known/
  runtime/                   the agentic-web browser runtime, unchanged (Apache 2.0)
  site-actions.js            page actions: get_profile, match_role, check_availability, open_interview_request
  bridge/bridge-actions.js   shared with other sites: the three reads (every site) + request_interview (listed recruiters)
  bridge/interview-window.js the candidate-side window for an interview request
docs/shortlist/              the recruiter desk: shortlist_desk network calling every AgentCV
```

## Build, test, run

Needs Node 22+ (no npm dependencies). End-to-end tests also need Python Playwright and Chrome.

```sh
node tools/build.mjs                                  # production build into docs/
node tools/build.mjs --config agentcv.local.json      # local build into .local-site/
node --test "tests/*.test.mjs"                        # matcher unit tests
python3 tests/e2e.py                                  # full browser test, two origins, scripted LLM
node tools/serve.mjs .local-site --port 8080          # serve like GitHub Pages
```

The build runs the agentic-web repository's own `build_network.mjs` and its `--check` on
every bundle. The end-to-end test (28 checks) runs the real runtime with a scripted
OpenAI-compatible fake LLM. It covers consent cards, three cross-origin candidate networks,
board verification, a deliberately misreported row being flagged, the interview window on
the candidate's origin, and server logs showing no key or cookie reaching the candidate
site.

## Make your own AgentCV

1. Copy `candidates/ayush/cv.json` to `candidates/<you>/cv.json` and fill it in. Tag each
   job and project with skill ids from `src/shared/skills.js`. Keep phone numbers out:
   every file is public.
2. Add `{ "id": "<you>" }` to `agentcv.config.json`, and set `siteBase` to your Pages URL.
3. Run `node tools/build.mjs`, push, and serve the `docs/` folder with GitHub Pages.

## Limits, honestly

- Matching is keyword- and tag-based. It finds what the résumé states, not what someone
  could learn.
- The interview request drafts an email in the recruiter's mail app. A static site has no
  server to send it.
- `cv.json` is public, including the contact email, as on any public résumé. Agents are
  told not to hand it out, so contact goes through the candidate's window.
- GitHub Pages can't set a CSP header for `runtime/sandbox-worker.js`. AgentCV uses no
  coded tools, so the worker never runs. `docs/_headers` sets the header on Netlify and
  Cloudflare Pages.

## Credits

PDF reading uses Mozilla PDF.js (`vendor/pdfjs/`, Apache 2.0). Fonts: Public Sans and Source Serif 4 (`vendor/fonts/`, SIL Open Font License).
Runtime, build scripts and templates in `vendor/agentify-website/` come from
[cognizant-ai-labs/agentic-web](https://github.com/cognizant-ai-labs/agentic-web) (Apache 2.0).
Meera Iyer and Daniel Tan are fictional sample candidates. AgentCV code: Apache 2.0.
