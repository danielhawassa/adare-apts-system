# የአዳሬ ጠቅላላ ሆስፒታል APTS ማኔጅመንት ሲስተም (Adare General Hospital APTS Management System)

ይህ ሙሉ ፉል ስታክ ድር አፕሊኬሽን **Node.js + Express + SQLite (`better-sqlite3`)** ባክ ኤንድ እና **React + Vite + Tailwind CSS + Recharts** ፍሮንት ኤንድ በመጠቀም የቀድሞውን የኤክሴል APTS መተግበሪያ ሙሉ በሙሉ የሚተካ ሥርዓት ነው።

## 1. በ VS Code ሎካል ላይ መጫንና ማስኬድ

1. ይህን `.zip` ፋይል ከፍተው (`Extract All`) ፎልደሩን በ **VS Code** (`File → Open Folder`) ይክፈቱ።
2. **Terminal** (`Ctrl + ~`) ይክፈቱና `.env` ፋይል ይፍጠሩ፦
   - በ Windows PowerShell፦ `Copy-Item .env.example .env`
   - በ Git Bash / macOS / Linux፦ `cp .env.example .env`
   - በ `.env` ውስጥ ያሉትን ሁሉንም የሚፈለጉ ቅንብሮች ያስገቡ፤ ለ `JWT_SECRET` ረጅም፣ የዘፈቀደ ሚስጥር ይጠቀሙ፣ ለ `ADMIN_PASSWORD` ደግሞ የራስዎን ጊዜያዊ የይለፍ ቃል ያዘጋጁ።
3. ሁሉንም ጥገኞች (dependencies) ይጫኑ፦
   ```bash
   npm run install:all
   ```
4. ዳታቤዙን በእውነተኛው የኤክሴል ዳታ፣ 9 ክፍሎች፣ 6 ማከማቻዎች፣ 12 ወራት፣ የመጀመሪያ `admin` እና **Staff Registry (Rotation 1)** ይሙሉ፦
   ```bash
   npm run seed
   ```
5. ባክ ኤንዱን እና ፍሮንት ኤንዱን በአንድ ጊዜ ያስነሱ፦
   ```bash
   npm run dev
   ```
6. ብራውዘር ላይ ይክፈቱ፦
   - **ፍሮንት ኤንድ:** `http://localhost:5173`
   - **ባክ ኤንድ ኤፒአይ:** `http://localhost:4000/api/health`

## 2. የመጀመሪያ መግቢያ (Admin Login)
- **Username:** `admin` (በ `.env` ውስጥ ያለው)
- **Password:** በ `.env` ውስጥ ያዘጋጁት `ADMIN_PASSWORD`
- በመጀመሪያው መግቢያ ጊዜ ሥርዓቱ የይለፍ ቃል እንዲቀይሩ ያስገድድዎታል።

## 3. በሆስፒታሉ LAN / Wi-Fi ከሌላ ኮምፒውተር መክፈት
- ሰርቨሩ አስቀድሞ በ `HOST=0.0.0.0` ላይ ያዳምጣል።
- በዋናው ኮምፒውተር CMD/PowerShell ውስጥ `ipconfig` በመጻፍ የ **IPv4 Address** ይመልከቱ (ለምሳሌ `192.168.1.25`)።
- በ `.env` ውስጥ `CLIENT_ORIGIN=http://localhost:5173,http://192.168.1.25:5173` ብለው ይጨምሩና `npm run dev` ያስነሱ።
- ሌሎች ኮምፒውተሮች በብራውዘራቸው `http://192.168.1.25:5173` ይክፈቱ።

## 4. የስሌት ሙከራ (Unit Test)
```bash
npm test
```
ይህ የህዳር OPD ውጤትን ያረጋግጣል፦ ሽያጭ **`1,739,775.55` ብር**፣ ወጪ **`1,391,820.44` ብር**፣ ትርፍ **`347,955.11` ብር**።

## 5. ባክአፕ እና መልሶ ማግኘት (Backup & Restore)
- በየጅምሩ እና በየቀኑ (`node-cron`) SQLite `.backup()` ኤፒአይ በመጠቀም ወደ `backups/` ፎልደር ይቀመጣል (30 ዕለታዊ / 12 ወርሃዊ ይቆያል)።
- በ **Backup & Restore** ገጽ (Admin ብቻ) በአንድ ጠቅታ ባክአፕ መፍጠር፣ ማውረድ ወይም ከፋይል መልሶ መጫን ይቻላል።

## 6. User Roles and Responsive Access
- An administrator creates accounts and assigns roles in **Users & Audit**. Unit Coordinators must be assigned one dispensary; new accounts must change their temporary password at first sign-in. Administrators can later change a user's role or deactivate the account.
- **Unit Coordinator:** view reports and edit dispensary entries only for the assigned unit.
- **Pharmacy Head:** edit dispensary and store entries, service/workload data, and staff rotations.
- **Finance Head:** read-only dashboards and reports, with Excel export.
- **Hospital CEO:** read-only dashboards and reports.
- Non-admin users can view challenges and the staff registry. Role restrictions are enforced by the API as well as the interface.
- Navigation and data-entry forms adapt to desktop, tablet, and phone widths; wide report tables can be scrolled horizontally on small screens.

## 7. Production deployment (Render)

The repository includes a Dockerfile and `render.yaml` blueprint for a single-origin deployment. The web service serves the built React app and `/api` from the same HTTPS origin; SQLite and daily/startup backups are stored on the mounted persistent disk at `/var/data`.

1. Push the project to a private GitHub repository without `.env`, SQLite databases, or backups.
2. In Render, create a Blueprint from that repository and apply `render.yaml`. The blueprint uses a paid Starter web service because SQLite persistence requires a persistent disk.
3. Configure the requested environment values in Render's dashboard. Required keys are `PORT`, `HOST`, `NODE_ENV`, `CLIENT_ORIGIN`, `JWT_SECRET`, `DB_PATH`, `BACKUP_DIR`, `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `ADMIN_FULL_NAME`. Use a unique random JWT secret and strong initial admin password; do not put their values in source control. Set `CLIENT_ORIGIN` to the service's exact HTTPS origin.
4. On first startup, an empty database is seeded automatically with the initial units, stores, fiscal months, admin account, and rotation data. The database also ensures fiscal calendars for 2019–2024 E.C.; added years remain empty until entries are recorded. Later restarts preserve existing data. Change the initial admin password at first sign-in.
5. Verify the deployed `https://<service-host>/api/health`, then sign in and confirm backups are written under `/var/data/backups`.

For local Docker use, provide the same required environment variables and mount a persistent host directory at `/var/data`. Never deploy a production database or backup directory without persistent storage.

## 8. GitHub Pages frontend preview

The GitHub Actions workflow in `.github/workflows/pages.yml` publishes the React frontend at `https://danielhawassa.github.io/adare-apts-system/`. This is a static preview only: GitHub Pages cannot run the Express API or SQLite database, so sign-in, data entry, reports, and backups require the full-stack Render deployment described above.
