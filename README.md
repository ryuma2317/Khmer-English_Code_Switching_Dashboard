# Khmer-English Speech Dataset Progress Dashboard

The dashboard imports Speech Annotation Platform and Label Studio exports, summarizes recorded and annotated audio, tracks approved hours by annotation author, and supports Khmer–English recording search. Confirmed imports and settings persist in the browser. The Speech Annotation Platform handles collection, annotation, and reviewer approval.

## Run

```powershell
cd sprint1_work/dashboard
npm ci
npm run dev -- --port 3132
```

Open http://localhost:3132/import. The native example is synthetic. Review the preview and confirm before anything is stored. Imports are browser-local; another browser/device/origin has a separate workspace. Keep original exports for recovery.

## Verify

```powershell
npm test
npm run typecheck
npm run build
# With the development server and Chrome available:
node scripts/verify-sprint2.cjs
```

See the [handover and demo guide](docs/DASHBOARD_HANDOVER.md) and the [dashboard verification commands](sprint1_work/dashboard/README.md#verify). A representative project export and team rehearsal are pending.

The integration branch targets dev. Jira: [Project Management_G4](https://soksambath2317.atlassian.net/jira/software/projects/PM/boards/38).
