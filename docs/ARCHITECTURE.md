# Architecture

## Overview

```
Phone or computer
  website/: index.html + style.css + script.js + config.js      (hosted free on Cloudflare Pages)
        |
        |  supabase-js, publishable key
        v
Supabase, Free plan
  Auth       emails, passwords, reset links
  Postgres   people and leave requests, with all the rules
        |
        v
Brevo, Free plan   delivers "Forgot Password" emails
```

There is no server of our own to run or pay for.

## Roles and account status

| | Employee | Manager | Head Manager |
|---|---|---|---|
| Apply for leave, with a reason | Yes | Yes | No |
| See leave requests | Own | Own and employees' | All |
| Decide an **employee's** leave | No | Yes | Yes |
| Decide a **manager's** leave | No | **No** | **Yes, only he can** |
| See reports and download CSV | No | Own and employees' | All |
| See people and their leave counts | No | No | Yes |
| Create a manager, accept or refuse new managers | No | No | Yes |
| Block or unblock people | No | No | Yes |
| Delete a person who has no leave requests | No | No | Yes |

In the database the Head Manager's role is called `admin`.

| Status | Meaning |
|---|---|
| `active` | Can use the portal |
| `waiting` | Asked to be a manager and is not accepted yet. Can log in only to see a waiting message |
| `blocked` | Cannot use the portal. Records stay |

## One login page: how it knows who you are

**Registration** has one extra compulsory box, "I am registering as": Employee or Manager. Head Manager is not in the list.

| Choice | What the database saves | What the person sees |
|---|---|---|
| Employee | role `employee`, status `active` | Can log in immediately |
| Manager | role `employee`, requested role `manager`, status `waiting` | "The Head Manager must accept your account" |

**Login** asks only for email and password. The website then reads the person's role and status and opens the right menu.

**Why Manager is not given immediately:** the website is public. If the choice alone were enough, any stranger could become a manager, approve leave and read employees' details.

**Two ways to become a manager:** register and be accepted, or the Head Manager makes the account himself with "Create Manager" (active immediately).

**The Head Manager's login** is created privately in the Supabase dashboard, never on the website. Others see only the words "Head Manager" on a decision, never his name or email.

## Tables

### `profiles`: one row per account
| Column | Notes |
|---|---|
| `id` | Same id as the Supabase login |
| `employee_code` | Unique; capital and small letters count as the same |
| `name`, `email`, `post`, `site`, `contact` | From registration. Contact is 10 to 15 digits |
| `requested_role` | `employee` or `manager`: what they chose |
| `role` | `employee`, `manager` or `admin`: what they really are |
| `status` | `active`, `waiting` or `blocked` |
| `created_at` | Registration time |

### `leave_requests`
| Column | Notes |
|---|---|
| `id` | Automatic number |
| `user_id` | Who asked. Set by the database |
| `leave_type` | One of the six types in the form |
| `start_date`, `end_date` | End cannot be before start |
| `days` | Counted by the database, both ends included |
| `reason` | Compulsory, up to 1000 characters |
| `status` | `Pending`, `Approved` or `Rejected` |
| `review_note` | Compulsory when rejecting |
| `reviewed_by`, `reviewed_by_name`, `reviewed_at` | Who decided and when |
| `created_at` | Time of request |

An exclusion constraint stops one person having two pending or approved leaves on the same day.
There is no yearly limit. Passwords are never in these tables; Supabase Auth stores them hashed.

### `settings`: one row
`managers_can_approve`: `true` by default. If `false`, only the Head Manager decides all leave.

### Views (both `security_invoker`)
- `people_summary`: each person with requested, granted, rejected and waiting counts, days this year and total days. Leave that crosses 31 December is split between the years. The year uses `Asia/Kolkata`.
- `leave_stats`: totals for the dashboard.

## Actions

| Function | Who | What it does |
|---|---|---|
| `private.on_new_account()` | Trigger on `auth.users` | Saves the profile. `role` is always `employee`. Status is `waiting` if they asked to be a manager, otherwise `active`. Any other requested value counts as `employee` |
| `private.my_role()` | Used by the rules | Role of the logged-in person, or null unless `active` |
| `review_leave(leave_id, decision, note)` | Manager, Head Manager | Decides a pending request. Managers: employees' requests only. Head Manager: any |
| `decide_manager_request(person, decision)` | Head Manager | For a `waiting` person: `accept_manager`, `accept_employee` or `refuse` (becomes `blocked`) |
| `make_manager(person)` | Head Manager | Finishes "Create Manager": makes the new account an active manager |
| `set_person_active(person, is_active)` | Head Manager | Blocks or unblocks an employee or manager. Never himself, and never someone `waiting` |
| `delete_person(person)` | Head Manager | Deletes the login, and the profile goes with it. Never a Head Manager or someone `waiting`. If the person has any leave request, it deletes nothing |
| `ping()` | Anyone | Returns 1 and no data. Used by the keep-awake job |

If two people press a button at the same moment, the first one counts. The second sees "already decided".

## Who can read and write

| Table | Read | Write |
|---|---|---|
| `profiles` | Own row; managers also read employees, but not `waiting` people; Head Manager reads all | Only through the functions |
| `leave_requests` | Own rows; managers also read employees'; Head Manager reads all. `reviewed_by` is not readable | Insert own, only `leave_type`, `start_date`, `end_date`, `reason` |

People who are not logged in can read nothing. Nobody can edit or delete a leave request from the website.
A `waiting` or `blocked` person can read only their own profile row.

## Screens

| Screen | Employee | Manager | Head Manager |
|---|---|---|---|
| Dashboard, My Profile | Yes | Yes | Yes |
| Apply for Leave, My Leave History | Yes | Yes | |
| Company Leave Requests | | Yes | Yes |
| Company Leave Reports | | Yes | Yes |
| Employee Management, Manager Management, Create Manager | | | Yes |
| Manager Requests | | | Yes |

## Frontend features that must stay

From the company's frontend, `github.com/ayanpal562006-hash/office`. Check this list after every phase that touches the website.

- [ ] **Login:** email, password, show/hide password, Forgot Password, link to register
- [ ] **Registration:** full name, ID, post, site location, contact number, email, password with show/hide, Clear Form, Register, link back to login. The title, labels and placeholders follow the choice: "Employee ID", "Manager ID", or only "ID" when nothing is chosen. Changing the choice keeps typed text
- [ ] **Sidebar and top bar:** logo, name, email, role, menu for the role, page title, Logout with a confirm question. The round button with the person's first letter, at the top right of every page, opens My Profile
- [ ] **Dashboard:** welcome text with the name, count cards, the 10 latest requests with name, ID, email, post, site, type, dates, days and status. Tapping a row, or Tab and Enter, opens that request: in Company Leave Requests for the Head Manager and managers, in My Leave History for employees
- [ ] **Apply for Leave:** name, ID, email, post and site filled in automatically; six leave types; start date; end date; reason
- [ ] **My Leave History:** name, ID, email, post, site, type, start, end, days, reason, status
- [ ] **Company Leave Requests:** name, ID, email, site, type, dates, days, reason, status, and Approve and Reject with a question box that shows the name, leave type, dates, days and reason
- [ ] **Employee Management:** ID, name, email, post, site, contact, and the buttons View leave, Block and Delete
- [ ] **Manager Management:** ID, name, email, site, contact, and the buttons View leave, Block and Delete
- [ ] **Create Manager:** name, ID, site, contact, email, password with show/hide
- [ ] **Reports:** totals and Download CSV Report with all columns, including Reviewed By
- [ ] **My Profile:** all details of the person. Opened with the round button, not from the menu
- [ ] **Checks:** end date before start date, overlapping dates, used email, used ID, wrong contact number, short password
- [ ] **Phone layout** (up to 700px wide, or a phone turned sideways): ☰ opens the menu from the left. It closes with ✕, a tap on the dimmed area, Escape, choosing a page, logging out, or turning the phone. Every table row is a card with a label next to each value and the buttons at the bottom. On tablets and computers the menu is always open and tables stay tables

Two behaviours are changed on purpose, for safety:

| In the original | Now |
|---|---|
| Forgot Password let anyone set a new password by knowing an email | A private link goes to the owner's email |
| Name, ID and email could be edited while applying for leave | They are filled in and locked, so nobody can apply as someone else |

Already added on top: the box "I am registering as" at registration, leave counts for each person, View leave, Block, Delete, a reason when rejecting, approved leave days, the Manager Requests screen, and the number of waiting managers on the Head Manager's dashboard.

## Errors the user may meet

| Situation | Message |
|---|---|
| Wrong email or password | Invalid Email or Password! |
| Manager not accepted yet | Your manager account is waiting for approval. |
| Blocked account | This account is not active. Please contact the Head Manager. |
| ID already used | This ID is already in use. |
| Email already used | Email already registered! |
| Overlapping dates | You already have a pending or approved leave for these dates. |
| Request already decided | This request has already been decided. |
| Deleting someone who has leave | This person has leave records, so they cannot be deleted. Use Block instead. |
| Too many emails in one hour | Too many emails were sent. Please try again in an hour. |
| No internet, or Supabase paused | Cannot reach the server. Check your internet and try again. |
| Login expired | Please log in again. (Then open the login page.) |

A failed action must never clear the form, so nobody has to type everything again.

## Free plan limits to respect

| Service | Limit | What we do |
|---|---|---|
| Supabase | Pauses after about 7 days with little activity | Daily use, a keep-awake job, and the resume steps in `docs/SETUP.md` |
| Supabase | No automatic backups | Monthly report download and database export |
| Supabase | 500 MB database | Text only, no file uploads |
| Supabase | Built-in email reaches only the project team | Brevo SMTP |
| Brevo | 300 emails a day | Enough for password resets |
| Cloudflare Pages | 500 builds a month | Far more than needed |

Vercel's free plan is not used because it is only for personal, non-commercial projects.
Limits were checked on 24 December 2026 and can change.
