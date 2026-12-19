# Step-by-Step Guide: Updating Render `DATABASE_URL` to Supabase PostgreSQL

This guide walks you through resolving the Render runtime database error:

```text
Datasource "db": PostgreSQL database "live_event_db", schema "public" at "dpg-dai5jmnqj5pc73ec864g-a"
Error: P1001: Can't reach database server at `dpg-dai5jmnqj5pc73ec864g-a:5432`
```

and connecting your live Render service (`https://live-event-xawe.onrender.com`) to a permanent free **Supabase PostgreSQL** database (or fixing/recreating your Render PostgreSQL instance).

> [!NOTE]
> The Docker/startup bugs (`Cannot find module '/app/scripts/ensure-db.js'`, duplicate boot sync, build-time `localhost:5432` noise, CRLF safety) and the **Next.js `14.2.35`** security patch have already been fixed and pushed to `main` in commit **`20235a5`**.

---

## Step 1: Choose & Get a Working PostgreSQL `DATABASE_URL`

Pick **Option A** *(recommended so your free database does not expire after 30 days)* or **Option B** *(continue using Render PostgreSQL)*.

### Option A: Permanent Free PostgreSQL on Supabase *(Recommended)*

1. Go to **[supabase.com](https://supabase.com)** and sign in with GitHub.
2. Click **New Project**:
   - **Name**: `live-event-db`
   - **Database Password**: Create a strong password (**avoid special characters** like `@`, `#`, `/`, `%`, `?`, `:` so the URL does not need percent-encoding) and **save it securely**.
   - **Region**: Pick the region closest to your Render service (check your Render service's region in Render → **Settings**).
   - **Plan**: **Free ($0/mo)**.
   - Click **Create new project** and wait ~2 minutes for provisioning to complete.
3. Click the **Connect** button at the top of your Supabase project (or go to **Project Settings → Database → Connection string**).
4. Under **Method**, select **Session pooler** (port **`5432`**).
   > [!IMPORTANT]
   > **Do NOT use "Direct connection"** on Render. Supabase's direct connection host is IPv6-only by default and fails with `P1001` on Render. **Session pooler** (`port 5432`) works over IPv4 and supports `prisma db push` and prepared statements cleanly.
5. Copy the **URI**, replace `[YOUR-PASSWORD]` with the password you saved in step 2, and make sure `?sslmode=require` is appended at the end:

   ```text
   postgresql://postgres.<PROJECT-REF>:<YOUR-PASSWORD>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require
   ```

   *(Optional)* If you later hit connection limits under heavy load, you can also check **Transaction pooler** (port `6543`) with `?sslmode=require&pgbouncer=true` — for initial deploys and `prisma db push`, **Session pooler (`5432`)** is recommended.

---

### Option B: Fix / Recreate Render PostgreSQL

If you prefer to stay on Render PostgreSQL instead of Supabase:

1. Open **[dashboard.render.com](https://dashboard.render.com)** and inspect your PostgreSQL database (`live_event_db` / `dpg-dai5jmnqj5pc73ec864g-a`):
   - **If it says Expired / Suspended / Missing**: Click **New + → PostgreSQL**, choose the **exact same Region** as your `live-event-xawe` web service, choose a plan, and click **Create Database**.
   - **Wait** until the database status shows **Available** (green).
2. Open the database page → **Info / Connections**:
   - **Same region as your web service**: Copy the **Internal Database URL**.
   - **Different region from your web service**: Copy the **External Database URL** and append `?sslmode=require` at the end.

---

## Step 2: Update `DATABASE_URL` in Render

1. Open **[dashboard.render.com](https://dashboard.render.com)** and select your Web Service (**`live-event-xawe`**).
2. In the left sidebar, click **Environment**.
3. Locate `DATABASE_URL`, click **Edit**, and paste the new PostgreSQL URI from Step 1.
4. While on this page, verify these essential environment variables are also configured:

   | Variable | Recommended Value |
   | :--- | :--- |
   | `DATABASE_URL` | Your Supabase Session pooler URI (or active Render Postgres URL) with `?sslmode=require` |
   | `NEXT_PUBLIC_APP_URL` | `https://live-event-xawe.onrender.com` |
   | `JWT_SECRET` | A long random string (32+ characters) |
   | `NODE_ENV` | `production` |

5. Click **Save Changes** (or **Save, rebuild, and deploy**).

---

## Step 3: Deploy the Latest Commit (`20235a5`)

If saving environment variables did not automatically trigger a deploy with the latest commit:

1. On your `live-event-xawe` service page, click **Manual Deploy** (top-right).
2. Select **Deploy latest commit** — this pulls commit **`20235a5`** containing:
   - `Dockerfile` copying `scripts/` into the runner stage and stripping Windows CRLF line endings from `docker-entrypoint.sh`.
   - `SKIP_DB_PUSH=1` during Docker build (removes the harmless build-time `localhost:5432` error).
   - `SKIP_SERVER_DB_SYNC=1` and safer startup logic in `server.js` (removes the `MODULE_NOT_FOUND` error and duplicate DB sync on boot).
   - **Next.js `14.2.35`** security patch.

---

## Step 4: Verify in Render Logs & Browser

1. Open the **Logs** tab on your `live-event-xawe` service as it builds and boots.
2. **During build**, confirm you see:
   - `[ensure-db] Skipping prisma db push (SKIP_DB_PUSH enabled).` *(no `localhost:5432` error)*
   - `▲ Next.js 14.2.35`
3. **During startup**, confirm you see:
   - `Detected PostgreSQL database connection.`
   - `Your database is now in sync with your Prisma schema.` *(no `Cannot find module '/app/scripts/ensure-db.js'` and no `P1001` error)*
   - `==> Your service is live 🎉`
4. Open **`https://live-event-xawe.onrender.com/api/health`** in your browser and confirm it returns HTTP `200` healthy.
5. Open **`https://live-event-xawe.onrender.com/register`** and create a test account (or log in) to verify reads and writes to PostgreSQL work.
   - *(If using Supabase)* Confirm the new user row appears in **Supabase Dashboard → Table Editor → `User`**.

---

## Step 5: Optional — Push Schema Manually from Your Local Machine

Normally `docker-entrypoint.sh` runs `npx prisma db push --skip-generate && npm run db:seed` automatically in the background when your container starts. If you want to verify or push the schema manually from Windows PowerShell:

```powershell
$env:DATABASE_URL="postgresql://postgres.<PROJECT-REF>:<YOUR-PASSWORD>@aws-0-<region>.pooler.supabase.com:5432/postgres?sslmode=require"
npx prisma db push
```

*(Optionally run `npm.cmd run db:seed` after `db push` to seed default data.)*

---

## Troubleshooting Common Errors

| Error / Symptom | Likely Cause | Fix |
| :--- | :--- | :--- |
| `P1001: Can't reach database server at ...pooler.supabase.com` or `db.<ref>.supabase.co` | Used Supabase **Direct connection** (IPv6-only) or project is paused | Unpause the project in Supabase, switch to **Session pooler** (`port 5432`), and include `?sslmode=require`. |
| `P1001: Can't reach database server at dpg-...-a:5432` | Expired/suspended Render Free Postgres, deleted DB, or region mismatch | Recreate/resume DB in the same Render region, use the External URL with `?sslmode=require`, or migrate to Supabase (Option A). |
| `P1000: Authentication failed` / invalid URL parsing | Wrong password or unencoded special characters in password (`@`, `#`, `/`, `%`, `?`, `:`) | Reset the database password in Supabase to alphanumeric characters (or URL-encode special characters, e.g., `@` → `%40`). |
| `SSL/TLS required` or connection rejected | Missing SSL parameter in `DATABASE_URL` | Append `?sslmode=require` to the end of `DATABASE_URL` (use `&sslmode=require` if a `?` is already present). |
| `P2021: The table ... does not exist` | Background `prisma db push` hasn't finished yet or failed | Check Render **Logs** for the `prisma db push` output, or run `npx prisma db push` manually (Step 5). |
| App boots fine on Render Free tier, then slows down | Container spun down after 15 min idle | Set up a free HTTP monitor (e.g., UptimeRobot) pinging `https://live-event-xawe.onrender.com/api/health` every 10 minutes. |
