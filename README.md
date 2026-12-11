# NightLoot — Offerwall.me + Vercel

A responsive, dark gaming-style offerwall landing page with a server-side Offerwall.me postback integration. The project intentionally avoids points, wallet, cashout, and account-dashboard features.

## What is included

- `public/`: responsive NightLoot website (HTML, CSS, browser JavaScript).
- `api/offerwall-url.js`: creates/reuses an anonymous visitor identity and returns a one-hour signed Offerwall.me URL. The private key never reaches the browser.
- `api/offerwall-postback.js`: validates the official Offerwall.me MD5 callback signature, persists approvals/reversals, prevents duplicate transactions, and issues eligible codes.
- `api/my-codes.js`: returns only the current browser's active codes.
- `api/health.js`: configuration readiness endpoint.
- `schema.sql`: PostgreSQL schema.

## Requirements

- Node.js 20+
- A Vercel account and GitHub repository
- A PostgreSQL database reachable from Vercel. Neon has a free tier suitable for a small project; Vercel's Marketplace can connect a Neon database.
- An Offerwall.me publisher account and verified placement

Vercel hosts the website and serverless functions. A persistent PostgreSQL database is a separate service; do not use local files or in-memory arrays for transactions because serverless instances are temporary.

## 1. Create the Offerwall.me placement

1. Sign in to Offerwall.me and create a placement for `nightloot.vercel.app` (or your own final domain).
2. Verify the domain using one of the verification methods offered in your Offerwall.me dashboard.
3. In the placement credentials, copy the **Public API Key** and **Private Secret Key**.
4. Set the placement's postback URL to:

   `https://nightloot.vercel.app/api/offerwall-postback`

5. Configure the matching postback URL for each enabled module (offers/tasks/PTC/shortlinks) if the dashboard provides separate fields.
6. Enable the signed user ID requirement in the placement settings. The app creates the required one-hour signed identity URL server-side.
7. Use the public API key as `OFFERWALL_PLACEMENT_ID`. Despite the variable name, this value is the public placement/API key used in the documented hosted offerwall URL. Do not put the private secret in the browser.

The hosted offerwall URL follows the documented pattern:

`https://offerwall.me/offerwall/PUBLIC_API_KEY/USER_ID?identityExpires=...&identitySignature=...`

The application generates this URL on the server using the authenticated-by-cookie anonymous browser identity and the official HMAC-SHA256 signed-user formula. The URL is refreshed on each page load and expires after one hour.

## 2. Create a PostgreSQL database

1. Create a free PostgreSQL database (for example, a Neon project).
2. Copy its connection string. Make sure it permits SSL connections from Vercel.
3. Open the provider's SQL editor and run the entire `schema.sql` file once.
4. Keep the connection string private.

## 3. Configure Vercel environment variables

In Vercel → Project → Settings → Environment Variables, add these values for Production (and Preview if needed):

| Variable | Required | Description |
|---|---:|---|
| `OFFERWALL_PLACEMENT_ID` | Yes | Offerwall.me **Public API Key** for your placement |
| `OFFERWALL_SECRET` | Yes | Offerwall.me Private Secret Key; used for callback verification, signed identities, and code encryption |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `SESSION_SECRET` | Yes | Random secret of at least 32 characters for the anonymous visitor cookie |
| `CODE_TTL_HOURS` | No | Code validity; defaults to `48` (allowed 1–720) |
| `MINIMUM_PAYOUT_USD` | No | Minimum publisher payout to issue a code; defaults to `0.28` |

Generate a session secret, for example with `openssl rand -hex 32`. Never commit `.env` or put secrets in `public/`.

`OFFERWALL_PLACEMENT_ID` is named to match the requested deployment setting, but Offerwall.me's hosted URL requires its **public API key**, not an internal dashboard database ID. Put the public API key in this variable.

## 4. Deploy from GitHub to Vercel

1. Create a new GitHub repository named `nightloot`.
2. Upload the contents of this project (the `package.json`, `vercel.json`, `api/`, `lib/`, `public/`, and `schema.sql` files) to the repository root.
3. In Vercel, choose **Add New → Project**, import the GitHub repository, and deploy.
4. The project uses Vercel's default Node.js serverless functions. No custom build command is required; the static site is served from `public/`.
5. Add all environment variables before the first production test. Redeploy after changing environment variables.
6. Open `https://nightloot.vercel.app/api/health`. It should return `{"ok":true,"configured":true}` after all four required variables are present.
7. Open the homepage and verify that the embedded offerwall loads.

If `nightloot.vercel.app` is already assigned to another Vercel project, use a different available project/domain or transfer the domain in Vercel.

## 5. Configure the postback in Offerwall.me

Set the postback destination to:

`https://nightloot.vercel.app/api/offerwall-postback`

The handler accepts the documented POST parameters:

- `subId`
- `transId`
- `reward`
- `payout`
- `status`
- `signature`
- optional `offer_name`, `offer_type`

Signature verification is exactly:

`md5(subId + transId + reward + secretKey)`

The handler accepts only status `1` (approval) and `2` (reversal). It responds with HTTP 200 and `ok` for successfully processed callbacks, including duplicates. Invalid signatures are rejected with HTTP 403; malformed parameters with HTTP 400. Temporary database errors return HTTP 500 so the provider can retry.

The minimum is applied to **payout in USD**, not the reward/currency amount: no code is created when `payout < 0.28`. All valid callbacks are still recorded, including below-threshold approvals. Reversal events remove the code and its expiry. A reversed transaction is terminal; a later duplicate approval will not reactivate it.

## 6. How user identity and code delivery work

- On the first visit, the server creates a random 192-bit browser identity and stores it in a signed, HttpOnly, SameSite cookie.
- The browser cannot choose the `subId` used for its signed offerwall URL.
- The signed Offerwall.me identity expires after one hour; reloading the page creates a fresh signed URL for the same browser identity.
- A valid approved callback is associated with the `subId` that was issued to that browser.
- The code is generated with Node's cryptographic random generator, stored encrypted (AES-256-GCM) plus a one-way hash, and returned only to the same browser identity.
- The code defaults to 48 hours of validity. Change `CODE_TTL_HOURS` to adjust it.
- If the visitor clears cookies or changes browser/device, they will not see codes tied to the old browser identity. This simple build deliberately has no account system.

## 7. Test checklist before announcing the site

Do not assume a live integration is working until you have completed these tests with your own Offerwall.me placement:

1. `/api/health` reports configured.
2. The offerwall iframe loads from a valid signed identity URL.
3. A test callback with a deliberately incorrect signature is rejected and creates no transaction/code.
4. A valid approved callback with `payout` below `0.28` is stored but creates no code.
5. A valid approved callback with `payout` at or above `0.28` creates exactly one code visible only in the matching browser.
6. Replaying the same `transId` does not create another code.
7. A valid `status=2` reversal invalidates the code; replaying it does not restore it.
8. The code disappears from the active-code list after its expiry.
9. Check Offerwall.me's postback/report screen to confirm that the callback was accepted.

Use the provider's test tools or a staging placement where possible. Never fabricate a production completion or tell users a reward was approved based only on a browser event.

## 8. Local development

```bash
npm install
cp .env.example .env.local
# Fill .env.local with real test credentials and DATABASE_URL
npm run check
npx vercel dev
```

The Vercel CLI loads local environment variables when configured. You can also pull project variables with `vercel env pull .env.local` after linking the project. Never commit `.env.local`.

## Operational notes and limitations

- This is an anonymous, same-browser experience, not a login/account system. Clearing browser cookies loses access to that browser's code history.
- Codes are generated as a verification artifact after Offerwall.me approval; they are not a cash balance or payment mechanism.
- `payout` is required because the $0.28 rule is expressed in USD. If your placement's callback template does not send `payout`, configure the documented parameter before going live; the handler intentionally rejects callbacks without it rather than guessing.
- Offerwall.me's documentation describes status 1 and status 2 and the MD5 formula. The implementation follows those documented names and values.
- The provider's iframe URL and placement public key must come from your publisher dashboard. This project does not invent a private embed URL.
- For production scale, consider connection pooling via a managed pooler and monitoring database limits.
- Review local privacy/legal requirements and Offerwall.me's publisher terms before collecting or processing user data.
