# Corpus on Vercel

Corpus tracks progress on Khmer–English speech annotation. The public demo uses sample data. Each private team has a shared workspace in Supabase.

## Run locally

```bash
npm ci
npm run dev
```

Open `http://localhost:3000`. The public demo works immediately. To enable accounts locally, copy `.env.example` to `.env.local` and fill in the Supabase values. Use a development Supabase project with its Site URL set to your localhost origin when testing email links.

## Set up production

1. Create a Supabase project and apply the SQL files in `supabase/migrations/` in chronological order.
2. Import the GitHub repository into Vercel, choose **Next.js**, and set the Root Directory to `vercel-dashboard`. Use Node.js 22 or 24.
3. Add `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY` in the Vercel project settings before building. Keep the secret key server-side. Find these values in your Supabase project.
4. Set the Supabase Auth Site URL to the final Vercel origin and allow that origin’s `/auth/callback` URL. Enable email/password sign-up and email confirmation, set the minimum password length to 12, and configure custom SMTP so verification and reset messages reach classmates.
5. In Supabase Auth email templates, set the **Confirm signup** link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=email` and the **Reset password** link to `{{ .SiteURL }}/auth/confirm?token_hash={{ .TokenHash }}&type=recovery`. Send a test of each from the deployed site.

[Vercel environment variables](https://vercel.com/docs/environment-variables) · [Supabase email templates](https://supabase.com/docs/guides/auth/auth-email-templates) · [Supabase custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp)

## Give people access

- Share the homepage URL with your teacher. **Explore the demo** opens the sample workspace without an account. A private team requires an invitation.
- To start a team, verify your email, go to **Teams**, and choose **Create team**. In **Manage members**, enter your teammate’s email and share the site URL. The invitation appears under **Teams** once they verify and sign in with that email. Invitations expire after seven days. Team invitations appear in the app.
- Each email can register one account. New team names are unique across Corpus. Recording project names are unique within their team. Capitalization and surrounding spaces do not make names distinct.
- Create a team with a recording project. Each member, including the lead, can use **Uploads** to submit their own audio (up to 20 MB) or annotation ZIP, JSON, or JSONL export (up to 3 MB). **Overview** shows annotated time from timestamped transcripts and the remaining time toward the 10-hour submission target. Browser-measured audio upload time appears separately. Members see their own uploads. Leads see the project totals and a per-member report.
- A lead can separately import annotation ZIP, JSON, and JSONL snapshots, map source authors to team accounts, and manage membership. Shared annotation saves allow up to 3 MiB. Voice uploads count on the dashboard as soon as they are saved. Approved annotation hours require review and duration evidence in an annotation export.
- Use **Download progress CSV** under **Overview → Team progress** to download the selected project's approved hours and targets. The file includes the snapshot date, coverage, and credit basis.
- For a real-data walkthrough, use an authorized export with review status, measured full-recording duration, and annotation author IDs. When these fields are absent, the transcript can still be inspected and the missing evidence is shown explicitly.

## Verify a change

```bash
npm test
npm run typecheck
npm run build
```
