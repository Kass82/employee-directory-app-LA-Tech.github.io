# Pictionary — Employee Discovery & Connection

Pictionary is an employee discovery and connection app created and maintained by Omid Ahmadi. It is his independent product, focused on helping people find the right teammate, organize employee information, support onboarding, connect directly, and arrange meetings.

[Open the live website](https://siromidahmadi.github.io/employee-directory-app/)

## Directory preview

A fresh capture of the live Pictionary Directory, showing the current branding, search, filters, statistics, and demo profiles.

![Current Pictionary Directory with search, filters, statistics, and demo employee cards](docs/directory-preview.png)

## Pages

| Page | What it provides |
| --- | --- |
| [Directory](https://siromidahmadi.github.io/employee-directory-app/index.html#directory) | Default view with employee cards, search, filters, statistics, and a table view. |
| [Departments](https://siromidahmadi.github.io/employee-directory-app/index.html#Departments) | Department cards, member counts, and expandable team information. |
| [About](https://siromidahmadi.github.io/employee-directory-app/index.html#About) | Project introduction and team values. |
| [Contact](https://siromidahmadi.github.io/employee-directory-app/index.html#Contact) | Project contact information and LinkedIn link. |
| [Add Teammate](https://siromidahmadi.github.io/employee-directory-app/admin.html) | Particle introduction, approved-admin sign-in, and teammate management. Scroll down to reach the workspace. |

Directory, Departments, About, and Contact are separate hash-selected views in `index.html`. Add Teammate uses `admin.html`.

## Current features

### Find and explore teammates

- Search by name, role, email, department, or skill.
- Combine search with a department filter and quick department pills.
- Sort names A–Z or Z–A, clear filters, and switch between Grid and Table.
- View employee photos or initials, role and department information, location, and up to three skill badges on each card.
- Open a profile with Overview, Contact, Skills, and Projects sections visible together. Empty project lists show a placeholder.
- Use email links, copy-email controls, and available professional profile links.
- Save individual cards with browser-local bookmarks.
- See total employees, departments, roles, and new employees this month. The last figure uses available joining dates.
- See a compact local clock beneath a card's location, using its saved time zone where provided.

### Appearance and interactions

- Pictionary branding and a Los Angeles photo banner.
- Compact liquid-style navigation with an integrated sun/moon theme control.
- Saved light/dark preference, rainbow-outline Add Teammate link, rolling statistics and search terms, and card hover effects.
- Responsive styles, keyboard focus states, and reduced-motion handling in supported interactions.
- A canvas particle introduction on the Add Teammate page. Its current implementation is inline in `admin.html`.

### Admin management

Approved admins can add, edit, and remove teammates. The form includes:

- Name, public email, role, and department.
- Photo upload: JPG, PNG, or WebP, up to 2 MB.
- City/location, country/territory, state/province/region, and named time zone.
- Joining date, bio, skills, LinkedIn, GitHub, and portfolio.
- Live profile preview, required-field readiness, and a browser-local draft.

Country choices cover 249 ISO countries/territories. City suggestions are a curated international list, not an exhaustive worldwide address search. Other cities and regions can be entered manually. Select the appropriate time zone when a city is not suggested; named zones let the browser apply its local time-zone rules.

Saved profiles are shared through Supabase. Other visitors see updates when they load or refresh the directory. Drafts, bookmarks, view preferences, and theme preferences stay in the current browser.

### Departments summary and openings

The Departments page shows live department and employee totals, a separate Grid/List preference, header people search, Quick Invite (the existing approved-admin Add Teammate flow), and department openings details. The department toolbar and card contents remain independent of these additions.

Open roles are maintained in `department-openings.json`, keyed by department name (case insensitive). An absent department means its openings are **not provided**, while an empty array means **no open roles listed**. The file starts empty; it does not contain the reference screenshot's sample vacancies. To add actual approved roles, use this structure:

```json
{
  "your department name": [
    { "title": "Your approved role title", "location": "Your role location" }
  ]
}
```

The overall openings total is marked incomplete when some departments have no openings data. Updating this file requires a normal reviewed code change; it is not part of the employee Admin form. Guild membership requests and proposals continue to use their existing browser-local behavior.

## Technology

- HTML, CSS, and vanilla JavaScript.
- Supabase Database, Authentication, and Storage.
- Pinned Supabase browser SDK: `2.118.0`.
- GitHub Pages for static hosting.
- Node.js and jsdom for the existing development checks.

The deployed website has no React, TypeScript, Tailwind, or shadcn dependency and needs no frontend build step. Reference-inspired UI effects are implemented in native web code.

## Run locally

1. Clone the repository:

   ```bash
   git clone https://github.com/siromidahmadi/employee-directory-app.git
   cd employee-directory-app
   ```

2. Serve the project over HTTP. Use VS Code Live Server, or run:

   ```bash
   python -m http.server 8000
   ```

3. Open [http://localhost:8000](http://localhost:8000).

The public directory needs access to the configured Supabase project. Local changes to HTML, CSS, or JavaScript do not publish themselves to GitHub Pages. Saving an employee through the configured admin page writes to the shared database, even when the page is served locally.

## Project files

| File or folder | Purpose |
| --- | --- |
| `index.html` | Public page structure and navigation views. |
| `directory.js`, `directory.css` | Current Directory rendering, search, filters, profiles, department views, and styles. |
| `admin.html`, `admin.js`, `admin.css` | Particle introduction, login, form, preview, and employee management. |
| `employee-store.js` | Shared database, authentication, and photo-storage access. |
| `supabase-config.js` | Browser Supabase URL and publishable key. |
| `supabase-2.118.0.js`, `SUPABASE-LICENSE` | Pinned browser SDK and its license. |
| `location-picker.js`, `location-picker.css` | Country, region, city-suggestion, and time-zone controls. |
| `card-local-time.js` | Local-time formatting and clock updates. |
| `liquid-navigation.js`, `liquid-navigation.css` | Moving navigation highlight and compact bar styles. |
| `theme-changer.css` | Sun/moon icon-button styles. |
| `kinetic-text.js`, `kinetic-nav.css` | Rolling search-term effect and related styles; the CSS also retains earlier MonoNav rules. |
| `img/`, `img/logo/pictionary-wordmark.svg`, `skyphoto2.png` | Local photos, icons, logo, and banner image. |
| `data/employees.sample.json` | Reference employee data; not the live database. |
| `employee-directory.sql` | Database setup, constraints, access policies, and storage configuration. |
| `add-employee-location.sql`, `employee-worldwide-location.sql` | Records of the applied location-related database changes. |
| `admin.test.cjs`, `departments.test.cjs` | Existing admin and department tests. |
| `docs/CHANGELOG.md` | Earlier development notes. |

The duplicate project-copy folder and identified unused assets have been removed. Earlier versions remain in Git history.

## Data and administrator access

Employee profiles and photos are public. Only enter information intended for the public directory.

- Employee records are stored in the `employees` table.
- Approved administrators are listed in `directory_admins`.
- Photos use the `employee-photos` storage bucket.
- Database row-level security restricts writes to approved admins.
- Updates and deletes use the saved `updated_at` value to detect stale records.

For an existing deployment, use its configured backend. The SQL changes in this repository have already been applied to the connected project; do not rerun the full schema or sample backfills against an existing database without reviewing them.

To approve an administrator, the project owner creates an authentication user in Supabase and adds that user's UUID:

```sql
insert into public.directory_admins (user_id)
values ('YOUR_AUTH_USER_UUID')
on conflict do nothing;
```

Open `admin.html` and sign in with that approved account. There is no public admin registration. Remove the membership in `directory_admins` to revoke admin authorization.

The browser publishable key is expected in the client configuration. Never commit a service-role key, secret key, database password, or personal login credentials.

## Development checks

Install development dependencies and run the existing checks:

```bash
npm ci
npm run check
npm test
```

The department and profile tests execute the active `directory.js`. The syntax-check command checks `directory.js`, `employee-store.js`, and `admin.js`. Automated tests do not replace browser checks for visual layout and real backend interactions.

Before merging, also review the current Directory search/filter combinations, profile links, empty states, navigation, phone layout, keyboard interactions, themes, clocks, and admin form behavior. Use an isolated backend for disposable test records.

## Development workflow

1. Review the current product requirement and create a focused branch.
2. Keep changes compatible with the existing plain HTML/CSS/JavaScript app.
3. Use fictional employees in automated tests.
4. Run the relevant checks, review the diff, and verify keyboard and mobile behavior.
5. Open a pull request with the behavior change and validation notes.

Do not commit credentials, local environment files, dependencies, or duplicate project copies.

## Product direction

This is Omid Ahmadi's independently maintained app. The next priorities are search and organization, followed by onboarding, employee connections, and meeting scheduling. Planned capabilities are not claims of completed functionality.

### Search and organization

- Home and Directory share a relevance-ranked, accent-insensitive search engine.
- Exact names, relevant roles, and skills rank above incidental biography text; small spelling errors in longer words are tolerated.
- Quoted phrases search as a phrase. Multiple words can match across employee fields.
- Combine department, role, location, and skill filters.
- Remove individual active filters or clear them all.
- Share Directory search/filter state through its URL.
- Home previews the eight most relevant matches and links to the full filtered Directory.
- Department, role, location, and skill choices come from saved public employee profiles. Empty or placeholder values are not invented.
- `employee-search.js` contains the shared search logic; `search-organization.css` contains the additional responsive filter styles.

## Ownership and reuse

Maintained by Omid Ahmadi. Reuse of materials he owns requires written permission unless otherwise permitted by law or an applicable license. Contributor rights and previously granted licenses remain unchanged.

See [LICENSE](LICENSE) and [third-party notices](THIRD_PARTY_NOTICES.md). This notice covers protected materials, not the general app idea.

## Owner access

The Directory stays public. Only the account listed in the server-side owner and administrator tables may sign in to manage employees. Use [Owner sign in](https://siromidahmadi.github.io/employee-directory-app/admin.html#login-title) with the owner's existing email and password. Passwords are not stored in this repository.

Legacy shared-account access and provisioning have been retired. The former external chat/calendar databases remain disconnected. Chat and meetings now use this project with separate invitation-only permissions. Only the owner can edit the Directory.

## Messaging and meetings

Messaging provides quick prompts, conversation views, profile entry points, live updates, and one-hour meetings using the owner’s database. Minute selections are preserved; meeting lists are limited to the actual participant pair.

- Public Directory visitors can open **Messages** or **Message & meet** from a profile, then sign in if invited.
- The owner opens Messages and creates a **private, single-use invite link** for an employee. Share the link privately with that person; the app does not send email. They can choose a password after accepting the invitation. Directory profiles do not automatically receive an account or invitation.
- Invited members can message other active members and schedule one-hour meetings. Messages and meetings are private to their participants. Only the organizer can cancel a meeting. Dates use the browser’s local time zone and are stored as UTC. Scheduling does not send an email or add to Google/Outlook calendars.
- Only the owner can invite or revoke members. Invitations never grant employee editing, GitHub, or Supabase dashboard access. Public account registration stays disabled.
- `collaboration.sql` defines the tables, row policies, private membership helper, and Realtime publication. `invite-chat-member` is the owner-checked server function; its secret credentials never reach the browser. Set the permitted Auth redirect to `https://siromidahmadi.github.io/employee-directory-app/chat-login.html?setup=1`.
- The page loads the latest 100 messages; unread counts show up to 20+. Realtime subscriptions are removed on navigation/sign-out.

## Search home and Directory pages

The root `index.html` is only the full-screen particle search hero. **Browse directory** and search results open `directory.html`, which contains the Directory, Departments, About, Contact, and Messages navigation. The Directory header search and main search/filter controls are restored, and Departments has its original header search. The logo returns to the search home. Previously shared `index.html?employee=…#directory` and tab links redirect to their matching Directory page.


## Free-only development policy

Current and future feature work must use free tools and free service tiers. Do not enable paid services, metered billing, paid trials, or Supabase development branches. Subscription billing for Pictionary is deferred until Omid explicitly requests a commercial launch. Free quotas still apply; this is not a claim of unlimited hosting, email, storage, or database capacity. See `AGENTS.md`.

## Private company workspaces (pilot)

Open **Company workspace** from the search home, public Directory footer, or admin footer. The new `workspace.html` uses the same Supabase project and sign-in session. Private company records are stored in separate `workspaces`, `workspace_members`, and `workspace_people` tables. No existing public employee records are copied or made private automatically.

- **Create:** sign in with the existing site-owner account, enter a company name, and create an empty private workspace. Only the site owner creates pilot workspaces (up to ten); public registration and billing are not enabled.
- **Manage:** workspace owners and admins add/edit employee profiles and import/export their own company directory. Private profile photos are supported (JPG, PNG, or WebP, up to 2 MB); initials remain the fallback. Photos are stored in a private bucket and downloaded with the signed-in member’s credentials, never a public URL.
- **Invite:** add/import a profile with the employee's email, then use **Invite / manage access**. Share the resulting link privately; the app sends no email. Only owners invite admins. New invitations expire after seven days, work once, and store only a SHA-256 hash. Creating a replacement immediately invalidates the previous link. Team access and profile cards show Not invited, Invited, Expired, Joined, or revoked/cancelled states. An admin can cancel pending invitations or replace expired/lost links; nothing is emailed automatically. Existing accounts must sign in with their own password before accepting; no password reset or magic link is generated for them. New accounts choose a password when accepting the valid invitation; the private email-bound link authorizes account creation. Public signup remains disabled. Previously issued Auth invitation links remain compatible.
- **Self-edit:** invited employees update only their own location, bio, and skills. Company admins control name, title, department, and contact email. Revoke a profile's membership before changing its linked email.
- **Isolation:** database policies limit reads to active company members. Browser roles cannot directly write profile or membership tables. Narrow RPCs enforce company roles, profile ownership, optimistic concurrency, and transactional imports. Revocation takes effect on the next database request; reload an already-open page to clear cached screen content.
- **CSV:** download a template, fill required `name,title,department,email` columns and optional `location,bio,skills`, then preview and confirm. Separate skills with `;`. Imports add 1–250 profiles, accept up to 1 MB per file, reject duplicate emails, and never overwrite existing profiles. Invalid or conflicting rows roll back the full import. Account invitations remain a separate action. Exports neutralize spreadsheet formulas; values beginning with formula characters receive a leading apostrophe.
- **Scope:** private workspaces have their own directory and access roles. The existing public Directory's chat/meetings remain separate; workspace invitations do not enroll people in public chat or grant public-directory admin access.

The source migration is `supabase/migrations/20261202191906_private_company_workspaces.sql`. The invitation servers are `supabase/functions/invite-workspace-member/index.ts` and `supabase/functions/accept-workspace-invite/index.ts`. Deploy the migration and server before publishing the new frontend; do not reapply a migration already recorded on the live project.

Validation: `npm run check`, `npm test`, and `npm run test:workspace-db`. The database check uses open-source PGlite with fictional users and companies in memory, exercising anonymous denial, company isolation, self-edit restrictions, direct-write denial, stale updates, atomic imports, invitation roles, and revocation. It never inserts fixtures into the live database.


### Invitation recovery and private photos

`supabase/migrations/20261203003301_workspace_invitations_and_photos.sql` adds tracked company invitations and private photos. Deploy this migration and both invitation functions before publishing the updated workspace frontend.

- New links use a `#join=` fragment. The page removes the fragment immediately and keeps the token only in memory; reopening the original link is required after a reload. Tokens are never stored in local storage, included in query parameters, logged, or exposed through the browser's invitation-status queries.
- A replacement link invalidates the old token. Expired, cancelled, accepted, mismatched-email, and replaced links cannot grant access. Acceptance rechecks the inviter's current role and membership. Revoking a member cancels outstanding invitations for that profile.
- New-account creation is permitted only by possession of the valid private invitation bound to that profile's email. Existing accounts require an authenticated matching session and keep their passwords. Workspace membership is granted only after acceptance. No authentication credentials are returned to company admins.
- `Joined` means the invitation was accepted or a legacy member opened the company workspace. Invitation status does not claim an email was delivered; links are shared manually.
- Save a profile, reopen its editor, then upload/change/remove its photo. Employees can change only their own photo; owners/admins manage photos in their own company. Originals are uploaded without AI editing, resizing, or changing faces. Uploads use fresh object paths and optimistic profile-version checks; unused prior objects are cleaned up on a best-effort basis.
- Photo downloads are authenticated and rendered with temporary browser blob URLs. No signed/public image link is stored in the profile. Cached blob URLs are revoked when the session/workspace changes. Previously viewed pixels cannot be recalled from a person's device; access is checked again for subsequent downloads.
- Tests cover new-account acceptance, existing-account sign-in, replacement/expiry/single-use, cancellation, wrong-account rejection, cross-company photo access, own-photo edits, and cache clearing. The database tests use an in-memory Storage schema with the same policy predicates.
