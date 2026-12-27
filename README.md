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
| `/r/…` | Short links for reels. They count openings and mark a later booking with the reel |
| `/my/…` | A patient's private page: treatments, lot numbers, next visit, aftercare, warning signs |
| `/clinic` | The clinic app, for the doctor and her assistants |
| `/llms.txt`, `/sitemap.xml`, `/robots.txt` | For search engines and assistants |

Facts about the practice are in `src/content/practice.ts`, treatment text in `src/content/treatments.ts`,
common questions in `src/content/faq.ts`.

## The clinic app

| Part | What it does |
| --- | --- |
| Today | The day's visits, and a short ranked list of what needs this person at the office they are in |
| Calendar | Both offices by week, web requests waiting for a call, clashes |
| Patients | One record across both offices: notes, treatments, photos, consent, warnings, balance |
| Returns | Who should be back, from the dates set with each treatment |
| Messages | Requests from Instagram, WhatsApp and the rest as tasks, and what each reel led to |
| Money | Payments, daily close against what was counted, month, expenses, due dates |
| Stock | Batches with expiry, what is left, who received a lot |
| Settings | Staff, prices, the log, offline use of this device, backup |

One entry for a treatment updates the record, the stock, the bill and the next visit in one transaction
(`src/lib/care.ts`). Notes, treatments, stock moves, charges and payments are crossed out, never edited or
deleted; the database refuses it.

**Who sees what** (`src/lib/access.ts`): the doctor sees everything. An assistant sees their own office:
calendar, payments, stock, treatments and warnings, but no notes. The system administrator runs settings and
opens a patient only after writing a reason, which the doctor reads in the log.

### Turning it on

1. In the Vercel project, open **Storage** and connect a Neon Postgres database. This sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
2. In **Settings → Environment Variables**, add `CLINIC_SETUP_KEY`: any phrase of at least 12 characters.
3. Redeploy. The build creates the tables.
4. Open `/clinic`, give the phrase, and make the first account. Invite everyone else from **Settings → Staff**. Each person chooses their own password.

Online booking on the site opens by itself once every office has someone who can read its requests.

### Clinical records are a separate switch

Notes, treatments, photos, consent and the patient's page stay closed until `CLINICAL_RECORDS=on`. Vercel asks for its
prior written approval before health records are stored with it, so set this only after that approval. Calendar,
payments, stock, messages and links work without it.

Photos also need the private Blob store. Each is encrypted with its patient's own key, which is kept in the
database, before it is stored.

### Without internet

**Settings → This device** keeps a week of names, numbers and times on that device, encrypted. When the connection
drops, any `/clinic` address opens that list with the device's PIN. New visits, arrivals, payments and notes wait
there and are sent when the connection returns. It does not share entries between devices while offline.

### Backup

**Settings → Backup** (doctor only) makes one encrypted file. To put it into a new, empty database:

```sh
DATABASE_URL=postgres://… BACKUP_PASSPHRASE='…' pnpm tsx scripts/restore.ts clinic-backup-….json
```

Photo files are not in it.

### Drafts by a language model

Off unless `OPENROUTER_API_KEY` and `AI_MODEL` are set. It orders the doctor's rough notes, sums up a record before a
visit, and drafts replies from the site's own pages. Names and numbers are removed first, only providers that keep
nothing are used, and a person saves or sends every text. Warning signs never pass through it.

### Demo

The preview of the `demo` branch runs on an embedded database with an invented practice. Locally:

```sh
CLINIC_DEMO=1 pnpm dev      # then open /clinic
```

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

Amounts are in thousands of tomans, `null` where an office does not offer the item, and `asOf` is the date printed with them.
Once a list is saved in the clinic app (**Settings → Prices**), that list is used instead, dated the day it was saved, and the site follows it.

## Working on it

```sh
pnpm install
pnpm dev
pnpm typecheck
pnpm test                                    # runs on an embedded Postgres
TEST_DATABASE_URL=postgres://… pnpm test   # or on a real one; drops its `clinic` schema first
```

See `.env.example` for every setting.

## Rules

- No price figures, patient information, secrets or licensed font files in this repository.
- The public booking form stores name, mobile, office and day. It never asks for a reason.
- Treatment text and animations are general. The doctor approves changes to them.
