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

## Private matches on Node 24

Run `npm start` and open http://127.0.0.1:3000. Choose **New match**, keep one seat link and share the other privately. Each link grants full control of its seat. Save drafts before leaving. Locked plans and results persist automatically. Reopen the same link to resume. After turn five both players can review both services.

For remote play, put this Node process behind HTTPS with a persistent writable volume. Configure `HOST`, `PORT` and `ORDERS_DB` (default `orders.sqlite`). Restrict access to trusted players because anyone reaching the service can create matches. The standalone file and Workers deployment remain solo.

Choose **Practice** on the Node home page to face a scripted Blue service. **Retry same schedule** after turn five keeps the seed and shows the previous scores. Each attempt has a separate private link.

## Group-count playtest

Run `npm run playtest` for scripted Chromium checks with 4, 12 and 20 groups. Run `npm run playtest -- --human` with a display for untimed sessions. In each window, schedule half the groups to each depot by 08:30 and finish all five turns. After the results appear, answer the three questions in the terminal. The runner prints one JSON record per session and sends nothing to a server.

These exercises use tutorial travel rules to isolate controls and map readability. Planning intervals start when orders become editable and include rehearsal and idle time. Browser automation timings measure the test runner. Use human sessions and a separate live match to assess duration and difficulty.
