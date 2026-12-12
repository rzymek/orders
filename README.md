Use Node.js 24. Run npm ci and npm run build to generate Orders.html. Open that file in a desktop browser. For tests run npx playwright install chromium then npm test, or set CHROMIUM to an existing executable.

## Cloudflare Workers

Run `npx wrangler dev` after `npm ci`. Wrangler runs the TypeScript build
and serves the standalone game at `/` from `dist/site`. The Worker answers
`GET /api/health` with `{"ok":true}`. Multiplayer storage is deferred until
the match API exists.

GitHub Actions runs the browser tests on pushes to main. To enable deployment,
register a workers.dev subdomain in Cloudflare and set two repository Actions
secrets, CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN (Workers Scripts Edit
for that account). Run Deploy Orders manually on main once after adding them.
Future pushes deploy after tests pass. Leave Workers Builds disconnected to
avoid duplicate deployments.
