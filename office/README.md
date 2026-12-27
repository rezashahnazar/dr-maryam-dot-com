# The office computer

A full copy of the clinic app on one computer in the office. Every phone and computer on the office network works from it, so visits, notes, payments, stock and photos go on when the internet is down. It keeps itself in step with the website whenever there is a line, about every twenty seconds.

One office computer for each office is the usual setup. Both can run at the same time.

## What it needs

- A small computer that stays on: 8 GB of memory, a 256 GB disk, and a UPS. Ubuntu 24.04 or later is the simplest.
- **An encrypted disk.** Choose "encrypt" when you install Ubuntu, or turn on BitLocker or FileVault. This computer holds health records, and an encrypted disk is what protects them if it is stolen.
- Docker with the compose plugin.
- The database connected on the website, and the clinic app open there.

## Setting it up

1. On the website, open the clinic app, then Settings, then "رایانه‌ی مطب". Choose the office and make a key. It is shown once. It opens the whole record, so treat it like the doctor's own password.
2. On the office computer:

   ```sh
   git clone https://github.com/rezashahnazar/dr-maryam-dot-com clinic && cd clinic
   cp office/.env.example office/.env    # fill in the two empty lines
   docker compose -f office/compose.yml --env-file office/.env up -d --build
   ```

3. Give the computer the name the devices will open. On Ubuntu: `sudo hostnamectl set-hostname clinic && sudo apt install avahi-daemon`. It then answers to `clinic.local` on the office network. If some Android phones cannot find that name, add a DNS entry for it in the router, or set `CLINIC_HOST` to the computer's fixed address.
4. On each device, once: open `http://clinic.local/certificate.crt`, install the certificate and trust it. On iPhone: Settings, Profile Downloaded, install, then General, About, Certificate Trust Settings. On Android: Security, Install a certificate, CA certificate.
5. Open `https://clinic.local/clinic` and sign in with the same mobile number and password as on the website.

## How the two copies stay the same

- The office computer always calls the website. Nothing on the internet can reach into the office.
- Both sides changed the same thing while apart: the later change stands, and both versions are shown under Settings, "رایانه‌ی مطب", until someone has looked.
- The same person booked for the same day on both sides: the visit that is further along stays, and the other is cancelled.
- Emails to patients are sent by the website once it hears about a visit. The office computer never sends any.
- The club's rules, the parts of the assistant that are on, booking and review letters are the same in both: change them in either place. Campaigns and people's own AI agents work only on the website, and their screens here lead there.
- **While the website may not hold health records** (`CLINICAL_RECORDS` is not `on` there), notes, treatments, photos, consent and the patient's answers stay on this computer. The website receives visits, amounts, stock and dates without treatment names. The first sync after it is turned on sends the rest.

## Looking after it

- Backups: one file a night in `office/backups`, the last thirty kept. Copy that folder to another encrypted disk each week. While health records stay in the office, this is their only other copy.
- Putting a backup back: `docker compose -f office/compose.yml exec -T db pg_restore -U clinic -d clinic --clean < office/backups/clinic-YYYY-MM-DD.dump`
- After a new version of the website: `git pull && docker compose -f office/compose.yml --env-file office/.env up -d --build`. Until then the two do not sync, and the app says so.
- The computer is lost or stolen: on the website, Settings, "رایانه‌ی مطب", close its access. Then ask everyone to set a new password.
