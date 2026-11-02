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
