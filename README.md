# Squeak 🐁



https://github.com/user-attachments/assets/ca54aaa0-4d2e-4f10-a7a4-01644fa0544b



<br><br>
Visit the site and play for free: [Squeak](https://www.playsqueak.com/).

## Description

Squeak is a recreation of the card game popularly known as ["Nerts"](https://en.wikipedia.org/wiki/Nerts) made with the [T3 Stack](https://create.t3.gg/). This project relies heavily on [Socket.io](https://socket.io/) to handle all transmission of realtime game and friend logic. Authentication is handled by [Clerk](https://clerk.com/). The Postgres database and server are both hosted on [Railway](https://railway.app/).

Games can be played with 2–8 players and last roughly 20-40 minutes, depending on how many rounds there are. Sometime in the future I plan on creating native iOS and Android apps utilizing React Native with Expo.

Opponents’ card slides use four edited recordings from Kenney’s CC0 [Casino Audio](https://kenney.nl/assets/casino-audio).

## Development checks

- `npm test` runs regression tests for card moves, round timers, voting, room membership, scoring, and API guards. Database calls are mocked; tests do not use the project database.
- `npm run test:browser` runs Chromium against the game components and a local Socket.IO test room. Run `npx playwright install chromium` once to install the browser.
- With `npm run dev` running, set `SQUEAK_HYDRATION_TEST_URL=http://localhost:3000` and run `npx tsx --test tests/browser/hydration.test.ts` to check full-page hydration on desktop and mobile with new and returning player settings. API requests are blocked so these checks do not change the project database. This test is skipped when the URL is unset.
- `npm run typecheck` generates Next.js route types and checks TypeScript.
- `npm run lint` runs ESLint directly (Next.js 16 removed `next lint`).
- `npm run build` generates the Prisma client and creates a production build with type checking enabled.

Socket handlers and helpers live under `src/server/socket`; only HTTP endpoints belong under `src/pages/api`. The room-cleanup job accepts a `POST` to `/api/cron` with `{ "secret": "<CRON_JOB_SECRET>" }` in its JSON body.
