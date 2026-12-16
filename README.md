# Number Bank

A no-login PWA for multiplication and division fact practice. The learner
builds each answer by dragging digit tiles from a 0–9 number bank into the
answer area (or tapping tiles), then taps **Enter**. Sessions are tracked
on-device for one session only — no accounts, no backend, no analytics, and
nothing leaves the device. Works offline after first load; installable to the
iPad home screen.

## Develop

```bash
npm install
npm run dev        # Vite dev server
npm test           # Vitest unit tests (domain modules)
npm run lint       # ESLint + Prettier check
npm run build      # Type-check + production build to dist/
npm run preview    # Preview the production build locally
```

## How it works

- **Start screen**: operation (×, ÷, mixed), tables 0–12 (2–12 on by
  default), session length 10/15/20 (15 default), sound toggle.
- **Play screen**: one question at a time, large tiles, drag (Pointer Events,
  Apple Pencil + finger, palm rejection) or tap-to-place, tap a placed digit
  to remove it, backspace/clear, gentle feedback, strategy-first hints,
  answer revealed kindly after two misses and the fact re-queued later in the
  session.
- **Summary**: correct/total, accuracy, hint-assisted count, missed facts
  with answers, slowest facts, retry-missed and new-session actions.
- **Privacy**: session state lives in memory plus a `sessionStorage`
  snapshot for same-tab reload recovery. No `localStorage`, cookies,
  analytics, or network calls during play.

## Deploy (GitHub Pages)

A GitHub Actions workflow (`.github/workflows/deploy-pages.yml`) tests,
builds, and deploys `dist/` to GitHub Pages on every push to `main`. The
build uses relative asset paths (`base: './'`), so it works at a subdomain
root or under a project path with no config change.

One-time setup:

1. Create a GitHub repository and push this project to it (`main` branch).
2. In the repo: **Settings → Pages → Build and deployment → Source: GitHub
   Actions**.
3. For a custom subdomain: **Settings → Pages → Custom domain**, then at
   your DNS host add a `CNAME` record pointing the subdomain to
   `<your-github-username>.github.io`.
4. Wait for DNS to propagate, then enable **Enforce HTTPS** in the same
   Pages settings.
5. On the iPad, open the site in Safari → Share → **Add to Home Screen**.

## Status

MVP implemented and verified locally (unit tests, production build, preview
smoke test).
