# Manpower Visibility dashboard: full replication guide

This file rebuilds the whole Manpower Visibility dashboard (LG reliability lab, IOsense data) in a new, empty repository. It contains the full source of every file, the commands to set it up and test it, and a summary of what was decided and why. Give it to a person or a coding agent: everything needed is in here.

Generated 2 Nov 2026 from the working project. It contains **no secrets and no personal data**: the LG IOsense recordings (which hold a live token and people's contact details) are deliberately left out.

## 1. What this project is

- A **static Next.js dashboard** that shows, per lab member, which reliability tests they run, how much of their time has tests running, and a task board of their tests.
- It reads **LG's on-premises IOsense** (`http://10.102.120.46:3002`) **directly from the browser**, signing in with an IOsense SSO token in the address (`#sso=<token>`). There is no backend and no built-in data.
- IOsense is reachable **only inside LG's network**, so real data only appears there. Outside LG, a **preview server with made-up data** (`npm run preview`) lets you click through everything.
- It is deployed on LG's server on **port 8425**, like the Chamber Utilisation dashboard on 8424 (see `DEPLOY-LG.md`).

## 2. Rebuild it

You need **Node.js 20.9 or newer** (22 recommended), npm, Python 3 (only for step 2), and internet access for `npm install` and the build (it downloads the Geist font from Google Fonts).

1. **Create the new repository** and put this file at its root as `REPLICATE.md`.
2. **Write out every file** from this document. Run this in the repository root:
   ```sh
   python3 - <<'EOF'
   import re, pathlib
   text = pathlib.Path("REPLICATE.md").read_text(encoding="utf-8")
   blocks = re.findall(r"^### `([^`]+)`\n\n`````[a-z]*\n(.*?)^`````$", text, re.S | re.M)
   for path, body in blocks:
       p = pathlib.Path(path)
       p.parent.mkdir(parents=True, exist_ok=True)
       p.write_text(body, encoding="utf-8")
       print("wrote", path)
   print(len(blocks), "files")
   EOF
   ```
   It should print **53 files**.
3. **Install and check**:
   ```sh
   cd frontend
   npm install
   npx playwright install chromium     # browser for the end-to-end tests
   npm test                            # unit tests (Vitest): 27 should pass
   npm run build && npm run test:e2e   # static build + Playwright: 9 should pass
   ```
4. **Try it**:
   - `npm run preview` serves the built site with made-up data on port 7550. Open `http://localhost:7550/#sso=demo`. An orange "PREVIEW" badge marks it as fake data.
   - `npm run dev` runs the dev server on port 8425. Outside LG it stops at the "open with an SSO token" message, which is expected.
5. **Package for LG**: `npm run package:lg` writes `frontend/release/manpower-visibility-lg.tar.gz` (site + zero-dependency server + deployment guide). Install it on LG's server as `DEPLOY-LG.md` describes, or clone this repository there and run `npm ci && npm run package:lg` (needs internet on that server).
6. **Commit.** The `.gitignore` files already keep out `node_modules`, `out/`, `release/`, `test-results/` and the IOsense recordings (`/*.txt`, `/*.csv`, `/*.har` in the root).

Versions that were installed when this was verified:

| Package | Range in package.json | Installed |
|---|---|---|
| `@playwright/test` | `^1.63.0` | 1.63.0 |
| `@tailwindcss/oxide-linux-x64-gnu` | `^4.2.2` | 4.2.2 |
| `@tailwindcss/postcss` | `^4` | 4.2.2 |
| `@types/node` | `^22.20.5` | 22.20.5 |
| `@types/react` | `^19` | 19.2.14 |
| `@types/react-dom` | `^19` | 19.2.3 |
| `eslint` | `^9` | 9.39.4 |
| `eslint-config-next` | `16.2.2` | 16.2.2 |
| `next` | `16.2.2` | 16.2.2 |
| `react` | `19.2.4` | 19.2.4 |
| `react-dom` | `19.2.4` | 19.2.4 |
| `tailwindcss` | `^4` | 4.2.2 |
| `typescript` | `^5` | 5.9.3 |
| `vitest` | `^5.0.5` | 5.0.5 |

**Not included, on purpose:**
- `package-lock.json` (npm creates a new one on install), `next-env.d.ts` (Next generates it), `src/app/favicon.ico` (binary; Next's default icon or any `.ico` works), and the unused Next sample SVGs in `public/`.
- The IOsense **recordings** (`Chamber 1.txt`, `contacts.txt`, `Test_Plan.txt` …). They contain a live bearer token and real names, emails and phone numbers. Their useful content (endpoints, response shapes, column meanings, counts) is summarised in `iosense.md`. If you need them again, get them from whoever recorded them and keep them out of git.
- The old `backend/` Express mock, which the dashboard no longer uses.

## 3. What was done, in order

1. **Ran the Next.js template** behind nginx: `manpower-visibility.iocompute.ai` → port 8425 (and `lgworkloadvisibility.iocompute.ai` → port 7550, later used for the preview). Fixed Turbopack picking the wrong workspace root (`turbopack.root` in `next.config.ts`).
2. **Built the UI on mock data first**: summary figures, one card per inspector, a status breakdown, and a ClickUp-style task board per person (click a card; one column per status; slim scrollbars; status badge on every task).
3. **Analysed LG's IOsense recordings** (browser "Copy as cURL" captures) with secrets masked, and recorded the findings in `iosense.md`: which calls exist, their response shapes, the RTMS tables, contact data quality, how well typed inspector names match contacts, and that stored statuses lag reality.
4. **Replaced the mock with real IOsense integration**, reusing the Chamber Utilisation dashboard's patterns (SSO exchange, tolerant field readers, LG's status rule, static export, `serve.mjs` + LG package):
   - `src/auth/session.ts`: SSO token from `#sso=` / `?sso=` → session in sessionStorage only. **No sign-in form** (removed at the user's request); without a token the page explains how to open it.
   - `src/services/iosense/`: read-only calls (contacts, custom columns, paged test logs) with time limits and expired-session detection. Never calls a write endpoint (a unit test checks this).
   - `src/lib/`: people from contacts (domain filter, merge by shared email, Department → jobTitle → "Not set"), inspector matching (email → alias → full name → unique first name; **never guesses**), LG's status rule, coverage utilization, and the per-person roll-up.
   - Settings in `public/dashboard-config.json`, read at runtime so LG can edit them without a rebuild.
5. **Tests**: 27 unit tests (Vitest) and 9 end-to-end tests (Playwright) against a stand-in IOsense API with made-up people (`src/tests/`).
6. **Preview server** (`scripts/preview-mock.mjs`) for clicking through outside LG; **LG package** and **deployment guide** (`DEPLOY-LG.md`).

## 4. Decisions (agreed with the user)

| Topic | Decision |
|---|---|
| Designation | Department, else jobTitle, else "Not set"; overridable in config; the filter is labelled "Department". |
| Active inspector | Tied to at least one test overlapping the selected range. |
| Total inspectors | Active, plus contacts whose Department is in `people.inspectorDepartments` (empty by default). |
| Utilization | Coverage: union of the person's test spans within the range ÷ the range's hours, labelled "time with tests running". One function (`src/lib/utilization.ts`) so an effort-based version can replace it. |
| Average utilization | Mean over active inspectors. |
| Statuses | Scheduled, In Progress, Completed only, by LG's rule (stored "Completed", or end date passed → Completed). Not Started, Downtime, Cancelled hidden until LG defines them; config-driven (`statuses`). |
| Approvals | No credit in v1; tests only. |
| Bench tests | `Non_Chamber_Tests` included; if it fails, a notice names it and the rest loads. |
| App | Separate static app on port 8425, deployed like Chamber Utilisation; sign-in only via `#sso=` in the address. Port 8425 must be opened on LG's firewall. |
| Task board | A column per status, newest first, "Show more" per column, each test links to its chamber's IOsense page. |
| Name matching | "Unmatched names" notice always visible (raw value + test count); `people.aliases` empty until LG fills it. |

Still open with LG: the `inspectorDepartments` list; what Not Started, Downtime and Cancelled mean; whether an effort-based utilization is wanted.

## 5. Security notes

- **Never commit** the IOsense recordings, tokens or passwords. Users sign in with their own SSO token; the session lives in sessionStorage only.
- The project `CLAUDE.md` says to keep a username and password in `.env`. That conflicts with this design and with LG's brief; nothing secret is stored anywhere, and that line should be updated.
- The **old repository's git remote contained a GitHub personal access token** in its URL. Have it revoked. In the new repository, use a credential helper or a deploy key, never a token in the remote URL. Make the new repository **private**: `iosense.md` and `DEPLOY-LG.md` describe LG's internal network.

## 6. Files

Each file below is written to the path in its heading. Paths are relative to the repository root.

### `.gitignore`

`````
# Dependencies
    node_modules/
    /.pnp
    .pnp.js
    .yarn/cache
    .yarn/unplugged
    .yarn/build-state.yml
    .yarn/install-state.gz
    .pnp.*

    # Testing
    /coverage
    *.lcov

    # Next.js
    /.next/
    /out/

    # Production
    /build
    /dist

    # Environment variables
    .env*
    !.env.example

    # Debug
    npm-debug.log*
    yarn-debug.log*
    yarn-error.log*
    .pnpm-debug.log*

    # Local env files
    .env.local
    .env.development.local
    .env.test.local
    .env.production.local

    # Vercel
    .vercel

    # TypeScript
    *.tsbuildinfo
    next-env.d.ts

    # IDE
    .vscode/
    .idea/
    *.swp
    *.swo
    *~

    # OS
    .DS_Store
    .DS_Store?
    ._*
    .Spotlight-V100
    .Trashes
    ehthumbs.db
    Thumbs.db

    # Logs
    logs
    *.log

    # Runtime data
    pids
    *.pid
    *.seed
    *.pid.lock

    # Optional npm cache directory
    .npm

    # Optional eslint cache
    .eslintcache

    # Microbundle cache
    .rpt2_cache/
    .rts2_cache_cjs/
    .rts2_cache_es/
    .rts2_cache_umd/

    # Optional REPL history
    .node_repl_history

    # Output of 'npm pack'
    *.tgz

    # Yarn Integrity file
    .yarn-integrity

    # parcel-bundler cache (https://parceljs.org/)
    .cache
    .parcel-cache

    # Storybook build outputs
    .out
    .storybook-out

    # Temporary folders
    tmp/
    temp/
# IOsense recordings: contain a live bearer token and personal data. Never commit.
/*.txt
/*.csv
/*.har
`````

### `CLAUDE.md`

`````markdown
# LG Manpower Visibility Dashboard - AI Assistant Guide

    ## Project: This project is for LG RTMS 3.0
    Framework: react | Template: nextjs

    ## MCP Tools (REQUIRED)

    ### IOsense SDK MCP
    - **ALWAYS use real IOsense data, never mock**
    - Login page → get accessToken → store in session
    - Use .env for username/password
    - Track API functionID calls in `iosense.md` file
    - Data types: devices (influx), assets, insights (bruce), enms, events

    ### Figma MCP  
    - If Figma link provided → use Figma MCP
    - Create dynamic apps, not static
    - Connect to IOsense SDK APIs

    ### Playwright SDK
    **Before claiming "working":**
    - [ ] Playwright test passes
    - [ ] Screenshots taken  
    - [ ] Console errors fixed
    - [ ] Real IOsense data confirmed
    - [ ] End-to-end test complete

    ## Code Rules
    1. **Modular code** - separate components
    2. **No hardcoded secrets** - use .env
    3. **Authentication first** - login before features
    4. **Error handling** - try/catch everything
    5. **Update iosense.md** - track API resource IDs

    ## File Structure
    ```
    src/
    ├── components/     # UI components
    ├── services/       # IOsense SDK calls
    ├── auth/          # Login/token management
    └── tests/         # Playwright tests
    iosense.md         # API tracking
    .env.example       # Config template
    ```

    ## AI Instructions
    - IOsense SDK > mock data (always)
    - Implement login first
    - Use Figma MCP when links provided
    - Run Playwright before saying "done"
    - Keep code modular and secure
    - Document API functionID calls in iosense.md

    ---
    *Build robust apps with IOsense platform integration*
    
`````

### `README.md`

`````markdown
# Manpower Visibility dashboard (LG reliability lab)

Shows who in LG's reliability lab is running which tests, and how much of each person's time has tests running. It reads LG's own IOsense data live in the browser, signing in with an IOsense SSO token in its address (`#sso=<token>`). There is no backend and no built-in data.

- **Data and rules:** [iosense.md](iosense.md) records every IOsense call, the response shapes, the matching and status rules, and the decisions behind them.
- **Deployment:** [DEPLOY-LG.md](DEPLOY-LG.md) covers installing on LG's server (port 8425), the settings in `dashboard-config.json`, and troubleshooting.

IOsense runs inside LG's network (`http://10.102.120.46:3002`), so the dashboard only shows data when opened from an LG PC. Anywhere else it stops at the "open with an SSO token" message.

## Layout

```
frontend/
  public/dashboard-config.json   site settings: IOsense address, devices, people, statuses (no secrets)
  scripts/                       serve-static.mjs (web server), package-lg.mjs (LG package)
  src/
    app/                         Next.js page (static export)
    auth/session.ts              SSO sign-in from #sso= / ?sso= in the address, session in sessionStorage
    services/iosense/            read-only IOsense calls: test logs, contacts
    services/workforceService.ts loads a date range and builds the view
    lib/                         people + name matching, status rule, utilization, config
    components/                  dashboard, cards, task board, filters, notices
    tests/                       Playwright tests against a stand-in IOsense API
```

`backend/` is an earlier Express mock and is not used.

## Develop

Needs Node.js 20.9 or newer.

```bash
cd frontend
npm install
npm run dev               # http://localhost:8425 (no data outside LG's network)
npm test                  # unit tests (Vitest)
npm run build && npm run test:e2e   # end-to-end tests (Playwright) on the static build
npm run package:lg        # release/manpower-visibility-lg.tar.gz for LG
```

## Try it outside LG (made-up data)

`npm run build && npm run preview` serves the built dashboard on port 7550 together with a stand-in IOsense API that has made-up people and tests around today (`scripts/preview-mock.mjs`, never shipped to LG). Open `http://localhost:7550/#sso=demo`; on this server it is at https://lgworkloadvisibility.iocompute.ai/#sso=demo. Any token works except `bad`, which shows a refused token. `FAIL_DEVICES=Non_Chamber_Tests npm run preview` shows what happens when a device doesn't answer. After changing code, rebuild and restart the preview.

The preview checks the screens and the rules, not LG's real data: the real sign-in, contact list and name matching can only be checked inside LG's network.

The recordings of LG's IOsense (`/*.txt` in the repo root) contain a live token and personal data. They are git-ignored: never commit them, and never copy real names, emails or phone numbers into tests or fixtures.
`````

### `DEPLOY-LG.md`

`````markdown
# Manpower Visibility dashboard: deploying inside LG's network

The dashboard is a folder of static web files. A small web server inside LG sends those files to each user's browser. The browser then reads data directly from IOsense, using that user's own IOsense sign-in.

```
LG user's browser ── loads the page ──▶ dashboard server, port 8425         (this package)
        │
        └────────── reads test logs ──▶ IOsense API, http://10.102.120.46:3002   (read-only)
                    and contacts
```

The server stores no data, passwords or tokens, and never connects to IOsense itself. It is installed the same way as the Chamber Utilisation dashboard (port 8424) and can run on the same machine.

## What you need

- **A machine inside LG's network** that LG users' PCs can reach. The IOsense server (10.102.120.46) works.
- **Node.js 18 or newer** on that machine (check with `node -v`). There is nothing to install with npm and no internet access is needed. If the machine has no Node.js, see [Without Node.js](#without-nodejs).
- **TCP port 8425 open** from users' PCs to that machine, as was done for 8424. See step 5.
- **Access to IOsense from users' PCs.** If IOsense opens for a user at http://10.102.120.46, the dashboard can read its data on that PC.

## Install

The package is `manpower-visibility-lg.tar.gz`. It contains `site/` (the dashboard), `serve.mjs` (the web server), this guide and `BUILD.txt` (the build date).

1. **Copy it to the server.** Run this on the PC you use to SSH into LG; Windows 10 and later include `scp` and `tar`:
   ```sh
   scp manpower-visibility-lg.tar.gz <user>@<server>:~
   ```
2. **Unpack it and start it** on the server:
   ```sh
   tar -xzf ~/manpower-visibility-lg.tar.gz -C ~
   node ~/manpower-visibility-lg/serve.mjs
   ```
   It prints the address, for example `http://10.102.120.46:8425/`. Press Ctrl+C to stop it.
3. **Check it from an LG PC.** Open `http://<server>:8425/`. A card saying **Open this dashboard with an IOsense SSO token** should appear.
4. **Keep it running** after you log out and after a reboot, with one of these:
   - **pm2** (if `pm2 -v` works):
     ```sh
     pm2 start ~/manpower-visibility-lg/serve.mjs --name manpower-visibility
     pm2 save
     ```
     Run `pm2 startup` once and follow the command it prints, so that pm2 starts again at boot. If Chamber Utilisation already runs under pm2, this step was done for it.
   - **systemd** (needs sudo). Create `/etc/systemd/system/manpower-visibility.service`, using the path that `which node` prints:
     ```ini
     [Unit]
     Description=Manpower Visibility dashboard
     After=network.target

     [Service]
     User=<user>
     ExecStart=/usr/bin/node /home/<user>/manpower-visibility-lg/serve.mjs
     Restart=always

     [Install]
     WantedBy=multi-user.target
     ```
     Then run `sudo systemctl daemon-reload && sudo systemctl enable --now manpower-visibility`.
   - **A Windows server**: create a Task Scheduler task that runs `node C:\manpower-visibility-lg\serve.mjs` at startup.
5. **Open port 8425** on the server's firewall, as was done for 8424:
   - Ubuntu: `sudo ufw allow 8425/tcp`
   - RHEL or CentOS: `sudo firewall-cmd --permanent --add-port=8425/tcp && sudo firewall-cmd --reload`
   - Windows: `netsh advfirewall firewall add rule name="Manpower Visibility" dir=in action=allow protocol=TCP localport=8425`
   - Any firewall between the offices and the server is managed by LG IT.

To use a different port, start the server with `PORT=<port> node serve.mjs`.

## Signing in

There is no sign-in form. The dashboard signs in from an IOsense SSO token in its address:

```
http://<server>:8425/#sso=<SSO token>
```

1. In IOsense, go to **Profile → Generate Token** and copy the **SSO token**.
2. Open the address above with the token at the end. Adding it to the address of an already open dashboard tab works too.

After sign-in, the page shows the green **IOsense live** badge and one card per person with tests in the selected range (Today by default). The dashboard removes the token from the address bar straight away.

- **Links from IOsense** should use this form, so users coming from IOsense are signed in directly.
- **`?sso=<SSO token>` also works**, but prefer `#sso=`: the part after `#` is never sent to a web server, so it can't end up in a server log.
- **An SSO token works only once.** Each new sign-in needs a new token.
- **The session belongs to one browser tab.** Closing the tab, or pressing **Sign out**, ends it.
- **Without a token**, or when the session has expired, the page explains how to open it with one and links to IOsense.

## What the figures mean

| Figure | Definition |
|---|---|
| **Active Inspectors** | People tied to at least one test that overlaps the selected range. |
| **Total Inspectors** | Active inspectors, plus members of the departments listed in `people.inspectorDepartments` who have no tests in the range. |
| **Utilization** ("time with tests running") | Hours in the range during which the person has at least one test running, divided by the range's hours (24 per day). Parallel tests count once, so it never exceeds 100%. A test's length is chamber time, not the person's working time. |
| **Average Utilization** | The mean over active inspectors. |
| **Statuses** | Scheduled (starts after now), In Progress (running now), Completed (stored as Completed, or its end date has passed), as on LG's chamber pages. |

## Settings (no rebuild needed)

The settings are in `site/dashboard-config.json`. To change a setting, edit the file, save it and reload the page; no restart is needed. Every browser downloads this file, so **never put a password or token in it**.

| Key | Meaning |
|---|---|
| `iosenseApiUrl` | The IOsense API address, as users' browsers reach it. |
| `iosenseOrganisation` | The IOsense web address. It is sent as the `organisation` header, and the **Open IOsense** link points to it. |
| `chamberPageUrl` | A device's IOsense page; `{devID}` becomes its device ID. Each test on a task board links to it. Set it to `""` to hide the links. |
| `devices` | The devices whose test logs are read, with their display names: the 12 chambers and `Non_Chamber_Tests` (bench tests). If one doesn't answer, the page names it in a notice and shows the rest. |
| `people.includeEmailDomains` | Only contacts with an email in these domains are people on the dashboard (default `lge.com`, `lgepartner.com`), which leaves out Faclon staff and test accounts. |
| `people.excludeContactIds` | Contact IDs to leave out anyway, e.g. a test account with an LG address. |
| `people.aliases` | Fixes for **Unmatched names**: `"<name as typed in the test log>": "<contact ID>"`. See below. |
| `people.departments` | Department overrides: `"<contact ID>": "<department>"`. Otherwise the IOsense contact's Department is used, then its job title, then "Not set". |
| `people.inspectorDepartments` | Departments whose members count in **Total Inspectors** even with no tests in the range, e.g. `["QA Lab", "Engineer"]`. Empty by default, so only people with tests are counted. |
| `statuses` | Statuses shown on cards and task boards: `scheduled`, `inProgress`, `completed`. Not Started, Downtime and Cancelled have no source in IOsense yet; they need a code change before they can be listed here. |
| `taskBoard.pageSize` | Tests shown per status column before **Show more** (default 10). |

### Fixing unmatched names

Inspectors are typed by hand in LG's test form, so a value may not match any IOsense contact, or may match more than one (for example a first name two people share). The dashboard never guesses: such tests are on no card, and the **Unmatched names** notice lists each value with its test count.

To fix one:
1. Find the person's **contact ID**. It is shown under their name on their task board, or in IOsense's contact list.
2. Add the value, exactly as listed, to `people.aliases`:
   ```json
   "people": {
     "aliases": { "Neha": "<contact ID>" }
   }
   ```
3. Save and reload the page. The value disappears from the notice and its tests join that person's card.

## Use http, not https

The IOsense API runs on plain http, and browsers block an https page from calling an http API ("mixed content"). Serve the dashboard over http, the same way IOsense itself is served. If IOsense moves to https, serve the dashboard over https too and update `iosenseApiUrl`.

The dashboard must sit at the root of its address, for example `http://<server>:8425/`. A sub-path such as `http://10.102.120.46/manpower/` needs a different build.

## Without Node.js

Any web server can host the `site` folder:

- **nginx**:
  ```nginx
  server {
    listen 8425;
    root /home/<user>/manpower-visibility-lg/site;
    location /_next/static/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
    location / { add_header Cache-Control "no-cache"; try_files $uri $uri.html $uri/ =404; }
    error_page 404 /404.html;
  }
  ```
- **Python 3**, for a quick trial: `python3 -m http.server 8425 --directory ~/manpower-visibility-lg/site`

## Updating to a new version

Copy the new `manpower-visibility-lg.tar.gz` to the server as in step 1, then run:

```sh
cp ~/manpower-visibility-lg/site/dashboard-config.json ~/manpower-config.backup.json
rm -rf ~/manpower-visibility-lg/site
tar -xzf ~/manpower-visibility-lg.tar.gz -C ~
# Keep your settings (aliases, departments …):
cp ~/manpower-config.backup.json ~/manpower-visibility-lg/site/dashboard-config.json
pm2 restart manpower-visibility        # or: sudo systemctl restart manpower-visibility
```

Users see the new version the next time they reload the page.

## Troubleshooting

| What you see | What to do |
|---|---|
| The page doesn't open | On the server, run `curl -I http://localhost:8425/`. If it shows `200 OK`, a firewall is blocking port 8425 between the PC and the server (step 5). If not, the server isn't running: check `pm2 logs manpower-visibility` or `journalctl -u manpower-visibility`. |
| `Port 8425 is already in use` | Another program is using the port. Start on another one with `PORT=<port> node serve.mjs` and use that port in links. |
| "Could not reach IOsense at http://10.102.120.46:3002" | This PC can't reach the IOsense API. Check that IOsense opens on this PC, and that the dashboard address starts with `http://`, not `https://`. |
| "SSO token was not accepted" | The token in the address has already been used or has expired. Generate a new one. |
| "Your IOsense session has expired" | Generate a new SSO token and open the dashboard with it at the end of the address (`#sso=<token>`). |
| "Chamber … could not be loaded" or "Bench tests could not be loaded" | IOsense didn't answer for that device. The other devices still show. Press **Refresh** to try again. |
| A person is missing | Their tests may be under **Unmatched names** (add an alias), their email may be outside `people.includeEmailDomains`, or they have no tests in the range and their department isn't in `people.inspectorDepartments`. |
| The old version still shows after an update | Reload with Ctrl+F5. |

## What the dashboard calls in IOsense

All calls are read-only. The dashboard never writes to IOsense.

| Call | Purpose |
|---|---|
| `GET /api/retrieve-sso-token/{ssoToken}` | Sign-in: exchanges the SSO token for a session |
| `GET /api/account/contact` | The contact list: people, emails and departments |
| `GET /api/account/contact/customColumns` | Finds the Department column |
| `PUT /api/account/LGEC/testLogs/{page}/{limit}` | Each device's test logs for the selected range |

## Installing from git instead

If the server can reach GitHub, the npm registry and Google Fonts (the build downloads the dashboard's font), it can build the dashboard itself. This needs **Node.js 20.9 or newer** (`nvm use 22`).

```sh
git clone <repository> ~/manpower-visibility
cd ~/manpower-visibility/frontend
npm ci
npm run package:lg
pm2 start release/manpower-visibility-lg/serve.mjs --name manpower-visibility
pm2 save
```

To update: `cd ~/manpower-visibility && git pull && cd frontend && npm ci && npm run package:lg && pm2 restart manpower-visibility`. Keep site settings in `frontend/public/dashboard-config.json` in the repository so that they survive updates.

## Building the package (Faclon)

In `frontend/`, run `npm test` and `npm run build && npm run test:e2e`, then `npm run package:lg`. It writes `release/manpower-visibility-lg/` and `release/manpower-visibility-lg.tar.gz`.
`````

### `iosense.md`

`````markdown
# IOsense integration record: Manpower Visibility (LG reliability lab)

What this dashboard reads from LG's IOsense, how, and why. Evidence comes from browser recordings of LG's own IOsense pages made 29 Oct – 2 Nov 2026. The recordings (`/*.txt` in the repo root) contain a live bearer token and people's names, emails and phone numbers. They are git-ignored and must never be committed, printed or copied into fixtures. Nothing in this file is personal data.

Companion brief: `MANPOWER-VISIBILITY-BRIEF.md` (kept with the Chamber Utilisation project). Where the recordings disagree with the brief, this file wins and says so.

## 1. Connection

| Item | Value |
|---|---|
| API base | `http://10.102.120.46:3002` (LG network only; not reachable from the iocompute.ai servers) |
| IOsense web app | `http://10.102.120.46` |
| Headers on every call | `Authorization: Bearer <session>`, `organisation: http://10.102.120.46`, `ngsw-bypass: true`, `Content-Type: application/json` |
| CORS | `Access-Control-Allow-Origin: *`, methods `GET, PUT, POST, DELETE` |
| Sign-in | `GET /api/retrieve-sso-token/{sso}` exchanges the IOsense SSO token from the dashboard's address (`#sso=<token>`, or `?sso=`; there is no sign-in form) for a session (`{success, token: "Bearer …"}`). The session is kept in sessionStorage only (`src/auth/session.ts`). Not in these recordings; taken from the Chamber Utilisation app (`auth.ts`). |
| Expired session | Often HTTP 200 with `{"success":false,"errors":["Invalid Authorization Bearer! …"]}`. Treat it and 401/403 as "sign in again". |

The site must be served over **http** from inside LG's network: an https page cannot call the http API.

## 2. Calls

| # | Call | Use | Status |
|---|---|---|---|
| 1 | `PUT /api/account/LGEC/testLogs/{page}/{limit}` | Every test: who, what, where, when | **Used** (`services/iosense/testLogs.ts`) |
| 2 | `GET /api/account/contact` | People, emails, Department | **Used** (`services/iosense/contacts.ts`) |
| 3 | `GET /api/account/contact/customColumns` | Finds the Department column key and choices | **Used** (`services/iosense/contacts.ts`) |
| 4 | `GET /api/account/devices?projection=devID,devName&getCompressData=false` | Device display names | Not used: names are in `dashboard-config.json` |
| 5 | `PUT /api/account/table/getRows3` | RTMS tables: plans, approvals, results | Not used in v1 (no approval credit) |
| 6 | `PUT /api/account/deviceData/lastDP` | Latest chamber readings (Runtime flag) | Not used (a possible future "Downtime") |
| 7 | `PUT /api/account/devices/{page}/{limit}` | Device list with column names (`sensors[]`) | Development only, to read table column names |
| 8 | `PUT /api/account/LGEC/runTimeDownTime` | Chamber run/down totals | **Avoid**: computed on request, slow |
| 9 | `PUT /api/account/LGEC/updateTestLogs` | Saves a test log | **Never call** (write). Appears only because LG's app saved a test during recording. |
| – | `userEntity/fetch`, `version/1.0.2`, `details`, `profile/quota`, `subuser/getMasterUserList`, `notif/all/0/50`, `deviceData/lastDataPoints`, `dynamicFilter/fetchAll` | IOsense app chrome | Not needed |

### 2.1 Test logs (core)

- **Request:** `PUT /api/account/LGEC/testLogs/{page}/{limit}`, body `{"startTime": ISO, "endTime": ISO, "devID": "<device>", "search": {}}`. LG's pages use limits of 50 and 100; use 100.
- **Response:** `{success, data: {totalCount, data: [row, …]}}`. Fetch page 1, then pages 2…⌈totalCount/100⌉.
- **Window semantics: returns tests that overlap the window** (verified: every one of 192 rows overlapped its request window; some started before it).
- **Call once per device**, all 13 devices in §3.

| Field | Filled (of 192) | Notes |
|---|---|---|
| `_id` | 192 | Row ID |
| `devID` | 192 | Device the test ran on |
| `inspector` | 192 | **Free text** typed in LG's form: full name (85 rows), single word (68), email (39). 10 distinct values. Map to people with §5. |
| `testName` | 192 | 93 distinct; e.g. "THB Test", "Thermal Shock Test" |
| `startDateTime`, `endDateTime` | 192 | ISO. Spans: median 24 h, max 1,320 h (55 days); 89 of 192 longer than a day |
| `status` | 192 | Stored `Completed` (118), `Not Started` (66), `In Progress` (8). **Lags reality**: see §4 |
| `testType` | 192 | `Reliability` (153), `testPlan` (27), `MP` (12). The brief lists only two; `testPlan` is new. |
| `productCategory`, `categoryId` | 192 | 6 categories, e.g. "AC - Air Conditioner", "REF - Refrigerator", "WashingMachine" |
| `partName`, `partNumber`, `supplierName` | 192 / 191 / 192 | Part details; trim whitespace |
| `rndTesting` | 192 | `True` / `False` |
| `sampleQuantityTested` | 192 | |
| `sampleQuantityDestroyed` | 94 | Sometimes negative (`-2`): treat as data error |
| `planId` | 180 | Links to `Test_Plan.D0` (§2.3). Format `LG_REL_<CATEGORY>_<n>` |
| `itemId` | 180 | Links to `Test_Item.D0`. Format `LG_<planId>_<n>` |
| `plannedDuration` | 39 | Hours; mostly null. Use `end − start` instead. |
| `tableRowLogId` | 126 | Purpose unknown; not used |
| `createdAt`, `alerDetails`, `__v` | 192 | Not used |

### 2.2 Contacts (core)

- **`GET /api/account/contact`** → `{success, data: [contact, …]}`. 117 contacts in one response, no paging.
- **Fields:** `_id`, `name.first`, `name.last`, `emails[]` (plain strings, mixed case), `customColumnValues`, `jobTitle`, `organisation`, `timeCreated`, `added_by`, plus `mobiles`, `gender`, `tags`, `notes`, `star`, `profilePicUrl` which **must not be used or stored** (`mobiles` holds phone numbers).
- **`GET /api/account/contact/customColumns`** → `{success, data: [column, …]}`. Find `columnName == "Department"` and read its `columnKey` (`custom_department_<uuid>`; look it up, never hard-code). Choices on 2 Nov 2026: QA Lab, TL Lab, Engineer, HOD, Admin, RAC, REF, REF R&D, WA QA Member. One choice starts with an invisible U+2060: strip zero-width characters before comparing or showing.

Evidence after applying the rules in §5:

| Step | Result |
|---|---|
| All contacts | 117 |
| With an `lge.com` / `lgepartner.com` email | 105 |
| People after merging contacts that share an email | 104 |
| Department set | 51 of 104: REF R&D 30, Engineer 9, QA Lab 6, WA QA Member 2, Admin 1, RAC 1, REF 1, HOD 1. **53 not set.** |
| `jobTitle` set | 3 |
| People sharing a first name with someone else | 27 of 104 |

### 2.3 RTMS tables (optional)

- **Request:** `PUT /api/account/table/getRows3`, body `{"devID": "<table>", "limit": 200, "page": n, "rawData": true, "exactMatch": false}`.
- **Response:** `{success, data: {totalCount, rows: [{_id, devID, createdAt, data: {D0: …, D1: …}}]}}`. Columns are inside `data`. `createdAt` is when the row was written.
- Column names below come from the device list (`sensors[].sensorId → sensorName`). Only page 1 (newest 25 rows) of each table was recorded.

| Table | Rows (totalCount) | Key columns |
|---|---|---|
| `Test_Plan` | 845 | D0 Test Plan ID · D2 Test Plan Name · D4 Part Name · D5 Part Number · D6 Supplier Name · D7 Uploaded Date (epoch ms) · D8 Uploaded By · D9 Base Part · D10 Change Point · D11 No. of Test · D12 No. of Sample · **D13 Status** · **D14 Current Stage Label** · **D19 Stages JSON** · D20 Operator Email · D21 Requester · D22 Watchers (email list) · D23 Model. D1 File Link, D3 Test Purpose (empty). |
| `Test_Plan_Approval` | 1,712 | D0 Test Plan ID · D1 Stage Label · D2 Approver Remarks · **D3 Approval Status** · **D4 Approver Email** · D5 sequence (`NNN-YYYYMMDD`) |
| `Test_Item` | 4,432 | D0 Test Item ID · D1 Test Plan ID · D2 Category · D3 Test Type · D4 Test Item Name · D5 Test Method · D6 Standard · D7 Sample Quantity |
| `Result_Upload` | 1,348 | D0 Test Item ID · D1 Test Plan ID · D2 Test Item Name · D5 Sample Quantity · D6 Images · D7 Remarks · D28 Submission ID · **D29 Submitted By (email)** |
| `Result_Plan` | 363 | D0 Result ID · D1 Test Plan ID · D2 Report Link · D3 Request By User · D4 Requested Time · **D6 Current Stage Label** · **D7 Approvers JSON** · D8 Requester Email · D10–D13 part, supplier, plan name |
| `Result_Plan_Approval` | 1,158 | D0 Result ID · D1 Stage Label · D2 Remarks · **D3 Approval Status** · **D4 Approver Email** · D5 sequence |

- **Stages / Approvers JSON:** `{"<stage label>": [{"email", "name"}], …}`. Plan stages seen: Lab PIC, Product Incharge (also spelled "Product incharge"), RAC PL, REF PL, R&D TL, Engineer. Result stages: Lab Incharge, HOD, QA HOD, REF PL, RAC PL, Product Incharge. Compare stage labels case-insensitively.
- **Plan status (D13) values seen:** "Test plan Under approval", "Test Plan Under Approval : <stage>". **No cancelled or rejected value appears** in the recorded rows, and the approval tables show only `APPROVED`. Whether LG records cancellations at all is unknown.
- **People in these tables are identified by email.** Every approver, operator and result submitter email in the recorded rows matches a contact (25/25 per table), so approvals and result uploads can be credited to people reliably.

### 2.4 Chamber state (optional)

- **`PUT /api/account/deviceData/lastDP`**, body `{"devID": "<chamber>", "sensors": ["D20", "D19", …]}` → `{success, data: {devID, data: {"D20": {time, value} | [] , …}}}`. `D20` = Runtime flag (`"1"` running), `D19` = Downtime. An empty array means no reading.
- **Freshness is uneven:** Chamber 1 reported minutes before recording (Runtime `"1"`); Chamber 11's readings stopped in January 2026; Chamber 12 reports temperatures but no Runtime flag. Always check `time`, and treat old readings as "no signal".
- **`runTimeDownTime`** returns `{runTime, downTime}`, probably seconds (unverified). It returned 0/0 for most windows and is slow; do not use it.

## 3. Devices

26 devices exist. The dashboard reads test logs from these 13 (all type `LG_ENV_CHMBR_TST`, same 32 columns). Display names follow LG's Overview dashboard and Chamber Utilisation ("Chamber 01"); IOsense's own device names drop the zero ("Chamber 1"), and Chamber Utilisation records that LGPLC_J1 / LGPLC_E1 have swapped tags in IOsense, so the Overview names are used.

| devID | Name | devID | Name |
|---|---|---|---|
| LGPLC_J1 | Chamber 01 | LGPLC_L1 | Chamber 11 |
| LGPLC_K1 | Chamber 04 | LGPLC_A1 | Chamber 12 |
| LGPLC_H1 | Chamber 05 | LGPLC_G1 | Chamber B |
| LGPLC_E1 | Chamber 07 | LGPLC_D1 | Chamber C |
| LGPLC_N1 | Chamber 08 | LGPLC_B1 | Chamber D |
| LGPLC_M1 | Chamber 09 | LGPLC_C1 | Chamber F |
| **Non_Chamber_Tests** | Bench tests | | |

- **`Non_Chamber_Tests` answers `testLogs`:** 518 tests from 1 Aug to 29 Oct 2026, more than any chamber. It is included; if it fails, the page names it in a notice and shows the rest.
- The other 13 devices are the 6 RTMS tables (`CUSTOM_TABLE03`) and 7 `Dummy_Chamber_0x` devices (`CUSTOM_SECTIONS_01`), which are not real chambers. Ignored.
- Device page link (each test on a task board): `http://10.102.120.46/devices/lg_env_chmbr_tst?devID={devID}`.

## 4. Status rule

LG's own rule, copied from Chamber Utilisation (`adapter.ts`, `toTestRun`). Stored status lags reality, so dates decide:

| Card status | Rule |
|---|---|
| Completed | stored `Completed`, or `end ≤ now` |
| In Progress | `start ≤ now < end`, not stored `Completed` |
| Scheduled | `start > now` |

Evidence (as of 31 Oct 2026): all 66 rows stored "Not Started" had already ended (→ Completed), and 7 of 8 stored "In Progress" had ended (→ Completed).

**Not available from the data:** Not Started, Cancelled, Downtime. They are defined in `src/lib/status.ts` but not shown: adding one needs a rule in `classifyTest()`, its key in `SUPPORTED_STATUSES`, and its key in `statuses` in `dashboard-config.json`.

## 5. People and matching rules

1. **Build people from contacts:** keep contacts with an email in `people.includeEmailDomains`, drop `people.excludeContactIds`, merge contacts that share any email (lower-cased). Display name = `first + " " + last`, trimmed, spaces collapsed. Department = Department column, else `jobTitle`, else "Not set"; overridable per contact.
2. **Normalise** every value before comparing: trim, collapse spaces, lower-case, strip zero-width characters.
3. **Match each test's `inspector`** in order: (1) email equals any of a person's emails; (2) `people.aliases`; (3) exact full name; (4) first name matching exactly one person's first word.
4. **Never guess.** No match, or more than one, is *unmatched*: listed in a notice with its test count, never dropped, never assigned to the first candidate.

Evidence on the recorded rows (no aliases yet): of 10 distinct inspector values, **5 matched by email (39 tests), 4 by full name (149 tests), 1 unmatched (4 tests)**. Step 4 was not needed, but 27 of 104 people share a first name, so expect it to be ambiguous whenever it is.

## 6. `dashboard-config.json`

Read at runtime from the site root (`frontend/public/dashboard-config.json`, `src/lib/runtimeConfig.ts`), so LG can change it without a rebuild. Missing or malformed keys fall back to the defaults below. Never put a token or password in it.

```json
{
  "iosenseApiUrl": "http://10.102.120.46:3002",
  "iosenseOrganisation": "http://10.102.120.46",
  "chamberPageUrl": "http://10.102.120.46/devices/lg_env_chmbr_tst?devID={devID}",
  "devices": [{ "devID": "LGPLC_J1", "name": "Chamber 01" }, "… all 13 from §3 …"],
  "people": {
    "includeEmailDomains": ["lge.com", "lgepartner.com"],
    "excludeContactIds": [],
    "aliases": {},
    "departments": {},
    "inspectorDepartments": []
  },
  "statuses": ["scheduled", "inProgress", "completed"],
  "utilization": { "mode": "coverage" },
  "taskBoard": { "pageSize": 10 }
}
```

| Setting | Meaning |
|---|---|
| `people.aliases` | `"<raw inspector value>": "<contact id>"`, maintained by LG from the Unmatched names notice. A contact ID of a merged record works too. |
| `people.departments` | `"<contact id>": "<department>"` overrides |
| `people.inspectorDepartments` | Departments counted in Total Inspectors even with no tests in the range. Empty = only people with tests. |
| `statuses` | Statuses to show; only those `classifyTest()` supports are used |
| `utilization.mode` | Only `coverage` exists; the formula is `utilization()` in `src/lib/utilization.ts` |
| `taskBoard.pageSize` | Tests per status column before "Show more" |

## 7. Decisions (2 Nov 2026)

| Topic | Decision |
|---|---|
| Designation | Department, else `jobTitle`, else "Not set"; overridable in config. The filter is labelled "Department". |
| Active inspector | Tied to at least one test overlapping the selected range. |
| Total inspectors | Active, plus contacts whose Department is in `people.inspectorDepartments` (empty until LG gives the list). |
| Average utilization | Mean over active inspectors. |
| Utilization | Coverage: union of the person's test spans within the range ÷ the range's hours, labelled "time with tests running". One function, so Effort can replace it. |
| Statuses | Scheduled, In Progress, Completed only (rule in §4). Not Started, Downtime and Cancelled stay hidden until LG defines them; config-driven. |
| "N Active Tests" | Tests In Progress now, among those overlapping the range. |
| Approvals | No credit in v1; tests only. RTMS tables (§2.3) not called. |
| Bench tests | Included; a failure becomes a notice and the rest loads. |
| App | Separate static app on port 8425, packaged and deployed like Chamber Utilisation (`DEPLOY-LG.md`). Sign-in only from `#sso=` (or `?sso=`) in the address; no sign-in form. Port 8425 must be opened on LG's server firewall. |
| Task board | A column per status, newest first, "Show more" paging per column; each test links to its device page. |
| Name matching | Unmatched names notice always visible (raw value + test count); `people.aliases` empty; never guess. |

Still open with LG: the `inspectorDepartments` list; what Not Started, Downtime and Cancelled mean and where they are recorded; whether an Effort-based utilization is wanted later.

## 8. Not yet recorded

- `GET /api/retrieve-sso-token/{sso}` (taken from Chamber Utilisation's working code).
- Test logs for 9 of the 12 chambers (only Chamber 1, 11 and 12 were recorded; the shape is the same).
- RTMS table pages beyond the newest 25 rows; whether older plans include a cancelled or rejected status.
`````

### `frontend/.gitignore`

`````
# See https://help.github.com/articles/ignoring-files/ for more about ignoring files.

# dependencies
/node_modules
/.pnp
.pnp.*
.yarn/*
!.yarn/patches
!.yarn/plugins
!.yarn/releases
!.yarn/versions

# testing
/coverage

# next.js
/.next/
/out/

# production
/build

# misc
.DS_Store
*.pem

# debug
npm-debug.log*
yarn-debug.log*
yarn-error.log*
.pnpm-debug.log*

# env files (can opt-in for committing if needed)
.env*

# vercel
.vercel

# typescript
*.tsbuildinfo
next-env.d.ts

# playwright
/test-results/
/playwright-report/

# LG package
/release/
`````

### `frontend/AGENTS.md`

`````markdown
<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->
`````

### `frontend/CLAUDE.md`

`````markdown
@AGENTS.md
`````

### `frontend/package.json`

`````json
{
  "name": "manpower-visibility",
  "version": "0.1.0",
  "private": true,
  "scripts": {
    "dev": "next dev -p 8425",
    "build": "next build",
    "start": "node scripts/serve-static.mjs out",
    "preview": "node scripts/preview-mock.mjs",
    "package:lg": "npm run build && node scripts/package-lg.mjs",
    "lint": "eslint",
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "test:e2e": "playwright test"
  },
  "dependencies": {
    "@tailwindcss/oxide-linux-x64-gnu": "^4.2.2",
    "next": "16.2.2",
    "react": "19.2.4",
    "react-dom": "19.2.4"
  },
  "devDependencies": {
    "@playwright/test": "^1.63.0",
    "@tailwindcss/postcss": "^4",
    "@types/node": "^22.20.5",
    "@types/react": "^19",
    "@types/react-dom": "^19",
    "eslint": "^9",
    "eslint-config-next": "16.2.2",
    "tailwindcss": "^4",
    "typescript": "^5",
    "vitest": "^5.0.5"
  }
}
`````

### `frontend/next.config.ts`

`````ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A static site: the dashboard runs entirely in the browser and calls IOsense directly, so
  // `next build` writes plain files to out/ that a web server inside LG's network can host
  // (scripts/serve-static.mjs, port 8425; deployment guide: ../DEPLOY-LG.md).
  output: "export",
  // Only for `next dev` behind the iocompute.ai proxy.
  allowedDevOrigins: ["lgworkloadvisibility.iocompute.ai", "manpower-visibility.iocompute.ai", "*.iocompute.ai"],
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
`````

### `frontend/tsconfig.json`

`````json
{
  "compilerOptions": {
    "target": "ES2017",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "react-jsx",
    "incremental": true,
    "plugins": [
      {
        "name": "next"
      }
    ],
    "paths": {
      "@/*": ["./src/*"]
    }
  },
  "include": [
    "next-env.d.ts",
    "**/*.ts",
    "**/*.tsx",
    ".next/types/**/*.ts",
    ".next/dev/types/**/*.ts",
    "**/*.mts"
  ],
  "exclude": ["node_modules"]
}
`````

### `frontend/eslint.config.mjs`

`````js
import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
]);

export default eslintConfig;
`````

### `frontend/postcss.config.mjs`

`````js
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
`````

### `frontend/vitest.config.mts`

`````ts
import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    // LG's users are in India: days and "Today" follow IST, as in their browsers.
    env: { TZ: 'Asia/Kolkata' },
  },
});
`````

### `frontend/playwright.config.ts`

`````ts
import { defineConfig } from '@playwright/test';

// Tests the static build (run `npm run build` first) on its own port, so the dev server on 8425 is untouched.
const PORT = 8435;

export default defineConfig({
  testDir: './src/tests',
  outputDir: './test-results',
  fullyParallel: true,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    viewport: { width: 1440, height: 900 },
    // LG's users are in India.
    timezoneId: 'Asia/Kolkata',
    trace: 'retain-on-failure',
  },
  webServer: {
    command: 'node scripts/serve-static.mjs out',
    env: { PORT: String(PORT), HOST: '127.0.0.1' },
    port: PORT,
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
`````

### `frontend/public/dashboard-config.json`

`````json
{
  "iosenseApiUrl": "http://10.102.120.46:3002",
  "iosenseOrganisation": "http://10.102.120.46",
  "chamberPageUrl": "http://10.102.120.46/devices/lg_env_chmbr_tst?devID={devID}",
  "devices": [
    { "devID": "LGPLC_J1", "name": "Chamber 01" },
    { "devID": "LGPLC_K1", "name": "Chamber 04" },
    { "devID": "LGPLC_H1", "name": "Chamber 05" },
    { "devID": "LGPLC_E1", "name": "Chamber 07" },
    { "devID": "LGPLC_N1", "name": "Chamber 08" },
    { "devID": "LGPLC_M1", "name": "Chamber 09" },
    { "devID": "LGPLC_L1", "name": "Chamber 11" },
    { "devID": "LGPLC_A1", "name": "Chamber 12" },
    { "devID": "LGPLC_G1", "name": "Chamber B" },
    { "devID": "LGPLC_D1", "name": "Chamber C" },
    { "devID": "LGPLC_B1", "name": "Chamber D" },
    { "devID": "LGPLC_C1", "name": "Chamber F" },
    { "devID": "Non_Chamber_Tests", "name": "Bench tests" }
  ],
  "people": {
    "includeEmailDomains": ["lge.com", "lgepartner.com"],
    "excludeContactIds": [],
    "aliases": {},
    "departments": {},
    "inspectorDepartments": []
  },
  "statuses": ["scheduled", "inProgress", "completed"],
  "utilization": { "mode": "coverage" },
  "taskBoard": { "pageSize": 10 }
}
`````

### `frontend/scripts/serve-static.mjs`

`````js
#!/usr/bin/env node
/**
 * Serves the Manpower Visibility dashboard's static files (copied from the Chamber Utilisation dashboard). Plain Node.js 18+, nothing to install – suitable for a
 * server inside LG's network with no internet access. Shipped in the LG package as serve.mjs.
 *
 *   node serve.mjs                 # serves ./site next to this file (the LG package layout)
 *   node serve-static.mjs out      # serves a given folder (our own server)
 *   PORT=8425 HOST=0.0.0.0 node serve.mjs
 *
 * Routing follows Next's static-export guide: a path maps to that file, `<path>.html` or
 * `<path>/index.html`; anything else is 404.html with status 404.
 * Fingerprinted assets (/_next/static/…) are cached for a year; everything else, including
 * dashboard-config.json, is revalidated on every load, so edits show up on the next reload.
 */
import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { dirname, extname, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const besideScript = join(dirname(fileURLToPath(import.meta.url)), "site");
const root = resolve(process.argv[2] ?? (existsSync(besideScript) ? besideScript : "out"));
const port = Number(process.env.PORT ?? 8425);
const host = process.env.HOST ?? "0.0.0.0";

if (!existsSync(join(root, "index.html"))) {
  console.error(`No index.html in ${root}. Pass the dashboard folder, e.g. node serve.mjs ~/manpower-visibility-lg/site`);
  process.exit(1);
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".woff": "font/woff",
};

const isFile = (path) => {
  try {
    return statSync(path).isFile();
  } catch {
    return false;
  }
};

/** The file a URL path maps to, or null. Never resolves outside root. */
function fileFor(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  const candidate = resolve(root, "." + decoded);
  if (candidate !== root && !candidate.startsWith(root + sep)) return null;
  return [candidate, candidate + ".html", join(candidate, "index.html")].find(isFile) ?? null;
}

const notFoundPage = join(root, "404.html");

const server = createServer((req, res) => {
  if (req.method !== "GET" && req.method !== "HEAD") {
    res.writeHead(405, { Allow: "GET, HEAD" }).end();
    return;
  }
  let pathname;
  try {
    pathname = new URL(req.url ?? "/", "http://localhost").pathname;
  } catch {
    res.writeHead(400).end();
    return;
  }
  const found = fileFor(pathname);
  const file = found ?? (isFile(notFoundPage) ? notFoundPage : null);
  const status = found ? 200 : 404;
  if (!file) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found");
    return;
  }
  res.writeHead(status, {
    "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
    "Content-Length": statSync(file).size,
    "Cache-Control": found && pathname.startsWith("/_next/static/") ? "public, max-age=31536000, immutable" : "no-cache",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
  });
  if (req.method === "HEAD") {
    res.end();
    return;
  }
  createReadStream(file)
    .on("error", () => res.destroy())
    .pipe(res);
});

server.on("error", (err) => {
  console.error(
    err.code === "EADDRINUSE"
      ? `Port ${port} is already in use. Stop the other program, or start on another port: PORT=<port> node serve.mjs`
      : `Could not start: ${err.message}`,
  );
  process.exit(1);
});

server.listen(port, host, () => {
  const addresses =
    host === "0.0.0.0"
      ? Object.values(networkInterfaces())
          .flat()
          .filter((a) => a && a.family === "IPv4" && !a.internal)
          .map((a) => a.address)
      : [host];
  console.log(`Manpower Visibility dashboard – serving ${root}`);
  for (const address of addresses.length ? addresses : ["localhost"]) console.log(`  http://${address}:${port}/`);
});
`````

### `frontend/scripts/package-lg.mjs`

`````js
#!/usr/bin/env node
/**
 * Packages the static build for LG's network (guide: ../DEPLOY-LG.md). Run `npm run package:lg`,
 * which builds first. Produces:
 *
 *   release/manpower-visibility-lg/
 *     site/          the dashboard, with dashboard-config.json (IOsense address, devices, people settings)
 *     serve.mjs      zero-dependency web server, port 8425
 *     README.md      the deployment guide
 *     BUILD.txt      when this package was built
 *   release/manpower-visibility-lg.tar.gz
 *
 * Nothing secret goes in: every user signs in to IOsense with their own SSO token.
 */
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(frontend, "out");
const release = join(frontend, "release");
const name = "manpower-visibility-lg";
const target = join(release, name);

if (!existsSync(join(out, "index.html"))) {
  console.error("No static build in out/. Run: npm run package:lg");
  process.exit(1);
}

rmSync(target, { recursive: true, force: true });
mkdirSync(target, { recursive: true });
cpSync(out, join(target, "site"), { recursive: true });

cpSync(join(frontend, "scripts", "serve-static.mjs"), join(target, "serve.mjs"));
cpSync(join(frontend, "..", "DEPLOY-LG.md"), join(target, "README.md"));
writeFileSync(join(target, "BUILD.txt"), `Manpower Visibility dashboard\nBuilt ${new Date().toISOString()}\n`);

const archive = join(release, `${name}.tar.gz`);
execFileSync("tar", ["-czf", archive, "-C", release, name]);

console.log(`LG package ready (${Math.round(statSync(archive).size / 1024)} KB):`);
console.log(`  ${archive}`);
`````

### `frontend/scripts/preview-mock.mjs`

`````js
#!/usr/bin/env node
/**
 * PREVIEW ONLY – never shipped to LG (package-lg.mjs doesn't copy it).
 *
 * Serves the built dashboard (out/) together with a stand-in IOsense API on the same address, so
 * the dashboard can be tried outside LG's network. The API follows the recorded contract
 * (iosense.md §2): SSO exchange, contacts + custom columns, paged LGEC/testLogs, and the
 * "Invalid Authorization Bearer" reply. Every person, email and test is made up (".example"
 * domains); tests are generated around today, so every date range has data.
 *
 *   npm run build && npm run preview          # port 7550
 *   PORT=7551 FAIL_DEVICES=Non_Chamber_Tests node scripts/preview-mock.mjs
 *
 * Open  <address>/#sso=demo   (any token works except "bad", which IOsense would refuse).
 */
import { createServer } from 'node:http';
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const root = join(frontend, 'out');
const port = Number(process.env.PORT ?? 7550);
const failing = new Set((process.env.FAIL_DEVICES ?? '').split(',').map((s) => s.trim()).filter(Boolean));
const SESSION = 'eyJ.preview.session';

if (!existsSync(join(root, 'index.html'))) {
  console.error('No build in out/. Run: npm run build');
  process.exit(1);
}

/* ------------------------------------------------------------------ made-up data */

let seed = 20261102;
const rand = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
};
const pick = (a) => a[Math.floor(rand() * a.length)];
const H = 3_600_000;
const DAY = 24 * H;
// Midnight IST today, so "Today" always has tests.
const IST = 5.5 * H;
const today = Math.floor((Date.now() + IST) / DAY) * DAY - IST;
const iso = (t) => new Date(t).toISOString();

const DEPT_KEY = 'custom_department_00000000-preview';
const person = (id, first, last, emails, dept, extra = {}) => ({
  _id: id, name: { first, last }, emails, mobiles: [], jobTitle: '', organisation: 'LG',
  customColumnValues: dept ? { [DEPT_KEY]: dept } : {}, timeCreated: '2025-01-01T00:00:00Z', ...extra,
});
const CONTACTS = [
  person('p-asha', 'Asha Verma', ' ', ['Asha.Verma@lab.example'], 'QA Lab'),
  person('p-ravi', 'Ravi Kumar', ' ', ['ravi.kumar@lab.example'], 'Engineer'),
  person('p-meera-old', 'Meera', ' ', ['m.iyer@lab.example'], null, { timeCreated: '2024-05-01T00:00:00Z' }),
  person('p-meera', 'Meera', 'Iyer', ['meera.iyer@lab.example', 'm.iyer@lab.example'], 'REF R&D'),
  person('p-neha-g', 'Neha Gupta', ' ', ['neha.gupta@lab.example'], 'Engineer'),
  person('p-neha-r', 'Neha Rao', ' ', ['neha.rao@lab.example'], 'QA Lab'),
  person('p-kiran', 'Kiran Das', ' ', ['kiran.das@lab.example'], 'QA Lab'),
  person('p-sunil', 'Sunil  Mehta ', ' ', ['sunil.mehta@lab.example'], null, { jobTitle: 'Team Leader' }),
  person('p-priya', 'Priya Nair', ' ', ['priya.nair@lab.example'], '⁠TL Lab'),
  person('p-arjun', 'Arjun Rao', ' ', ['arjun.rao@lab.example'], 'REF R&D'),
  person('p-vikram', 'Vikram Singh', ' ', ['vikram.singh@lab.example'], 'QA Lab'), // no tests: idle
  person('p-deepa', 'Deepa Shah', ' ', ['deepa.shah@lab.example'], 'HOD'), // no tests, not an inspector department
  person('p-vendor', 'Test Account', ' ', ['test.account@vendor.example'], 'Admin'), // not lab staff
];
const COLUMNS = [{ columnName: 'Department', columnKey: DEPT_KEY, options: { choices: ['QA Lab', '⁠TL Lab', 'Engineer', 'HOD', 'REF R&D'] } }];

// How each person's name is typed in test logs (free text, as in LG's form), and how busy they are.
const INSPECTORS = [
  { typed: ['asha.verma@lab.example', 'Asha Verma', 'ASHA VERMA'], load: 1.0 },
  { typed: ['Ravi Kumar'], load: 0.6 },
  { typed: ['Meera Iyer', 'M.Iyer@Lab.Example'], load: 0.9 },
  { typed: ['Neha Gupta'], load: 0.5 },
  { typed: ['neha.rao@lab.example'], load: 0.4 },
  { typed: ['Kiran'], load: 0.7 }, // first name only, unique
  { typed: ['Sunil Mehta'], load: 0.5 },
  { typed: ['Priya Nair'], load: 0.3 },
  { typed: ['Arjun'], load: 0.6 },
  // Unmatched: shared first name, unknown name, email not in contacts, blank.
  { typed: ['Neha'], load: 0.2 },
  { typed: ['Rahul'], load: 0.15 },
  { typed: ['temp.user@lab.example'], load: 0.1 },
  { typed: [''], load: 0.05 },
];
const DEVICES = ['LGPLC_J1', 'LGPLC_K1', 'LGPLC_H1', 'LGPLC_E1', 'LGPLC_N1', 'LGPLC_M1', 'LGPLC_L1', 'LGPLC_A1', 'LGPLC_G1', 'LGPLC_D1', 'LGPLC_B1', 'LGPLC_C1', 'Non_Chamber_Tests'];
const SHORT = ['Hardness measurement', 'Ultrasonic thickness gauge', 'Drop test', 'Spike test', 'Dye penetrant test', 'Visual weld inspection'];
const DAYLONG = ['Thermal Shock Test', 'Voltage variation cycle', 'ON-OFF cycle test', 'Heat shock', 'Moisture test'];
const LONG = ['THB Test', 'Salt spray test', 'High temperature and humidity'];
const PARTS = [['PCB Assembly, Main', 'EBR00000101'], ['Power Cord Assembly', 'EAD00000202'], ['Door gasket', 'MDS00000303'], ['Fan motor', 'EAU00000404'], ['Compressor', 'TCA00000505']];
const CATEGORIES = ['AC - Air Conditioner', 'REF - Refrigerator', 'WashingMachine', 'MWO-Microwave'];
const SUPPLIERS = ['Supplier A', 'Supplier B', 'INHOUSE'];

const LOGS = [];
let n = 0;
for (const insp of INSPECTORS) {
  // About 90 days back to 14 days ahead; busier people start tests more often.
  for (let t = today - 90 * DAY; t < today + 14 * DAY; t += (0.4 + rand() * 2.2) * DAY / insp.load) {
    const kind = rand();
    const [name, hours] = kind < 0.6 ? [pick(SHORT), 1 + Math.floor(rand() * 7)] : kind < 0.9 ? [pick(DAYLONG), 24 + Math.floor(rand() * 48)] : [pick(LONG), 21 * 24];
    const start = t + Math.floor(rand() * 20) * H;
    const end = start + hours * H;
    const [partName, partNumber] = pick(PARTS);
    const bench = rand() < 0.3;
    const now = Date.now();
    // Stored statuses lag reality, as in LG's data.
    const status = end <= now ? (rand() < 0.6 ? 'Completed' : 'Not Started') : start <= now ? (rand() < 0.7 ? 'In Progress' : 'Not Started') : 'Not Started';
    n++;
    LOGS.push({
      _id: `preview-${n}`,
      devID: bench ? 'Non_Chamber_Tests' : pick(DEVICES.slice(0, 12)),
      planId: `LG_REL_PREVIEW_${100 + n}`,
      itemId: `LG_LG_REL_PREVIEW_${100 + n}_1`,
      productCategory: pick(CATEGORIES),
      testType: pick(['Reliability', 'Reliability', 'MP', 'testPlan']),
      partName, partNumber, supplierName: pick(SUPPLIERS), rndTesting: 'False',
      testName: name,
      inspector: pick(insp.typed),
      sampleQuantityTested: pick([2, 3, 5]),
      sampleQuantityDestroyed: 0,
      startDateTime: iso(start), endDateTime: iso(end),
      plannedDuration: rand() < 0.2 ? hours : null,
      status, alerDetails: [], createdAt: iso(start - DAY),
    });
  }
}
LOGS.sort((a, b) => Date.parse(a.startDateTime) - Date.parse(b.startDateTime));

/* ------------------------------------------------------------------ server */

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.png': 'image/png' };
const isFile = (p) => { try { return statSync(p).isFile(); } catch { return false; } };
const fileFor = (pathname) => {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  const c = resolve(root, '.' + decoded);
  if (c !== root && !c.startsWith(root + sep)) return null;
  return [c, c + '.html', join(c, 'index.html')].find(isFile) ?? null;
};
// A banner on every page, so nobody mistakes this for LG's data. CSS only, so React's hydration is untouched.
const BANNER = '<style>body::before{content:"PREVIEW · made-up data, not IOsense";position:fixed;z-index:9999;bottom:12px;right:12px;padding:6px 10px;border-radius:6px;background:#b45309;color:#fff;font:600 12px system-ui,sans-serif;pointer-events:none}</style>';

const send = (res, status, body, type = 'application/json; charset=utf-8') =>
  res.writeHead(status, { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' }).end(typeof body === 'string' ? body : JSON.stringify(body));
const readBody = (req) => new Promise((ok) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { try { ok(JSON.parse(b || 'null')); } catch { ok(null); } }); });
const later = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(req, res, path) {
  if (req.method === 'OPTIONS') return res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, PUT' }).end();
  await later(150 + Math.random() * 350); // IOsense isn't instant
  const sso = path.match(/^\/api\/retrieve-sso-token\/(.+)$/);
  if (sso) return send(res, 200, decodeURIComponent(sso[1]) === 'bad' ? { success: false, errors: ['Invalid SSO token'] } : { success: true, token: `Bearer ${SESSION}` });
  if (req.headers.authorization !== `Bearer ${SESSION}`) return send(res, 200, { success: false, errors: ['Invalid Authorization Bearer! please login again'] });
  if (req.method === 'GET' && path === '/api/account/contact') return send(res, 200, { success: true, data: CONTACTS });
  if (req.method === 'GET' && path === '/api/account/contact/customColumns') return send(res, 200, { success: true, data: COLUMNS });
  const logs = path.match(/^\/api\/account\/LGEC\/testLogs\/(\d+)\/(\d+)$/);
  if (logs && req.method === 'PUT') {
    const b = (await readBody(req)) ?? {};
    if (failing.has(b.devID)) return send(res, 500, { success: false, errors: ['Internal server error'] });
    const from = Date.parse(b.startTime), to = Date.parse(b.endTime);
    const rows = LOGS.filter((r) => r.devID === b.devID && Date.parse(r.startDateTime) <= to && Date.parse(r.endDateTime) >= from);
    const [page, limit] = [Number(logs[1]), Number(logs[2])];
    return send(res, 200, { success: true, data: { totalCount: rows.length, data: rows.slice((page - 1) * limit, page * limit) } });
  }
  console.warn(`Refused ${req.method} ${path} – not a read the dashboard should make`);
  return send(res, 405, { success: false, errors: [`${req.method} ${path} is not part of the dashboard's read-only contract`] });
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  if (url.pathname.startsWith('/api/')) return api(req, res, url.pathname);
  if (url.pathname === '/dashboard-config.json') {
    // The shipped settings, pointed at this server (same address, so https previews work too).
    const proto = String(req.headers['x-forwarded-proto'] ?? 'http').split(',')[0];
    const cfg = JSON.parse(readFileSync(join(root, 'dashboard-config.json'), 'utf8'));
    cfg.iosenseApiUrl = `${proto}://${req.headers.host}`;
    cfg.people.includeEmailDomains = ['lab.example'];
    cfg.people.inspectorDepartments = ['QA Lab'];
    return send(res, 200, cfg);
  }
  const file = fileFor(url.pathname) ?? join(root, '404.html');
  const type = TYPES[extname(file)] ?? 'application/octet-stream';
  if (type.startsWith('text/html')) {
    return send(res, fileFor(url.pathname) ? 200 : 404, readFileSync(file, 'utf8').replace('</head>', `${BANNER}</head>`), type);
  }
  res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
  createReadStream(file).on('error', () => res.destroy()).pipe(res);
}).listen(port, '0.0.0.0', () => {
  console.log(`Manpower Visibility PREVIEW (made-up data) on port ${port}: ${LOGS.length} tests, ${CONTACTS.length} contacts`);
  console.log(`  open http://localhost:${port}/#sso=demo`);
  if (failing.size) console.log(`  failing devices: ${[...failing].join(', ')}`);
});
`````

### `frontend/src/app/globals.css`

`````css
@import "tailwindcss";

:root {
  --background: #ffffff;
  --foreground: #171717;
}

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --font-sans: var(--font-geist-sans);
  --font-mono: var(--font-geist-mono);
}

@media (prefers-color-scheme: dark) {
  :root {
    --background: #0a0a0a;
    --foreground: #ededed;
  }
}

body {
  background: var(--background);
  color: var(--foreground);
  font-family: Arial, Helvetica, sans-serif;
}

/* Slim, low-contrast scrollbars for board-style scroll areas */
.thin-scroll {
  scrollbar-width: thin;
  scrollbar-color: rgb(148 163 184 / 0.5) transparent;
}
.thin-scroll::-webkit-scrollbar {
  width: 6px;
  height: 6px;
}
.thin-scroll::-webkit-scrollbar-track {
  background: transparent;
}
.thin-scroll::-webkit-scrollbar-thumb {
  background-color: rgb(148 163 184 / 0.5);
  border-radius: 9999px;
}
.thin-scroll::-webkit-scrollbar-thumb:hover {
  background-color: rgb(100 116 139 / 0.7);
}
`````

### `frontend/src/app/layout.tsx`

`````tsx
import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Manpower Visibility",
  description: "Who is running which reliability tests, and how much of their time is covered",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
`````

### `frontend/src/app/page.tsx`

`````tsx
import ManpowerDashboard from '@/components/ManpowerDashboard';

export default function Page() {
  // Data comes from LG's IOsense, read in the browser after an SSO sign-in (iosense.md).
  return <ManpowerDashboard />;
}
`````

### `frontend/src/auth/session.ts`

`````ts
import { runtimeConfig } from '@/lib/runtimeConfig';

/**
 * IOsense sign-in with an SSO token (IOsense → Profile → Generate Token → SSO token) passed in the
 * dashboard's address, adapted from the Chamber Utilisation dashboard. The one-time SSO token is
 * exchanged for a session token, which is kept in sessionStorage only: never in the build, a config
 * file or localStorage.
 */
const KEY = 'manpowerVisibility.iosense.session';

/** The user must sign in: no session yet, or IOsense rejected it. */
export class AuthRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AuthRequiredError';
  }
}

export const getToken = (): string | null => {
  try {
    return sessionStorage.getItem(KEY);
  } catch {
    return null;
  }
};

const setToken = (token: string) => {
  try {
    sessionStorage.setItem(KEY, token.trim().replace(/^Bearer\s+/i, ''));
  } catch {
    /* storage unavailable: the user signs in again next load */
  }
};

export const signOut = () => {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* nothing to clear */
  }
};

/** IOsense error bodies look like {"success":false,"errors":["…"]}, sometimes with HTTP 200. */
export function iosenseError(json: unknown, fallback: string): string {
  const j = json as { errors?: unknown; message?: unknown } | null;
  if (Array.isArray(j?.errors) && j.errors.length) return j.errors.map(String).join('; ');
  if (typeof j?.message === 'string' && j.message) return j.message;
  return fallback;
}

/** Session tokens are JWE strings ("eyJ…"); SSO tokens are not. */
const looksLikeSessionToken = (v: string) => /^(Bearer\s+)?eyJ/i.test(v.trim());

/** Exchanges an SSO token for a session (or, for debugging, stores a pasted session token). */
export async function signIn(value: string): Promise<void> {
  const token = value.trim();
  if (!token) throw new Error('Paste your IOsense SSO token.');
  if (looksLikeSessionToken(token)) {
    setToken(token);
    return;
  }
  const { iosenseApiUrl, iosenseOrganisation } = runtimeConfig();
  let res: Response;
  try {
    res = await fetch(`${iosenseApiUrl}/api/retrieve-sso-token/${encodeURIComponent(token)}`, {
      headers: { Accept: 'application/json', organisation: iosenseOrganisation, 'ngsw-bypass': 'true' },
      cache: 'no-store',
    });
  } catch {
    throw new Error(`Could not reach IOsense at ${iosenseApiUrl}. It is only reachable inside the LG network.`);
  }
  const json = (await res.json().catch(() => null)) as { success?: boolean; token?: string } | null;
  if (!res.ok || !json?.success || typeof json.token !== 'string') {
    throw new Error(`SSO token was not accepted: ${iosenseError(json, `HTTP ${res.status}`)}`);
  }
  setToken(json.token);
}

/**
 * The dashboard signs in only from its address: `#sso=<token>` (preferred: a fragment never reaches a
 * web server) or `?sso=<token>`. Read once, then removed from the address bar and history.
 */
export function takeSsoFromUrl(): string | null {
  if (typeof window === 'undefined') return null;
  const { hash, search, pathname } = window.location;
  const fromHash = hash.match(/(?:^#|&)sso=([^&]+)/)?.[1];
  const query = new URLSearchParams(search);
  const fromQuery = query.get('sso');
  if (!fromHash && !fromQuery) return null;
  query.delete('sso');
  const rest = hash.replace(/(?:^#|&)sso=[^&]+/, '').replace(/^&/, '');
  window.history.replaceState(null, '', pathname + (query.toString() ? `?${query}` : '') + (rest && rest !== '#' ? `#${rest.replace(/^#/, '')}` : ''));
  if (fromQuery) return fromQuery.trim();
  try {
    return decodeURIComponent(fromHash!).trim();
  } catch {
    return fromHash!.trim();
  }
}
`````

### `frontend/src/components/DateRangePicker.tsx`

`````tsx
'use client';
import { useEffect, useMemo, useRef, useState } from 'react';

export type Periodicity = 'Hourly' | 'Daily' | 'Weekly' | 'Monthly' | 'Quarterly';

const PERIODICITY_BY_PRESET: Record<string, Periodicity[]> = {
  'Custom': ['Hourly', 'Daily', 'Weekly', 'Monthly', 'Quarterly'],
  'Today': ['Hourly'],
  'Yesterday': ['Hourly'],
  'Current Week': ['Daily', 'Hourly'],
  'Previous Week': ['Daily', 'Hourly'],
  'Previous 7 Days': ['Daily', 'Hourly'],
  'Current Month': ['Weekly', 'Daily'],
  'Previous Month': ['Weekly', 'Daily'],
  'Previous 3 Months': ['Monthly', 'Weekly', 'Daily'],
  'Previous 12 Months': ['Monthly', 'Weekly', 'Daily'],
  'Current Year': ['Quarterly', 'Monthly', 'Weekly'],
  'Previous Year': ['Quarterly', 'Monthly', 'Weekly'],
};

export const getPeriodicityOptions = (preset: string): Periodicity[] =>
  PERIODICITY_BY_PRESET[preset] || ['Hourly'];

export interface DateRange {
  start: Date;
  end: Date;
  presetLabel: string;
  periodicity: Periodicity;
}

interface Props {
  value: DateRange;
  onChange: (r: DateRange) => void;
}

const PRESETS = [
  'Custom', 'Today', 'Yesterday', 'Current Week', 'Previous Week',
  'Previous 7 Days', 'Current Month', 'Previous Month',
  'Previous 3 Months', 'Previous 12 Months', 'Current Year', 'Previous Year',
] as const;

const MONTH_NAMES = ['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
const MONTH_DISPLAY = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const DAYS = ['S','M','T','W','T','F','S'];

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0, 0);
const endOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 23, 59, 59, 999);
const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
const addMonths = (d: Date, n: number) => { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; };
const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

const computePreset = (preset: string): { start: Date; end: Date } => {
  const now = new Date();
  switch (preset) {
    case 'Today': return { start: startOfDay(now), end: endOfDay(now) };
    case 'Yesterday': { const y = addDays(now, -1); return { start: startOfDay(y), end: endOfDay(y) }; }
    case 'Current Week': {
      const day = now.getDay(); const monday = addDays(now, -((day + 6) % 7));
      return { start: startOfDay(monday), end: endOfDay(now) };
    }
    case 'Previous Week': {
      const day = now.getDay(); const thisMon = addDays(now, -((day + 6) % 7));
      return { start: startOfDay(addDays(thisMon, -7)), end: endOfDay(addDays(thisMon, -1)) };
    }
    case 'Previous 7 Days': return { start: startOfDay(addDays(now, -6)), end: endOfDay(now) };
    case 'Current Month': return { start: startOfDay(new Date(now.getFullYear(), now.getMonth(), 1)), end: endOfDay(now) };
    case 'Previous Month': {
      const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const last = new Date(now.getFullYear(), now.getMonth(), 0);
      return { start: startOfDay(first), end: endOfDay(last) };
    }
    case 'Previous 3 Months': return { start: startOfDay(addMonths(now, -3)), end: endOfDay(now) };
    case 'Previous 12 Months': return { start: startOfDay(addMonths(now, -12)), end: endOfDay(now) };
    case 'Current Year': return { start: startOfDay(new Date(now.getFullYear(), 0, 1)), end: endOfDay(now) };
    case 'Previous Year': return { start: startOfDay(new Date(now.getFullYear()-1, 0, 1)), end: endOfDay(new Date(now.getFullYear()-1, 11, 31)) };
    default: return { start: startOfDay(now), end: endOfDay(now) };
  }
};

const fmtTriggerDate = (d: Date) =>
  `${String(d.getDate()).padStart(2,'0')} ${MONTH_DISPLAY[d.getMonth()]} ${d.getFullYear()}`;
const fmtInputDate = (d: Date) =>
  `${String(d.getDate()).padStart(2,'0')}/${String(d.getMonth()+1).padStart(2,'0')}/${d.getFullYear()}`;
const fmtInputTime = (d: Date) =>
  `${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`;
const parseDate = (s: string) => {
  const [dd,mm,yy] = s.split('/').map(Number);
  const d = new Date(yy, (mm||1)-1, dd||1);
  return isNaN(d.getTime()) ? null : d;
};
const parseTime = (s: string, base: Date) => {
  const [h,m] = s.split(':').map(Number);
  const x = new Date(base); x.setHours(h||0, m||0, 0, 0); return x;
};

export default function DateRangePicker({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<DateRange>(value);
  const [viewMonth, setViewMonth] = useState(new Date(value.start.getFullYear(), value.start.getMonth(), 1));
  const [pickingStart, setPickingStart] = useState(true);
  const [popoverStyle, setPopoverStyle] = useState<React.CSSProperties>({});
  const ref = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setDraft(value);
      setViewMonth(new Date(value.start.getFullYear(), value.start.getMonth(), 1));
      setPickingStart(true);
      // Position the popover within viewport
      requestAnimationFrame(() => {
        if (!ref.current) return;
        const trigger = ref.current.getBoundingClientRect();
        const popW = 580;
        const popH = 540;
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const pad = 16;

        let left: number | undefined;
        let right: number | undefined;
        // Horizontal: prefer left-aligned, shift if overflows right
        if (trigger.left + popW + pad > vw) {
          // Anchor right edge to trigger right
          right = 0;
        } else {
          left = 0;
        }

        // Vertical: prefer below, flip above if overflows bottom
        let top: number | undefined;
        let bottom: number | undefined;
        if (trigger.bottom + popH + pad > vh) {
          bottom = trigger.height + 8;
        } else {
          top = trigger.height + 8;
        }

        setPopoverStyle({
          ...(left !== undefined ? { left } : {}),
          ...(right !== undefined ? { right } : {}),
          ...(top !== undefined ? { top } : {}),
          ...(bottom !== undefined ? { bottom } : {}),
          position: 'absolute',
        });
      });
    }
  }, [open, value]);

  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    if (open) document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [open]);

  const calendarCells = useMemo(() => {
    const first = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), 1);
    const offset = first.getDay();
    const daysInMonth = new Date(viewMonth.getFullYear(), viewMonth.getMonth() + 1, 0).getDate();
    const cells: (number | null)[] = Array(offset).fill(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(d);
    while (cells.length % 7 !== 0) cells.push(null);
    return cells;
  }, [viewMonth]);

  const selectPreset = (p: string) => {
    const opts = getPeriodicityOptions(p);
    const periodicity = opts.includes(draft.periodicity) ? draft.periodicity : opts[0];
    if (p === 'Custom') { setDraft({ ...draft, presetLabel: 'Custom', periodicity }); return; }
    const { start, end } = computePreset(p);
    setDraft({ ...draft, start, end, presetLabel: p, periodicity });
    setViewMonth(new Date(start.getFullYear(), start.getMonth(), 1));
  };

  const pickDay = (day: number) => {
    const picked = new Date(viewMonth.getFullYear(), viewMonth.getMonth(), day, 0, 0, 0, 0);
    if (pickingStart) {
      setDraft({ ...draft, start: picked, end: endOfDay(picked), presetLabel: 'Custom' });
      setPickingStart(false);
    } else {
      if (picked < draft.start) {
        setDraft({ ...draft, start: picked, presetLabel: 'Custom' });
      } else {
        setDraft({ ...draft, end: endOfDay(picked), presetLabel: 'Custom' });
      }
      setPickingStart(true);
    }
  };

  const dateForDay = (day: number) =>
    new Date(viewMonth.getFullYear(), viewMonth.getMonth(), day);

  const isStart = (day: number) => sameDay(dateForDay(day), draft.start);
  const isEnd = (day: number) => sameDay(dateForDay(day), startOfDay(draft.end));
  const inRange = (day: number) => {
    const d = dateForDay(day);
    return d > startOfDay(draft.start) && d < startOfDay(draft.end);
  };

  const apply = () => { onChange(draft); setOpen(false); };

  return (
    <div className="relative" ref={ref}>
      {/* Trigger bar */}
      <div className="flex items-center gap-3">
        {/* Duration pill */}
        <button
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-2.5 bg-white border border-slate-200 rounded-full px-4 py-2 text-sm shadow-sm hover:shadow"
        >
          <span className="bg-slate-800 text-white text-xs font-semibold px-2.5 py-0.5 rounded-full">
            {value.presetLabel}
          </span>
          <span className="text-slate-700 font-medium">
            {fmtTriggerDate(value.start)} - {fmtTriggerDate(value.end)}
          </span>
          <svg className="w-4 h-4 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        </button>

      </div>

      {/* Popover */}
      {open && (
        <div
          ref={popoverRef}
          style={popoverStyle}
          className="z-50 bg-white rounded-2xl shadow-2xl border border-slate-200 flex w-[580px] max-w-[calc(100vw-2rem)] overflow-hidden"
        >
          {/* Preset sidebar */}
          <div className="w-[170px] border-r border-slate-100 py-3 flex-shrink-0">
            {PRESETS.map((p) => (
              <button
                key={p}
                onClick={() => selectPreset(p)}
                className={`w-full text-left px-5 py-2 text-[13px] transition-colors ${
                  draft.presetLabel === p
                    ? 'bg-teal-50 text-teal-700 font-semibold border-r-2 border-teal-500'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {p}
              </button>
            ))}
          </div>

          {/* Right content */}
          <div className="flex-1 p-5">
            {/* Date/Time inputs */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-3">
              <div>
                <label className="block text-[11px] font-semibold text-teal-600 mb-1">Start Date *</label>
                <input
                  value={fmtInputDate(draft.start)}
                  onChange={(e) => { const d = parseDate(e.target.value); if (d) setDraft({ ...draft, start: d, presetLabel: 'Custom' }); }}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-teal-600 mb-1">Start Time *</label>
                <input
                  value={fmtInputTime(draft.start)}
                  onChange={(e) => setDraft({ ...draft, start: parseTime(e.target.value, draft.start), presetLabel: 'Custom' })}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-teal-600 mb-1">End Date *</label>
                <input
                  value={fmtInputDate(draft.end)}
                  onChange={(e) => { const d = parseDate(e.target.value); if (d) setDraft({ ...draft, end: d, presetLabel: 'Custom' }); }}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-teal-400"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-teal-600 mb-1">End Time *</label>
                <input
                  value={fmtInputTime(draft.end)}
                  onChange={(e) => setDraft({ ...draft, end: parseTime(e.target.value, draft.end), presetLabel: 'Custom' })}
                  className="w-full border border-slate-200 rounded-lg px-3 py-2 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-400 focus:border-teal-400"
                />
              </div>
            </div>

            {/* Calendar */}
            <div className="mt-5">
              {/* Month header */}
              <div className="flex items-center justify-between mb-3">
                <span className="text-sm font-semibold text-slate-800">
                  {MONTH_NAMES[viewMonth.getMonth()]} {viewMonth.getFullYear()} ▾
                </span>
                <div className="flex gap-1">
                  <button
                    onClick={() => setViewMonth(addMonths(viewMonth, -1))}
                    className="w-7 h-7 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500"
                  >
                    ‹
                  </button>
                  <button
                    onClick={() => setViewMonth(addMonths(viewMonth, 1))}
                    className="w-7 h-7 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500"
                  >
                    ›
                  </button>
                </div>
              </div>

              {/* Weekday headers */}
              <div className="grid grid-cols-7 mb-1">
                {DAYS.map((d, i) => (
                  <div key={i} className="text-center text-[11px] font-medium text-slate-400 py-1">{d}</div>
                ))}
              </div>

              {/* Month label row */}
              <div className="text-[10px] text-slate-400 font-medium mb-1 pl-1">
                {MONTH_NAMES[viewMonth.getMonth()]}
              </div>

              {/* Day cells */}
              <div className="grid grid-cols-7 text-sm">
                {calendarCells.map((c, i) => {
                  if (c === null) return <div key={i} className="h-9" />;

                  const today = new Date();
                  const isToday = c === today.getDate() && viewMonth.getMonth() === today.getMonth() && viewMonth.getFullYear() === today.getFullYear();
                  const isS = isStart(c);
                  const isE = isEnd(c);
                  const isMid = inRange(c);

                  // Background band for range
                  let bgClass = '';
                  if (isS && isE) bgClass = '';
                  else if (isS) bgClass = 'bg-gradient-to-r from-transparent to-teal-50 rounded-l-full';
                  else if (isE) bgClass = 'bg-gradient-to-l from-transparent to-teal-50 rounded-r-full';
                  else if (isMid) bgClass = 'bg-teal-50';

                  return (
                    <div key={i} className={`relative h-9 flex items-center justify-center ${bgClass}`}>
                      <button
                        onClick={() => pickDay(c)}
                        className={`relative z-10 w-8 h-8 rounded-full flex items-center justify-center transition-colors ${
                          isS || isE
                            ? 'bg-slate-800 text-white font-semibold'
                            : isToday
                            ? 'border-2 border-slate-400 text-slate-800 font-medium'
                            : isMid
                            ? 'text-teal-700 font-medium hover:bg-teal-100'
                            : 'text-slate-700 hover:bg-slate-100'
                        }`}
                      >
                        {c}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Footer */}
            <div className="flex justify-end gap-3 mt-5 pt-4 border-t border-slate-100">
              <button
                onClick={() => setOpen(false)}
                className="px-5 py-2 rounded-lg border border-slate-200 text-slate-600 text-sm font-medium hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={apply}
                className="px-5 py-2 rounded-lg bg-slate-800 text-white text-sm font-medium hover:bg-slate-900"
              >
                Apply
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
`````

### `frontend/src/components/Filters.tsx`

`````tsx
'use client';
import { useEffect, useRef, useState } from 'react';
import type { Person } from '@/types/workforce';
import { avatarColor } from '@/lib/format';
import { norm } from '@/lib/text';

/** Closes a popover on a click outside it. */
function useOutsideClick(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const h = (e: MouseEvent) => ref.current && !ref.current.contains(e.target as Node) && close();
    document.addEventListener('mousedown', h);
    return () => document.removeEventListener('mousedown', h);
  }, [open, close]);
  return ref;
}

export const matchesSearch = (p: Person, q: string) => {
  const v = norm(q);
  return !v || norm(p.name).includes(v) || p.emails.some((e) => e.includes(v));
};

interface PeopleProps {
  people: Person[];
  search: string;
  onSearch: (q: string) => void;
  selected: string[];
  onSelect: (ids: string[]) => void;
}

/** Search by name or email; the dropdown picks specific people. */
export function PeopleFilter({ people, search, onSearch, selected, onSelect }: PeopleProps) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState<string[]>([]);
  const ref = useOutsideClick(open, () => setOpen(false));
  const show = () => {
    setPending(selected);
    setOpen(true);
  };
  const placeholder =
    selected.length === 0
      ? 'Search by name or email...'
      : selected.length === 1
        ? (people.find((p) => p.id === selected[0])?.name ?? 'Search by name or email...')
        : `${selected.length} people selected`;

  return (
    <div className="relative flex-1 min-w-[240px] max-w-md" ref={ref}>
      <svg className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
        <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z" />
      </svg>
      <input
        type="text"
        aria-label="Search inspectors by name or email"
        placeholder={placeholder}
        value={search}
        onChange={(e) => onSearch(e.target.value)}
        onFocus={show}
        className="w-full pl-9 pr-9 py-2 bg-white border border-slate-200 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
      />
      <button
        onClick={() => (open ? setOpen(false) : show())}
        className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
        aria-label="Choose inspectors"
      >
        <svg className={`w-4 h-4 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="absolute left-0 right-0 mt-2 bg-white border border-slate-200 rounded-xl shadow-xl z-40 flex flex-col">
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100">
            <span className="text-xs font-semibold text-slate-700">Select inspectors</span>
            <button
              onClick={() => {
                setPending([]);
                onSelect([]);
                setOpen(false);
              }}
              className="text-[11px] text-indigo-600 hover:underline"
            >
              Clear all
            </button>
          </div>
          <div className="overflow-auto max-h-64 thin-scroll">
            {people
              .filter((p) => matchesSearch(p, search))
              .map((p) => (
                <label key={p.id} className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={pending.includes(p.id)}
                    onChange={() => setPending((prev) => (prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]))}
                    className="accent-indigo-600 w-4 h-4 rounded"
                  />
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center text-white text-[10px] font-semibold shrink-0 ${avatarColor(p.id)}`}>
                    {p.initials}
                  </span>
                  <span className="text-xs text-slate-700 truncate">{p.name}</span>
                </label>
              ))}
          </div>
          <div className="flex gap-2 px-3 py-2 border-t border-slate-100">
            <button onClick={() => setOpen(false)} className="flex-1 py-1.5 rounded-md border border-slate-200 text-xs text-slate-700 hover:bg-slate-50">
              Cancel
            </button>
            <button
              onClick={() => {
                onSelect(pending);
                setOpen(false);
              }}
              className="flex-1 py-1.5 rounded-md bg-indigo-600 text-white text-xs hover:bg-indigo-700"
            >
              Apply
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

interface DepartmentProps {
  departments: string[];
  selected: string[];
  onChange: (d: string[]) => void;
}

/** Department (from IOsense contacts; jobTitle or "Not set" when missing). */
export function DepartmentFilter({ departments, selected, onChange }: DepartmentProps) {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClick(open, () => setOpen(false));
  const toggle = (d: string) => onChange(selected.includes(d) ? selected.filter((x) => x !== d) : [...selected, d]);
  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex items-center gap-2 bg-white border border-slate-200 rounded-md px-3 py-2 text-xs text-slate-700 hover:bg-slate-50"
      >
        <svg className="w-4 h-4 text-slate-500" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
          <circle cx="12" cy="8" r="4" />
          <path strokeLinecap="round" strokeLinejoin="round" d="M4 21a8 8 0 0116 0" />
        </svg>
        <span>{selected.length === 0 ? 'All Departments' : selected.length === 1 ? selected[0] : `${selected.length} Departments`}</span>
        <svg className={`w-3 h-3 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div className="absolute right-0 mt-2 w-56 bg-white border border-slate-200 rounded-xl shadow-xl z-40">
          <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100">
            <span className="text-xs font-semibold text-slate-700">Department</span>
            <button onClick={() => onChange([])} className="text-[11px] text-indigo-600 hover:underline">
              Clear all
            </button>
          </div>
          <div className="py-1 max-h-72 overflow-auto thin-scroll">
            {departments.length === 0 && <p className="px-3 py-2 text-xs text-slate-500">No departments in this range</p>}
            {departments.map((d) => (
              <label key={d} className="flex items-center gap-3 px-3 py-2 hover:bg-slate-50 cursor-pointer">
                <input type="checkbox" checked={selected.includes(d)} onChange={() => toggle(d)} className="accent-indigo-600 w-4 h-4 rounded" />
                <span className="text-xs text-slate-700">{d}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
`````

### `frontend/src/components/InspectorCard.tsx`

`````tsx
import type { PersonSummary, StatusDef } from '@/types/workforce';
import { avatarColor, fmtHours, fmtPercent } from '@/lib/format';
import TaskBreakdown from './TaskBreakdown';

interface Props {
  summary: PersonSummary;
  statuses: StatusDef[];
  onSelect: (s: PersonSummary) => void;
}

export default function InspectorCard({ summary, statuses, onSelect }: Props) {
  const { person } = summary;
  const pct = Math.min(100, summary.totalHours ? (summary.assignedHours / summary.totalHours) * 100 : 0);
  const open = () => onSelect(summary);
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={open}
      onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget && (e.preventDefault(), open())}
      aria-label={`Open ${person.name}'s task board`}
      className="bg-white rounded-xl shadow-sm border border-slate-100 p-5 cursor-pointer hover:border-indigo-300 hover:shadow-md transition focus:outline-none focus:ring-2 focus:ring-indigo-400"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-white font-semibold ${avatarColor(person.id)}`}>
            {person.initials}
          </div>
          <div className="min-w-0">
            <h3 className="font-semibold text-slate-900 text-sm truncate">{person.name}</h3>
            <p className="text-[10px] text-indigo-600 font-medium">{person.department}</p>
            <p className="text-xs text-slate-500">
              {summary.activeTests} Active Test{summary.activeTests === 1 ? '' : 's'}
            </p>
          </div>
        </div>
        <div className="text-right shrink-0">
          <p className="text-xl font-bold text-slate-900 leading-none">{fmtPercent(summary.utilization)}</p>
          <p className="text-[10px] text-slate-500 mt-1">time with tests running</p>
        </div>
      </div>

      <div className="mt-4">
        <div className="flex justify-between text-xs text-slate-500 mb-1">
          <span>Hours with tests running</span>
          <span className="tabular-nums">
            {fmtHours(summary.assignedHours)} / {fmtHours(summary.totalHours)}
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
          <div className="h-full bg-blue-500 rounded-full" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <TaskBreakdown statuses={statuses} tests={summary.tests} />
      <p className="mt-3 text-xs font-medium text-indigo-600">
        View task board · {summary.tests.length} test{summary.tests.length === 1 ? '' : 's'} →
      </p>
    </div>
  );
}
`````

### `frontend/src/components/InspectorTaskBoard.tsx`

`````tsx
'use client';
import { useEffect, useMemo, useState } from 'react';
import TestCard from './TestCard';
import { avatarColor, fmtHours, fmtPercent } from '@/lib/format';
import { devicePageUrl } from '@/lib/runtimeConfig';
import { norm } from '@/lib/text';
import type { PersonSummary, StatusDef, StatusKey } from '@/types/workforce';

interface Props {
  summary: PersonSummary;
  statuses: StatusDef[];
  rangeLabel: string;
  /** Tests per page in each column ("Show more" adds this many). */
  pageSize: number;
  onClose: () => void;
}

/** One person's tests in the range: a column per status, newest first, paged inside each column. */
export default function InspectorTaskBoard({ summary, statuses, rangeLabel, pageSize, onClose }: Props) {
  const { person, tests } = summary;
  const [query, setQuery] = useState('');
  const [type, setType] = useState('All');
  const [shown, setShown] = useState<Partial<Record<StatusKey, number>>>({});

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const types = useMemo(() => ['All', ...new Set(tests.map((t) => t.testType))], [tests]);
  const visible = useMemo(() => {
    const q = norm(query);
    return tests.filter(
      (t) =>
        (type === 'All' || t.testType === type) &&
        (!q || [t.testName, t.partName, t.partNumber, t.supplier, t.deviceName, t.planId ?? ''].some((f) => norm(f).includes(q))),
    );
  }, [tests, query, type]);

  // A new search or filter starts every column from its first page.
  const filter = (apply: () => void) => {
    apply();
    setShown({});
  };

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-100" role="dialog" aria-modal="true" aria-label={`${person.name} tasks`}>
      <header className="bg-white border-b border-slate-200 px-6 py-3 flex items-center gap-4 flex-wrap">
        <button onClick={onClose} className="flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800" aria-label="Back to dashboard">
          <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" />
          </svg>
          Dashboard
        </button>
        <div className="h-6 w-px bg-slate-200" />
        <div className="flex items-center gap-3 min-w-0">
          <div className={`w-10 h-10 shrink-0 rounded-full flex items-center justify-center text-white font-semibold ${avatarColor(person.id)}`}>
            {person.initials}
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-slate-900 leading-tight truncate">{person.name}</h2>
            <p className="text-xs text-indigo-600 font-medium">{person.department}</p>
            <p className="text-[10px] text-slate-400 font-mono" title="IOsense contact ID, for people.aliases in dashboard-config.json">
              Contact ID {person.id}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-600 ml-auto flex-wrap">
          <span className="rounded-md bg-slate-100 px-2 py-1">{rangeLabel}</span>
          <span className="rounded-md bg-slate-100 px-2 py-1">
            <b className="text-slate-900">{fmtPercent(summary.utilization)}</b> time with tests running
          </span>
          <span className="rounded-md bg-slate-100 px-2 py-1">
            <b className="text-slate-900">{fmtHours(summary.assignedHours)}</b> / {fmtHours(summary.totalHours)}
          </span>
          <span className="rounded-md bg-slate-100 px-2 py-1">
            <b className="text-slate-900">{tests.length}</b> test{tests.length === 1 ? '' : 's'}
          </span>
        </div>
      </header>

      <div className="px-6 py-3 flex items-center gap-3 flex-wrap">
        <div className="relative w-full max-w-xs">
          <svg className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
            <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-4.35-4.35M11 19a8 8 0 100-16 8 8 0 000 16z" />
          </svg>
          <input
            type="text"
            value={query}
            onChange={(e) => filter(() => setQuery(e.target.value))}
            placeholder="Search tests, parts, chambers, plan IDs..."
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-indigo-400"
          />
        </div>
        {types.length > 2 && (
          <div className="flex items-center gap-1" role="group" aria-label="Test type">
            {types.map((t) => (
              <button
                key={t}
                onClick={() => filter(() => setType(t))}
                aria-pressed={type === t}
                className={`rounded-md px-2.5 py-1.5 text-xs border ${
                  type === t ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                }`}
              >
                {t}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex-1 min-h-0 overflow-x-auto px-6 pb-4 thin-scroll">
        <div className="flex gap-3 h-full items-start">
          {statuses.map((s) => {
            const col = visible.filter((t) => t.status === s.key);
            const limit = shown[s.key] ?? pageSize;
            return (
              <section key={s.key} className="w-80 shrink-0 max-h-full flex flex-col rounded-xl bg-slate-200/60" aria-label={s.label}>
                <div className="flex items-center gap-2 px-3 py-2.5">
                  <span className={`w-2.5 h-2.5 rounded-sm ${s.color}`} />
                  <span className="text-xs font-semibold uppercase tracking-wide text-slate-700">{s.label}</span>
                  <span className="text-xs text-slate-500 tabular-nums">{col.length}</span>
                </div>
                <div className="flex-1 min-h-0 overflow-y-auto px-2 pb-2 space-y-2 thin-scroll">
                  {col.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-slate-300 py-6 text-center text-xs text-slate-500">No tests</p>
                  ) : (
                    col.slice(0, limit).map((t) => <TestCard key={t.id} test={t} status={s} deviceUrl={devicePageUrl(t.devID)} />)
                  )}
                  {col.length > limit && (
                    <button
                      type="button"
                      onClick={() => setShown({ ...shown, [s.key]: limit + pageSize })}
                      className="w-full rounded-md border border-slate-300 bg-white py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                    >
                      Show {Math.min(pageSize, col.length - limit)} more · {Math.min(limit, col.length)} of {col.length}
                    </button>
                  )}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
`````

### `frontend/src/components/KPISection.tsx`

`````tsx
interface Props {
  total: number;
  active: number;
  avgUtil: number;
}

/* Definitions (iosense.md §5–6): Active = tied to at least one test overlapping the range; Total = Active plus idle
   members of the departments listed in people.inspectorDepartments; utilization = time with tests running. */

const Card = ({
  label,
  value,
  icon,
  iconBg,
  hint,
}: {
  label: string;
  value: string | number;
  icon: React.ReactNode;
  iconBg: string;
  hint: string;
}) => (
  <div className="bg-white rounded-xl shadow-sm border border-slate-100 p-5 flex items-center gap-4 flex-1">
    <div className={`w-12 h-12 rounded-lg flex items-center justify-center ${iconBg}`}>{icon}</div>
    <div>
      <p className="text-xs text-slate-500 font-medium">{label}</p>
      <p className="text-2xl font-bold text-slate-900 mt-0.5">{value}</p>
      <p className="text-[11px] text-slate-500 mt-0.5">{hint}</p>
    </div>
  </div>
);

export default function KPISection({ total, active, avgUtil }: Props) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
      <Card
        label="Total Inspectors"
        value={total}
        hint="Active, plus listed inspector departments"
        iconBg="bg-indigo-50"
        icon={
          <svg className="w-6 h-6 text-indigo-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a4 4 0 00-3-3.87M9 20H4v-2a4 4 0 013-3.87m6-5.13a4 4 0 11-8 0 4 4 0 018 0zm6 0a4 4 0 11-8 0 4 4 0 018 0z" />
          </svg>
        }
      />
      <Card
        label="Active Inspectors"
        value={active}
        hint="With tests in this date range"
        iconBg="bg-emerald-50"
        icon={
          <svg className="w-6 h-6 text-emerald-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
        }
      />
      <Card
        label="Average Utilization"
        value={`${avgUtil}%`}
        hint="Time with tests running, across active inspectors"
        iconBg="bg-violet-50"
        icon={
          <svg className="w-6 h-6 text-violet-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" d="M3 17l6-6 4 4 8-8" />
          </svg>
        }
      />
    </div>
  );
}
`````

### `frontend/src/components/ManpowerDashboard.tsx`

`````tsx
'use client';
import { useCallback, useEffect, useMemo, useState } from 'react';
import DateRangePicker, { type DateRange } from './DateRangePicker';
import { DepartmentFilter, PeopleFilter, matchesSearch } from './Filters';
import InspectorCard from './InspectorCard';
import InspectorTaskBoard from './InspectorTaskBoard';
import KPISection from './KPISection';
import { DataNotices, UnmatchedNames } from './Notices';
import SignInNotice from './SignInNotice';
import { useWorkforce } from '@/hooks/useWorkforce';
import { fmtTime, rangeLabel } from '@/lib/format';
import { runtimeConfig } from '@/lib/runtimeConfig';
import { totals } from '@/lib/workforce';
import type { PersonSummary } from '@/types/workforce';

const today = (): DateRange => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  return { start, end, presetLabel: 'Today', periodicity: 'Hourly' };
};

const SIDEBAR = [
  'M3 12l9-9 9 9M5 10v10h14V10',
  'M4 6h16M4 12h16M4 18h16',
  'M9 17v-6h13v6M9 11V5h13v6M3 5h4v14H3z',
  'M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2',
];

export default function ManpowerDashboard() {
  // Set on the client only, so the static HTML never carries the build date.
  const [range, setRange] = useState<DateRange | null>(null);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the clock is client-only.
    setRange(today());
  }, []);
  const span = useMemo(() => (range ? { start: range.start.getTime(), end: range.end.getTime() } : null), [range]);
  const data = useWorkforce(span);
  const view = data.view;

  const [search, setSearch] = useState('');
  const [personIds, setPersonIds] = useState<string[]>([]);
  const [departments, setDepartments] = useState<string[]>([]);
  const [selected, setSelected] = useState<PersonSummary | null>(null);
  const closeBoard = useCallback(() => setSelected(null), []);

  const people = useMemo(() => {
    const all = view?.people ?? [];
    return all.filter(
      (s) =>
        (!departments.length || departments.includes(s.person.department)) &&
        (personIds.length ? personIds.includes(s.person.id) : matchesSearch(s.person, search)),
    );
  }, [view, departments, personIds, search]);
  const kpi = totals(people);
  const filtered = !!(search || personIds.length || departments.length);
  const clearFilters = () => {
    setSearch('');
    setPersonIds([]);
    setDepartments([]);
  };
  const cfg = runtimeConfig();

  return (
    <div className="min-h-screen flex bg-slate-100">
      <aside className="w-14 bg-slate-900 flex flex-col items-center py-4 gap-1" aria-hidden>
        <div className="w-9 h-9 rounded-md bg-indigo-500 flex items-center justify-center text-white font-bold mb-3">M</div>
        {SIDEBAR.map((d, i) => (
          <span key={d} className={`w-10 h-10 rounded-md flex items-center justify-center ${i === 2 ? 'bg-slate-700 text-white' : 'text-slate-500'}`}>
            <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d={d} />
            </svg>
          </span>
        ))}
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-slate-200 flex items-center justify-between gap-3 px-6 py-3 flex-wrap">
          <h1 className="text-base font-semibold text-slate-900">Workload Management Dashboard</h1>
          {view && data.status !== 'signin' && (
            <div className="flex items-center gap-3 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" aria-hidden />
                IOsense live
              </span>
              <span>Updated {fmtTime(view.asOf)}</span>
              <button onClick={data.reload} disabled={data.isRefreshing} className="rounded-md border border-slate-200 px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
                {data.isRefreshing ? 'Refreshing…' : 'Refresh'}
              </button>
              <button onClick={data.signOut} className="font-medium text-slate-600 hover:text-slate-900">
                Sign out
              </button>
            </div>
          )}
        </header>
        {/* Keeps the current view while a new range loads. */}
        <div className="h-0.5 bg-transparent" aria-hidden>
          {data.isRefreshing && <div className="h-full w-1/3 animate-pulse bg-indigo-500" />}
        </div>

        <main className="flex-1 p-6 overflow-auto" aria-busy={data.isRefreshing || data.isInitialLoad}>
          {data.status === 'signin' ? (
            <SignInNotice reason={data.error} portalUrl={cfg.iosenseOrganisation} />
          ) : data.isInitialLoad || !range ? (
            <p className="text-slate-500 text-sm">Loading from IOsense…</p>
          ) : data.status === 'error' && !view ? (
            <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              <p>{data.error}</p>
              <button onClick={data.reload} className="mt-3 rounded-md bg-red-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-red-800">
                Try again
              </button>
            </div>
          ) : view ? (
            <>
              <div className="flex items-center justify-between gap-3 mb-5 flex-wrap">
                <PeopleFilter people={view.people.map((p) => p.person)} search={search} onSearch={setSearch} selected={personIds} onSelect={setPersonIds} />
                <div className="flex items-center gap-2">
                  <DateRangePicker value={range} onChange={setRange} />
                  <DepartmentFilter departments={view.departments} selected={departments} onChange={setDepartments} />
                </div>
              </div>

              {data.status === 'error' && (
                <div role="alert" className="mb-4 flex items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800">
                  <span>This range could not be loaded: {data.error} The figures below are from the previous load.</span>
                  <button onClick={data.reload} className="ml-auto font-medium underline">
                    Try again
                  </button>
                </div>
              )}
              <DataNotices notices={view.notices} />
              <UnmatchedNames names={view.unmatched} />

              <KPISection total={kpi.totalInspectors} active={kpi.activeInspectors} avgUtil={Math.round(kpi.averageUtilization)} />

              <div className="mt-5">
                {people.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">
                    {filtered ? (
                      <>
                        No inspectors match these filters.{' '}
                        <button onClick={clearFilters} className="font-medium text-indigo-600 hover:underline">
                          Clear filters
                        </button>
                      </>
                    ) : (
                      'No tests in this date range. Pick another range.'
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {people.map((s) => (
                      <InspectorCard key={s.person.id} summary={s} statuses={view.statuses} onSelect={setSelected} />
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : null}
        </main>
      </div>

      {selected && view && range && (
        <InspectorTaskBoard
          key={`${selected.person.id}|${view.asOf}`}
          summary={view.people.find((p) => p.person.id === selected.person.id) ?? selected}
          statuses={view.statuses}
          rangeLabel={rangeLabel(range)}
          pageSize={cfg.taskBoard.pageSize}
          onClose={closeBoard}
        />
      )}
    </div>
  );
}
`````

### `frontend/src/components/Notices.tsx`

`````tsx
'use client';
import { useState } from 'react';
import type { UnmatchedName, UnmatchedReason } from '@/types/workforce';

/** Problems with the data the user should know about, e.g. a device IOsense didn't answer for. */
export function DataNotices({ notices }: { notices: string[] }) {
  if (!notices.length) return null;
  return (
    <div role="status" className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
      <ul className="space-y-1">
        {notices.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </div>
  );
}

const REASON: Record<UnmatchedReason, string> = {
  'no match': 'matches no one',
  ambiguous: 'matches more than one person',
  blank: 'no inspector entered',
  'alias target unknown': 'alias points to an unknown contact',
};

/**
 * Inspector values from the test logs that couldn't be tied to exactly one person. Their tests are
 * on no card until LG adds an alias, so the list stays visible, with each raw value and its test count.
 */
export function UnmatchedNames({ names }: { names: UnmatchedName[] }) {
  const [open, setOpen] = useState(true);
  if (!names.length) return null;
  const tests = names.reduce((s, n) => s + n.tests, 0);
  return (
    <section aria-label="Unmatched names" className="mb-4 rounded-lg border border-amber-200 bg-white">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-xs text-slate-800"
      >
        <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" aria-hidden />
        <span>
          <b className="font-semibold">Unmatched names:</b> {names.length} inspector name{names.length === 1 ? '' : 's'} in the test logs could not be
          tied to one person, so {tests} test{tests === 1 ? ' is' : 's are'} not on any card.
        </span>
        <span className="ml-auto shrink-0 font-medium text-indigo-600">{open ? 'Hide' : 'Show'}</span>
      </button>
      {open && (
        <div className="border-t border-amber-100 px-4 pb-3 pt-2">
          <table className="w-full max-w-2xl text-xs">
            <thead>
              <tr className="text-left text-[11px] uppercase tracking-wide text-slate-500">
                <th className="py-1 font-medium">Name as typed</th>
                <th className="py-1 font-medium">Tests</th>
                <th className="py-1 font-medium">Why</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {names.map((n) => (
                <tr key={`${n.raw}|${n.reason}`}>
                  <td className="py-1.5 pr-4 font-mono text-slate-900">{n.raw || '(blank)'}</td>
                  <td className="py-1.5 pr-4 tabular-nums text-slate-900">{n.tests}</td>
                  <td className="py-1.5 text-slate-600">{REASON[n.reason]}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2 text-[11px] text-slate-500">
            To fix one, add it to <code className="font-mono">people.aliases</code> in <code className="font-mono">dashboard-config.json</code>{' '}with the
            person&apos;s contact ID (shown on their task board). Names are never guessed.
          </p>
        </div>
      )}
    </section>
  );
}
`````

### `frontend/src/components/SignInNotice.tsx`

`````tsx
'use client';

interface Props {
  /** Why there is no session: none yet, it expired, the address's token was refused, or the user signed out. */
  reason: string | null;
  /** IOsense web app, where users generate the token. */
  portalUrl: string;
}

/**
 * Shown when there is no IOsense session. There is no sign-in form: the dashboard signs in from an
 * SSO token in its address (`#sso=<token>`), as links from IOsense provide.
 */
export default function SignInNotice({ reason, portalUrl }: Props) {
  const here = typeof window === 'undefined' ? '' : `${window.location.origin}${window.location.pathname}`;
  return (
    <div role="status" aria-label="Not signed in" className="mx-auto mt-10 w-full max-w-lg rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
      <h2 className="text-[15px] font-semibold text-slate-900">Open this dashboard with an IOsense SSO token</h2>
      {reason && <p className="mt-2 text-[13px] text-slate-700">{reason}</p>}
      <p className="mt-3 text-[13px] text-slate-600">Add the token to the end of the address:</p>
      <p className="mt-1.5 break-all rounded-md bg-slate-100 px-2.5 py-1.5 font-mono text-xs text-slate-800">{here}#sso=&lt;SSO token&gt;</p>
      <p className="mt-3 text-[13px] text-slate-600">
        Get a token in IOsense under <b className="font-semibold">Profile → Generate Token</b>. Each token works once.
      </p>
      <a href={portalUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex text-[13px] font-medium text-indigo-600 hover:underline">
        Open IOsense ↗
      </a>
    </div>
  );
}
`````

### `frontend/src/components/TaskBreakdown.tsx`

`````tsx
'use client';
import { useState } from 'react';
import type { StatusDef, Test } from '@/types/workforce';

const PREVIEW = 5;

/** Count per status; the chevron lists the newest tests of that status. Clicks elsewhere reach the card. */
export default function TaskBreakdown({ statuses, tests }: { statuses: StatusDef[]; tests: Test[] }) {
  const [open, setOpen] = useState<Record<string, boolean>>({});

  return (
    <div className="mt-4">
      <p className="text-xs font-semibold text-slate-700 mb-2">Test Status Breakdown</p>
      <div className="divide-y divide-slate-100">
        {statuses.map((s) => {
          const list = tests.filter((t) => t.status === s.key);
          const isOpen = open[s.key] && list.length > 0;
          return (
            <div key={s.key} className="py-1.5">
              <div className="w-full flex items-center justify-between text-xs text-slate-700">
                <span className="flex items-center gap-2">
                  {/* Only the chevron expands, so the rest of the row can open the card's board */}
                  <button
                    type="button"
                    disabled={!list.length}
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpen({ ...open, [s.key]: !isOpen });
                    }}
                    onKeyDown={(e) => e.stopPropagation()}
                    aria-expanded={!!isOpen}
                    aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${s.label}`}
                    className="-m-1 p-1 rounded hover:bg-slate-100 disabled:hover:bg-transparent"
                  >
                    <svg
                      className={`w-3 h-3 text-slate-400 transition-transform ${isOpen ? 'rotate-90' : ''} ${list.length ? '' : 'opacity-30'}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2"
                      viewBox="0 0 24 24"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5l7 7-7 7" />
                    </svg>
                  </button>
                  <span className={`w-2.5 h-2.5 rounded-sm ${s.color}`} />
                  <span>{s.label}</span>
                </span>
                <span className="font-semibold text-slate-700 tabular-nums">{list.length}</span>
              </div>
              {isOpen && (
                <ul className="mt-1.5 ml-7 space-y-1">
                  {list.slice(0, PREVIEW).map((t) => (
                    <li key={t.id} className="flex items-center gap-2 text-xs text-slate-600">
                      <span className={`w-1.5 h-1.5 shrink-0 rounded-full ${s.color}`} />
                      <span className="truncate">{t.testName}</span>
                      <span className="ml-auto shrink-0 text-[11px] text-slate-400">{t.deviceName}</span>
                    </li>
                  ))}
                  {list.length > PREVIEW && <li className="text-[11px] text-slate-500">+{list.length - PREVIEW} more on the task board</li>}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
`````

### `frontend/src/components/TestCard.tsx`

`````tsx
import type { StatusDef, Test } from '@/types/workforce';
import { fmtDateTime, fmtSpan } from '@/lib/format';

/** When the test runs, worded for where it is now. */
function when(t: Test): string {
  switch (t.status) {
    case 'scheduled':
      return `Starts ${fmtDateTime(t.start)} · ends ${fmtDateTime(t.end)}`;
    case 'inProgress':
      return `Started ${fmtDateTime(t.start)} · ends ${fmtDateTime(t.end)}`;
    default:
      return `${fmtDateTime(t.start)} → ${fmtDateTime(t.end)}`;
  }
}

const Icon = ({ d, className = 'w-3.5 h-3.5' }: { d: string; className?: string }) => (
  <svg className={`${className} shrink-0`} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden>
    <path strokeLinecap="round" strokeLinejoin="round" d={d} />
  </svg>
);
const CALENDAR = 'M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z';
const CHIP = 'M9 3v2m6-2v2M9 19v2m6-2v2M3 9h2m-2 6h2m14-6h2m-2 6h2M7 19h10a2 2 0 002-2V7a2 2 0 00-2-2H7a2 2 0 00-2 2v10a2 2 0 002 2zM9 9h6v6H9V9z';

interface Props {
  test: Test;
  status: StatusDef;
  /** The device's IOsense page, or null when none is configured. */
  deviceUrl: string | null;
}

export default function TestCard({ test, status, deviceUrl }: Props) {
  const part = [test.partName, test.partNumber].filter(Boolean).join(' · ');
  return (
    <article className="bg-white rounded-lg border border-slate-200 shadow-sm p-3">
      <p className="text-sm font-medium leading-snug text-slate-900">{test.testName}</p>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600">
          <span className={`w-2 h-2 rounded-full ${status.color}`} />
          {status.label}
        </span>
        <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">{test.testType}</span>
        {test.productCategory && <span className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-700">{test.productCategory}</span>}
      </div>

      <div className="mt-2 flex items-center gap-1.5 text-xs">
        <Icon d={CHIP} className="w-3.5 h-3.5 text-slate-400" />
        {deviceUrl ? (
          <a
            href={deviceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-indigo-600 hover:underline"
            aria-label={`Open ${test.deviceName} in IOsense`}
          >
            {test.deviceName} ↗
          </a>
        ) : (
          <span className="text-slate-700">{test.deviceName}</span>
        )}
      </div>

      {(part || test.supplier) && (
        <p className="mt-1 text-xs text-slate-500">
          {part}
          {part && test.supplier ? ' — ' : ''}
          {test.supplier}
        </p>
      )}

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-600">
          <Icon d={CALENDAR} className="w-3 h-3" />
          {when(test)}
        </span>
        <span className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-600">{fmtSpan(test.end - test.start)}</span>
        {test.sampleQuantity != null && (
          <span className="rounded-md border border-slate-200 px-1.5 py-0.5 text-[11px] text-slate-600">
            {test.sampleQuantity} sample{test.sampleQuantity === 1 ? '' : 's'}
          </span>
        )}
      </div>

      {test.planId && <p className="mt-2 text-[10px] font-mono text-slate-400">{test.planId}</p>}
    </article>
  );
}
`````

### `frontend/src/hooks/useWorkforce.ts`

`````ts
'use client';
import { useCallback, useEffect, useState } from 'react';
import { AuthRequiredError, signIn, signOut, takeSsoFromUrl } from '@/auth/session';
import { loadRuntimeConfig } from '@/lib/runtimeConfig';
import { loadWorkforce } from '@/services/workforceService';
import type { Range, WorkforceView } from '@/types/workforce';

type Status = 'starting' | 'loading' | 'ready' | 'error' | 'signin';

/**
 * Loads the site settings, signs in from an `#sso=` / `?sso=` token in the address if there is one,
 * then loads the selected range. While a new range loads, the previous view stays on screen
 * (`isRefreshing`). A missing or rejected session shows how to open the dashboard with a token.
 */
export function useWorkforce(range: Range | null) {
  const [ready, setReady] = useState(false);
  const [view, setView] = useState<WorkforceView | null>(null);
  const [status, setStatus] = useState<Status>('starting');
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  // Why the token in the address was refused; kept over the later "no session" error.
  const [ssoError, setSsoError] = useState<string | null>(null);

  // Settings first, so every call goes to this site's IOsense; then any token in the address, used once.
  useEffect(() => {
    let alive = true;
    (async () => {
      await loadRuntimeConfig();
      const sso = takeSsoFromUrl();
      if (sso) {
        try {
          await signIn(sso);
        } catch (e) {
          if (alive) setSsoError(e instanceof Error ? e.message : 'Sign-in failed.');
        }
      }
      if (alive) setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  // A token added to the address of an open page (only the #fragment changes, so the browser doesn't reload).
  useEffect(() => {
    if (!ready) return;
    const onHash = async () => {
      const sso = takeSsoFromUrl();
      if (!sso) return;
      try {
        await signIn(sso);
        setSsoError(null);
      } catch (e) {
        setSsoError(e instanceof Error ? e.message : 'Sign-in failed.');
      }
      setAttempt((n) => n + 1);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [ready]);

  const start = range?.start;
  const end = range?.end;
  useEffect(() => {
    if (!ready || start == null || end == null) return;
    const ac = new AbortController();
    // eslint-disable-next-line react-hooks/set-state-in-effect -- request lifecycle state.
    setStatus('loading');
    loadWorkforce({ start, end }, { asOf: Date.now(), signal: ac.signal })
      .then((v) => {
        if (ac.signal.aborted) return;
        setView(v);
        setError(null);
        setStatus('ready');
      })
      .catch((e: unknown) => {
        if (ac.signal.aborted || (e instanceof DOMException && e.name === 'AbortError')) return;
        setError(e instanceof Error ? e.message : 'Unable to load the workforce data.');
        if (e instanceof AuthRequiredError) {
          setView(null);
          setStatus('signin');
        } else setStatus('error');
      });
    return () => ac.abort();
  }, [ready, start, end, attempt]);

  /** Reloads from IOsense (Refresh, or after signing in). */
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const leave = useCallback(() => {
    signOut();
    setView(null);
    setError('You signed out.');
    setSsoError(null);
    setStatus('signin');
  }, []);

  return {
    view,
    status,
    error: status === 'signin' ? (ssoError ?? error) : error,
    isInitialLoad: (status === 'loading' || status === 'starting') && view == null,
    isRefreshing: status === 'loading' && view != null,
    reload,
    signOut: leave,
  };
}
`````

### `frontend/src/lib/format.ts`

`````ts
/* Display formats. Times show in the browser's zone (IST for LG's users). */

const HOUR = 3_600_000;

export const fmtDateTime = (ms: number) =>
  new Date(ms).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });

export const fmtDay = (ms: number) => new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

export const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });

/** 0.5 h, 15.5 h, 24 h, 312 h */
export function fmtHours(h: number): string {
  const r = h >= 100 ? Math.round(h) : Math.round(h * 10) / 10;
  return `${r} h`;
}

/** A test's length: "45 min", "6 h", "21 d". */
export function fmtSpan(ms: number): string {
  if (ms < HOUR) return `${Math.max(1, Math.round(ms / 60_000))} min`;
  if (ms < 48 * HOUR) return `${Math.round((ms / HOUR) * 10) / 10} h`;
  return `${Math.round(ms / (24 * HOUR))} d`;
}

export const fmtPercent = (p: number) => `${Math.round(p)}%`;

/** "Today · 2 Nov" or "Previous Month · 1 Oct – 31 Oct" */
export function rangeLabel(r: { start: Date; end: Date; presetLabel: string }): string {
  const same = r.start.toDateString() === r.end.toDateString();
  return `${r.presetLabel} · ${fmtDay(r.start.getTime())}${same ? '' : ` – ${fmtDay(r.end.getTime())}`}`;
}

/** A stable avatar colour per person. */
const AVATAR = ['bg-pink-500', 'bg-emerald-600', 'bg-orange-500', 'bg-indigo-500', 'bg-purple-500', 'bg-rose-500', 'bg-cyan-600', 'bg-teal-600', 'bg-blue-500', 'bg-violet-500', 'bg-fuchsia-500', 'bg-lime-600', 'bg-amber-600'];
export function avatarColor(id: string): string {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) | 0;
  return AVATAR[Math.abs(h) % AVATAR.length];
}
`````

### `frontend/src/lib/people.test.ts`

`````ts
import { describe, expect, it } from 'vitest';
import { buildPeople, makeMatcher, type ContactRecord, type PeopleConfig } from './people';

// Made-up people only. ".example" domains never belong to real companies.
const cfg: PeopleConfig = { includeEmailDomains: ['lab.example'], excludeContactIds: [], aliases: {}, departments: {} };
const contact = (c: Partial<ContactRecord> & { id: string }): ContactRecord => ({
  name: '',
  emails: [],
  department: '',
  jobTitle: '',
  created: 0,
  ...c,
});

describe('buildPeople', () => {
  it('keeps only contacts with an email in an included domain, and drops excluded IDs', () => {
    const people = buildPeople(
      [
        contact({ id: 'a', name: 'Asha Verma', emails: ['Asha.Verma@Lab.Example'] }),
        contact({ id: 'b', name: 'Vendor Person', emails: ['vendor@other.example'] }),
        contact({ id: 'c', name: 'No Email' }),
        contact({ id: 'd', name: 'Left Company', emails: ['left@lab.example'] }),
      ],
      { ...cfg, excludeContactIds: ['d'] },
    );
    expect(people.map((p) => p.id)).toEqual(['a']);
    expect(people[0].emails).toEqual(['asha.verma@lab.example']);
  });

  it('merges contacts that share any email, even through a chain, taking name and department from the record with a Department', () => {
    const people = buildPeople(
      [
        contact({ id: 'old', name: 'Meera', emails: ['m.iyer@lab.example'], created: 1 }),
        contact({ id: 'new', name: 'Meera Iyer', emails: ['meera.iyer@lab.example', 'm.iyer@lab.example'], department: 'REF R&D', created: 5 }),
        contact({ id: 'third', name: 'M Iyer', emails: ['meera.iyer@lab.example'], created: 9 }),
      ],
      cfg,
    );
    expect(people).toHaveLength(1);
    expect(people[0]).toMatchObject({ id: 'new', name: 'Meera Iyer', department: 'REF R&D', contactIds: ['new', 'old', 'third'] });
    expect(people[0].emails).toEqual(['m.iyer@lab.example', 'meera.iyer@lab.example']);
  });

  it('without any Department, the older record wins', () => {
    const [p] = buildPeople(
      [contact({ id: 'later', name: 'Ravi Kumar', emails: ['ravi@lab.example'], created: 9 }), contact({ id: 'first', name: 'Ravi', emails: ['ravi@lab.example'], created: 1 })],
      cfg,
    );
    expect(p).toMatchObject({ id: 'first', name: 'Ravi', department: 'Not set' });
  });

  it('department: override, else Department, else jobTitle, else "Not set"; invisible characters removed', () => {
    const people = buildPeople(
      [
        contact({ id: 'a', name: 'A One', emails: ['a@lab.example'], department: '⁠TL Lab' }),
        contact({ id: 'b', name: 'B Two', emails: ['b@lab.example'], jobTitle: 'Team Leader' }),
        contact({ id: 'c', name: 'C Three', emails: ['c@lab.example'] }),
        contact({ id: 'd', name: 'D Four', emails: ['d@lab.example'], department: 'Admin' }),
      ],
      { ...cfg, departments: { d: 'QA Lab' } },
    );
    expect(Object.fromEntries(people.map((p) => [p.id, p.department]))).toEqual({ a: 'TL Lab', b: 'Team Leader', c: 'Not set', d: 'QA Lab' });
  });

  it('collapses spaces in names (whole name often in "first", last name " ")', () => {
    const [p] = buildPeople([contact({ id: 'a', name: '  Kiran   Das ', emails: ['k@lab.example'] })], cfg);
    expect(p).toMatchObject({ name: 'Kiran Das', initials: 'KD' });
  });
});

describe('makeMatcher', () => {
  const people = buildPeople(
    [
      contact({ id: 'asha', name: 'Asha Verma', emails: ['asha.verma@lab.example'] }),
      contact({ id: 'ravi', name: 'Ravi', emails: ['ravi@lab.example'] }),
      contact({ id: 'neha1', name: 'Neha Gupta', emails: ['neha.g@lab.example'] }),
      contact({ id: 'neha2', name: 'Neha Rao', emails: ['neha.r@lab.example'] }),
      contact({ id: 'sam1', name: 'Sam Lee', emails: ['sam1@lab.example'] }),
      contact({ id: 'sam2', name: 'Sam Lee', emails: ['sam2@lab.example'] }),
      contact({ id: 'kiran', name: 'Kiran Das', emails: ['kiran@lab.example', 'kd@lab.example'] }),
      contact({ id: 'kiran-dup', name: 'K Das', emails: ['kd@lab.example'] }),
    ],
    cfg,
  );
  const who = (raw: string, aliases: Record<string, string> = {}) => {
    const m = makeMatcher(people, aliases)(raw);
    return 'person' in m ? m.person.id : m.reason;
  };

  it('matches an email in any case', () => expect(who(' Asha.Verma@LAB.example ')).toBe('asha'));
  it('matches an exact full name', () => expect(who('asha  verma')).toBe('asha'));
  it('matches a first name only when exactly one person has it', () => {
    expect(who('Asha')).toBe('asha');
    expect(who('Neha')).toBe('ambiguous');
  });
  it('a single-word full name wins over the first-name step', () => expect(who('Ravi')).toBe('ravi'));
  it('two people with the same full name are ambiguous, never the first one', () => expect(who('Sam Lee')).toBe('ambiguous'));
  it('an unknown value, an email not in the contacts and a blank are unmatched', () => {
    expect(who('Unknown Person')).toBe('no match');
    expect(who('someone@other.example')).toBe('no match');
    expect(who('   ')).toBe('blank');
  });
  it('an alias resolves a value, including to a merged contact, and a bad alias target is reported', () => {
    expect(who('Neha', { neha: 'neha2' })).toBe('neha2');
    expect(who('KD', { kd: 'kiran-dup' })).toBe('kiran');
    expect(who('Neha', { Neha: 'nobody' })).toBe('alias target unknown');
  });
  it('ignores invisible characters in the typed value', () => expect(who('​Asha Verma⁠')).toBe('asha'));
});
`````

### `frontend/src/lib/people.ts`

`````ts
import type { Person, UnmatchedReason } from '@/types/workforce';
import { clean, norm } from './text';

/** The contact fields this dashboard keeps. Phone numbers and other fields are dropped on arrival. */
export interface ContactRecord {
  id: string;
  name: string;
  emails: string[];
  /** Value of the Department custom column ('' when unset). */
  department: string;
  jobTitle: string;
  /** When the contact was created (epoch ms), for picking the older of two records. */
  created: number;
}

export interface PeopleConfig {
  /** Keep contacts with an email in one of these domains. Empty = no domain filter. */
  includeEmailDomains: string[];
  excludeContactIds: string[];
  /** Raw inspector value → contact ID, maintained by LG for values that match no one. */
  aliases: Record<string, string>;
  /** Contact ID → department, overriding IOsense. */
  departments: Record<string, string>;
}

export const NOT_SET = 'Not set';

export function initialsOf(name: string): string {
  const words = name.replace(/@.*/, '').split(/[\s._-]+/).filter(Boolean);
  const letters = words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2);
  return letters.toUpperCase();
}

/**
 * Contacts → people: keep lab staff (email domain, exclusions), then merge contacts that share
 * any email. The record with a Department (else the older one) gives the name and department.
 */
export function buildPeople(contacts: readonly ContactRecord[], cfg: PeopleConfig): Person[] {
  const domains = cfg.includeEmailDomains.map((d) => norm(d).replace(/^@/, ''));
  const excluded = new Set(cfg.excludeContactIds.map(clean));
  const kept = contacts
    .map((c) => ({ ...c, emails: [...new Set(c.emails.map(norm).filter(Boolean))] }))
    .filter((c) => !excluded.has(c.id))
    .filter((c) => !domains.length || c.emails.some((e) => domains.some((d) => e.endsWith('@' + d))));

  // Union-find over contacts sharing an email (merges chains such as A–B, B–C into one person).
  const parent = kept.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const byEmail = new Map<string, number>();
  kept.forEach((c, i) => {
    for (const e of c.emails) {
      const j = byEmail.get(e);
      if (j == null) byEmail.set(e, i);
      else parent[find(i)] = find(j);
    }
  });
  const groups = new Map<number, typeof kept>();
  kept.forEach((c, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), c]));

  return [...groups.values()].map((group) => {
    const byAge = [...group].sort((a, b) => a.created - b.created);
    const primary = byAge.find((c) => clean(c.department)) ?? byAge[0];
    const override = group.map((c) => clean(cfg.departments[c.id])).find(Boolean);
    const department =
      override || clean(primary.department) || clean(primary.jobTitle) || byAge.map((c) => clean(c.jobTitle)).find(Boolean) || NOT_SET;
    const emails = [...new Set(group.flatMap((c) => c.emails))].sort();
    const name = clean(primary.name) || emails[0] || primary.id;
    return {
      id: primary.id,
      contactIds: group.map((c) => c.id).sort(),
      name,
      initials: initialsOf(name),
      emails,
      department,
    };
  });
}

export type MatchResult = { person: Person } | { reason: UnmatchedReason };

/**
 * Ties a test log's free-text inspector value to exactly one person, in the brief's order:
 * email → alias → exact full name → first name shared by no one else. Anything else is
 * unmatched: never guessed, never assigned to the first candidate.
 */
export function makeMatcher(people: readonly Person[], aliases: Record<string, string>) {
  const byContact = new Map<string, Person>();
  for (const p of people) for (const id of p.contactIds) byContact.set(id, p);
  const aliasMap = new Map(Object.entries(aliases).map(([raw, id]) => [norm(raw), clean(id)]));
  const firstWord = (p: Person) => norm(p.name).split(' ')[0];

  return (raw: string): MatchResult => {
    const v = norm(raw);
    if (!v) return { reason: 'blank' };
    if (v.includes('@')) {
      const hits = people.filter((p) => p.emails.includes(v));
      if (hits.length === 1) return { person: hits[0] };
      if (hits.length > 1) return { reason: 'ambiguous' };
    }
    if (aliasMap.has(v)) {
      const person = byContact.get(aliasMap.get(v)!);
      return person ? { person } : { reason: 'alias target unknown' };
    }
    const full = people.filter((p) => norm(p.name) === v);
    if (full.length === 1) return { person: full[0] };
    if (full.length > 1) return { reason: 'ambiguous' };
    if (!v.includes(' ') && !v.includes('@')) {
      const first = people.filter((p) => firstWord(p) === v);
      if (first.length === 1) return { person: first[0] };
      if (first.length > 1) return { reason: 'ambiguous' };
    }
    return { reason: 'no match' };
  };
}
`````

### `frontend/src/lib/runtimeConfig.ts`

`````ts
import type { Device } from '@/types/workforce';
import type { PeopleConfig } from './people';

/**
 * Per-site settings, read from /dashboard-config.json next to index.html (format: iosense.md §6).
 * The same static build serves every site; editing the file needs no rebuild.
 * JSON rather than a script, so the file can never run code. Never put a token or password in it.
 */
export interface RuntimeConfig {
  /** IOsense API, e.g. http://10.102.120.46:3002 */
  iosenseApiUrl: string;
  /** IOsense web origin, sent as the `organisation` header, e.g. http://10.102.120.46 */
  iosenseOrganisation: string;
  /** A device's IOsense page; {devID} is replaced. Empty = no links. */
  chamberPageUrl: string;
  devices: Device[];
  people: PeopleConfig & { inspectorDepartments: string[] };
  /** Statuses to show (keys from lib/status.ts). */
  statuses: string[];
  utilization: { mode: 'coverage' };
  taskBoard: { pageSize: number };
}

/**
 * Defaults = the shipped public/dashboard-config.json. Device names follow LG's Overview and the
 * Chamber Utilisation dashboard ("Chamber 01"); IOsense's own device names drop the zero.
 */
export const DEFAULT_CONFIG: RuntimeConfig = {
  iosenseApiUrl: 'http://10.102.120.46:3002',
  iosenseOrganisation: 'http://10.102.120.46',
  chamberPageUrl: 'http://10.102.120.46/devices/lg_env_chmbr_tst?devID={devID}',
  devices: [
    { devID: 'LGPLC_J1', name: 'Chamber 01' },
    { devID: 'LGPLC_K1', name: 'Chamber 04' },
    { devID: 'LGPLC_H1', name: 'Chamber 05' },
    { devID: 'LGPLC_E1', name: 'Chamber 07' },
    { devID: 'LGPLC_N1', name: 'Chamber 08' },
    { devID: 'LGPLC_M1', name: 'Chamber 09' },
    { devID: 'LGPLC_L1', name: 'Chamber 11' },
    { devID: 'LGPLC_A1', name: 'Chamber 12' },
    { devID: 'LGPLC_G1', name: 'Chamber B' },
    { devID: 'LGPLC_D1', name: 'Chamber C' },
    { devID: 'LGPLC_B1', name: 'Chamber D' },
    { devID: 'LGPLC_C1', name: 'Chamber F' },
    { devID: 'Non_Chamber_Tests', name: 'Bench tests' },
  ],
  people: {
    includeEmailDomains: ['lge.com', 'lgepartner.com'],
    excludeContactIds: [],
    aliases: {},
    departments: {},
    inspectorDepartments: [],
  },
  statuses: ['scheduled', 'inProgress', 'completed'],
  utilization: { mode: 'coverage' },
  taskBoard: { pageSize: 10 },
};

const text = (v: unknown, fallback: string) => (typeof v === 'string' && v.trim() ? v.trim() : fallback);
const list = (v: unknown, fallback: string[]) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : fallback);
const record = (v: unknown): Record<string, string> =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === 'string'))
    : {};

/** Validates a parsed dashboard-config.json; anything missing or malformed falls back to the default. */
export function parseConfig(json: unknown): RuntimeConfig {
  const j = (json && typeof json === 'object' ? json : {}) as Record<string, unknown>;
  const p = (j.people && typeof j.people === 'object' ? j.people : {}) as Record<string, unknown>;
  const d = DEFAULT_CONFIG;
  const devices = Array.isArray(j.devices)
    ? j.devices
        .filter((x): x is { devID: string; name?: unknown } => !!x && typeof x === 'object' && typeof (x as { devID?: unknown }).devID === 'string')
        .map((x) => ({ devID: x.devID.trim(), name: text(x.name, x.devID.trim()) }))
    : d.devices;
  const pageSize = Number((j.taskBoard as { pageSize?: unknown } | undefined)?.pageSize);
  return {
    iosenseApiUrl: text(j.iosenseApiUrl, d.iosenseApiUrl).replace(/\/+$/, ''),
    iosenseOrganisation: text(j.iosenseOrganisation, d.iosenseOrganisation),
    chamberPageUrl: typeof j.chamberPageUrl === 'string' ? j.chamberPageUrl.trim() : d.chamberPageUrl,
    devices: devices.length ? devices : d.devices,
    people: {
      includeEmailDomains: list(p.includeEmailDomains, d.people.includeEmailDomains),
      excludeContactIds: list(p.excludeContactIds, []),
      aliases: record(p.aliases),
      departments: record(p.departments),
      inspectorDepartments: list(p.inspectorDepartments, []),
    },
    statuses: list(j.statuses, d.statuses),
    utilization: { mode: 'coverage' },
    taskBoard: { pageSize: Number.isInteger(pageSize) && pageSize > 0 ? pageSize : d.taskBoard.pageSize },
  };
}

let current: RuntimeConfig = DEFAULT_CONFIG;
let loading: Promise<RuntimeConfig> | null = null;

/** Loads the site's settings once. A missing or broken file falls back to the defaults. */
export function loadRuntimeConfig(): Promise<RuntimeConfig> {
  loading ??= fetch('/dashboard-config.json', { cache: 'no-store' })
    .then((res) => (res.ok ? res.json() : {}))
    .catch(() => ({}))
    .then((json: unknown) => (current = parseConfig(json)));
  return loading;
}

/** Settings loaded so far (the defaults until loadRuntimeConfig resolves). */
export const runtimeConfig = (): RuntimeConfig => current;

/** A device's IOsense page, or null when no address is configured. Only http(s) addresses are used. */
export function devicePageUrl(devID: string): string | null {
  const template = current.chamberPageUrl;
  if (!/^https?:\/\//i.test(template)) return null;
  return template.replace(/\{devID\}/g, encodeURIComponent(devID));
}
`````

### `frontend/src/lib/status.ts`

`````ts
import type { StatusDef, StatusKey } from '@/types/workforce';

/** Every status the dashboard can show, in lifecycle order (the board's left-to-right order). */
export const STATUS_DEFS: StatusDef[] = [
  { key: 'scheduled', label: 'Scheduled', color: 'bg-orange-400' },
  { key: 'notStarted', label: 'Not Started', color: 'bg-slate-400' },
  { key: 'inProgress', label: 'In Progress', color: 'bg-blue-500' },
  { key: 'downtime', label: 'Downtime', color: 'bg-yellow-400' },
  { key: 'completed', label: 'Completed', color: 'bg-emerald-500' },
  { key: 'cancelled', label: 'Cancelled', color: 'bg-red-500' },
];

/**
 * Statuses classifyTest() can produce. Not Started, Downtime and Cancelled have no source in the
 * test logs yet (see iosense.md §4). To add one: give it a rule in classifyTest(), list it here,
 * then add it to "statuses" in dashboard-config.json.
 */
export const SUPPORTED_STATUSES: StatusKey[] = ['scheduled', 'inProgress', 'completed'];

/** Statuses to show: those in the config that classifyTest() supports, in lifecycle order. */
export function shownStatuses(configured?: readonly string[]): StatusDef[] {
  const wanted = new Set(configured?.length ? configured : SUPPORTED_STATUSES);
  return STATUS_DEFS.filter((s) => wanted.has(s.key) && SUPPORTED_STATUSES.includes(s.key));
}

/**
 * LG's status rule, as in Chamber Utilisation (adapter.ts toTestRun) and LG's own chamber pages:
 * a stored "Completed" is trusted; otherwise the dates decide. A stored "Not Started" or
 * "In Progress" whose end has passed is Completed, because the stored label lags.
 */
export function classifyTest(stored: string, start: number, end: number, now: number): StatusKey {
  if (stored === 'Completed' || end <= now) return 'completed';
  if (start <= now) return 'inProgress';
  return 'scheduled';
}
`````

### `frontend/src/lib/tests.ts`

`````ts
import type { Device, Test } from '@/types/workforce';
import { classifyTest } from './status';
import { clean, epoch, num } from './text';

const HOUR = 3_600_000;

/** A row of PUT /api/account/LGEC/testLogs/{page}/{limit}, as IOsense returns it (fields used here). */
export interface RawTestLog {
  _id: string;
  devID: string;
  planId?: string | null;
  testType?: string | null;
  productCategory?: string | null;
  partName?: string | null;
  partNumber?: string | null;
  supplierName?: string | null;
  testName?: string | null;
  inspector?: string | null;
  sampleQuantityTested?: number | string | null;
  /** ISO timestamps (UTC). */
  startDateTime?: string | null;
  endDateTime?: string | null;
  /** Hours; mostly null. */
  plannedDuration?: number | string | null;
  /** "Not Started" | "In Progress" | "Completed"; lags reality. */
  status?: string | null;
}

/** A test log → Test, or null when it has no usable start date. */
export function toTest(raw: RawTestLog, device: Device, now: number): Test | null {
  const start = epoch(raw.startDateTime);
  if (start == null) return null;
  const plannedHours = num(raw.plannedDuration);
  let end = epoch(raw.endDateTime);
  if (end == null || end < start) end = plannedHours != null && plannedHours > 0 ? start + plannedHours * HOUR : start;
  return {
    id: raw._id,
    devID: raw.devID,
    deviceName: device.name,
    testName: clean(raw.testName) || 'Untitled test',
    testType: clean(raw.testType) || 'Unspecified',
    productCategory: clean(raw.productCategory),
    partName: clean(raw.partName),
    partNumber: clean(raw.partNumber),
    supplier: clean(raw.supplierName),
    planId: clean(raw.planId) || undefined,
    sampleQuantity: num(raw.sampleQuantityTested),
    start,
    end,
    status: classifyTest(clean(raw.status), start, end, now),
    inspector: clean(raw.inspector),
  };
}

/** Converts rows, counting those that can't be shown. */
export function toTests(rows: readonly RawTestLog[], device: Device, now: number) {
  const tests: Test[] = [];
  let skipped = 0;
  for (const row of rows) {
    const t = toTest(row, device, now);
    if (t) tests.push(t);
    else skipped++;
  }
  return { tests, skipped };
}
`````

### `frontend/src/lib/text.ts`

`````ts
/* Tolerant readers: IOsense fields can be null, "", "N/A", padded, or carry invisible characters. */

const ZERO_WIDTH = /[​-‏⁠﻿]/g;

/** Display text: zero-width characters removed, whitespace collapsed, placeholders treated as empty. */
export function clean(v: unknown): string {
  const s = typeof v === 'string' ? v : v == null ? '' : String(v);
  const t = s.replace(ZERO_WIDTH, '').replace(/\s+/g, ' ').trim();
  return t === 'N/A' || t === 'None' || t === ':' || t === '------' ? '' : t;
}

/** Comparison key: clean() and lower-cased. */
export const norm = (v: unknown) => clean(v).toLowerCase();

export function num(v: unknown): number | null {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
}

/** ISO timestamp → epoch ms, or null. */
export function epoch(v: unknown): number | null {
  const t = typeof v === 'string' ? Date.parse(v) : NaN;
  return Number.isFinite(t) && t > 1e11 ? t : null;
}
`````

### `frontend/src/lib/utilization.ts`

`````ts
import type { Range } from '@/types/workforce';

export const HOUR_MS = 3_600_000;

/** Milliseconds covered by the union of spans clipped to the range; overlapping spans count once. */
export function coveredMs(spans: readonly { start: number; end: number }[], range: Range): number {
  const clipped = spans
    .map((s) => ({ start: Math.max(s.start, range.start), end: Math.min(s.end, range.end) }))
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);
  let total = 0;
  let cur: { start: number; end: number } | null = null;
  for (const s of clipped) {
    if (cur && s.start <= cur.end) cur.end = Math.max(cur.end, s.end);
    else {
      if (cur) total += cur.end - cur.start;
      cur = { ...s };
    }
  }
  return cur ? total + cur.end - cur.start : 0;
}

export interface Utilization {
  assignedHours: number;
  totalHours: number;
  /** 0–100. */
  percent: number;
}

/**
 * The one place utilization is defined. Coverage: hours in the range during which the person has
 * at least one test running (planned time included), divided by the range's hours (24 per day).
 * A test's span is chamber time, not person time, so parallel tests are counted once and the
 * result never exceeds 100%. An "effort" mode would replace this function.
 */
export function utilization(spans: readonly { start: number; end: number }[], range: Range): Utilization {
  const rangeMs = Math.max(0, range.end - range.start);
  const covered = coveredMs(spans, range);
  return {
    assignedHours: covered / HOUR_MS,
    totalHours: rangeMs / HOUR_MS,
    percent: rangeMs ? Math.min(100, (covered / rangeMs) * 100) : 0,
  };
}
`````

### `frontend/src/lib/workforce.test.ts`

`````ts
import { describe, expect, it } from 'vitest';
import { buildPeople } from './people';
import { classifyTest, shownStatuses } from './status';
import { toTest } from './tests';
import { coveredMs, utilization } from './utilization';
import { buildWorkforce, totals } from './workforce';
import type { Test } from '@/types/workforce';

const H = 3_600_000;
const day = { start: Date.parse('2026-11-02T00:00:00+05:30'), end: Date.parse('2026-11-02T23:59:59.999+05:30') };
const now = Date.parse('2026-11-02T12:00:00+05:30');
const at = (hh: number) => day.start + hh * H;

describe('status rule (LG / Chamber Utilisation)', () => {
  it('trusts a stored Completed, otherwise lets the dates decide', () => {
    expect(classifyTest('Completed', at(13), at(20), now)).toBe('completed');
    expect(classifyTest('Not Started', at(1), at(5), now)).toBe('completed');
    expect(classifyTest('In Progress', at(1), at(5), now)).toBe('completed');
    expect(classifyTest('Not Started', at(9), at(15), now)).toBe('inProgress');
    expect(classifyTest('In Progress', at(14), at(16), now)).toBe('scheduled');
  });
  it('shows only configured statuses the rule supports, in lifecycle order', () => {
    expect(shownStatuses(undefined).map((s) => s.key)).toEqual(['scheduled', 'inProgress', 'completed']);
    expect(shownStatuses(['completed', 'cancelled', 'scheduled']).map((s) => s.key)).toEqual(['scheduled', 'completed']);
  });
});

describe('toTest', () => {
  const device = { devID: 'LGPLC_J1', name: 'Chamber 01' };
  it('skips rows without a start date and falls back to plannedDuration for a missing end', () => {
    expect(toTest({ _id: 'x', devID: 'LGPLC_J1', startDateTime: null }, device, now)).toBeNull();
    const t = toTest({ _id: 'y', devID: 'LGPLC_J1', startDateTime: new Date(at(10)).toISOString(), endDateTime: null, plannedDuration: '4' }, device, now)!;
    expect(t.end - t.start).toBe(4 * H);
    expect(t).toMatchObject({ testName: 'Untitled test', deviceName: 'Chamber 01', status: 'inProgress' });
  });
});

describe('coverage utilization', () => {
  it('counts overlapping tests once and clips to the range', () => {
    const spans = [
      { start: at(2), end: at(6) },
      { start: at(4), end: at(8) }, // overlaps the first
      { start: at(20), end: at(30) }, // runs past the end of the day
      { start: day.start - 10 * H, end: at(1) }, // started the day before
    ];
    expect(coveredMs(spans, day) / H).toBeCloseTo(1 + 6 + 4, 3);
    const u = utilization(spans, day);
    expect(u.totalHours).toBeCloseTo(24, 3);
    expect(u.percent).toBeCloseTo((11 / 24) * 100, 2);
  });
  it('never exceeds 100% and is 0 with no tests', () => {
    expect(utilization([{ start: day.start - H, end: day.end + H }, { start: at(3), end: at(9) }], day).percent).toBe(100);
    expect(utilization([], day)).toEqual({ assignedHours: 0, totalHours: expect.any(Number), percent: 0 });
  });
});

describe('buildWorkforce', () => {
  const people = buildPeople(
    [
      { id: 'asha', name: 'Asha Verma', emails: ['asha@lab.example'], department: 'QA Lab', jobTitle: '', created: 1 },
      { id: 'kiran', name: 'Kiran Das', emails: ['kiran@lab.example'], department: 'QA Lab', jobTitle: '', created: 2 },
      { id: 'hod', name: 'Head Person', emails: ['hod@lab.example'], department: 'HOD', jobTitle: '', created: 3 },
    ],
    { includeEmailDomains: ['lab.example'], excludeContactIds: [], aliases: {}, departments: {} },
  );
  const test = (id: string, inspector: string, s: number, e: number, status: Test['status']): Test => ({
    id, devID: 'LGPLC_J1', deviceName: 'Chamber 01', testName: id, testType: 'Reliability', productCategory: '',
    partName: '', partNumber: '', supplier: '', sampleQuantity: 2, start: s, end: e, status, inspector,
  });
  const tests = [
    test('t1', 'asha@lab.example', at(1), at(5), 'completed'),
    test('t2', 'Asha Verma', at(10), at(18), 'inProgress'),
    test('t3', 'Asha', at(15), at(17), 'scheduled'),
    test('t4', 'Unknown Person', at(2), at(3), 'completed'),
    test('t5', 'unknown person ', at(4), at(5), 'completed'),
    test('t6', '', at(4), at(5), 'completed'),
    test('old', 'Asha', day.start - 30 * H, day.start - 20 * H, 'completed'), // outside the range
  ];
  const base = { tests, people, range: day, asOf: now, aliases: {}, statuses: shownStatuses(undefined) };

  it('ties tests to people, newest first, with counts, active tests and coverage', () => {
    const view = buildWorkforce({ ...base, inspectorDepartments: [] });
    expect(view.people.map((p) => p.person.id)).toEqual(['asha']);
    const asha = view.people[0];
    expect(asha.tests.map((t) => t.id)).toEqual(['t3', 't2', 't1']);
    expect(asha.counts).toEqual({ scheduled: 1, inProgress: 1, completed: 1 });
    expect(asha.activeTests).toBe(1);
    expect(asha.assignedHours).toBeCloseTo(4 + 8, 3);
  });

  it('lists unmatched values with their test counts and never assigns them', () => {
    const view = buildWorkforce({ ...base, inspectorDepartments: [] });
    expect(view.unmatched).toEqual([
      { raw: 'Unknown Person', tests: 2, reason: 'no match' },
      { raw: '', tests: 1, reason: 'blank' },
    ]);
  });

  it('Total = active + idle members of the configured inspector departments; average over active only', () => {
    const none = totals(buildWorkforce({ ...base, inspectorDepartments: [] }).people);
    expect(none).toMatchObject({ totalInspectors: 1, activeInspectors: 1 });
    const view = buildWorkforce({ ...base, inspectorDepartments: ['qa lab'] });
    expect(view.people.map((p) => p.person.id)).toEqual(['asha', 'kiran']);
    const t = totals(view.people);
    expect(t).toMatchObject({ totalInspectors: 2, activeInspectors: 1 });
    expect(t.averageUtilization).toBeCloseTo(view.people[0].utilization, 6);
    expect(view.departments).toEqual(['QA Lab']);
  });
});
`````

### `frontend/src/lib/workforce.ts`

`````ts
import type { Person, PersonSummary, Range, StatusDef, StatusKey, Test, UnmatchedName, UnmatchedReason, WorkforceView } from '@/types/workforce';
import { makeMatcher, NOT_SET } from './people';
import { norm } from './text';
import { utilization } from './utilization';

export interface WorkforceInput {
  tests: readonly Test[];
  people: readonly Person[];
  range: Range;
  asOf: number;
  aliases: Record<string, string>;
  /** Departments whose members count as inspectors even with no tests in the range. */
  inspectorDepartments: readonly string[];
  statuses: StatusDef[];
  notices?: string[];
}

const overlaps = (t: Test, r: Range) => t.start <= r.end && t.end >= r.start;

function summarise(person: Person, tests: Test[], range: Range): PersonSummary {
  const sorted = [...tests].sort((a, b) => b.start - a.start || a.testName.localeCompare(b.testName));
  const counts: Partial<Record<StatusKey, number>> = {};
  for (const t of sorted) counts[t.status] = (counts[t.status] ?? 0) + 1;
  const u = utilization(sorted, range);
  return {
    person,
    tests: sorted,
    counts,
    activeTests: counts.inProgress ?? 0,
    assignedHours: u.assignedHours,
    totalHours: u.totalHours,
    utilization: u.percent,
  };
}

/** Tests + people → the dashboard's cards, unmatched names and filter options. */
export function buildWorkforce(input: WorkforceInput): WorkforceView {
  const match = makeMatcher(input.people, input.aliases);
  const byPerson = new Map<string, Test[]>();
  const unmatched = new Map<string, { raw: string; tests: number; reason: UnmatchedReason }>();

  for (const t of input.tests) {
    if (!overlaps(t, input.range)) continue;
    const m = match(t.inspector);
    if ('person' in m) byPerson.set(m.person.id, [...(byPerson.get(m.person.id) ?? []), t]);
    else {
      const key = norm(t.inspector);
      const entry = unmatched.get(key) ?? { raw: t.inspector, tests: 0, reason: m.reason };
      entry.tests++;
      unmatched.set(key, entry);
    }
  }

  const wanted = new Set(input.inspectorDepartments.map(norm).filter(Boolean));
  const active = input.people.filter((p) => byPerson.has(p.id)).map((p) => summarise(p, byPerson.get(p.id)!, input.range));
  const idle = input.people
    .filter((p) => !byPerson.has(p.id) && wanted.has(norm(p.department)))
    .map((p) => summarise(p, [], input.range));
  const byLoad = (a: PersonSummary, b: PersonSummary) => b.utilization - a.utilization || a.person.name.localeCompare(b.person.name);
  const people = [...active.sort(byLoad), ...idle.sort(byLoad)];

  const departments = [...new Set(people.map((p) => p.person.department))].sort((a, b) =>
    a === NOT_SET ? 1 : b === NOT_SET ? -1 : a.localeCompare(b),
  );

  return {
    range: input.range,
    asOf: input.asOf,
    people,
    unmatched: [...unmatched.values()].sort((a, b) => b.tests - a.tests || a.raw.localeCompare(b.raw)) satisfies UnmatchedName[],
    notices: input.notices ?? [],
    departments,
    statuses: input.statuses,
  };
}

/** Summary figures for the people currently on screen (after filters). */
export function totals(people: readonly PersonSummary[]) {
  const active = people.filter((p) => p.tests.length > 0);
  return {
    totalInspectors: people.length,
    activeInspectors: active.length,
    averageUtilization: active.length ? active.reduce((s, p) => s + p.utilization, 0) / active.length : 0,
  };
}
`````

### `frontend/src/services/iosense/client.ts`

`````ts
import { AuthRequiredError, getToken, iosenseError } from '@/auth/session';
import { runtimeConfig } from '@/lib/runtimeConfig';

/** A call IOsense has not answered by then fails, so one stuck device cannot hold up the page. */
export const CALL_TIMEOUT_MS = 60_000;

/**
 * Read-only IOsense calls used by this dashboard (details and evidence: iosense.md §2).
 * Write calls seen in the recordings, such as PUT /api/account/LGEC/updateTestLogs, must never be
 * added here.
 */
export const ENDPOINTS = {
  /** PUT {startTime, endTime, devID, search: {}} → {totalCount, data[]}: tests overlapping the window. */
  testLogs: (page: number, limit: number) => `/api/account/LGEC/testLogs/${page}/${limit}`,
  /** GET → [contact]: the whole contact list, no paging. */
  contacts: '/api/account/contact',
  /** GET → [column]: custom contact columns, including Department. */
  contactColumns: '/api/account/contact/customColumns',
} as const;

/**
 * One authenticated read. Every failure becomes an Error; a missing or rejected session becomes
 * AuthRequiredError. Despite the verb, the testLogs PUT is a read.
 */
export async function iosense<T>(method: 'GET' | 'PUT', path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
  const token = getToken();
  if (!token) throw new AuthRequiredError('There is no IOsense session in this browser tab yet.');
  const { iosenseApiUrl, iosenseOrganisation } = runtimeConfig();
  // Aborts on the caller's signal or after the time limit, whichever comes first.
  const call = new AbortController();
  const timer = setTimeout(() => call.abort(), CALL_TIMEOUT_MS);
  const cancel = () => call.abort();
  if (signal?.aborted) call.abort();
  signal?.addEventListener('abort', cancel, { once: true });
  let res: Response;
  let json: { success?: boolean; data?: T } | null;
  try {
    res = await fetch(`${iosenseApiUrl}${path}`, {
      method,
      headers: {
        Accept: 'application/json',
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${token}`,
        organisation: iosenseOrganisation,
        'ngsw-bypass': 'true',
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      cache: 'no-store',
      signal: call.signal,
    });
    json = await res.json().catch((e: unknown) => {
      if (call.signal.aborted) throw e;
      return null;
    });
  } catch (e) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
    if (call.signal.aborted) throw new Error(`IOsense did not answer within ${CALL_TIMEOUT_MS / 1000} s.`);
    throw new Error(`Could not reach IOsense at ${iosenseApiUrl}. It is only reachable inside the LG network.`, { cause: e });
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
  const error = iosenseError(json, `IOsense ${path} returned HTTP ${res.status}`);
  // An expired session can come back as HTTP 200 with {"success":false,"errors":["Invalid Authorization Bearer! …"]}.
  if (res.status === 401 || res.status === 403 || /authori[sz]ation|authentication|log+ing-?in/i.test(error)) {
    throw new AuthRequiredError(`Your IOsense session has expired or was rejected (${error}). Sign in again.`);
  }
  if (!res.ok || !json || json.success === false || json.data === undefined) throw new Error(error);
  return json.data;
}
`````

### `frontend/src/services/iosense/contacts.ts`

`````ts
import type { ContactRecord } from '@/lib/people';
import { clean, epoch, norm } from '@/lib/text';
import { ENDPOINTS, iosense } from './client';

/** A contact as IOsense returns it. Only the fields below are read; mobiles, notes etc. are never kept. */
interface RawContact {
  _id?: unknown;
  name?: { first?: unknown; last?: unknown } | null;
  emails?: unknown;
  customColumnValues?: Record<string, unknown> | null;
  jobTitle?: unknown;
  timeCreated?: unknown;
}

interface RawColumn {
  columnName?: unknown;
  columnKey?: unknown;
}

/** The Department column's key (custom_department_<uuid>), looked up by name, never hard-coded. */
export function departmentKey(columns: readonly RawColumn[]): string | null {
  const col = columns.find((c) => norm(c.columnName) === 'department');
  return typeof col?.columnKey === 'string' ? col.columnKey : null;
}

/** Raw contacts → the fields this dashboard keeps. Phone numbers and other fields are dropped here. */
export function toContactRecords(raw: readonly RawContact[], deptKey: string | null): ContactRecord[] {
  return raw
    .filter((c) => typeof c?._id === 'string')
    .map((c) => ({
      id: c._id as string,
      name: clean(`${clean(c.name?.first)} ${clean(c.name?.last)}`),
      emails: (Array.isArray(c.emails) ? c.emails : []).map((e) => norm(typeof e === 'string' ? e : (e as { email?: unknown })?.email)).filter(Boolean),
      department: deptKey ? clean(c.customColumnValues?.[deptKey]) : '',
      jobTitle: clean(c.jobTitle),
      created: epoch(c.timeCreated) ?? Number.MAX_SAFE_INTEGER,
    }));
}

/** The contact list with each contact's Department. Both calls are GETs returning {success, data: []}. */
export async function fetchContacts(signal?: AbortSignal): Promise<ContactRecord[]> {
  const [columns, contacts] = await Promise.all([
    iosense<RawColumn[]>('GET', ENDPOINTS.contactColumns, undefined, signal),
    iosense<RawContact[]>('GET', ENDPOINTS.contacts, undefined, signal),
  ]);
  return toContactRecords(Array.isArray(contacts) ? contacts : [], departmentKey(Array.isArray(columns) ? columns : []));
}
`````

### `frontend/src/services/iosense/iosense.test.ts`

`````ts
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthRequiredError } from '@/auth/session';
import { parseConfig, DEFAULT_CONFIG } from '@/lib/runtimeConfig';
import { fetchTestLogs } from './testLogs';
import { departmentKey, toContactRecords } from './contacts';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  store.set('manpowerVisibility.iosense.session', 'eyJ.fake.session');
  vi.stubGlobal('sessionStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  });
});
afterEach(() => vi.unstubAllGlobals());

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('fetchTestLogs', () => {
  it('reads page 1, then every remaining page, with IOsense headers', async () => {
    const fetchMock = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async (url) => {
      const page = Number(url.match(/testLogs\/(\d+)\/100$/)![1]);
      const rows = Array.from({ length: page < 3 ? 100 : 37 }, (_, i) => ({ _id: `${page}-${i}`, devID: 'LGPLC_A1' }));
      return json({ success: true, data: { totalCount: 237, data: rows } });
    });
    vi.stubGlobal('fetch', fetchMock);
    const rows = await fetchTestLogs('LGPLC_A1', Date.parse('2026-11-01T18:30:00Z'), Date.parse('2026-11-02T18:29:59.999Z'));
    expect(rows).toHaveLength(237);
    expect(fetchMock.mock.calls.map((c) => c[0])).toEqual([1, 2, 3].map((p) => `http://10.102.120.46:3002/api/account/LGEC/testLogs/${p}/100`));
    const init = fetchMock.mock.calls[0][1]!;
    expect(init.method).toBe('PUT');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer eyJ.fake.session', organisation: 'http://10.102.120.46', 'ngsw-bypass': 'true' });
    expect(JSON.parse(init.body as string)).toEqual({ startTime: '2026-11-01T18:30:00.000Z', endTime: '2026-11-02T18:29:59.999Z', devID: 'LGPLC_A1', search: {} });
  });

  it('treats "Invalid Authorization Bearer" with HTTP 200 as an expired session', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => json({ success: false, errors: ['Invalid Authorization Bearer! please login again'] })));
    await expect(fetchTestLogs('LGPLC_A1', 0, 1)).rejects.toBeInstanceOf(AuthRequiredError);
  });

  it('asks for sign-in without calling IOsense when there is no session', async () => {
    store.clear();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(fetchTestLogs('LGPLC_A1', 0, 1)).rejects.toBeInstanceOf(AuthRequiredError);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('contacts', () => {
  it('finds the Department column by name and keeps only the fields the dashboard uses', () => {
    const key = departmentKey([{ columnName: 'Region', columnKey: 'custom_region_1' }, { columnName: ' Department ', columnKey: 'custom_department_x' }]);
    expect(key).toBe('custom_department_x');
    const [c] = toContactRecords(
      [{ _id: 'c1', name: { first: 'Asha  Verma', last: ' ' }, emails: ['Asha@Lab.Example'], customColumnValues: { custom_department_x: '⁠QA Lab' }, jobTitle: '', timeCreated: '2026-01-05T00:00:00Z', mobiles: ['+00 0000000000'], notes: 'n' } as never],
      key,
    );
    expect(c).toEqual({ id: 'c1', name: 'Asha Verma', emails: ['asha@lab.example'], department: 'QA Lab', jobTitle: '', created: Date.parse('2026-01-05T00:00:00Z') });
  });
});

describe('dashboard-config.json', () => {
  it('falls back to the defaults for missing or malformed settings', () => {
    expect(parseConfig(null)).toEqual(DEFAULT_CONFIG);
    const cfg = parseConfig({ iosenseApiUrl: 'http://x:3002/', devices: [{ devID: 'D1' }, { name: 'no id' }], people: { aliases: { Neha: 'c2', bad: 3 } }, taskBoard: { pageSize: -1 } });
    expect(cfg.iosenseApiUrl).toBe('http://x:3002');
    expect(cfg.devices).toEqual([{ devID: 'D1', name: 'D1' }]);
    expect(cfg.people.aliases).toEqual({ Neha: 'c2' });
    expect(cfg.people.includeEmailDomains).toEqual(['lge.com', 'lgepartner.com']);
    expect(cfg.taskBoard.pageSize).toBe(10);
  });
});

describe('read-only', () => {
  it('no source file references an IOsense write endpoint', () => {
    const files = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) => (statSync(join(dir, f)).isDirectory() ? files(join(dir, f)) : [join(dir, f)]));
    const src = join(__dirname, '..', '..');
    // Code only: comments may name the forbidden endpoints as a warning.
    const code = (f: string) => readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    const offenders = files(src)
      .filter((f) => /\.(ts|tsx)$/.test(f) && !f.endsWith('.test.ts'))
      .filter((f) => /updateTestLogs|\/api\/account\/[^'"`]*(update|delete|save|create)/i.test(code(f)));
    expect(offenders).toEqual([]);
  });
});
`````

### `frontend/src/services/iosense/testLogs.ts`

`````ts
import type { RawTestLog } from '@/lib/tests';
import { ENDPOINTS, iosense } from './client';

/** Rows per testLogs page. LG's own app uses 50 and 100. */
export const PAGE_SIZE = 100;

/** Every test log of one device overlapping [from, to]. Page 1 gives the total; the rest follow 4 at a time. */
export async function fetchTestLogs(devID: string, from: number, to: number, signal?: AbortSignal): Promise<RawTestLog[]> {
  const body = { startTime: new Date(from).toISOString(), endTime: new Date(to).toISOString(), devID, search: {} };
  const page = (n: number) => iosense<{ totalCount?: number; data?: RawTestLog[] }>('PUT', ENDPOINTS.testLogs(n, PAGE_SIZE), body, signal);
  const first = await page(1);
  const pages = Math.ceil((first.totalCount ?? 0) / PAGE_SIZE);
  const rows = [...(first.data ?? [])];
  for (let p = 2; p <= pages; p += 4) {
    const batch = await Promise.all(Array.from({ length: Math.min(4, pages - p + 1) }, (_, i) => page(p + i)));
    for (const b of batch) rows.push(...(b.data ?? []));
  }
  return rows;
}
`````

### `frontend/src/services/workforceService.ts`

`````ts
import { AuthRequiredError } from '@/auth/session';
import { buildPeople } from '@/lib/people';
import { runtimeConfig } from '@/lib/runtimeConfig';
import { shownStatuses } from '@/lib/status';
import { toTests } from '@/lib/tests';
import { buildWorkforce } from '@/lib/workforce';
import type { Range, Test, WorkforceView } from '@/types/workforce';
import { fetchContacts } from './iosense/contacts';
import { fetchTestLogs } from './iosense/testLogs';

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * Loads one range from IOsense: the contact list plus every device's test logs, in parallel.
 * A device that fails becomes a notice and the rest still show; a rejected session asks for
 * sign-in; the contact list is required (without it no test can be tied to a person).
 */
export async function loadWorkforce(range: Range, opts: { asOf: number; signal?: AbortSignal }): Promise<WorkforceView> {
  const cfg = runtimeConfig();
  const [contactsResult, ...deviceResults] = await Promise.allSettled([
    fetchContacts(opts.signal),
    ...cfg.devices.map((d) => fetchTestLogs(d.devID, range.start, range.end, opts.signal)),
  ]);

  const failures = [contactsResult, ...deviceResults].filter((r): r is PromiseRejectedResult => r.status === 'rejected').map((r) => r.reason);
  const stop = failures.find((e) => e instanceof AuthRequiredError) ?? failures.find(isAbort);
  if (stop) throw stop;
  if (contactsResult.status === 'rejected') throw new Error(`The IOsense contact list could not be loaded: ${message(contactsResult.reason)}`);
  if (deviceResults.length && deviceResults.every((r) => r.status === 'rejected')) {
    throw new Error(`No test logs could be loaded: ${message((deviceResults[0] as PromiseRejectedResult).reason)}`);
  }

  const notices: string[] = [];
  const tests: Test[] = [];
  let skipped = 0;
  deviceResults.forEach((r, i) => {
    const device = cfg.devices[i];
    if (r.status === 'rejected') {
      notices.push(`${device.name} could not be loaded, so its tests are missing: ${message(r.reason)}`);
      return;
    }
    const converted = toTests(r.value, device, opts.asOf);
    tests.push(...converted.tests);
    skipped += converted.skipped;
  });
  if (skipped) notices.push(`${skipped} test log${skipped === 1 ? ' has' : 's have'} no start date and ${skipped === 1 ? 'is' : 'are'} not shown.`);

  return buildWorkforce({
    tests,
    people: buildPeople(contactsResult.value, cfg.people),
    range,
    asOf: opts.asOf,
    aliases: cfg.people.aliases,
    inspectorDepartments: cfg.people.inspectorDepartments,
    statuses: shownStatuses(cfg.statuses),
    notices,
  });
}
`````

### `frontend/src/tests/dashboard.spec.ts`

`````ts
import { test, expect, type Page } from '@playwright/test';
import { atFixedNow, GOOD_SSO, openSignedIn, replayIOsense, useTestConfig } from './replay';

/*
 * Expected for Today (2 Nov 2026, IST), from fixtures/iosense.ts:
 *   Asha Verma   QA Lab       100%  (a THB test runs all day)          1 running, 1 completed
 *   Sunil Mehta  Team Leader   65%  (15.5 h of 24; jobTitle fallback)   1 running
 *   Meera Iyer   REF R&D       42%  (10 h: 12 × 15 min + 4 h + 2 h + 1 h) 2 scheduled, 1 running, 12 completed
 *   Ravi         TL Lab        17%  (4 h)                               1 scheduled
 *   Kiran Das    QA Lab         0%  idle, counted because QA Lab is an inspector department
 *   Unmatched: Neha (3, two people), Unknown Person (2), blank (1). Average over the 4 active: 56%.
 */

const card = (page: Page, name: string) => page.getByRole('button', { name: `Open ${name}'s task board` });
const kpi = (page: Page, label: string) => page.locator('p', { hasText: new RegExp(`^${label}$`) }).locator('xpath=following-sibling::p[1]');

test.beforeEach(async ({ page }) => {
  await atFixedNow(page);
  await useTestConfig(page);
});

test('without a token the page says how to open it (no form); a token added to the address signs in, read-only', async ({ page }) => {
  const { calls } = await replayIOsense(page);
  await page.goto('/');
  const notice = page.getByRole('status', { name: 'Not signed in' });
  await expect(notice).toContainText('Open this dashboard with an IOsense SSO token');
  await expect(notice).toContainText('#sso=<SSO token>');
  await expect(page.locator('input')).toHaveCount(0);
  await page.screenshot({ path: 'test-results/00-not-signed-in.png' });

  // Only the #fragment changes, so the browser doesn't reload: the open page picks the token up.
  await page.goto('/#sso=wrong');
  await expect(notice).toContainText('SSO token was not accepted: Invalid SSO token');
  expect(page.url()).not.toContain('sso=');
  await page.goto(`/#sso=${GOOD_SSO}`);
  await expect(card(page, 'Asha Verma')).toBeVisible();
  await expect(page.getByText('IOsense live')).toBeVisible();
  expect(page.url()).not.toContain('sso=');

  const logs = calls.filter((c) => c.path.includes('/LGEC/testLogs/'));
  expect(new Set(logs.map((c) => (c.body as { devID: string }).devID)).size).toBe(13);
  expect(logs[0].body).toEqual({ startTime: '2026-11-01T18:30:00.000Z', endTime: '2026-11-02T18:29:59.999Z', devID: expect.any(String), search: {} });
  expect(calls.some((c) => c.method === 'GET' && c.path === '/api/account/contact')).toBe(true);
  expect(calls.some((c) => c.method === 'GET' && c.path === '/api/account/contact/customColumns')).toBe(true);
  expect(calls.filter((c) => /update|delete|save|create/i.test(c.path))).toEqual([]);
});

test('a #sso= link signs in on open and removes the token from the address bar', async ({ page }) => {
  const { calls } = await replayIOsense(page);
  await openSignedIn(page);
  expect(page.url()).not.toContain('sso=');
  expect(calls.filter((c) => c.path.startsWith('/api/retrieve-sso-token/'))).toHaveLength(1);
});

test('?sso= in the query works too, and is removed from the address bar', async ({ page }) => {
  await replayIOsense(page);
  await page.goto(`/?sso=${GOOD_SSO}`);
  await expect(card(page, 'Asha Verma')).toBeVisible();
  expect(page.url()).not.toContain('sso=');
});

test('cards, summary figures and departments follow the agreed definitions', async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);

  await expect(kpi(page, 'Total Inspectors')).toHaveText('5');
  await expect(kpi(page, 'Active Inspectors')).toHaveText('4');
  await expect(kpi(page, 'Average Utilization')).toHaveText('56%');

  const names = await page.locator('h3').allTextContents();
  expect(names).toEqual(['Asha Verma', 'Sunil Mehta', 'Meera Iyer', 'Ravi', 'Kiran Das']);
  const expected: Record<string, [string, string, string]> = {
    'Asha Verma': ['QA Lab', '100%', '1 Active Test'],
    'Sunil Mehta': ['Team Leader', '65%', '1 Active Test'],
    'Meera Iyer': ['REF R&D', '42%', '1 Active Test'],
    Ravi: ['TL Lab', '17%', '0 Active Tests'],
    'Kiran Das': ['QA Lab', '0%', '0 Active Tests'],
  };
  for (const [name, [dept, pct, active]] of Object.entries(expected)) {
    const c = card(page, name);
    await expect(c).toContainText(dept);
    await expect(c).toContainText(pct);
    await expect(c).toContainText(active);
    await expect(c).toContainText('time with tests running');
  }
  await expect(card(page, 'Sunil Mehta')).toContainText('15.5 h / 24 h');
  {
  }
  // Only Scheduled, In Progress and Completed are shown.
  const meera = card(page, 'Meera Iyer');
  await expect(meera.getByRole('button', { name: /^Expand / })).toHaveCount(3);
  for (const hidden of ['Not Started', 'Downtime', 'Cancelled']) await expect(page.getByText(hidden, { exact: true })).toHaveCount(0);

  // Not lab staff, and phone numbers, never appear.
  await expect(page.getByText('Test Account')).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText('00000 00000');
  await expect(page.getByRole('status')).toContainText('1 test log has no start date');
  await page.screenshot({ path: 'test-results/01-dashboard.png', fullPage: true });
});

test('the Unmatched names notice lists each raw value with its test count, never guessing', async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);
  const notice = page.getByRole('region', { name: 'Unmatched names' });
  await expect(notice).toContainText('3 inspector names in the test logs could not be tied to one person, so 6 tests are not on any card');
  const rows = await notice.locator('tbody tr').evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent)));
  expect(rows).toEqual([
    ['Neha', '3', 'matches more than one person'],
    ['Unknown Person', '2', 'matches no one'],
    ['(blank)', '1', 'no inspector entered'],
  ]);
  await expect(page.getByRole('heading', { name: /Neha/ })).toHaveCount(0);
});

test('Department filter and search by name or email', async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);
  await page.getByRole('button', { name: 'All Departments' }).click();
  await page.getByLabel('QA Lab').check();
  await expect(page.locator('h3')).toHaveText(['Asha Verma', 'Kiran Das']);
  await expect(kpi(page, 'Total Inspectors')).toHaveText('2');
  await expect(kpi(page, 'Active Inspectors')).toHaveText('1');
  await page.getByRole('button', { name: 'Clear all' }).click();
  await page.keyboard.press('Escape');

  await page.getByLabel('Search inspectors by name or email').fill('m.iyer@');
  await page.mouse.click(5, 5);
  await expect(page.locator('h3')).toHaveText(['Meera Iyer']);
});

test("an inspector's task board: status columns, newest first, show more, and chamber links", async ({ page }) => {
  await replayIOsense(page);
  await openSignedIn(page);
  // Expanding a status row on the card doesn't open the board.
  await card(page, 'Meera Iyer').getByRole('button', { name: 'Expand Completed' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(card(page, 'Meera Iyer')).toContainText('+7 more on the task board');

  await card(page, 'Meera Iyer').click();
  const board = page.getByRole('dialog', { name: 'Meera Iyer tasks' });
  await expect(board).toBeVisible();
  await expect(board).toContainText('Contact ID c-meera');
  expect(await board.locator('section').evaluateAll((s) => s.map((e) => e.getAttribute('aria-label')))).toEqual(['Scheduled', 'In Progress', 'Completed']);

  const completed = board.getByRole('region', { name: 'Completed' });
  await expect(completed.locator('article')).toHaveCount(10);
  await expect(completed.locator('article').first()).toContainText('Cycle test 12');
  await page.screenshot({ path: 'test-results/02-board.png' });
  await completed.getByRole('button', { name: 'Show 2 more · 10 of 12' }).click();
  await expect(completed.locator('article')).toHaveCount(12);
  await expect(completed.locator('article').last()).toContainText('Cycle test 01');

  const scheduled = board.getByRole('region', { name: 'Scheduled' });
  await expect(scheduled.locator('article').first()).toContainText('ON-OFF cycle');
  const link = board.getByRole('link', { name: 'Open Chamber 12 in IOsense' }).first();
  await expect(link).toHaveAttribute('href', 'http://10.102.120.46/devices/lg_env_chmbr_tst?devID=LGPLC_A1');
  await expect(link).toHaveAttribute('target', '_blank');

  await board.getByPlaceholder('Search tests, parts, chambers, plan IDs...').fill('spike');
  await expect(board.locator('article')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(board).toHaveCount(0);
});

test('if the bench-test device fails, a notice names it and the rest still loads', async ({ page }) => {
  await replayIOsense(page, { fail: ['Non_Chamber_Tests'] });
  await openSignedIn(page);
  await expect(page.getByRole('status')).toContainText('Bench tests could not be loaded, so its tests are missing: Internal server error');
  await expect(page.locator('h3')).toHaveText(['Asha Verma', 'Meera Iyer', 'Kiran Das']);
  await expect(kpi(page, 'Active Inspectors')).toHaveText('2');
});

test('an expired session says so; a new token in the address signs in again; Sign out clears the session', async ({ page }) => {
  const iosense = await replayIOsense(page);
  await openSignedIn(page);
  iosense.expire();
  await page.getByRole('button', { name: 'Refresh' }).click();
  const notice = page.getByRole('status', { name: 'Not signed in' });
  await expect(notice).toContainText(/session has expired or was rejected/);

  await replayIOsense(page);
  await page.goto(`/#sso=${GOOD_SSO}`);
  await expect(card(page, 'Asha Verma')).toBeVisible();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(notice).toContainText('You signed out.');
  expect(await page.evaluate(() => sessionStorage.length)).toBe(0);
});
`````

### `frontend/src/tests/fixtures/iosense.ts`

`````ts
/**
 * Made-up IOsense data in the recorded shapes (iosense.md §2), for tests only. No real person,
 * email or phone number: ".example" domains never belong to real companies. The dashboard itself
 * has no built-in data.
 *
 * "Now" is 2 Nov 2026, 12:00 IST (06:30 UTC). Today in IST runs 1 Nov 18:30 UTC → 2 Nov 18:30 UTC.
 */
export const NOW = '2026-11-02T06:30:00.000Z';
export const DEPT_KEY = 'custom_department_00000000-test';
const MOBILE = ['+00 00000 00000']; // a phone number that must never appear on the page

const contact = (id: string, first: string, last: string, emails: string[], dept: string | null, created: string, jobTitle = '') => ({
  _id: id,
  name: { first, last },
  emails,
  mobiles: MOBILE,
  jobTitle,
  organisation: 'LG',
  customColumnValues: dept == null ? {} : { [DEPT_KEY]: dept },
  timeCreated: created,
  notes: '',
});

export const CONTACTS = [
  contact('c-asha', 'Asha Verma', ' ', ['Asha.Verma@lab.example'], 'QA Lab', '2025-01-01T00:00:00Z'),
  contact('c-ravi', 'Ravi', ' ', ['ravi.k@lab.example'], '⁠TL Lab', '2025-01-02T00:00:00Z'),
  // Two records of one person, linked by a shared email; the one with a Department wins.
  contact('c-meera-old', 'Meera', ' ', ['m.iyer@lab.example'], null, '2024-06-01T00:00:00Z'),
  contact('c-meera', 'Meera', 'Iyer', ['meera.iyer@lab.example', 'M.Iyer@Lab.Example'], 'REF R&D', '2025-03-01T00:00:00Z'),
  contact('c-neha-g', 'Neha Gupta', ' ', ['neha.g@lab.example'], 'Engineer', '2025-01-03T00:00:00Z'),
  contact('c-neha-r', 'Neha Rao', ' ', ['neha.r@lab.example'], 'Engineer', '2025-01-04T00:00:00Z'),
  // QA Lab with no tests: counted only when QA Lab is in people.inspectorDepartments.
  contact('c-kiran', 'Kiran Das', ' ', ['kiran.das@lab.example'], 'QA Lab', '2025-01-05T00:00:00Z'),
  contact('c-sunil', 'Sunil  Mehta ', ' ', ['sunil.m@lab.example'], null, '2025-01-06T00:00:00Z', 'Team Leader'),
  // Not lab staff: filtered out by email domain.
  contact('c-vendor', 'Test Account', ' ', ['test.account@vendor.example'], 'Admin', '2025-01-07T00:00:00Z'),
];

export const COLUMNS = [
  { columnName: 'Region', columnKey: 'custom_region_00000000-test', options: { choices: ['North'] } },
  { columnName: 'Department', columnKey: DEPT_KEY, options: { choices: ['QA Lab', '⁠TL Lab', 'Engineer', 'REF R&D'] } },
];

const MIN = 60_000;
const H = 60 * MIN;
const T0 = Date.parse('2026-11-01T18:30:00.000Z'); // 00:00 IST today
const iso = (t: number) => new Date(t).toISOString();

const log = (devID: string, id: string, inspector: string, testName: string, start: number | null, end: number, status: string, extra: object = {}) => ({
  _id: id,
  devID,
  planId: `LG_REL_TEST_${id.toUpperCase()}`,
  itemId: `LG_LG_REL_TEST_${id.toUpperCase()}_1`,
  productCategory: 'REF - Refrigerator',
  categoryId: '00000000-test',
  testType: 'Reliability',
  partName: 'Main PCB',
  supplierName: 'Supplier A',
  partNumber: 'EBR00000001',
  rndTesting: 'False',
  testName,
  inspector,
  sampleQuantityTested: 2,
  sampleQuantityDestroyed: 0,
  startDateTime: start == null ? null : iso(start),
  endDateTime: iso(end),
  plannedDuration: null,
  status,
  alerDetails: [],
  createdAt: iso(T0 - 48 * H),
  ...extra,
});

/** Rows per device. Expected figures for Today are in the spec. */
export const TEST_LOGS: Record<string, ReturnType<typeof log>[]> = {
  LGPLC_J1: [
    // Asha by email, any case: running all day → 100%.
    log('LGPLC_J1', 'asha-thb', 'Asha.Verma@LAB.example', 'THB Test', Date.parse('2026-10-20T04:30:00Z'), Date.parse('2026-11-10T04:30:00Z'), 'In Progress'),
    // Stored "Not Started" but already ended → Completed.
    log('LGPLC_J1', 'asha-heat', 'Asha Verma', 'Heat shock', T0 + 30 * MIN, T0 + 6.5 * H, 'Not Started', { testType: 'MP' }),
  ],
  LGPLC_A1: [
    // Meera: 12 short completed tests overnight (15 min each), newest last.
    ...Array.from({ length: 12 }, (_, i) =>
      log('LGPLC_A1', `meera-${i + 1}`, 'Meera Iyer', `Cycle test ${String(i + 1).padStart(2, '0')}`, T0 + 30 * MIN + i * 20 * MIN, T0 + 45 * MIN + i * 20 * MIN, i % 2 ? 'Completed' : 'Not Started'),
    ),
    // By the merged record's second email; running 10:30–14:30 IST.
    log('LGPLC_A1', 'meera-run', 'M.IYER@lab.example', 'Voltage variation', T0 + 10.5 * H, T0 + 14.5 * H, 'In Progress'),
    // By first name only (no one else is called Meera); later today.
    log('LGPLC_A1', 'meera-s1', 'Meera', 'Spike test', T0 + 15.5 * H, T0 + 17.5 * H, 'Not Started'),
    log('LGPLC_A1', 'meera-s2', 'Meera Iyer', 'ON-OFF cycle', T0 + 18.5 * H, T0 + 19.5 * H, 'Not Started'),
  ],
  LGPLC_L1: [
    // Two people are called Neha: never guessed.
    ...[1, 2, 3].map((i) => log('LGPLC_L1', `neha-${i}`, 'Neha', `Salt spray ${i}`, T0 + i * H, T0 + (i + 1) * H, 'Completed')),
    log('LGPLC_L1', 'unknown-1', 'Unknown Person', 'Moisture test', T0 + 2 * H, T0 + 3 * H, 'Completed'),
    log('LGPLC_L1', 'unknown-2', 'unknown person ', 'Moisture test', T0 + 4 * H, T0 + 5 * H, 'Completed'),
  ],
  LGPLC_K1: [
    log('LGPLC_K1', 'blank-1', '  ', 'Drop test', T0 + 1 * H, T0 + 2 * H, 'Completed'),
    log('LGPLC_K1', 'no-start', 'Asha Verma', 'Broken row', null, T0 + 2 * H, 'Completed'),
  ],
  Non_Chamber_Tests: [
    // Ravi by full name (his whole name is "Ravi"): 14:00–18:00 IST → 4 h.
    log('Non_Chamber_Tests', 'ravi-1', 'Ravi', 'Hardness measurement', T0 + 14 * H, T0 + 18 * H, 'Not Started', { testType: 'MP' }),
    // Sunil: started 08:30 IST, runs into tomorrow → 15.5 h today.
    log('Non_Chamber_Tests', 'sunil-1', 'sunil mehta', 'Ultrasonic thickness', T0 + 8.5 * H, T0 + 32.5 * H, 'In Progress'),
  ],
};

/** One page of PUT LGEC/testLogs, filtered to the window like IOsense (overlap). */
export function testLogsPage(body: { devID: string; startTime: string; endTime: string }, page: number, limit: number) {
  const from = Date.parse(body.startTime);
  const to = Date.parse(body.endTime);
  const rows = (TEST_LOGS[body.devID] ?? []).filter((r) => {
    const s = r.startDateTime ? Date.parse(r.startDateTime) : Date.parse(r.endDateTime);
    return s <= to && Date.parse(r.endDateTime) >= from;
  });
  return { totalCount: rows.length, data: rows.slice((page - 1) * limit, page * limit) };
}
`````

### `frontend/src/tests/replay.ts`

`````ts
import { expect, type Page, type Route } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { COLUMNS, CONTACTS, NOW, testLogsPage } from './fixtures/iosense';

/**
 * Stand-in for LG's IOsense API, which cannot be reached from here (adapted from the Chamber
 * Utilisation dashboard). It follows the recorded contract: SSO exchange, paged LGEC/testLogs,
 * contacts and their custom columns, open CORS, and the "Invalid Authorization Bearer" reply
 * (HTTP 200) for an expired session. It answers with the made-up data in fixtures/iosense.ts.
 */
export const API = 'http://10.102.120.46:3002';
export const SESSION = 'eyJ.fake.session';
export const GOOD_SSO = 'good-sso';

const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET, PUT, POST, DELETE' };

export interface ReplayCall {
  method: string;
  path: string;
  body: unknown;
}

export async function replayIOsense(page: Page, opts: { fail?: string[] } = {}) {
  const calls: ReplayCall[] = [];
  let expired = false;
  await page.route(`${API}/**`, async (route: Route) => {
    const req = route.request();
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    const path = new URL(req.url()).pathname;
    const body = req.postData() ? req.postDataJSON() : null;
    calls.push({ method: req.method(), path, body });
    const reply = (json: unknown, status = 200) => route.fulfill({ status, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify(json) });

    const sso = path.match(/^\/api\/retrieve-sso-token\/(.+)$/);
    if (sso) {
      if (req.headers()['organisation'] !== 'http://10.102.120.46') return reply({ success: false, errors: ['organisation header missing'] });
      return sso[1] === GOOD_SSO ? reply({ success: true, token: `Bearer ${SESSION}` }) : reply({ success: false, errors: ['Invalid SSO token'] });
    }
    if (req.headers()['authorization'] !== `Bearer ${SESSION}` || expired) {
      return reply({ success: false, errors: ['Invalid Authorization Bearer! please login again'] });
    }
    if (req.method() === 'GET' && path === '/api/account/contact') return reply({ success: true, data: CONTACTS });
    if (req.method() === 'GET' && path === '/api/account/contact/customColumns') return reply({ success: true, data: COLUMNS });
    const logs = path.match(/^\/api\/account\/LGEC\/testLogs\/(\d+)\/(\d+)$/);
    if (logs && req.method() === 'PUT') {
      const b = body as { devID: string; startTime: string; endTime: string };
      if (opts.fail?.includes(b.devID)) return reply({ success: false, errors: ['Internal server error'] }, 500);
      return reply({ success: true, data: testLogsPage(b, Number(logs[1]), Number(logs[2])) });
    }
    return route.fulfill({ status: 404, headers: cors, body: '{}' });
  });
  return {
    calls,
    /** From now on every call is rejected as an expired session. */
    expire: () => {
      expired = true;
    },
  };
}

/**
 * The shipped dashboard-config.json, with the made-up people's domain and QA Lab counted as an
 * inspector department, so the tests exercise the real settings file.
 */
export async function useTestConfig(page: Page) {
  const shipped = JSON.parse(readFileSync(join(__dirname, '..', '..', 'public', 'dashboard-config.json'), 'utf8'));
  shipped.people.includeEmailDomains = ['lab.example'];
  shipped.people.inspectorDepartments = ['QA Lab'];
  await page.route('**/dashboard-config.json', (route) => route.fulfill({ json: shipped }));
}

/** Fixes the browser clock at the fixtures' "now" (timers keep running). */
export const atFixedNow = (page: Page) => page.clock.setFixedTime(new Date(NOW));

/** Opens the dashboard signed in through a `#sso=` link. */
export async function openSignedIn(page: Page) {
  await page.goto(`/#sso=${GOOD_SSO}`);
  await expect(page.getByRole('heading', { name: 'Asha Verma' })).toBeVisible();
}
`````

### `frontend/src/types/workforce.ts`

`````ts
/** Test statuses the dashboard knows about. Which ones are shown is set in dashboard-config.json. */
export type StatusKey = 'scheduled' | 'notStarted' | 'inProgress' | 'downtime' | 'completed' | 'cancelled';

export interface StatusDef {
  key: StatusKey;
  label: string;
  color: string; // tailwind bg class
}

/** A device whose test logs are read (a chamber, or the bench-test device). */
export interface Device {
  devID: string;
  name: string;
}

export interface Range {
  start: number; // epoch ms
  end: number; // epoch ms
}

/** One test from LGEC/testLogs, cleaned up, with its status as of "now". */
export interface Test {
  id: string;
  devID: string;
  deviceName: string;
  testName: string;
  testType: string;
  productCategory: string;
  partName: string;
  partNumber: string;
  supplier: string;
  planId?: string;
  sampleQuantity: number | null;
  start: number;
  end: number;
  status: StatusKey;
  /** The inspector value exactly as typed in LG's form (trimmed). */
  inspector: string;
}

/** One lab member, built from one or more IOsense contacts that share an email. */
export interface Person {
  /** The primary contact's ID. */
  id: string;
  contactIds: string[];
  name: string;
  initials: string;
  emails: string[]; // lower-cased
  department: string;
}

export interface PersonSummary {
  person: Person;
  /** Tests overlapping the range, newest first. */
  tests: Test[];
  counts: Partial<Record<StatusKey, number>>;
  /** Tests in progress now. */
  activeTests: number;
  /** Hours in the range with at least one of the person's tests running. */
  assignedHours: number;
  totalHours: number;
  /** 0–100. */
  utilization: number;
}

export type UnmatchedReason = 'no match' | 'ambiguous' | 'blank' | 'alias target unknown';

/** An inspector value from the test logs that could not be tied to exactly one person. */
export interface UnmatchedName {
  raw: string;
  tests: number;
  reason: UnmatchedReason;
}

export interface WorkforceView {
  range: Range;
  asOf: number;
  /** Active people first, then idle members of the configured inspector departments. */
  people: PersonSummary[];
  unmatched: UnmatchedName[];
  notices: string[];
  /** Departments of the people listed, for the filter. */
  departments: string[];
  /** Statuses shown on cards and the board, in lifecycle order. */
  statuses: StatusDef[];
}
`````

