# Khmer–English Speech Dataset Dashboard

Review Speech Annotation Platform or Label Studio exports across Import, Overview,
Members and Recordings. The dashboard saves confirmed imports, project selection,
member mappings and target settings in the current browser profile.

## Run locally

```powershell
npm ci
npm run dev
```

Open the Local URL printed by Next.js. Start with **Import → Preview native example**
for a synthetic workspace. See the [handover and demo guide](../../docs/DASHBOARD_HANDOVER.md)
for the full walkthrough and supported export fields.

## Verify

```powershell
npm test
npm run typecheck
npm run lint
npm run build
```

With the server running on the selected port and Chrome installed, use a second
terminal from this folder.

```powershell
$env:BASE_URL = "http://localhost:3000"
npm run verify:routes
node scripts/verify-sprint2.cjs
```

Browser automation uses fresh contexts. It writes screenshots and results to
`../evidence` and `.tmp/sprint2-browser`. Keep original exports for recovery.
