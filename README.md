# Cell Emergency multiplayer

Choose one of eight numbered rooms. Each room starts its own mission automatically when its fifth player connects, for up to 40 players across the site. Each player controls one cell station and calls out the alerts they receive to the player named on the alert. Rooms default to Training. Player 1 can select Emergency while waiting for the room to fill.

## Cloudflare deployment

Connect this GitHub repository to a Cloudflare Worker using Workers Builds. Use the repository root and `main` for production. The deploy command is `npx wrangler deploy`, the Worker name in `wrangler.jsonc` is `cell`, and Wrangler runs the front-end build automatically. The configuration provisions one SQLite-backed `GameRoom` Durable Object per numbered room.

- The Worker URL opens the game.
- `/api/health` reports whether the multiplayer Worker is running.
- `/downloads/cell-emergency-itch.zip` downloads the HTML5 archive configured to connect to that Worker. Upload it on itch.io as an HTML project and mark the file playable in the browser.

## Local development

Use Node.js 22 or later. Run `npm ci`, then `npm test` and `npm run dev`. Open the URL Wrangler prints. To try reconnecting, refresh an existing player's tab. For a second player on the same machine, open a fresh tab and select the same room. Keep the browser tabs open while testing a five-player mission.

A tab stores its station's reconnect token for the current browser session. A dropped connection holds the seat for 30 seconds. A player can join a vacant station in an active mission. A finished room becomes available when its players leave or their seat reservations expire.
