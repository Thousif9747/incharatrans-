
# Inchara AquaTrack

An internal industrial-water ERP for Inchara Minerals. The React/Vite frontend includes responsive delivery entry, a daily log, analytics, customer and driver directories, GST billing, payments, reporting, imports, and owner tools. Supabase migrations define PostgreSQL tables, constraints, RLS, audit triggers and business operations.

## Run the local demo

Requires Node.js 22 or later.

```powershell
npm ci
npm run dev
```

Open the URL printed by Vite. Development starts in demo mode when no Supabase variables are configured. Select a demo account on the sign-in screen, then sign in. The accounts are owner@demo, staff1@demo, staff2@demo, and staff3@demo. The shared demo password is AquaTrack@2026. The demo stores fictional data in this browser and uses the device clock to produce 90 days of sample deliveries. The owner can reset the sample data in Settings.

```powershell
npm test
npm run build
```

For a hosted demonstration, build a separate Vercel project with VITE_DEMO_MODE=true. Hosted demo accounts use browser-local data and are unsuitable for shared or sensitive records.

## Upload the demo to Netlify

Run npm run build:demo, then upload the generated dist folder to Netlify. The build includes the SPA fallback for direct links to routes such as /log and /invoices. No Supabase project or environment variables are required for this build. Demo sign-ins and changes stay in the browser, so use fictional data when presenting it. Serve the output over HTTP or HTTPS, or run npm run preview to try it locally.

## Show the demo functions

1. Sign in as **Staff 1**, choose **Add**, and enter a delivery for **APL Apollo**. Select the water type, quantity and driver, then save.
2. Open **Recent Orders** from Home and select the new order. Review the delivery, company, driver and vehicle details.
3. Change the status to **Delivered** and save. Return Home to see **Pending today** decrease and **Delivered today** increase.
4. Open the order again and choose **Edit delivery** to update the delivery details. Use **Daily Log** to review and export order records.
5. Use **Owner** to review the directory, reports, and demo reset.

## Admin panel and AWS backend

Owners can use **Admin panel** from the sidebar or **More** to manage companies, drivers and staff accounts. Staff can use active directory entries to record orders.

The AWS version uses the Node API in server/api.cjs and PostgreSQL. The numbered SQL migrations remain under supabase/migrations; the server bootstrap provides the database role and user identity interfaces those migrations expect. No hosted Supabase service is required.

On the Ubuntu EC2 server, install PostgreSQL and Node.js, then run bash server/install-ec2.sh from an uploaded copy of the server and supabase folders. This installs the API as a systemd service, migrates the database and verifies its private health endpoint. The API listens on localhost:8080; PostgreSQL stays private. The installer sets the permitted frontend origin to https://incharaqua.netlify.app. From an SSH session, bash server/smoke-ec2.sh verifies owner and staff workflows in a temporary database.

The connected frontend expects VITE_API_URL to be the API's HTTPS base URL, including /api if used by the reverse proxy, and VITE_DEMO_MODE=false. Build it with npm run build. Keep npm run build:demo for the separate browser-local demo. Before a connected release, set up a trusted HTTPS reverse proxy, bootstrap the real owner securely, and verify login and the owner-to-staff flow through the actual frontend.

## Backups and recovery

The owner can export records to Excel. Configure encrypted PostgreSQL backups separately and verify restoration into an isolated database. Before relying on the service for real client records, verify backup scheduling, HTTPS renewal, and AWS credit expiry.