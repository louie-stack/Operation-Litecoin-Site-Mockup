# Operation Litecoin: Core v24 page and testing-report form

Served at /operation-litecoin. Copy is the campaign doc "Operation Litecoin: Core v24", used verbatim.

## Files

- `features/operation-litecoin/page.html.template`: page markup and copy. **Edit this, not `operation-litecoin.html`**: the root HTML is generated (Vercel rebuilds it on every deploy).
- `css/operation-litecoin.css`: styles (`ol-` prefix).
- `js/operation-litecoin.js`: reveals, testing-area index, form validation and submit.
- `api/operation-litecoin.js`: validates the report (including a Litecoin mainnet address checksum; MWEB, testnet and other-network addresses are refused) and forwards one row to the Google Sheet.
- `scripts/build-operation-litecoin.mjs`: builds `operation-litecoin.html` with the current site nav and footer from `index.html` and versioned CSS/JS. Runs inside `npm run build`. On its own: `node scripts/build-operation-litecoin.mjs`.
- `images/operation-litecoin-og.jpg`: 1200x630 social card.
- Local preview with the form mocked: `node scripts/dev-preview.mjs` then open http://localhost:4191/operation-litecoin.

Field rules live in both the browser script and the API; change both.

## Connecting the Google Sheet (one time, about 5 minutes)

Until both environment variables below are set in Vercel, the endpoint returns 503 and the form shows "Report submissions are temporarily unavailable". Nothing is lost silently.

1. Create a Google Sheet, for example "Operation Litecoin: Core v24 Reports".
2. In the sheet: Extensions > Apps Script. Replace the code with the script below and change `SECRET` to a long random string.
3. Deploy > New deployment > type "Web app". Execute as: **Me**. Who has access: **Anyone**. Deploy and copy the web app URL (ends in `/exec`).
4. In Vercel (litvm-site project) > Settings > Environment Variables, add for Production:
   - `OPLTC_WEBHOOK_URL` = the web app URL
   - `OPLTC_SECRET` = the same string as `SECRET` (mark it Sensitive)
5. Redeploy, then submit one test report on www.litvm.com/operation-litecoin and check it appears in the sheet.

```js
const SECRET = 'CHANGE_ME_TO_A_LONG_RANDOM_STRING';
const HEADERS = [
  'Submitted (UTC)', 'X or Telegram', 'Email', 'LTC reward address', 'Areas tested', 'OS',
  'OS version / architecture', 'Core version', 'Testing performed', 'Outcome', 'Results',
  'GitHub bug reported', 'GitHub issue URL', 'Security report sent', 'Security report email',
  'Supporting links', 'Confirmed'
];

function doPost(e) {
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.secret !== SECRET || d.form !== 'operation-litecoin') return json({ ok: false });
    const sheet = SpreadsheetApp.getActiveSpreadsheet().getSheets()[0];
    if (sheet.getLastRow() === 0) { sheet.appendRow(HEADERS); sheet.setFrozenRows(1); }
    // a leading ' stops cells that start with = + - @ being read as formulas
    const safe = (v) => { v = String(v || ''); return /^[=+\-@]/.test(v) ? "'" + v : v; };
    sheet.appendRow([
      d.submittedAt, d.handle, d.email, d.ltcAddress, d.areas, d.os, d.osDetail, d.version,
      d.testing, d.outcome, d.results, d.githubReported, d.githubUrl, d.securityReported,
      d.securityEmail, d.links, d.confirmed
    ].map(safe));
    return json({ ok: true, form: 'operation-litecoin' });
  } catch (err) {
    return json({ ok: false });
  }
}

function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
```

The X/Telegram handle is stored with a leading `@`, so the script writes it as `'@handle` to stop Sheets reading it as a formula; the cell still displays `@handle`.

If you edit the script later, use Deploy > Manage deployments > edit > New version so the same URL keeps working.
