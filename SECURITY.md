# PANKhojo security and rollout

## Manual admin deployment on Netlify

Run `npm run build:admin` in `frontend`. Upload **the entire `frontend/build/admin` folder** to the existing Netlify project for `admin.pankhojo.in`. Keep the generated `_redirects` and `_headers` files. This is separate from the public site's `dist` folder. Repeat this step after changing the admin client, even if GitHub automatically deploys the public site.

The admin build sends browser requests to its own `/api` path. Netlify forwards them to `https://pankhojo.onrender.com` by default. Set `VITE_API_BASE_URL` at build time to override that upstream. Set `ADMIN_ALLOWED_ORIGINS=https://admin.pankhojo.in` on Render. Keep the browser origin in this allowlist even though the API is behind a proxy.

Render checks the two session tables at startup. On a missing table it runs the idempotent [session migration](backend/migrations/003_sessions.sql) if its MySQL user can create tables. If it cannot, apply the migration with a database administrator account. Verify `/api/health` returns `sessionsReady: true`. The separate `/health` endpoint only confirms the process is running.

## Deploy the frontend and API together

1. Back up the target MySQL database. Apply [003_sessions.sql](backend/migrations/003_sessions.sql) to the existing schema before enabling the new API. The migration adds two tables and can be run again. The API user needs select, insert and delete permissions on these tables. Keep the existing Aadhaar encryption key.
2. Use Node 22.20 or newer. Run `npm ci` in both `backend` and `frontend`. Run `npm test` in `backend`. This uses synthetic accounts, stubbed payments and no external services.
3. Set backend environment values for the actual hosts. The example below assumes one trusted reverse proxy that terminates TLS, sets the forwarding headers itself and prevents direct access to the backend. Set the hop count to the actual network topology. Use `/health` for internal HTTP liveness probes. API requests require HTTPS in production.
4. Build each frontend with `npm run build`. Set `VITE_API_BASE_URL=https://api.pankhojo.in` for both builds if that is your API host. The default production build sends requests to its own origin, which requires a reverse proxy for `/api`. Set `VITE_APP_MODE=admin` only for the dedicated admin build. Publish the generated `dist` including Netlify's `_headers` file. Configure equivalent headers on other hosts.
5. Restart the API and replace the old frontend. Old JWT sessions stop working. Staff must sign in again. Remove unused JWT and bootstrap credentials from deployment secrets after rollout. Keep admin creation credentials available only while running the setup script.

Example backend configuration for separate subdomains

```dotenv
NODE_ENV=production
FRONTEND_URL=https://pankhojo.in
BACKEND_PUBLIC_URL=https://api.pankhojo.in
CORS_ALLOWED_ORIGINS=https://pankhojo.in,https://www.pankhojo.in
ADMIN_ALLOWED_ORIGINS=https://admin.pankhojo.in
TRUST_PROXY_HOPS=1
DB_SSL=true
TEST_REQUESTS_ENABLED=false
```

The admin and API must share the same site over HTTPS. For unrelated hosting domains, use a custom API subdomain or a same-origin proxy. A public frontend origin is allowed to perform admin operations only if explicitly listed in `ADMIN_ALLOWED_ORIGINS`. Keep this list restricted to the dedicated admin frontend in production. Avoid wildcard origins. If you intentionally use `/admin` on the public host, that entire origin must be trusted with admin actions.

For a remote production database, configure TLS with a hostname matching the certificate. Set `DB_CA_FILE` for a private CA. A local MySQL installation using password authentication without TLS may need `DB_SERVER_PUBLIC_KEY_FILE` pointing to its trusted public key. Paths resolve from the backend working directory. Keep all server credentials out of Vite variables.

## Verify on staging

- Check that the production API cookie is host-only and includes Secure, HttpOnly and SameSite=Strict. Login JSON contains only a success flag. The session profile exposes a display name and remaining seconds. Log out, refresh and confirm the dashboard stays signed out. Sessions expire after 30 minutes even if the cookie is retained. A password change invalidates the old session. Keep cookies, login bodies and identity fields out of proxy logs, error reports and screenshots.
- Use synthetic records and the Cashfree sandbox. Check checkout creation, return, signed webhook delivery and the fallback email form with cookies blocked. The checkout cookie covers the latest order on a browser for 30 minutes. Public status responses exclude customer name, phone and email. Manual payments and Cashfree use separate verification paths.
- Check that only paid or verified requests can be processed or have Aadhaar revealed. Unlinked legacy requests are view-only. Verify email delivery and the separate PDF password email with a controlled test inbox. Both messages still go to the same mailbox. Verify the recipient and their authority before approving delivery.
- Accept or decline the language cookie, then change the choice in the footer. Consent for optional language storage is separate from request consent.
- Rate limits and Cashfree fallback cooldowns are per API process. For multiple replicas, enforce aggregate limits at the gateway or use a shared store. Apply upstream request limits to the webhook while preserving its raw bytes and signature headers.
