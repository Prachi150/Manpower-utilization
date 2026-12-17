# Manpower Visibility dashboard: deploying inside LG's network

The dashboard is a folder of static web files. A small web server inside LG sends those files to each user's browser. The browser then reads data directly from IOsense, using that user's own IOsense sign-in.

```
LG user's browser ── loads the page ──▶ dashboard server, port 8426         (this package)
        │
        └────────── reads test logs, ──▶ IOsense API, http://10.102.120.46:3002   (read-only)
                    contacts and RTMS tables
```

The server stores no data, passwords or tokens, and never connects to IOsense itself. It is installed the same way as the Chamber Utilisation dashboard (port 8424) and can run on the same machine.

## What you need

- **A machine inside LG's network** that LG users' PCs can reach. The IOsense server (10.102.120.46) works.
- **Node.js 18 or newer** on that machine (check with `node -v`). There is nothing to install with npm and no internet access is needed. If the machine has no Node.js, see [Without Node.js](#without-nodejs).
- **TCP port 8426 open** from users' PCs to that machine, as was done for 8424. See step 5.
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
   It prints the address, for example `http://10.102.120.46:8426/`. Press Ctrl+C to stop it.
3. **Check it from an LG PC.** Open `http://<server>:8426/`. A card saying **Open this dashboard with an IOsense SSO token** should appear.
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
5. **Open port 8426** on the server's firewall, as was done for 8424:
   - Ubuntu: `sudo ufw allow 8426/tcp`
   - RHEL or CentOS: `sudo firewall-cmd --permanent --add-port=8426/tcp && sudo firewall-cmd --reload`
   - Windows: `netsh advfirewall firewall add rule name="Manpower Visibility" dir=in action=allow protocol=TCP localport=8426`
   - Any firewall between the offices and the server is managed by LG IT.

To use a different port, start the server with `PORT=<port> node serve.mjs`.

## Signing in

There is no sign-in form. The dashboard signs in from an IOsense SSO token in its address:

```
http://<server>:8426/?token=<SSO token>
```

1. In IOsense, go to **Profile → Generate Token** and copy the **SSO token**.
2. Open the address above with the token at the end. Adding it to the address of an already open dashboard tab works too.

After sign-in, the page "Manpower Utilization" shows the three summary cards (Total Manpower, Active Manpower, Average Utilization) and one card per person for the selected range (the current month by default: the 1st to the end of today), highest utilization first. It opens on people with assigned tests: use **Show** beside the search box to list people with **Assigned tests**, **Approvals**, both, or (nothing ticked) all manpower. The **Group by department** switch above the list splits it into department sections. The first load also reads the RTMS tables whole, so it takes longer than later date changes. The dashboard removes the token from the address bar straight away.

- **Links from IOsense** should use this form, so users coming from IOsense are signed in directly.
- **`#token=<SSO token>` also works.** The part after `#` is never sent to a web server. With `?token=`, the token does reach the web server: `serve.mjs` keeps no request log and the token works only once, but if you host the site with nginx, its access log records the address.
- **The older `#sso=` and `?sso=` forms no longer work.** Update any links that use them.
- **An SSO token works only once.** Each new sign-in needs a new token.
- **The session belongs to one browser tab.** Closing the tab ends it.
- **Without a token**, or when the session has expired, the page explains how to open it with one and links to IOsense.

## What the figures mean

| Figure | Definition |
|---|---|
| **Total Manpower** | Every IOsense contact except Faclon / IOsense staff (`people.excludeEmailDomains`) and `people.excludeContactIds`, with duplicate records of one person merged, or only the people picked in Settings; after the Department and search filters. The card says how the count was reached, e.g. "116 people from 128 contacts · −10 excluded domains · −2 duplicates". |
| **Active Manpower** | People with a test overlapping the range, other tasks logged in the manpower form in the range, or RTMS work in the range: an approval given, results uploaded, a plan requested or operated, a result report requested. |
| **Other Tasks** | Work outside the assigned tests, entered in LG's manpower form (IOsense table `Manpower_workload`): meetings, calibration, audits… Each form entry is one task with its hours, on the form's date. Shown as an Other Tasks row on each card and a section in the popup. The hours count in the utilization as entered (no cap). People are tied by the name on the form's dropdown; a value that matches no contact, or two, is listed under Unmatched names (fix it in `otherWork.people`). |
| **Utilization** | LG's Logic sheet ("Manpower Utilization Calculation.xlsx"): the standard time of each test the person started in the range, added up, plus the hours of their other tasks in the range. A test's time is the sum of its Time Calculation sheet steps for 5 samples (96–112 min; a test the sheet does not list is timed as Zero Hour Test, 99 min); above 5 samples every step except the 30 min of monitoring grows per sample. The total is divided by productive time (working days Mon–Sat × 405 min: an 8 h shift less 75 min for lunch, tea and the morning meeting). Each test counts once, in the range where it starts. It can exceed 100% when the work is more than the productive time. Approvals and uploads are shown as counts and add no time. The values are in `utilization` in `dashboard-config.json`. |
| **Average Utilization** | The mean over people with tests or other tasks in the range. |

Each summary card is also a filter: click **Active Manpower** or **Average Utilization** to list only those people (people with work in the range, people with tests or other tasks); click it again or **Total Manpower** to show everyone (Total also clears the Show filter). The card figures count the whole lab list (everyone, or the people picked in Settings), after the Department and search filters; the Show filter and the card picked only change who is listed below. Approvals waiting on a person, and those they gave, are in their popup (click the card).
| **Statuses** | Scheduled (starts after now), In Progress (running now), Completed (stored as Completed, or its end date has passed), as on LG's chamber pages. |

## Settings (no rebuild needed)

The settings are in `site/dashboard-config.json`. To change a setting, edit the file, save it and reload the page; no restart is needed. Every browser downloads this file, so **never put a password or token in it**.

| Key | Meaning |
|---|---|
| `iosenseApiUrl` | The IOsense API address, as users' browsers reach it. |
| `iosenseOrganisation` | The IOsense web address. It is sent as the `organisation` header, and the **Open IOsense** link points to it. |
| `chamberPageUrl` | A device's IOsense page; `{devID}` becomes its device ID. Each test in a person's popup links to it. Set it to `""` to hide the links. |
| `devices` | The devices whose test logs are read, with their display names: the 12 chambers and `Non_Chamber_Tests` (bench tests). If one doesn't answer, the page names it in a notice and shows the rest. |
| `people.excludeEmailDomains` | Contacts whose emails are all in these domains are left out (default `faclon.com`, `iosense.io`: Faclon staff). Add a domain here to leave out another company. |
| `people.includeEmailDomains` | Optional allow-list. Empty by default (everyone else is kept, including contacts without email). If set, e.g. `["lge.com", "lgepartner.com"]`, only contacts with an email in these domains are kept. |
| `people.excludeContactIds` | Contact IDs to leave out anyway, e.g. a test account with an LG address. |
| `people.aliases` | Fixes for **Unmatched names**: `"<name as typed in the test log>": "<contact ID>"`. See below. |
| `people.departments` | Department overrides: `"<contact ID>": "<department>"`. Otherwise the IOsense contact's Department is used, then its job title, then "Not set". |
| `people.showEveryone` | `true` (default): every lab member has a card, even with nothing in the range. `false`: only people with work, plus `people.inspectorDepartments`. Clicking the **Active Manpower** card does the same for one viewer. |
| `people.inspectorDepartments` | Only with `showEveryone: false`: departments whose members are shown even with no work in the range, e.g. `["QA Lab", "Engineer"]`. |
| `rtms.enabled` | `true` (default): read the RTMS tables (Test_Plan, Test_Plan_Approval, Result_Plan, Result_Plan_Approval, Result_Upload) for approvals, uploads, plans and what waits on whom. `false`: tests only. |
| `otherWork.enabled` | `true` (default): read the manpower form's table and credit its hours as Other Tasks. `false`: leave the form out. |
| `otherWork.devID` | The form's table (`Manpower_workload`). |
| `otherWork.labels` | The form's dropdown: `"<value stored>": "<name shown>"`, e.g. `"yadwinderSingh": "Yadwinder Singh"`. The name is matched to the contact list. Add a line when a person is added to the form. Easier on the **Settings page** ("Manpower form: who is who"), which replaces this list once saved. |
| `otherWork.people` | Fixes for form values under **Unmatched names** (source "work form"): `"<value stored>": "<contact ID>"`, e.g. `"vijaySingh": "<contact ID>"` when two contacts are called Vijay Singh. Or pick the person on the Settings page. |
| `otherWork.ignoreRowIds` | Form rows never read, by their `_id`; shipped with the test entry made when the form was built. |
| `statuses` | Statuses shown on cards and in the person popup: `scheduled`, `inProgress`, `completed`. Not Started, Downtime and Cancelled have no source in IOsense yet; they need a code change before they can be listed here. |
| `taskBoard.pageSize` | Tests shown per status column before **Show more** (default 10). |

### Fixing unmatched names

Inspectors are typed by hand in LG's test form, so a value may not match any IOsense contact, or may match more than one (for example a first name two people share). The dashboard never guesses: such tests are on no card, and the **Unmatched names** notice lists each value with where it comes from and its count. RTMS tables name people by email; an LG email that matches no contact is listed too (source "RTMS"), and emails outside `includeEmailDomains` are skipped.

To fix one:
1. Find the person's **contact ID**. Click their card: it is shown next to their department at the top of the popup. It is also in IOsense's contact list.
2. Add the value, exactly as listed, to `people.aliases`:
   ```json
   "people": {
     "aliases": { "Neha": "<contact ID>" }
   }
   ```
3. Save and reload the page. The value disappears from the notice and its tests join that person's card.

## Use http, not https

The IOsense API runs on plain http, and browsers block an https page from calling an http API ("mixed content"). Serve the dashboard over http, the same way IOsense itself is served. If IOsense moves to https, serve the dashboard over https too and update `iosenseApiUrl`.

The dashboard must sit at the root of its address, for example `http://<server>:8426/`. A sub-path such as `http://10.102.120.46/manpower/` needs a different build.

## Without Node.js

Any web server can host the `site` folder:

- **nginx**:
  ```nginx
  server {
    listen 8426;
    root /home/<user>/manpower-visibility-lg/site;
    location /_next/static/ { add_header Cache-Control "public, max-age=31536000, immutable"; }
    location / { add_header Cache-Control "no-cache"; try_files $uri $uri.html $uri/ =404; }
    error_page 404 /404.html;
  }
  ```
- **Python 3**, for a quick trial: `python3 -m http.server 8426 --directory ~/manpower-visibility-lg/site`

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
| The page doesn't open | On the server, run `curl -I http://localhost:8426/`. If it shows `200 OK`, a firewall is blocking port 8426 between the PC and the server (step 5). If not, the server isn't running: check `pm2 logs manpower-visibility` or `journalctl -u manpower-visibility`. |
| `Port 8426 is already in use` | Another program is using the port. Start on another one with `PORT=<port> node serve.mjs` and use that port in links. |
| "Could not reach IOsense at http://10.102.120.46:3002" | This PC can't reach the IOsense API. Check that IOsense opens on this PC, and that the dashboard address starts with `http://`, not `https://`. |
| "SSO token was not accepted" | The token in the address has already been used or has expired. Generate a new one. |
| "Your IOsense session has expired" | Generate a new SSO token and open the dashboard with it at the end of the address (`?token=<token>`). |
| "Chamber … could not be loaded" or "Bench tests could not be loaded" | IOsense didn't answer for that device. The other devices still show. Press **Refresh** to try again. |
| "RTMS table … could not be loaded" | That table's approvals or uploads are missing; tests and the other tables still show. Press **Refresh** to read the tables again. |
| "The manpower form's table … could not be loaded" | Other tasks are missing for this load; tests and RTMS work still show. Press **Refresh**. |
| A form entry is missing from a card | Its name is under **Unmatched names** with source "work form": on the Settings page, under "Manpower form: who is who", pick the person for that value (or add the value if it is new), then Save. Entries with no task or no hours beside a name are counted in a notice and not shown; so is the test entry. |
| The first load is slow | The RTMS tables have no date filter and are read whole once per sign-in (about 5,400 rows). Changing the date range afterwards reuses them; **Refresh** reads them again. Set `rtms.enabled` to `false` to check whether they are the cause. |
| A person is missing | Their tests may be under **Unmatched names** (add an alias), their contact may be in `people.excludeEmailDomains` or `excludeContactIds` (or outside `includeEmailDomains` if you set it), they may share an email with another record and be merged into it, or they have no tests in the range and their department isn't in `people.inspectorDepartments`. |
| The old version still shows after an update | Reload with Ctrl+F5. |

## What the dashboard calls in IOsense

All the dashboard's calls are read-only. The dashboard never writes to IOsense.

| Call | Purpose |
|---|---|
| `GET /api/retrieve-sso-token/{ssoToken}` | Sign-in: exchanges the SSO token for a session |
| `GET /api/account/contact` | The contact list: people, emails and departments |
| `GET /api/account/contact/customColumns` | Finds the Department column |
| `PUT /api/account/LGEC/testLogs/{page}/{limit}` | Each device's test logs for the selected range |
| `PUT /api/account/table/getRows3` | The RTMS tables (plans, approvals, result reports, uploads), read whole, 200 rows per call; and the manpower form's table `Manpower_workload`, read on every load |

The **Settings page** (the **Settings** button at the top right of the dashboard, or `http://<server>:8426/settings?token=<SSO token>`) is separate from the dashboard. It edits shift times, breaks, working days, the standard test times, the utilization colours, the people shown and who each manpower form value is, and saves them to the signed-in user's IOsense **UserConfig**. It is the only part that writes to IOsense, and it writes only that user's own settings record. It also reads the contact list to pick people. The dashboard reads these settings on every load; without saved settings, or if the call fails, it uses `dashboard-config.json`.

| Call (Settings page only) | Purpose |
|---|---|
| `GET /api/account/processFlow/byType/manpowerDashboardSettings` | Loads the user's saved settings ("No config found" = none yet); the dashboard calls it too |
| `POST /api/account/userConfig` | First save |
| `PUT /api/account/userConfig/{id}` | Later saves |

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
