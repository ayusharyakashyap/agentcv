# Deploy, free, in about 15 minutes

## 1. GitHub Pages (main site)
1. On GitHub, create a **public** repository named exactly `agentcv` under `ayusharyakashyap`.
2. In this folder (it is already a git repository with a commit):
   ```sh
   git remote add origin https://github.com/ayusharyakashyap/agentcv.git
   git push -u origin main
   ```
3. In the repo, open Settings → Pages. Set Source to "Deploy from a branch", Branch to
   `main`, and Folder to `/docs`. Save.
4. After a minute or two, open https://ayusharyakashyap.github.io/agentcv/ and your
   AgentCV at `/agentcv/ayush/`.

If you pick another repository name, change `siteBase` in `agentcv.config.json`, run
`node tools/build.mjs`, commit and push.

## 2. Second origin for the cross-site demo (Netlify, free)
GitHub Pages gives you only one origin. The best demo shows Shortlist on a *different*
origin, so the consent cards and the cross-origin call are visible.
1. Sign in at netlify.com with GitHub. Choose Add new site → Import an existing project,
   then pick `agentcv`.
2. Leave the build command empty. Set the publish directory to `docs` (or rely on
   `netlify.toml`). Deploy.
3. Under Site configuration, rename the site to `agentcv-shortlist`, giving
   https://agentcv-shortlist.netlify.app. If that name is taken, pick another, put that
   URL in `recruiterOrigins` in `agentcv.config.json`, run `node tools/build.mjs`, then
   commit and push. Netlify redeploys by itself.
4. Open `https://<your-site>.netlify.app/shortlist/`. That desk calls the candidates on
   github.io, which is a second origin.

## 3. Try it with a free key
- Get a key at https://aistudio.google.com/apikey (free tier).
- Open ⚙ AI model settings on the page, paste the key and choose Save and start.
- Or press Connect with OpenRouter, which uses a free model with no copying.
- Afterwards, choose Delete setup and close the tab.

## 4. Before you submit
- Check the availability lines in `candidates/ayush/cv.json`. I set the internship to
  15 Jan–30 Jun 2027 and full-time to after graduating on 4 July 2027. Edit them if needed.
- Optional: open a pull request adding AgentCV to `docs/agentic_websites.md` in
  cognizant-ai-labs/agentic-web, which can count for the Potential Impact criterion.
- On Devpost, use the text in `DEVPOST.md`, screenshots from `submission/screenshots/`,
  and your YouTube link.
