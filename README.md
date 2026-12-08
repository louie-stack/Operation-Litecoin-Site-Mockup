# Operation Litecoin: Core v24 (review mockup)

A standalone copy of the Operation Litecoin testing-campaign page, for review on Vercel before it is added to litvm.com.

## Deploy on Vercel

Import this repo in Vercel. There is no build step: leave Framework Preset as "Other" and the build and output settings empty. The page is served at `/`.

## What is where

| Path | What it is |
| --- | --- |
| `index.html` | The page itself. Edit copy here. |
| `css/operation-litecoin.css` | All of the page's own styling. |
| `js/operation-litecoin.js` | Tabs, reveals and the form logic. |
| `operation-litecoin-assets/` | Artwork and the social share image. |
| `api/operation-litecoin.js` | The form endpoint. It checks each report and adds one row to the Google Sheet. |
| `css/` and `js/` (other files), `fonts/`, `images/` | Shared LitVM site files, used for the nav, footer and type. |
| `source/` | Reference only: the template and build script from the main site repo. Nothing here is used by the deploy. |

Nav and footer links point to the live litvm.com.

## The form

Until the two environment variables below are set in Vercel, submitting the form shows an error. This is deliberate, so that no report is silently lost.

- `OPLTC_WEBHOOK_URL`: the Google Apps Script web app URL (ends in `/exec`)
- `OPLTC_SECRET`: the shared secret, the same value as `SECRET` in the Apps Script

`source/SUBMISSIONS.md` walks through setting up the Sheet and the Apps Script.

## Moving changes back

The main litvm.com repo builds this page from `source/page.html.template`. When the review is done, any changes made here get carried back into that template before the page goes live on litvm.com.
