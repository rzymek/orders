Use Node.js 24. Run npm ci and npm run build to generate Orders.html. Open that file in a desktop browser. For tests run npx playwright install chromium then npm test, or set CHROMIUM to an existing executable.

## Cloudflare Workers

Run `npx wrangler dev` after `npm ci`. Wrangler runs the TypeScript build
and serves the standalone game at `/` from `dist/site`. The Worker answers
`GET /api/health` with `{"ok":true}`. Multiplayer storage is deferred until
the match API exists.

For automatic deployment, connect this repository to Workers Builds.
Use Worker name `orders`, production branch `main`, the repository root,
Node.js 24 and deploy command `npx wrangler deploy`. No separate build
command is needed. To check the bundle locally without publishing, run
`npx wrangler deploy --dry-run`.
