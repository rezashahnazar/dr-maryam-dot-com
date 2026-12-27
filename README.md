# dr-maryam.com

The website of Dr. Maryam Hajibabaei, dermatologist, with offices in Karaj and Tehran. Persian, right to left.

Next.js (App Router), React, plain SQL on Postgres. Hosted on Vercel.

## What is here

| Address | What it is |
| --- | --- |
| `/` | Opening page: treatments, offices, common questions |
| `/prices` | The price list for both offices |
| `/treatments`, `/treatments/…` | One page for each treatment, with its schematic animation |
| `/offices/karaj`, `/offices/tehran` | Address, days, phone and map for each office |
| `/book` | Request a visit (office and day). The office phones to set the time |
| `/desk` | Reception: confirm times, record phone requests |
| `/llms.txt`, `/sitemap.xml`, `/robots.txt` | For search engines and assistants |

Facts about the practice are in `src/content/practice.ts`, treatment text in `src/content/treatments.ts`,
common questions in `src/content/faq.ts`.

## Turning on online booking

Without a database **and** a desk password for every office, the site asks visitors to phone and collects nothing.

1. In the Vercel project, open **Storage** and connect a Neon Postgres database. This sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
2. In **Settings → Environment Variables**, add `DESK_PASSWORD` (both offices), and if wanted
   `DESK_PASSWORD_KARAJ` and `DESK_PASSWORD_TEHRAN`. At least 10 characters each.
3. Redeploy. The build applies the database migrations and booking opens. (`DESK_PASSWORD` alone is enough; with only one reception password it stays closed.)

Optional, to email an office when a request arrives: `RESEND_API_KEY`, `MAIL_FROM`, `MAIL_KARAJ`, `MAIL_TEHRAN`.
The email holds no patient details.

## Licensed typeface

The site is set up for a licensed variable font (Ravi). Its licence allows web use only once the site is registered, and forbids sharing the file, so the file is never in this repository. To turn it on:

1. Register a web licence for this site in the fontiran.com panel.
2. In Vercel, create a **private** Blob store, connect it to this project, and upload `Ravi-VF.woff2` (unchanged) to it.
3. Set the environment variable `FONT_LICENSE_CODE` to the licence code and redeploy.

The build log says which fonts it used. If any step is missing, the site uses the open fonts.

## Prices

Row names are in `src/content/price-list.ts`. Figures are not in this repository. The build reads the environment variable `PRICE_LIST`:

```json
{"asOf":"YYYY-MM-DD","t":{"<item id>":[karaj,tehran]}}
```

Amounts are in thousands of tomans, `null` where an office does not offer the item. `asOf` is the date printed with the prices, so change it only when the figures are confirmed. Change the variable in Vercel, then redeploy. Without it the site shows no prices.

## Working on it

```sh
pnpm install
pnpm dev
pnpm typecheck
TEST_DATABASE_URL=postgres://… pnpm test   # drops and rebuilds the `clinic` schema of that database
```

See `.env.example` for every setting.

## Rules

- No price figures, patient information, secrets or licensed font files in this repository.
- The site stores name, mobile, office and day. It does not store health information.
- Treatment text and animations are general. The doctor approves changes to them.
