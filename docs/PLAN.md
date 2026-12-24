# Plan

Order: **backend first**, then registration and login, then the screens, then going live.
Rules and exact details are in `docs/ARCHITECTURE.md`.

## Where we are

Already working in this code:

- Three roles, with the Head Manager deciding managers' leave
- Database with overlap check, day counting, counts per person and access rules
- All screens of the new frontend, connected to the database
- The role choice at registration, and the waiting and blocked messages at login
- The Manager Requests screen for the Head Manager
- The Delete button, and dashboard rows that open the request

Still to build:

- Going live, free

---

## [x] Phase 1: Database

- Update `supabase/1_setup.sql` to match `docs/ARCHITECTURE.md`: replace `active` with `status`, add `requested_role`, `decide_manager_request()` and `ping()`, and update the functions, views and rules that used `active`. Keep it one transaction, for a new empty project.
- Update the website code that reads `active`, so it still works.
- Keep `supabase/2_make_head_manager.sql`: one placeholder email, sets `admin` and `active`, shows the changed row.
- Add `supabase/3_tests.sql`: runs in the Supabase SQL Editor, creates made-up people inside a transaction, tests as each role, prints PASS or FAIL, and ends with `rollback` so nothing stays.
- Remove the "DO NOT RUN YET" lines from the SQL files when the checks pass.

**Checks**
- [x] Setup runs with no error on an empty project
- [x] Registering as Employee gives `employee` + `active`
- [x] Registering as Manager gives `employee` + `waiting`, with no access to other people's data
- [x] `admin` or any made-up role sent at registration becomes `employee`
- [x] A manager can decide an employee's leave
- [x] **A manager cannot decide their own leave or another manager's leave**
- [x] **The Head Manager can decide a manager's leave**
- [x] Only the Head Manager can create, accept, refuse or block people
- [x] Employees and managers cannot read the Head Manager's profile
- [x] An employee cannot send their own status, days or another person's id
- [x] Rejecting without a reason fails, and so does deciding twice
- [x] Overlapping dates, reversed dates and an empty reason all fail
- [x] Someone not logged in can read nothing
- [x] Counts are right, including leave that crosses 31 December

## [x] Phase 2: Put the database on Supabase (owner)

- Owner follows `docs/SETUP.md` Part A and runs `supabase/3_tests.sql`.

**Checks**
- [x] Every line says PASS

## [x] Phase 3: Registration and login

- Add the compulsory box "I am registering as" (Employee or Manager), with nothing chosen at first.
- Show the right message after registering, for each choice.
- After login, read role and status. Show the waiting or blocked message, or open the right menu.

**Checks**
- [x] One login page works for all three roles, and never asks for a role
- [x] Head Manager is not a choice at registration
- [x] A waiting manager sees the waiting message and nothing else
- [x] Wrong password, used ID and used email show clear messages
- [x] Refreshing the page keeps the person logged in
- [x] The frontend feature checklist still passes

## [x] Phase 4: Manager Requests screen

- For the Head Manager: name, ID, post, site, contact, email, and the buttons Accept as Manager, Accept as Employee and Refuse. Show the number waiting on his dashboard.
- Keep "Create Manager" working.
- A manager's own pending request shows "Waiting for Head Manager" and no buttons.

**Checks**
- [x] The Head Manager accepts a manager, who can then log in
- [x] The manager applies for leave, and only the Head Manager can decide it
- [x] Counts match after approving and rejecting
- [x] The frontend feature checklist still passes

## [x] Phase 5: Full test

Use two different devices, or a normal and a private window.

- [x] Register, apply, approve and reject, as each role
- [x] Every message in the error table of `docs/ARCHITECTURE.md` appears correctly
- [x] A failed action does not clear the form
- [x] Double-clicking Submit creates one request
- [x] Turning the internet off shows a clear message, not a blank page
- [x] The website is usable on a phone
- [x] More than 1000 leave requests still load
- [x] Delete removes a person without leave, and refuses a person with leave, with a clear message
- [x] Tapping a row in Recent Leave Requests opens that request, for each role, on a phone and with Tab and Enter

## [ ] Phase 6: Go live, free

- Owner follows `docs/SETUP.md` Parts C to E: hosting, emails and care.
- Add `.github/workflows/keep-awake.yml`: calls `ping()` twice a week, using repository variables for the URL and publishable key, and fails visibly if the call fails.

**Checks**
- [ ] The website opens at its public address
- [ ] "Forgot Password" reaches a normal employee email and works
- [ ] The keep-awake job has run once successfully
- [ ] No secret, password or real employee data is in the repository
- [ ] No service has a payment card attached

---

## Decisions

| Topic | Decision |
|---|---|
| Roles | Head Manager, Manager and Employee |
| Employee's leave | Decided by a manager or the Head Manager |
| Manager's leave | Decided only by the Head Manager |
| Frontend | Keep every feature of the company's new frontend |
| Login page | One, for everyone |
| Role choice | At registration; the Head Manager must accept managers |
| Yearly leave limit | None; days are only counted |
| Cost | Free services only |

## Open questions for the company

The default is used until they answer.

1. Do Sundays and holidays count as leave days? **Default:** yes, as the frontend does now.
2. Can someone apply for a past date, for example after being sick? **Default:** yes.
3. Who is the Head Manager, and which email will he use? Needed for Phase 6. Do not write the answer in this file.
