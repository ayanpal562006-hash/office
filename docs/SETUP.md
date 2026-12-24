# Setup guide

For the project owner. No payment card is needed for any step. If a service asks for one, stop.
Menu names can change slightly.

## Part A: Create the database

Already ran the older setup file? Use a new Supabase project instead. The free plan allows two active projects.

1. Sign up at supabase.com and create a project on the **Free** plan, in a region in or near India. Keep the database password private.
2. Open **SQL Editor**, paste all of `supabase/1_setup.sql`, and press **Run**. Do this once.
3. In a new query, paste `supabase/3_tests.sql` and press **Run**. Every line should say PASS.
4. Go to **Authentication > Sign In / Providers**. In the **User Signups** section (not inside the Email panel), turn off **Confirm email**, and save.

## Part B: Connect the website and create the Head Manager

Do this after Phase 3 is ticked.

1. Press **Connect** in Supabase. Copy the project URL and the **publishable** key into `website/config.js`. Never use a key that starts with `sb_secret_`.
2. In Supabase, open **Authentication > Users > Add user**. Enter the Head Manager's email and a new, strong password. If you see **Auto Confirm User**, tick it.
3. In **SQL Editor**, paste `supabase/2_make_head_manager.sql`, change the email there, and press **Run**. It should show one row. Do not save his real email in the file.
4. In the project folder run `python3 -m http.server 8080 --directory website`, then open http://localhost:8080
5. Log in as the Head Manager.

After this he accepts or creates managers on the website.

## Part C: Put the website online

Use **Cloudflare Pages**. Do not use Vercel's free plan: it does not allow company use.

1. Upload the project to a GitHub repository.
2. Create a free Cloudflare account, make a new **Pages** project, and connect that repository.
3. Leave the build command empty and set the build output folder to `website`. Do not use the main folder (`/`): the website would not open.
4. Open the address you get, which ends in `.pages.dev`.
5. In Supabase, go to **Authentication > URL Configuration**. Add that address as the **Site URL** and as a **Redirect URL**.

## Part D: Make "Forgot Password" emails work

Supabase's own email reaches only your Supabase team, so employees need this step.

1. Create a free account at brevo.com and verify a sender email, preferably one the company owns.
2. In Brevo, find the **SMTP** settings and create an SMTP key.
3. In Supabase, open the **SMTP** settings under Authentication, turn on custom SMTP, and enter Brevo's details. Enter the key only there, never in the project.
4. Test "Forgot Password" with an email that is not in your Supabase team. Check the spam folder too.
5. After it works, you can turn **Confirm email** back on.

## Part E: Take care of it

| When | Do this |
|---|---|
| Every month | The Head Manager downloads the report from **Company Leave Reports**. Keep it private |
| Every month | Export the database with the Supabase CLI (`supabase db dump`). Never put the export on GitHub |
| Every month | Check on GitHub, under **Actions**, that the keep-awake job is green |
| Supabase emails that it will pause | Open the project in the dashboard and use the website |
| The website says it cannot reach the server | Open the Supabase dashboard. If the project is paused, press **Resume** or **Restore** and wait. The data stays |

GitHub can switch off scheduled jobs in a public repository after about 60 days without changes. If that happens, turn the job on again under **Actions**.

**Give the company these logins:** GitHub, Supabase, Cloudflare and Brevo should belong to a company email, so the portal does not depend on one person.

### Someone leaves the company

The Head Manager presses **Block** next to their name. Their records stay.

## What to tell the company about "free"

Tell them this before they start using it:

- Nothing in this setup sends a bill, because no card is added.
- Free services can change their limits and do not promise the portal will never stop. The likely problem is a pause after a week without use, such as a long holiday.
- There are no automatic backups on the free plan, so the monthly export matters.
