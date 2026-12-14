# Cell Emergency multiplayer

Five players join the same room from separate browser windows or devices. Each player controls one cell station and calls out the alerts they receive to the player named on the alert. All five players select **Ready** before Player 1 starts the mission. Players can use a separate voice call or speak in person.

## Cloudflare deployment

Connect this GitHub repository to a Cloudflare Worker using Workers Builds. Use the repository root and `main` for production. The deploy command is `npx wrangler deploy`, the Worker name in `wrangler.jsonc` is `cell-emergency-server`, and Wrangler runs the front-end build automatically. The configuration provisions one SQLite-backed `GameRoom` Durable Object per room code.

- The Worker URL opens the game.
- `/api/health` reports whether the multiplayer Worker is running.
- `/downloads/cell-emergency-itch.zip` downloads the HTML5 archive configured to connect to that Worker. Upload it on itch.io as an HTML project and mark the file playable in the browser.

## Local development

Use Node.js 22 or later. Run `npm ci`, then `npm test` and `npm run dev`. Open the URL Wrangler prints. To try reconnecting, refresh an existing player's tab. For a second player on the same machine, open a fresh tab and enter the room code. Keep the browser tabs open while testing a five-player mission.

Room access uses a randomly generated code. A tab stores its station's reconnect token for the current browser session. During a mission, a disconnected player's station is reserved for that player. The server expires abandoned rooms after two hours of inactivity.
