# Manpower Visibility dashboard (LG reliability lab)

Shows what is on each person's plate in LG's reliability lab, by department: the tests they run, the other work they log in LG's manpower form (and their utilization: (standard test time + other tasks' hours) ÷ productive time, per LG's Manpower Utilization Calculation), the approvals, result uploads and plans they handled in RTMS, and the approvals waiting on them now. It reads LG's own IOsense data live in the browser, signing in with an IOsense SSO token in its address (`?token=<token>`). There is no backend and no built-in data.

- **Data and rules:** [iosense.md](iosense.md) records every IOsense call, the response shapes, the matching and status rules, and the decisions behind them.
- **Deployment:** [DEPLOY-LG.md](DEPLOY-LG.md) covers installing on LG's server (port 8426), the settings in `dashboard-config.json`, and troubleshooting.

IOsense runs inside LG's network (`http://10.102.120.46:3002`), so the dashboard only shows data when opened from an LG PC. Anywhere else it stops at the "open with an SSO token" message.

## Layout

```
frontend/
  public/dashboard-config.json   site settings: IOsense address, devices, people, statuses (no secrets)
  scripts/                       serve-static.mjs (web server), package-lg.mjs (LG package)
  src/
    app/                         Next.js page (static export)
    auth/session.ts              SSO sign-in from ?token= / #token= in the address, session in sessionStorage
    services/iosense/            read-only IOsense calls: test logs, contacts, RTMS tables and the manpower form's table (getRows3)
    services/workforceService.ts loads a date range and builds the view
    lib/                         people + name matching, status rule, utilization, RTMS work, the manpower form (otherWork), config
    components/                  dashboard, cards, person popup, filters, notices
    tests/                       Playwright tests against a stand-in IOsense API
```

`backend/` is an earlier Express mock and is not used.

## Develop

Needs Node.js 20.9 or newer.

```bash
cd frontend
npm install
npm run dev               # http://localhost:8426 (no data outside LG's network)
npm test                  # unit tests (Vitest)
npm run build && npm run test:e2e   # end-to-end tests (Playwright) on the static build
npm run package:lg        # release/manpower-visibility-lg.tar.gz for LG
```

## Try it outside LG (made-up data)

`npm run build && npm run preview` serves the built dashboard on port 7550 together with a stand-in IOsense API that has made-up people and tests around today (`scripts/preview-mock.mjs`, never shipped to LG). Open `http://localhost:7550/?token=demo`; on this server it is at https://lgworkloadvisibility.iocompute.ai/?token=demo. Any token works except `bad`, which shows a refused token. `FAIL_DEVICES=Non_Chamber_Tests npm run preview` shows what happens when a device doesn't answer. After changing code, rebuild and restart the preview.

The preview checks the screens and the rules, not LG's real data: the real sign-in, contact list and name matching can only be checked inside LG's network.

The recordings of LG's IOsense (`/*.txt` in the repo root) contain a live token and personal data. They are git-ignored: never commit them, and never copy real names, emails or phone numbers into tests or fixtures.
