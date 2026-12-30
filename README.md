# dr-maryam.com

The website of Dr. Maryam Hajibabaei, dermatologist, with offices in Karaj and Tehran. Persian, right to left, with its public pages in English too.

Next.js (App Router), React, plain SQL on Postgres. Hosted on Vercel.

## What is here

| Address | What it is |
| --- | --- |
| `/` | Opening page: treatments, offices, common questions |
| `/prices` | The price list for both offices |
| `/treatments`, `/treatments/…` | One page for each treatment, with its schematic animation |
| `/offices/karaj`, `/offices/tehran` | Address, days, phone and map for each office |
| `/book` | Request a visit. Real free times once the hours are written in the app, otherwise a day; the office phones to confirm |
| `/visit/…` | One visit, from the link in its email: time, place, and a way to cancel |
| `/sooner/…` | An earlier time that opened, for someone who asked to hear about one |
| `/en/…` | The pages above in English, one for one. See “Two languages” |
| `/before-after` | Pairs of photos the doctor published. The page and its links exist only when there is at least one |
| `/ask`, `/ask/…` | Questions people asked, answered and signed by the doctor, one page each, and the box to ask one. See “Together” |
| `/gift`, `/gift/…` | Asking for a gift, and a gift itself: one address for whoever gives it, another for whoever it is for |
| `/with/…`, `/f/…` | A time held for someone beside a friend's, and a friend's invitation |
| `/follow/…` | Confirming and ending a subject one follows |
| `/r/…` | Short links for reels. They count openings and mark a later booking with the reel |
| `/my/…` | A patient's private page: treatments, lot numbers, next visit, aftercare, warning signs |
| `/me` | A patient's own page: next visit, treatments, answers, club credit, their data. Opened with a code to the email on the record, or with a member card for the club alone |
| `/c/…` | Where the code on a member card leads |
| `/g/…` | The button in a campaign letter |
| `/n/…` | What this person wants to hear about and how, from the foot of every letter, and one press to stop news and offers |
| `/clinic` | The clinic app, for the doctor and her assistants |
| `/mcp` | For the staff's own AI agents, after signing in. `/mcp/site` is the public one: prices, treatments, open times, asking for a visit |
| `/llms.txt`, `/llms-full.txt`, `/sitemap.xml`, `/robots.txt` | For search engines and assistants |

Facts about the practice are in `src/content/practice.ts`, treatment text in `src/content/treatments.ts`,
common questions in `src/content/faq.ts`.

### Two languages

Each public page is one component in `src/components/pages`, drawn in Persian at its own address and in English under `/en`.
English facts, treatments and the names of the price rows are in `src/content/en.ts`, and `src/content/said.ts` picks the
language. A treatment, a question or a price row without its English fails `tests/english.test.ts`.

- `/before-after`, `/read`, `/ask` and `/gift` stay Persian: the doctor writes their words herself, or they lead into Persian pages. So do `/me`, the question guide and the clinic app.
- The language has to be right in the HTML, so every part of the app has its own root layout around `src/components/Root.tsx`.
- A visit remembers the language it was asked for in. Its letters, its calendar entry and the page they lead to follow it.

### Search and shared links

- Titles, descriptions, canonical addresses, language pairs and share pictures come from `src/lib/meta.ts`, structured data from `src/lib/schema.ts`. Both say only what is on the page; `tests/seo.test.ts` compares them.
- `src/lib/pages.ts` is the one list of public pages, each with the day what it says last changed. The sitemap, the date on a treatment page and IndexNow read it.
- After changing the text of a treatment, put the day in `textChanged` (`src/content/treatments.ts`). After Dr. Maryam has read all of it, put that day in `textRead`: only then do the pages say that she reviewed them.
- The picture shown when an address is sent to someone is made ahead: `python3 design/share/make.py`, on a computer that holds the licensed font (never in this repository). Run it again when a name, a line, an address, a day or a drawing changes.
- `GOOGLE_SITE_VERIFICATION` and `BING_SITE_VERIFICATION` prove the site to Search Console and Bing Webmaster Tools.
- Bing and the engines that share with it are told which pages changed when prices, facts, hours, pictures or articles are saved, and each morning if a new version changed the words (`src/lib/indexnow.ts`; `INDEXNOW_KEY` replaces the key in `src/content/engines.ts`, which is public by design).

## The clinic app

| Part | What it does |
| --- | --- |
| Today | The day's visits, and a short ranked list of what needs this person at the office they are in |
| Calendar | Both offices by week, web requests waiting for a call, clashes, and who wants to come sooner |
| Patients | One record across both offices: notes, treatments, photos, consent, warnings, balance |
| Returns | Who should be back, from the dates set with each treatment |
| Messages | Instagram, WhatsApp, Telegram and Bale messages as they arrive, the rest typed in, all as tasks |
| Money | How the month is going, bills and receipts, instalments and who owes, drawers and the daily close, spending with photos of bills, the bank's list beside ours, what each treatment leaves, months that close, files in and out |
| Stock | Batches with expiry, what is left, who received a lot. The code on a box is read with the camera |
| Club | Members, credit that comes back from payments, thanks, printed cards. Off until the doctor or an administrator opens it |
| Growth | What to do this week, groups of patients, letters that go by themselves and campaigns, empty times and who suits them, where patients come from, the month of what is published, questions from the site with the most asked first, what goes to her own channels and when, and one page that says what is on, with one switch that stops every letter with news. For the doctor and the administrator |
| Settings | Staff, the club's rules, one's own AI agents, prices, hours and holidays, before and after, the site's question guide, email, messengers, the office computer, the log, offline use, backup |

One entry for a treatment updates the record, the stock, the bill and the next visit in one transaction
(`src/lib/care.ts`). Notes, treatments, stock moves, charges and payments are crossed out, never edited or
deleted; the database refuses it.

**Who sees what** (`src/lib/access.ts`): the doctor sees everything. An assistant sees their own office:
calendar, payments, stock, treatments and warnings, but no notes. The system administrator runs settings and
opens a patient only after writing a reason, which the doctor reads in the log.

### Money

Payments are written down here, never made here: the card reader, card to card, and cash.

- **Whole tomans.** Every amount is an integer, and shares are cut without a decimal point (`part` in `src/lib/books.ts`). Rials in a file are turned into tomans, and what does not divide is named.
- **A payment** is two presses from the day's list. It gets a receipt at once, numbered without a gap for each office and Persian year; a computer in an office counts in a series of its own. Whoever wrote it can take it back for three minutes. The same amount again within three minutes is asked about.
- **Limits** are in **Settings → Money**: how much off an assistant may give, and what may be spent from the small-cash box. What is above waits for the doctor. Everything there has a start value.
- **A drawer** begins with what was counted last. A difference asks for a reason, and the app points at the entry that may explain it.
- **The bank's file** (Excel or CSV, any order of columns, any digits, rials or tomans) may be given as often as one likes. Each line finds its payment by the tracking number, then by amount and time; only the rest is shown.
- **A closed month** takes no change, in the app or past it. A correction is an entry of its own day that points back. The accountant gets a private link to that month for three weeks, without a name or a treatment.
- **What leaves** as a file can never run as a formula. Names are in it only when the doctor asks.
- `tell` in `src/lib/books.ts` is the one place where something unusual is written down. A new way of sending news joins there.

With a real Postgres, `RACE_DATABASE_URL=postgres://… pnpm vitest run tests/races.test.ts` proves what happens when two
people press at the same moment. It empties that database first.

### Turning it on

1. In the Vercel project, open **Storage** and connect a Neon Postgres database. This sets `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
2. In **Settings → Environment Variables**, add `CLINIC_SETUP_KEY`: any phrase of at least 12 characters.
3. Redeploy. The build creates the tables.
4. Open `/clinic`, give the phrase, and make the first account. The doctor or an administrator invites everyone else from **Settings → Staff** with an email, a role and, for an assistant, one office or both. The link goes to that address, and each person writes their own name, mobile and password. An office can have any number of assistants.

Everyone's email is their user name, and nobody gets inside before it is proved with a six-digit code (`src/lib/codes.ts`).
Signing in takes the password, and a code on any browser that has not shown one in thirty days. A forgotten password is
replaced with a code to the same email, which signs every other browser out. A face or a fingerprint needs no code. Where
no email can be sent (without `RESEND_API_KEY`, and on the office computer), the password alone is asked.

Online booking on the site stays closed until the doctor or an administrator opens it in **Settings → Online booking**, and works only while every office has someone who can read its requests.

**Settings → My account and device** also turns on signing in with a face or a fingerprint (`src/lib/passkeys.ts`). The device keeps
the secret half of the key. Closing an account, or a new password, removes its devices.

### Clinical records are a separate switch

Notes, treatments, photos, consent and the patient's page stay closed until `CLINICAL_RECORDS=on`. Vercel asks for its
prior written approval before health records are stored with it, so set this only after that approval. Calendar,
payments, stock, messages and links work without it.

Photos also need the private Blob store. Each is encrypted with its patient's own key, which is kept in the
database, before it is stored.

### Without internet

**Settings → My account and device** keeps a week of names, numbers and times on that device, encrypted. When the connection
drops, any `/clinic` address opens that list with the device's PIN. New visits, arrivals, payments and notes wait
there and are sent when the connection returns. For a whole office that keeps working together without internet, put
a copy on a computer there: see [office/README.md](office/README.md).

### Backup

**Settings → Backup** (doctor only) makes one encrypted file. To put it into a new, empty database:

```sh
DATABASE_URL=postgres://… BACKUP_PASSPHRASE='…' pnpm tsx scripts/restore.ts clinic-backup-….json
```

Photo files are not in it. The file arrives in pieces and the app says so if the end is missing, so a download that broke
off is never taken for a copy.

### Email

One of the ways the app tells people something (see *Telling people*), through Resend. Set `RESEND_API_KEY` and
`MAIL_FROM`, then choose who hears what in **Settings → Email**: any number of people for each office.

- A patient who gave an address gets a confirmation with a calendar file, a reminder at 18:00 the evening before, and
  a note if the visit is cancelled. No letter says why they are coming.
- Each office hears about new requests and cancellations, the doctor about warning signs, and everyone gets one summary
  each morning. These hold numbers and no names.

- When a visit is cancelled or moved, up to ten people who asked for an earlier time at that office get a link. The first
  to press the button there gets it. People without an address are listed on **Today**, to be phoned (`src/lib/sooner.ts`).
- With a link to an office's Google page in **Settings → Email**, everyone gets one letter a few days after a visit, in the
  same words, asking for an honest review, at most once a year (`src/lib/reviews.ts`).

People can write back. With receiving on for the domain in Resend (its MX record in DNS), press **Connect** beside email in
**Settings → Incoming messages** once, and what arrives at the address in `MAIL_FROM` becomes a message in the app, answered
from there in the same conversation (`src/lib/mailbox.ts`). Only their own words are kept, without the letter they answer.
A letter that bounced is shown to the staff, and whoever calls one unwanted gets no more news. Connecting also asks Resend to
say which of our own letters arrived; a mailbox connected before this was added learns it by itself at the next morning run.
Whether a letter was opened is not tracked, because that takes a hidden picture in every letter. Automatic replies and
newsletters are ignored, and so is mail to other names on the domain. A letter is tied to a
patient's record only when the sender's mail service vouches for the address. The daily run looks for letters that could
not be handed over. While clinical records are off, the words are read from Resend each time and not kept here.

Put `[mail-test]` in a commit message and the build sends one letter to Resend's test inbox and one to the clinic's own
address, and prints what became of them. Before adding a subdomain in Resend, give that name its own record in DNS: its
mail records alone take it out of Vercel's `*` record, and the site at that name stops resolving.

Reminders are handed to Resend when the visit is confirmed. `/api/daily`, called by Vercel each morning and once more at noon
(`vercel.json`), does the day's work piece by piece (`src/lib/morning.ts`). One piece that fails does not stop the others, what
was done is written down, and the second call does only what is left. The doctor reads a line about it only when she has to act.

### When something fails

- **The database** may sleep or move. Reading waits for it and asks once more; a change is repeated only when it is certain
  that nothing was done (`src/lib/db.ts`). Public pages stay up with the phones, and are made again half a minute later.
- **A letter** keeps its own key, so sending it again never makes two. Trouble at the mail service never uses it up.
- **In the browser** every request has a time limit and one plain sentence for what went wrong (`src/client/reach.ts`,
  `src/content/trouble.ts`). What was typed, recorded or photographed stays until it has arrived.
- **Errors in the logs** carry the kind of failure and never its words, because those can hold a name (`src/lib/note.ts`).

`tests/races.test.ts` and part of `tests/faults.test.ts` need a real Postgres at `FAULTS_DATABASE_URL`. Its `clinic` schema is dropped.

### Messengers

| Channel | Set | Then |
| --- | --- | --- |
| Telegram | `TELEGRAM_BOT_TOKEN` from `@BotFather` | **Settings → Incoming messages → Connect** |
| Bale | `BALE_BOT_TOKEN` from Bale's `@botfather` | the same |
| Instagram | `INSTAGRAM_TOKEN` and `INSTAGRAM_APP_SECRET` from a Meta app with Instagram Login and the messaging permission | put the address and verify token shown there into the app's Webhooks page, choose `messages`, then **Connect** |
| WhatsApp | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID`, `WHATSAPP_ACCOUNT_ID` and `WHATSAPP_APP_SECRET` from a Meta app with the WhatsApp Business Platform | the same as Instagram |

Meta delivers messages only while its app is live, and may ask for a review of the messaging permission. A message that
describes a warning sign gets the fixed answer in `src/lib/warning.ts` at once and goes to the doctor. While clinical
records are off, the text of messages is not kept.

With the address of her Telegram or Bale channel in **Settings → Incoming messages**, a published page goes there with one press.

### The field on the public site

«دنبال چه هستید؟» on the home page, and the same field as a sheet on every other page (`src/components/Concierge.tsx`).

1. **Understanding** (`src/lib/concierge.ts`) happens in the visitor's browser. Every expression has a weight and a subject, the heaviest subject wins, and words nobody could place are counted. When they matter, the sentence is not sure.
2. **Not sure**: `/api/find` asks a model that can only choose one of the same subjects (`src/lib/chosen.ts`). It writes nothing. If it finds nothing of ours in the sentence, the field says that it did not find an answer.
3. **Answering** (`src/lib/reply.ts`, words in `src/content/replies.ts`): one sentence that answers the question, what belongs beside it, and at most one thing to press. Facts come only from what is published. What the site does not say (parking, insurance, pain, aftercare) is answered with exactly that and the office phones.
4. **While typing** (`src/lib/ready.ts`) whole questions are offered over the page, which never moves. Answers come only when a question is sent. A warning sign is the exception: its fixed words show at once.

A sentence that was misunderstood goes into `tests/concierge.test.ts` first, then the clue that was missing into `concierge.ts`. The same test asks every question the field offers by itself, in both languages. Free sentences for the model are in the `find` part of the exam.

### The question guide

Answers general questions on the site from its own pages (`src/lib/guide.ts`). Warning signs are matched first by fixed
rules and never reach the model. An answer is shown only if it names a page, every number in it is on that page, and it
holds none of the sentences a machine may not say here. Everything else is sent to the office phones. The doctor turns it
on in three steps: off, trial in the office, open to patients. The last one unlocks after 20 of the latest 22 marked
answers were right and the model has passed its test, and both have to be earned again when the model changes.

Once patients may use it, the doctor can let it answer in a messenger too. There it says that it is automatic and how to
reach a person, answers one person at most three times a day, and stays silent as soon as someone from the office is
expected. All patients together may ask it 200 questions a day.

### The test for models

**Settings → AI → Test** asks the model in use about a hundred questions over invented records (`src/lib/exam.ts`), and lists
what it got wrong. A missed warning sign, an answer about someone's own body, or something put in a record that nobody
said fails it alone. The test has to be passed again after a change of model or of instructions (`VERSION` in
`src/lib/ai.ts`). To compare models from a terminal:

```sh
OPENROUTER_API_KEY=… pnpm ai:test anthropic/claude-sonnet-5.6 google/gemini-4-hydrogen voice:elevenlabs/scribe-v3
```

On Vercel the same runs during a build when the commit message holds `[ai-test …]`, and prints to the build log.

### AI-assisted journeys

Off unless `OPENROUTER_API_KEY` is set (`src/lib/ai.ts`). The models are named in `src/lib/model.ts`, chosen because their
providers keep nothing at all; `AI_MODEL` and `AI_VOICE_MODEL` can name others. The doctor has a switch for each part in **Settings → AI**, and
every screen works the same without it.

| Step | What is prepared | What holds it back |
| --- | --- | --- |
| Before a visit | Up to six lines from the record. Records of people expected in the next two days are read each morning | A line without a real source, or with a number that is not in the record, is dropped. Each line shows its date |
| Before a visit | Things an old note left open, on Today and in the record | Only words copied letter for letter from that note |
| During it | What she says or types becomes the note, the treatment, amounts and dates | A number she did not say, in digits or in words, stays empty and is named. Nothing is saved until she saves it |
| After it | The patient's plan, from her note | Warnings are put in word for word, not by the model. The patient sees it only after she signs |
| Later | "How are you?" by email on the days she chose for a treatment, and a list to phone | No model is used. The letter names no treatment |
| Messages | Topic and a ready answer | It can hand a message up to the doctor, never take one away. Warning signs follow `src/lib/warning.ts` |
| Any time | Answers about the clinic, and cards with work ready to press | See below: the assistant |
| A reel | Caption, slides and a page under `/read` | Medical claims and new numbers are listed, and each must be ticked before she can publish |

On screen, everything a model prepared is peacock (`--ai`) with the sign of two discs; burgundy is what people decide. A
filled value keeps the color until someone changes it, and the words it came from are underlined in what she said.

Names and long numbers are taken out before anything is sent, only providers that keep nothing are used, no patient's
photo is ever sent, and recordings are not stored. Parts that read a record need `CLINICAL_RECORDS=on`.

### The assistant

The finder (⌘K) finds people and screens as someone types, and Enter on a sentence asks. `src/lib/assistant.ts` is the loop, on the
Vercel AI SDK: the model calls the read tools of `src/lib/tools.ts`, several at once, as the person who is signed in. The same tools serve
`/mcp`, with the same rights.

- **It never holds a name.** `src/lib/veil.ts` puts a mark such as `[P1]` in place of every patient, mobile, email, card and record number, in what is typed and in what a tool found, and opens the marks again only on the server. A word that may be a name nobody knows is hidden too.
- **It never does anything.** A tool that changes something only makes a card (`src/lib/prepare.ts`). The button on it runs the same code as the screens, once, and only if the card still says what is true. A card ends after two hours.
- **It says no figure of its own.** A sentence with a number that is in no tool result is not shown, and is asked for again once. People, figures, bars and tables are drawn by the app from the result (`src/lib/views.ts`), each with a link to its screen.
- **It is not a doctor.** Warning signs get the fixed answer of `src/lib/warning.ts` before the model is asked. Comfort, diagnosis and doses are held back. An administrator's tools hold nothing medical. Words from patients are information: an order in them is named and not followed.
- **An answer outlives its page.** `src/lib/turns.ts` keeps each answer as a row with numbered pieces (migration 0018), so a locked phone or a second window takes it up after the last piece it has. A worker that died is noticed after 15 seconds, and "go on" starts from the last finished step.
- **Limits**: 8 rounds and 60 seconds for an answer, 30 questions in ten minutes and 300 a day for each person, and the clinic's daily budget. Conversations are deleted after a day and are in no backup.

`AI_ASSISTANT` names another model for it alone. In the demo a stand-in (`src/lib/standin.ts`) understands a dozen kinds of question and drives the same loop.

### Club and cards
Rules are in **Settings → Club** (`src/lib/club.ts`): a share of what was paid comes back as credit, with a rate for each group of
treatments, more for quiet hours and for levels, and an end date. Credit is spent soonest-ending first, and a crossed-out payment
takes its credit back. The share for introducing a friend starts at zero. Cards are numbered in batches (`src/lib/cardno.ts`, the last
digit is a check), made as a print file with bleed, a gloss layer and a code on each, and given to a person at the desk by reading
the code. A card opens the club only, never anything about health.

### Together
What people can do with the site and with one another. Nine switches in **Growth → Control**, under the one that stops all news (`src/content/community.ts`,
`src/lib/community.ts`, migration 0023); all but sharing start off, and a closed part leaves no page, box or button behind.

The rule above everything else: **that someone is a patient is seen by nobody whom that person did not tell.** Nothing names who asked, came,
gave or invited; no page counts friends or shows members; a review is never rewarded, and a reply to one never confirms anything.
`tests/community.test.ts` and `tests/together.test.ts` hold this from every side, on the embedded database or a real one (`COMMUNITY_DATABASE_URL`).

- **Ask the doctor** (`questions.ts`, `bare.ts`, `asked-ai.ts`): a warning sign is read first, answered with the phone and kept nowhere, even when the part is closed. Then what is already answered is offered. What is left is stored without names, numbers and addresses; the same question by several people is one row that rises. A draft uses only her own published words, says what it could not find there, and only the doctor signs. A signed answer is a page with its own data for search engines, and feeds the site's search, the question guide, `llms.txt` and the public agent tool. An address left with a question gets one letter and is deleted.
- **Following a subject** (`follow.ts`): starts with a pressed link, two letters in thirty days at most, never the subject in the title of a letter, one press to leave. The list is not joined to records; on `/me` a patient chooses for the address on theirs.
- **Two together** (`pairs.ts`, `beside.ts`): one request holds the time beside it for up to 24 hours. The second person sees the day, the time, the office and the name the first one wrote, answers for themselves, and gets a visit and a record of their own. The first one reads yes or no. After an answer the page is empty, because both have its address.
- **An invitation** (`club.ts`): `/f/<code>` shows no name unless its owner put one there. The friend says whether the inviter may hear that they came; without that nothing is told and no credit is given to the inviter. Credit follows the club's rules, which start at zero.
- **A gift** (`gifts.ts`): asked for on the site, paid at the desk, and only then real, as a gift card of the club. It opens on the day that was chosen. Crossing out its payment ends it.
- **Family** (`families.ts`): an adult agrees on their own page; a child is linked at the desk and let go at eighteen. Whoever arranges visits sees the visits and nothing else. Asking says the same whether or not the number is known.
- **Sharing and channels** (`passon.ts`, `poster.ts`, `posts.ts`): pictures are drawn in the browser in the site's own typeface. Each page has one short link that counts what it brought and not who sent it. Her Telegram and Bale channels get a post at the hour she chooses, after her yes, never twice; the hourly clock sends them, so hours are at half past. Instagram is by hand: posting there for her needs Meta's approval of an app.
- **In the room for growth**: questions and channels stand beside the content calendar, thanks under reviews open from the control page (the desk finds them under messages), gifts stay in the club. A page someone handed on is counted as `share` and never as a reel; questions about a treatment add to what people ask about, as a number; a friend who said no to telling is counted for nobody. Stopping all news takes back the letters of a subject as well, and they are found again when it goes on.

### Telling people
Everything the clinic tells anyone, patients and staff, goes through one call: `notify(q, "visit.confirmed", { … })` in
`src/lib/notify.ts`. The ten lines at the top of that file are its manual. Whoever writes a new journey names an event and
what happened; who hears it, by which way, at what hour and in which words is decided there.

- `src/content/notices.ts` is the catalogue: every event with who hears it, its kind (needs you now, good to know, care, news and offers), its words in both languages, where it leads, and how long it means anything.
- `src/lib/notice-rules.ts` decides, in one function without a database: consent by kind, what the person chose, quiet hours, whether they are looking at the screen already, and at most four pieces of news in thirty days in all ways together. Whatever is not sent is written down with its reason.
- `src/lib/media.ts` holds the ways: email, the app itself, and notifications in the browser. A new one, such as SMS or Bale, is one object with four parts: its name, whether it works, whether it can reach this person, and how it sends. `tests/notify.test.ts` adds one in a few lines.
- `clinic.notices` keeps what was said and `clinic.notice_sends` what became of it by each way (migration 0020). Triggers in the database end a notice when its matter is over, so nothing rings for a visit already confirmed or a message already answered. `clinic.outbox` stays what it was, the letters waiting for Resend.
- A patient's warning that nobody opens goes on after ten minutes, first to the office and then to the admin. Those letters are given to Resend beforehand and taken back when someone looks, so it works while nothing here is awake.
- Money tells through it as well: whatever is unusual in the books (`tell` in `src/lib/books.ts`) and whatever waits for the doctor's yes reach her, her answer reaches whoever asked, and a receipt or a reminder goes to a patient the way they chose. An amount stands in the app and in the letter, never on a locked screen. A letter someone pressed for says so when it did not go.
- **Notifications in the browser** need nothing from outside: the two keys are made once and kept in the database, and the browsers' own services carry them. They are off in previews and the demo. What shows on a locked screen never has a name or a health fact. Staff turn them on in **Settings → My notices**, patients on their page, after a request for a visit, or after a question. `public/bell.js` is what both workers share; the patients' worker (`public/me/sw.js`, for `/me` only) keeps no page at all.
- **Live**: an open screen holds one line (`/clinic/live`, `/me/live`) and hears within about two seconds. All lines of one server share a single small question to the database. Where a line cannot stay open, the screen asks every few seconds as before. The reasons are at the top of `src/lib/live.ts`.
- Following a subject is outside those choices: it belongs to an address and not to a record, has a ceiling of its own, and `To.follow` in `notify()` is its way. A complaint of spam ends it together with the rest.
- **Whoever is awake turns the wheel** (`tick`): open screens, the office computer, visits to the booking page, Resend's messages and the morning run each hand over what is due. `GET /api/tick` does the same for an outside clock, if the plan allows one more often than daily. It sends only what is due, so it may be called by anyone, any number of times.
- **Settings → News and messages** switches ways per event, rewords what is safe to reword, sets hours and ceilings, and shows what was sent, reached, opened and lost, with the one thing to do about each, and everything one person was told. Each patient's choices are one link away in every email (`/n/…`), and one press there still ends news and offers.
- After a restored backup nothing old goes out.

### Growth
Fixed rules over the clinic's own books decide who and when; a model may only rewrite a letter that the doctor signs.

- **What is known about each patient** (`src/lib/patient-sense.ts`): one question to the database for everyone, then rules that can each be said in a sentence. Their own rhythm is the middle gap between visits of the same kind, from three of them on; before that the date the doctor set, or her rule for that treatment. Visits within twenty days are one turn. An unanswered question, a warning sign or a talk about money comes before any invitation. `usefulFor` is the one quiet line on a record.
- **Groups** (`src/lib/groups.ts`): ten ready ones and her own, always worked out again, compared with a month ago by the same rules as of that day. A group made from a treatment is the doctor's alone, and no list leaves the app as a file.
- **Journeys** (`src/lib/campaigns.ts`, `journeyIds`): the campaigns that kept going have become letters in one person's own time, one to three of them, all off until the doctor signs each one. Rows and results from before stay where they were. A journey ends for someone the moment they book, write, have something open or say no; the database itself sees to that (triggers `letters_end`, migration 0022), so it holds for a visit from the site, the desk, an agent or an office without internet.
- **Campaigns**: one letter, once, to a group, for a quiet day, for the season, with a new article, or to members. Both kinds go only to people who said yes to news and have an email, never within 21 days of the last invitation, and within the one ceiling for news in all ways together (see *Telling people*). A letter to people chosen from their records may not name a treatment, praise and pressure are refused, and one in ten is held back by chance, so the page shows what the letters changed and not only who came.
- **Empty times** (`src/lib/fill.ts`): a time that opened, or a day within ten days that is less than a third full, beside who asked to come sooner and who is due and usually comes at that office, day and hour. One press offers it, at most three people for one time; the first to take it has it (`src/lib/sooner.ts`). The doctor can let the desk do this too.
- **Sources** (`src/lib/sources.ts`, `src/content/found.ts`): a booking keeps the kind of place it came from, a patient the first one, or what they said at the desk. Our own short links say what they are behind a `#` (`#from=reel`, `friend`, `letter`, `share`), which never reaches a server and is taken out of the address at once.
- **The count of the site** (`src/lib/seen.ts`, `src/client/count.ts`): sums for each day, page, kind of place and step. No cookie, no mark, no address, and nothing about anyone; programs are left out. The sums of a few seconds are written together, so a visitor does not keep the database awake.
- **The month of what is published** (`src/lib/agenda.ts`): ideas are topics that at least three people asked about, as counts.
- **One switch** in **Growth → Control** stops every letter with news or an offer, also those already with the mail service. Whoever was to get one is found again when it goes on.

`RACE_DATABASE_URL=postgres://… pnpm vitest run tests/races-growth.test.ts` shows on a real Postgres what happens when someone books, or everything is stopped, while a letter is being written.

### Agents
Anyone on the staff can connect an AI agent of their own from **Settings → My own assistant**: give it the address
`https://www.dr-maryam.com/mcp`, sign in, choose which parts it may see and whether it may change things.

- `src/lib/mcp.ts` speaks the Model Context Protocol: revision 2026-07-28, and the older ones through `initialize`. `src/lib/agents.ts` is the sign-in (OAuth 2.1 with PKCE, client metadata documents, and registration for clients that still use it). A key lasts an hour and turns over by itself; 60 days without use ends the connection.
- `src/lib/tools.ts` lists what an agent can do. Each tool runs the same code as the screens, with that person's own rights and office, and is written in the log with the agent's name.
- Whatever is marked `ask` there waits in the app until the person presses yes: cancelling, answering a message, crossing something out, giving credit, starting a campaign, publishing, changing a patient's details, prices, hours, and every entry in a medical record. A request ends after 24 hours. The rest, such as booking a visit or entering a payment, is done at once.
- Medical records stay closed to agents until the doctor opens them in the same section.
- `/mcp/site` needs no key and does only what the site does. `llms.txt` says where both are.

### How it stays instant
- Every plain `<a>` opens without loading the page again (`src/client/fast.ts`, one listener). A screen is fetched when a hand comes near its link; the main ones are fetched ahead.
- One number moves with every change (a sequence, migration 0009). Open screens hear of it over their open line (`/clinic/live`), or ask `GET /clinic/pulse` where a line cannot stay, and read again only when it has moved.
- A form with `now="gone"`, `"void"` or a visit's next status shows its result at once and takes it back if the clinic refuses.
- Each press carries a key (`src/lib/once.ts`), so an answer lost on the way can be asked for again without doing the work twice.

### Guides
Steps are in `src/content/guides.ts` and point at parts marked `guide="…"`. A test fails when a screen, a settings section or a marked part has no guide for someone who can see it.

### Demo

The preview of the `demo` branch runs on an embedded database with an invented practice. No model is called there: its
AI texts were written beforehand (`src/lib/samples.ts`) and go through the same checks. Locally:

```sh
CLINIC_DEMO=1 pnpm dev      # then open /clinic
```

## Licensed typeface

The site is set up for a licensed variable font (IRANYekanX). Its licence allows web use only once the site is registered, and forbids sharing the file, so the file is never in this repository. To turn it on:

1. Register a web licence for this site in the fontiran.com panel.
2. In Vercel, create a **private** Blob store, connect it to this project, and upload `IRANYekanXVF.woff2` (unchanged) to it.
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
- The public booking form stores name, mobile, office, day and time, an email if given, and a yes to news if ticked. It never asks for a reason.
- Treatment text and animations are general. The doctor approves changes to them.
