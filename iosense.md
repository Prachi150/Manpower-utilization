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
| Sign-in | `GET /api/retrieve-sso-token/{sso}` exchanges the IOsense SSO token from the dashboard's address (`?token=<token>`, IOsense's format, or `#token=`; there is no sign-in form) for a session (`{success, token: "Bearer …"}`). The session is kept in sessionStorage only (`src/auth/session.ts`). Not in these recordings; taken from the Chamber Utilisation app (`auth.ts`). |
| Expired session | Often HTTP 200 with `{"success":false,"errors":["Invalid Authorization Bearer! …"]}`. Treat it and 401/403 as "sign in again". |

The site must be served over **http** from inside LG's network: an https page cannot call the http API.

## 2. Calls

| # | Call | Use | Status |
|---|---|---|---|
| 1 | `PUT /api/account/LGEC/testLogs/{page}/{limit}` | Every test: who, what, where, when | **Used** (`services/iosense/testLogs.ts`) |
| 2 | `GET /api/account/contact` | People, emails, Department | **Used** (`services/iosense/contacts.ts`) |
| 3 | `GET /api/account/contact/customColumns` | Finds the Department column key and choices | **Used** (`services/iosense/contacts.ts`) |
| 4 | `GET /api/account/devices?projection=devID,devName&getCompressData=false` | Device display names | Not used: names are in `dashboard-config.json` |
| 5 | `PUT /api/account/table/getRows3` | RTMS tables: plans, approvals, results | **Used** (`services/iosense/tables.ts`) for 5 tables: who approved, uploaded, requested, operates, and what waits on whom (§2.3); and for the manpower form's table `Manpower_workload` (§2.6) |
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
| All contacts | 117 (128 in LG's list on 2 Nov) |
| With an `lge.com` / `lgepartner.com` email | 105 |
| People after merging contacts that share an email | 104 (earlier allow-list rule) |
| With the current rule (everyone except Faclon / IOsense addresses) | 117 − 11 Faclon/IOsense = 106 contacts (incl. 1 with no email) → 105 people |
| Department set | 51 of 104: REF R&D 30, Engineer 9, QA Lab 6, WA QA Member 2, Admin 1, RAC 1, REF 1, HOD 1. **53 not set.** |
| `jobTitle` set | 3 |
| People sharing a first name with someone else | 27 of 104 |

### 2.3 RTMS tables (optional)

- **Request:** `PUT /api/account/table/getRows3`, body `{"devID": "<table>", "limit": 200, "page": n, "rawData": true, "exactMatch": false}`. LG's app uses `limit: 25`; the dashboard reads 200 per page, page 1 then the rest 4 at a time.
- **Response:** `{success, data: {totalCount, rows: [{_id, devID, createdAt, isUploadedFromExcel, data: {D0: …, D1: …}}]}}`. Columns are inside `data`. `createdAt` is when the row was written.
- **No date filter is known**, so each table is read whole: once per session and again on Refresh, not on every date-range change (`services/workforceService.ts`). About 5,400 rows in 29 calls at the recorded sizes (Test_Item is not read).
- Column names below come from the device list (`sensors[].sensorId → sensorName`). Only page 1 (newest 25 rows) of each table was recorded.

| Table | Rows (totalCount) | Key columns |
|---|---|---|
| `Test_Plan` | 845 | D0 Test Plan ID · D2 Test Plan Name · D4 Part Name · D5 Part Number · D6 Supplier Name · D7 Uploaded Date (epoch ms) · D8 Uploaded By (typed name) · D9 Base Part · D10 Change Point · D11 No. of Test · D12 No. of Sample · **D13 Status** · **D14 Test Plan Current Stage Label** · D15 Result Plan Current Stage Label · D16 Approval Date Time · D17 All Tests Uploaded Time · D18 Final Report Generation time · **D19 Stages JSON** · **D20 Operator Email** · **D21 Requester (email)** · D22 Watchers (email list) · D23 Model · D24 Result Watchers · D25 Plan Type. D1 File Link, D3 Test Purpose (empty). D15–D18, D24, D25 were empty in all 25 recorded rows. |
| `Test_Plan_Approval` | 1,712 | D0 Test Plan ID · D1 Stage Label · D2 Approver Remarks · **D3 Approval Status** · **D4 Approver Email** · D5 sequence (`NNN-YYYYMMDD`) |
| `Test_Item` | 4,432 | D0 Test Item ID · D1 Test Plan ID · D2 Category · D3 Test Type · D4 Test Item Name · D5 Test Method · D6 Standard · D7 Sample Quantity · D8 Status · D9 Chamber · D10 Start Time · D11 End Time · D12–D14 part, supplier. D8–D11 empty in all 25 recorded rows; no person column, so not read. |
| `Result_Upload` | 1,348 | D0 Test Item ID · D1 Test Plan ID · D2 Test Item Name · D3 Test Method · D4 Standard · D5 Sample Quantity · D6–D25 Images and Remarks 1–10 · D26 Overall Remarks · D27 Submission Time (empty in all 25) · D28 Submission ID · **D29 Submitted By (email)**. All 25 recorded rows `isUploadedFromExcel: true`. |
| `Result_Plan` | 363 | D0 Result ID · D1 Test Plan ID · D2 Report Link · D3 Request By User · D4 Requested Time · **D6 Current Stage Label** · **D7 Approvers JSON** · D8 Requester Email · D10–D13 part, supplier, plan name |
| `Result_Plan_Approval` | 1,158 | D0 Result ID · D1 Stage Label · D2 Remarks · **D3 Approval Status** · **D4 Approver Email** · D5 sequence |

- **Stages / Approvers JSON:** `{"<stage label>": [{"email", "name"}], …}`, returned as an **object** (not a string) with `rawData: true`; the dashboard accepts both. Plan stages seen: Lab PIC, Product Incharge (also spelled "Product incharge"), RAC PL, REF PL, R&D TL, Engineer. Result stages: Lab Incharge, HOD, QA HOD, REF PL, RAC PL, Product Incharge. Compare stage labels case-insensitively.
- **Current stage:** Test_Plan D14 was set on 24 of 25 rows ("Lab PIC" 17, "R&D TL" 6, "REF PL" 1, "None" 1) and found among D19's keys in 24 of 24. Result_Plan D6 was set on 25 of 25 ("HOD" 13, "QA HOD" 10, …) and found among D7's keys in 25 of 25. Result_Plan D5 (Status) was empty in all 25.
- **Plan status (D13) values seen:** "Test plan Under approval", "Test Plan Under Approval : <stage>". **No cancelled or rejected value appears** in the recorded rows, and the approval tables show only `APPROVED`. Whether LG records cancellations at all is unknown.
- **People in these tables are identified by email.** Every approver, operator and result submitter email in the recorded rows matches a contact (25/25 per table), so approvals and result uploads can be credited to people reliably. D8 (Test_Plan) and D3 (Result_Plan) hold typed names and are not used; D21 and D8 (Result_Plan) hold the same people's emails.
- **Coverage (recordings of 2 Nov):** of 104 lab people, 9 appear as test-log inspectors; the newest 25 rows of the RTMS tables add 11 more who inspect no tests (4 QA Lab, HOD, RAC, REF, Part Leader, Engineer, 2 Not set). 84 appear in neither. This is why the dashboard shows everyone and credits RTMS work (§7).

**How the dashboard uses them** (`src/lib/rtms.ts`):

| Work item | Table · person column · time | Card / board |
|---|---|---|
| Test plan approved | Test_Plan_Approval · D4 · `createdAt` (D5's date agrees) | "Test plans approved" · Approvals given |
| Result report approved | Result_Plan_Approval · D4 · `createdAt` | "Result reports approved" · Approvals given |
| Results uploaded | Result_Upload · D29 · D27, else `createdAt` | "Results uploaded" |
| Test plan requested | Test_Plan · D21 · D7 | "Test plans requested" · Plans & reports |
| Test plan as operator | Test_Plan · D20 · D7 | "Test plans as operator" · Plans & reports |
| Result report requested | Result_Plan · D8 · D4 | "Result reports requested" · Plans & reports |
| **Waiting for their approval** (now, any date) | Test_Plan D14 → D19[stage]; Result_Plan D6 → D7[stage] | Amber row on the card · first board column |

Items count when their time is in the selected range. **Waiting** is "now": the approvers listed for the row's current stage, unless an APPROVED row for the same ID and stage exists in the approval table, or the row's status (D13 / D5) says approved, rejected, cancelled, closed or completed. "Since" is the latest approval of that ID, else when the plan or report was raised. A plan waiting on two approvers is on both cards and counts once in the Waiting Approvals figure. Emails outside `people.includeEmailDomains` are skipped (not lab staff); lab-domain emails that match no contact are listed under Unmatched names with source "RTMS".

### 2.4 Chamber state (optional)

- **`PUT /api/account/deviceData/lastDP`**, body `{"devID": "<chamber>", "sensors": ["D20", "D19", …]}` → `{success, data: {devID, data: {"D20": {time, value} | [] , …}}}`. `D20` = Runtime flag (`"1"` running), `D19` = Downtime. An empty array means no reading.
- **Freshness is uneven:** Chamber 1 reported minutes before recording (Runtime `"1"`); Chamber 11's readings stopped in January 2026; Chamber 12 reports temperatures but no Runtime flag. Always check `time`, and treat old readings as "no signal".
- **`runTimeDownTime`** returns `{runTime, downTime}`, probably seconds (unverified). It returned 0/0 for most windows and is slow; do not use it.

### 2.5 User config (Settings page; the only write)

The Settings page (`/settings`, added 14 Dec 2026; opened from the dashboard header's **Settings** button, same tab, so the session carries over) keeps LG's settings in the signed-in user's **IOsense UserConfig**: a free-form JSON record per user, tagged with a `configType`. **The dashboard reads it (16 Dec 2026)**: each load also calls `process_flow_get_by_type` (a read; the dashboard never writes) with the `organisation: http://10.102.120.46` header like every call. Saved settings replace `dashboard-config.json`'s utilization rule (shift, breaks, working days, standard times, default entry), set the colour limits, and with "only the people I pick" limit the people shown. Nothing saved, or the call failing, leaves `dashboard-config.json` in charge. (A status dot at the top right showed the result on 16 Dec; removed the same day at the user's request.) Code: `src/services/iosense/userConfig.ts` (the only module that writes to IOsense, and only this record), `src/lib/dashboardSettings.ts` (the record's shape, defaults, checks and `toUtilizationRule()` for the later hook-up), page `src/components/settings/`.

**Contract from the IOsense SDK catalog** (fsv-mcp tools `process_flow_get_by_type`, `userconfig_create`, `user_config_update_by_id`; documented against `connector.iosense.io`). **Not yet recorded on LG's server** (§8).

| functionID / call | Use |
|---|---|
| `process_flow_get_by_type` · `GET /api/account/processFlow/byType/manpowerDashboardSettings` | Load. Returns the user's first record of that type: `{success, data: {_id, configType, config, title, description, updatedAt, …}}`. Nothing saved = `{success: false, errors: "No config found"}` at **HTTP 200** (read as "use the defaults"). |
| `userconfig_create` · `POST /api/account/userConfig` | First save. Body `{configType: "manpowerDashboardSettings", title, description, config}` → the new record. |
| `user_config_update_by_id` · `PUT /api/account/userConfig/{_id}` | Later saves, by the loaded record's `_id`. `configType` is required; `config` is replaced whole. Upserts: an unknown `_id` creates a record. |

- **Per user, not per organisation.** Records are filtered by the user who saved them (`added_by`); another user signing in reads their own record (none → defaults). Settings meant for everyone need one account, or a shared store, when the dashboard is connected.
- **Errors arrive as HTTP 200** with `success: false`, including permission denials ("You Do not have permissions to do so"). Sub-users need read / create / update on `/dashboards`. The validator answers HTTP 422 with `errors: [{configType: "Invalid value"}]`.
- **The record (`config`)**, version 1:

```json
{
  "version": 1,
  "shift": { "start": "09:00", "end": "17:00", "breaks": [{ "label": "Lunch, tea and morning meeting", "minutes": 75 }], "workingDays": [1, 2, 3, 4, 5, 6] },
  "utilization": {
    "bands": { "green": 80, "yellow": 60 },
    "baseSamples": 5,
    "defaultSteps": { "preparation": 7, "setupLoading": 10, "monitoring": 30, "unloading": 10, "measurement": 12, "analysis": 10, "report": 15, "upload": 5 },
    "standardTimes": [{ "test": "UV Test", "match": ["uv", "ultraviolet", "ultra violet"], "steps": { "preparation": 10, "setupLoading": 10, "monitoring": 30, "unloading": 10, "measurement": 12, "analysis": 10, "report": 15, "upload": 5 } }, "… 24 rows"]
  },
  "people": { "mode": "all", "contactIds": [] },
  "otherWork": { "people": [{ "value": "yadwinderSingh", "label": "Yadwinder Singh", "contactId": "" }, "… one per form dropdown value"] }
}
```

  `shift.end` at or before `start` is a night shift ending the next day. Productive minutes a day = shift − Σ breaks (09:00–17:00 less 75 = 405). `utilization.defaultSteps` is the **default entry** ("Other tests", user 14 Dec: "make zero hour as different entry and default as another"): its own step times for any test whose name matches no row, starting from Zero Hour Test's (99 min), which stays an ordinary sheet row. `toUtilizationRule()` adds it as a last row with no match words. A record holding the older `defaultTest` (a row's name) loads that row's times as the default. `people.mode` "selected" shows only `contactIds` (primary contact IDs, as the dashboard merges duplicates). `otherWork.people` (17 Dec 2026) is the manpower form's dropdown (§2.6), one row per value: `value` as the form stores it, `label` the name it shows (the dashboard finds the contact by it), `contactId` the contact picked instead ("" = find by name). When settings are saved, this list **replaces** the config file's `otherWork.labels` and `otherWork.people` (`toOtherWorkMaps()`); a record without the block keeps the config file's. The Settings page shows, per row, who the dashboard would tie it to ("Kiran Das (by name)", "No contact has this name: pick one", "Two or more people have this name: pick one"). Unknown or malformed fields load as the defaults, so older or hand-edited records still open. With nothing saved, the page shows the dashboard's current values (`dashboard-config.json`); the shift start 09:00 is a placeholder (the workbook gives only the 8-hour length).

### 2.6 Manpower form: other work (table `Manpower_workload`)

Work done outside the assigned tests (meetings, calibration, audits…) is entered in an IOsense I/O Form (`LG_Manpower`, `/ioforms/create/edit?_id=6b2398f94657c24198a96303`) that writes one row per submission to the table device **`Manpower_workload`**, read with getRows3 exactly like the RTMS tables (user, 17 Dec 2026; recorded from LG's app with `limit: 25`). Code: `src/lib/otherWork.ts` (rows → tasks), `src/lib/workforce.ts` (people, utilization), config `otherWork` (§6).

- **Request:** `PUT /api/account/table/getRows3`, body `{"devID": "Manpower_workload", "limit": 25, "page": 1, "rawData": true, "exactMatch": false}` (the dashboard reads 200 a page). **Response** as §2.3: `{success, data: {totalCount, rows: [{_id, devID, isUploadedFromExcel: true, createdAt, data: {D0…D4}}]}}`.
- **Columns** (one row = one submission; D1, D2 and D3 line up by position, entry *i* is person *i*, task *i*, hours *i*):

| Column | Holds | Recorded value (the test row) |
|---|---|---|
| D0 | Date and time of the work, epoch ms | `1797495044000` (17 Dec 2026, 13:30 IST) |
| D1 | **JSON string**: list of people, as the form's dropdown stores them | `"[\"yadwinderSingh\",\"neerajPathak\",\"vijaySingh\",\"jaspreetSingh\",\"omPrakash\",\"gajender\",\"hemraj\"]"` |
| D2 | JSON string: what each did | `"[\"Meetings\",\"TEST\",…]"` |
| D3 | JSON string: hours each spent, as strings; decimals allowed (user, 17 Dec) | `"[\"2\",\"3\",\"4\",\"5\",\"6\",\"7\",\"8\"]"` |
| D4 | One remark for the whole row | `"THIS IS A TEST ENTRY"` |

- **People are dropdown values, not typed**: the form's Data Source Values (17 Dec 2026) are Yadwinder Singh → `yadwinderSingh`, Neeraj Pathak → `neerajPathak`, Vijay Singh → `vijaySingh`, Jaspreet Singh → `jaspreetSingh`, Om Prakash → `omPrakash`, Gajender → `gajender`, Hemraj → `hemraj` (label → value). The dashboard ties a value to a person by **its label** (`otherWork.labels`, else the camel case split into words), matched like a test-log inspector (§5: full name, else a first name no one else has); `otherWork.people` (`"<value>": "<contact ID>"`) overrides that, for a label that matches no contact or two. A value still tied to no one is listed under **Unmatched names** with source "work form", shown as `value (Label)`. Never guessed. **Whether the 7 labels match LG's contact names is not recorded yet** (§8).
- **The same person can appear several times in a row, and a day can have several rows**: each entry is one task; a person's hours in a range are the sum of their entries whose D0 falls in it.
- **The recorded row is a test entry and is ignored** (user, 17 Dec: "make sure system ignores this entry"): by its `_id` (`otherWork.ignoreRowIds`, shipped with `6b239b404657c24198a9633c`) and, as a second guard, any row whose remark (D4) or a task (D2) contains the words "test entry".
- **Rows that cannot be read are counted in a notice, not guessed:** no usable date (D0 not epoch ms, not ISO; then `createdAt` is tried), or an entry whose name has no task or whose hours are missing, not a number, or not above 0.
- **No date filter is known for getRows3** (§8), so the table is read whole on **every load** (not cached per session like the RTMS tables: it is small, one row per submission, and new submissions must show on the next date change or Refresh) and the range is applied in the browser on D0 (user, 17 Dec, asked for a per-range read). When the filter's shape is known, `fetchTableRows` can pass it.
- **Permission:** read-only, same session as the RTMS tables.

## 3. Devices

The device list (`GET /api/account/devices?projection=devID,devName`, recorded again on 2 Nov) has **50 devices**: the 13 below, 13 `LGPLC_*_clone` copies, 14 `Dummy_Chamber_*`, 5 product devices (`LG_AirConditioner`, `LG_CeilingFan`, `LG_Microwave`, `LG_Refrigerator`, `LG_WashingMachine`) and the 6 RTMS tables. Earlier notes said 26. The dashboard reads test logs from these 13 (all type `LG_ENV_CHMBR_TST`, same 32 columns). Display names follow LG's Overview dashboard and Chamber Utilisation ("Chamber 01"); IOsense's own device names drop the zero ("Chamber 1"), and Chamber Utilisation records that LGPLC_J1 / LGPLC_E1 have swapped tags in IOsense, so the Overview names are used.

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
- The RTMS tables (`CUSTOM_TABLE03`) are read with getRows3 (§2.3). Clones, `Dummy_Chamber_*` (`CUSTOM_SECTIONS_01`: Test Name, Start/End Time, In Progress, Error, Idel; no person) and product devices are not real chambers and are ignored.
- Device page link (each test in a person's popup): `http://10.102.120.46/devices/lg_env_chmbr_tst?devID={devID}`.
- Result report links on completed tests (person's popup, **Open report ↗**): Result_Plan is already read whole, so no extra call is made (no per-plan `search`). Rows are matched on `D1 === test's planId` exactly (getRows3 `search` with `exactMatch: false` also returns longer IDs, e.g. `…_975` finds `…_9750`); the newest row by D4, else `createdAt`, that holds a web link in D2 wins, so a re-requested report without a PDF yet keeps the previous one. Only tests with status Completed get a link. Needs `rtms.enabled`.
- Approvals given (person's popup): a result approval opens the report it was given on (Result_Plan row whose D0 = the approval's D0, its D2), else the plan's latest report as above; a plan approval opens Test_Plan D1 when it holds a web link, else `planPageUrl`.
- Waiting-approval links (person's popup): a result report opens its PDF from Result_Plan D2 (`http://10.102.120.46:9000/faclonreports/test-plan-report-<planId>.pdf`; most recorded rows have one, the rest hold "."). A test plan opens Test_Plan D1 when it holds a web link (empty in all recorded rows), else `planPageUrl` with `{planId}` replaced. LG's RTMS plan page address is not known yet, so `planPageUrl` ships empty and plans show no link.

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

1. **Build people from contacts:** drop contacts whose emails are all in `people.excludeEmailDomains` (default `faclon.com`, `iosense.io`: Faclon staff), drop `people.excludeContactIds`, and, only if `people.includeEmailDomains` is set (empty by default), keep just contacts with an email there. Contacts with no email or another domain stay (changed 2 Nov: LG counted 128 contacts, 118 without Faclon, but the earlier lge.com/lgepartner.com allow-list showed 104). Then merge contacts that share any email (lower-cased). Display name = `first + " " + last`, trimmed, spaces collapsed. Department = Department column, else `jobTitle`, else "Not set"; overridable per contact.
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
  "planPageUrl": "",
  "devices": [{ "devID": "LGPLC_J1", "name": "Chamber 01" }, "… all 13 from §3 …"],
  "people": {
    "includeEmailDomains": [],
    "excludeEmailDomains": ["faclon.com", "iosense.io"],
    "excludeContactIds": [],
    "aliases": {},
    "departments": {},
    "inspectorDepartments": [],
    "showEveryone": true
  },
  "rtms": { "enabled": true },
  "otherWork": {
    "enabled": true,
    "devID": "Manpower_workload",
    "labels": { "yadwinderSingh": "Yadwinder Singh", "neerajPathak": "Neeraj Pathak", "vijaySingh": "Vijay Singh", "jaspreetSingh": "Jaspreet Singh", "omPrakash": "Om Prakash", "gajender": "Gajender", "hemraj": "Hemraj" },
    "people": {},
    "ignoreRowIds": ["6b239b404657c24198a9633c"]
  },
  "statuses": ["scheduled", "inProgress", "completed"],
  "utilization": {
    "baseSamples": 5,
    "defaultTest": "Zero Hour Test",
    "shiftMinutes": 480,
    "breakMinutes": 75,
    "workingDays": [1, 2, 3, 4, 5, 6],
    "standardTimes": [
      { "test": "Heat & Cold", "match": ["hot and cold", "heat and cold", "cold and heat", "hot cold", "heat cold", "cold heat", "thermal cycl"], "preparation": 8, "setupLoading": 10, "monitoring": 30, "unloading": 10, "measurement": 12, "analysis": 10, "report": 15, "upload": 5 },
      … one row per test of the Time Calculation sheet (24 rows; see public/dashboard-config.json)
    ]
  },
  "taskBoard": { "pageSize": 10 }
}
```

| Setting | Meaning |
|---|---|
| `people.aliases` | `"<raw inspector value>": "<contact id>"`, maintained by LG from the Unmatched names notice. A contact ID of a merged record works too. |
| `people.departments` | `"<contact id>": "<department>"` overrides |
| `people.excludeEmailDomains` | Contacts whose emails are all in these domains are left out (default Faclon / IOsense). RTMS emails in them are skipped. |
| `people.includeEmailDomains` | Optional allow-list: when set, only contacts with an email in these domains are kept (contacts without email are then left out too). Empty by default. |
| `people.showEveryone` | `true` (default): every lab person has a card, grouped by department, even with nothing in the range. `false`: only people with work (tests, RTMS work or a waiting approval), plus `inspectorDepartments`. |
| `people.inspectorDepartments` | With `showEveryone: false`, departments whose members are shown even with no work in the range. |
| `rtms.enabled` | `true` (default): read the 5 RTMS tables and credit approvals, uploads and plans, and show what waits on whom. `false`: tests only. |
| `otherWork` | The manpower form's table (§2.6). `enabled` (`true`): read it and credit its hours; `false`: tests only. `devID` (`Manpower_workload`). `labels`: form value → the label the form's dropdown shows, used to find the contact (a missing key keeps the shipped 7). `people`: form value → contact ID, when the label finds no one or two people (like `people.aliases`). Both are the defaults the Settings page starts from; once settings are saved, the saved `otherWork.people` rows apply instead (§2.5). `ignoreRowIds`: rows (`_id`) never read, shipped with the test entry. |
| `statuses` | Statuses to show; only those `classifyTest()` supports are used |
| `utilization` | The workbook's values. `standardTimes`: the Time Calculation sheet, one row per test: `test`, `match` (words that identify it in an RTMS test name, matched at the start of a word, ignoring case and punctuation, `&` read as "and") and the sheet's step columns in minutes for 5 samples (`preparation`, `setupLoading`, `monitoring`, `unloading`, `measurement`, `analysis`, `report`, `upload`); a row missing any of them is skipped. Rows are tried in order and the first match wins, so put specific rows first. `defaultTest` ("Zero Hour Test", the sheet's last row) times a test no row matches. `baseSamples` (5): up to this many samples a row's time is used as it is; above it every step but `monitoring` is multiplied by samples ÷ 5. Other values: `shiftMinutes` (480), `breakMinutes` (lunch, tea and meeting, 75), `workingDays` (0 = Sunday … 6 = Saturday; default Mon–Sat). Missing or invalid values keep the sheet's. The formula is `utilization()` in `src/lib/utilization.ts`; an old `"mode": "coverage"` is ignored. |
| `taskBoard.pageSize` | Tests per status column before "Show more" |

## 7. Decisions (2 Nov 2026; updated the same day for "all the people")

| Topic | Decision |
|---|---|
| Designation | Department, else `jobTitle`, else "Not set"; overridable in config. The filter is labelled "Department". |
| Active inspector | Tied to at least one test overlapping the selected range. |
| Who is shown | **Everyone in the lab list** (every contact except `excludeEmailDomains` and `excludeContactIds`, duplicates merged), grouped by department, not only chamber inspectors. Asked for on 2 Nov: "the manpower dashboard of all the people, not just the chamber ones". `people.showEveryone: false` returns to the earlier rule. |
| Total / Active Manpower | Total = everyone shown after filters. Active = a test overlapping the range or RTMS work in the range. Replaces Total / Active Inspectors, then Total / Active People (renamed 17 Nov). |
| Show filter | Beside the search box, multi-select: **Assigned tests** (inspecting a test in the range) and **Approvals** (approvals waiting on them now, or given in the range). Ticking both lists anyone with either; nothing ticked lists all manpower. Opens with **Assigned tests** only (Approvals only for a few hours on 17 Nov). It narrows the list only: the summary figures count the whole lab list (17 Dec 2026; until then Show changed them too). |
| Page title | The header reads "Manpower Utilization" (was "Workload Management Dashboard", 17 Nov). |
| Default range | Today (16 Dec 2026, at the user's request; Current Month from 17 Nov to 16 Dec, Today before that). Utilization is then over the month's working days so far. |
| Average utilization | Mean over people with tests in the range (people with only RTMS work have no test time). |
| Waiting Approvals | Plans and result reports at a stage now, counted once each (§2.3). |
| Summary cards | Each card filters the people below (Active: with work in the range; Utilization: with tests or other tasks); Total Manpower shows everyone (it also clears the Show filter). The dashboard opens on Active Manpower (17 Nov). **Figures count the lab list** (everyone after the Settings pick, Department and search), never the Show filter or the card picked (user, 17 Dec 2026: Total Manpower showed only the people listed under Show, "which is not correct": it must be all, or the people picked in Settings; from 17 Nov to 17 Dec it followed Show). With people picked in Settings, the Total tooltip reads "N people picked in Settings, of M in the lab list". Replaces the "Only people with work" box. The decorative sidebar and the "IOsense live" badge were removed at the user's request (2 Nov). |
| Order and sections | One list, highest utilization first (ties: people with work in the range, then more work items, then name). A **Group by department** switch above the list (off by default) splits it into department sections, A–Z with "Not set" last, each sorted the same way and always open. Replaces the department accordions and "Collapse all" (17 Nov). |
| Utilization | Logic sheet of "Manpower Utilization Calculation.xlsx" (11 Dec 2026): **Σ standard time of the tests started in the range ÷ productive minutes** (working days × (480 min shift − 75 min lunch, tea and morning meeting) = 405 min a day; working days Mon–Sat). Each test's standard time comes from the **Time Calculation sheet** (14 Dec 2026 version: monitoring 30 min, was 15): the sum of its eight step columns for 5 samples, 96–112 min (UV 102, THB 112). The sheet's own "Total Time /5 Samples" column (UV 124) also adds its "Unit Time for prep" and "Multiplier (per unit)" columns, which look like a SUM range that grew when those two columns were inserted; the dashboard sums the eight steps only. **Samples** (user, 14 Dec): up to 5, the 5-sample time; above 5, every step except monitoring grows per sample (step ÷ 5 × samples; for 10 samples prep = the sheet's Multiplier column), while monitoring stays 30 min ("they monitor it every 4 hours, so 30 min in total in an 8-hour shift"). UV with 10 samples: 30 + 72 × 10 ÷ 5 = 174 min. A missing sample quantity counts as 5. In the 2 Nov recordings samples were 2 (74), 3 (62), 5 (42), 50 (10), 1 (5) and 10 (5). RTMS test names are free text, so each row has match words (`utilization.standardTimes`). In the 2 Nov recordings 115 of 198 test rows (51 of 92 distinct names) match a row; the rest (withstand voltage, insulation and contact resistance, pencil hardness, bending, drawing, impact, humidity/moisture, outdoor exposure and others) are timed as the sheet's last row, **Zero Hour Test** (99 min; user, 14 Dec). Each test in the popup shows its standard time ("Std 174 min · 10 samples", "Std 99 min · default"), with the working in its tooltip. **Split over the test's life** (16 Dec 2026, replacing "count once where it starts", which showed 0% for someone running a long test): sample prep + setup & loading on the start day; monitoring (30 min) on every working day the test runs; unloading, measurement & inspection, result analysis, report and upload on the end day. A test that starts and ends on one day counts its whole standard time; a 45-day test adds 30 min on each working day (`minutesInRange()` in `src/lib/utilization.ts`). Not capped: above 100% means more standard test time than productive time. A range with no working day counts as one day. Replaces Coverage ("time with tests running"). Values in `utilization` (§6). |
| Other tasks (manpower form) | **17 Dec 2026**: work outside the assigned tests, entered in LG's manpower form (§2.6), is credited as **hours as entered** (D3, decimals allowed), on the form's date (D0). It is added to the standard test time: **utilization = (Σ standard test minutes + Σ other-task hours × 60) ÷ productive minutes**, **no cap** per day or range (user: "no cap"; an over-entry shows as a high figure, not hidden). People are tied by auto-match on the dropdown label (user: "automatching sounds good"), with `otherWork.people` overrides. Shown as an **Other Tasks** row on every card (count and hours; opens to the tasks) after the status rows, and as an **Other Tasks** section in the popup after the tests (each task: what, when, hours, the row's remark; starts open). The card's time line reads "Work time · N tests · M tasks" when there are tasks ("Test time · N tests" otherwise); the tooltip adds "+ M other tasks logged in the manpower form = H h". Counts as work (Active Manpower) and as work time (Average Utilization is over people with tests **or other tasks**; the Average Utilization card filters to them). The **Show** filter gains **Other tasks**; the dashboard opens with **Assigned tests and Other tasks** ticked ("Tests & other tasks"). The recorded test row is ignored (user: "this is the only entry we need skipped"). |
| Utilization colours | LG's logic (11 Dec 2026): more than 80% green, 60–80% yellow, less than 60% red, on the whole percentage shown (`utilizationBand()` in `src/lib/utilization.ts`). Tile, card bar and Average Utilization figure; a legend sits above the cards. 0% (no test started in the range) stays grey. The shift / lunch line was shown on cards and in the popup on 14 Dec and removed on 16 Dec ("too cluttered"); the working stays in the tooltips. Card text is lighter (16 Dec): names semibold, the rest regular or medium. Popup test rows no longer show the test type or a "default" tag. |
| 7-day trend | (16 Dec 2026) Each card shows utilization on the last 7 working days up to the range's end, as a line chart in one colour, not the utilization colours (dashed line at 100%, day names below, latest value in text, hover for day and value). Test logs are therefore read from up to 14 days before the range's end (`TREND_LOOKBACK_DAYS`); the cards, counts and unmatched names still use the selected range only. It stays visible when a status row is opened; the rows scroll above it (cards 28rem, all the same height). |
| Statuses | Scheduled, In Progress, Completed only (rule in §4). Not Started, Downtime and Cancelled stay hidden until LG defines them; config-driven. |
| "N Active Tests" | Tests In Progress now, among those overlapping the range. |
| RTMS work | Credited as **counts**, not hours: approvals given, results uploaded, plans requested / operated, result reports requested, and approvals waiting. Utilization counts tests only (Logic sheet): no standard time per approval exists, and none is invented. The user left the choice to us ("you figure it out"). |
| Bench tests | Included; a failure becomes a notice and the rest loads. |
| App | Separate static app on port 8426 (8425 until 12 Nov; changed at the user's request), packaged and deployed like Chamber Utilisation (`DEPLOY-LG.md`). Sign-in only from `?token=` (or `#token=`) in the address, changed from `#sso=` on 5 Nov at the user's request to match IOsense; no sign-in form. Port 8425 must be opened on LG's server firewall. |
| Person popup | Clicking a card opens a popup over the dashboard (replaces the full-page task board, 2 Nov) listing the person's work in sections: a section per test status, then Approvals given, Results uploaded, Plans & reports, and last Waiting for approval (moved down from first, 14 Dec, at the user's request). The cards show tests only (the Approvals block was removed from the card front, 14 Dec); approvals and uploads are counted in the card's "View all work" line. The card's status rows are accordions: each row is a bordered button with a round chevron; the whole row toggles it, and the rest of the card opens the popup. The popup's section headers are bars too (14 Dec): a strip in the section's colour, a round chevron, the name in bold and its count as a badge; the section's rows keep a faded strip of the same colour. The page is light only: html and body carry the backdrop colour, so a short list on a zoomed or dark-themed screen no longer shows black below it (the starter's dark-mode background was removed). Newest first (waiting: oldest first), "Show more" paging per section, each section an accordion (collapsed at first since 16 Dec; its header opens or closes it), search; sections the person has nothing in are left out; each test links to its device page. Esc, ✕ or a click outside closes it. |
| Name matching | Unmatched names notice always visible, below the people (17 Nov) (raw value + test count); `people.aliases` empty; never guess. |

Still open with LG: what Not Started, Downtime and Cancelled mean and where they are recorded; standard times for the tests the Time Calculation sheet does not list (now timed as Zero Hour Test),  whether the match words assign names correctly (e.g. "Corrosion test" → CCT, "Peel off test" → Tape Test), and whether Sunday is a working day; whether 51 people with Department "Not set" should get one.

## 8. Not yet recorded

- Whether the manpower form's 7 dropdown labels (§2.6) each match exactly one IOsense contact by full name (or a first name no one else has): check the Unmatched names notice inside LG after the first real submissions and add `otherWork.people` overrides for the rest. Only the test row (17 Dec 2026) has been recorded; the hours column's exact type (strings, as recorded, or numbers) and the date column on a real submission.
- The UserConfig calls (§2.5) on LG's server: whether `processFlow/byType` and `userConfig` exist there and what LG users' permissions allow. Record one load and one save from the Settings page inside LG before relying on it.

- `GET /api/retrieve-sso-token/{sso}` (taken from Chamber Utilisation's working code).
- Test logs for 9 of the 12 chambers (only Chamber 1, 11 and 12 were recorded; the shape is the same).
- RTMS table pages beyond the newest 25 rows; whether older plans include a cancelled or rejected status, and what D13 / D14 hold once a plan is fully approved (the dashboard assumes "None" or a closed status; a stage whose approval exists is never shown as waiting).
- Whether getRows3 accepts a date filter (`search`), which would avoid reading whole tables, and the manpower form's table on every load (§2.6). The user asked for a per-range read (17 Dec 2026); it needs the filter's shape (e.g. `startTime`/`endTime`, or `search: {D0: {$gte, $lte}}`) checked against LG's server.
- How long the full tables take to load inside LG (about 5,400 rows at recorded sizes; Result_Upload rows carry image links and remarks).
