import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";

// Point this at a running Next.js dev server so React reports attribute mismatches.
const baseUrl = process.env.SQUEAK_HYDRATION_TEST_URL;
const routes = [
  "/",
  "/create",
  "/join",
  "/join/000000",
  "/game/000000",
  "/how-to-play",
  "/privacy",
  "/404",
  "/500",
];
const hydrationWarning =
  /hydration|hydrat(?:ed|ing)|server.rendered HTML|cannot (?:be a (?:child|descendant)|contain a nested)|validateDOMNesting|Minified React error #(418|423|425)/i;

void test(
  "Next.js pages hydrate without mismatches on desktop and mobile",
  { skip: !baseUrl, timeout: 180_000 },
  async (t) => {
    const browser = await chromium.launch();
    try {
      for (const viewport of [
        { width: 1440, height: 900 },
        { width: 390, height: 844 },
      ]) {
        for (const returningPlayer of [false, true]) {
          const context = await browser.newContext({ viewport });
          try {
            // Exercise initial rendering without writing rooms or analytics to a real database.
            await context.route("**/api/**", (route) => route.abort());
            if (returningPlayer) {
              await context.addInitScript(() => {
                localStorage.setItem("squeak-userID", "hydration-test-player");
                localStorage.setItem("squeak-username", "Returning player");
                localStorage.setItem("squeak-volume", "70");
                localStorage.setItem(
                  "squeak-playerMetadata",
                  JSON.stringify({
                    avatarPath: "/avatars/rabbit.svg",
                    deckVariant: "Standard",
                    cardBackVariant: "Waves",
                  }),
                );
              });
            }

            for (const route of routes) {
              await t.test(
                `${viewport.width}px, ${returningPlayer ? "returning" : "new"} player: ${route}`,
                async () => {
                  const page = await context.newPage();
                  try {
                    const errors: string[] = [];
                    page.on("console", (message) => {
                      if (hydrationWarning.test(message.text())) {
                        errors.push(message.text());
                      }
                    });
                    page.on("pageerror", (error) => errors.push(error.message));
                    // _app initializes the socket in an effect after hydration commits.
                    const hydrated = page.waitForRequest(
                      (request) =>
                        new URL(request.url()).pathname === "/api/socket",
                    );
                    await page.goto(new URL(route, baseUrl).href);
                    await hydrated;
                    await page.evaluate(
                      () =>
                        new Promise<void>((resolve) => {
                          requestAnimationFrame(() => {
                            requestAnimationFrame(() => resolve());
                          });
                        }),
                    );
                    assert.deepEqual(errors, []);
                  } finally {
                    await page.close();
                  }
                },
              );
            }
          } finally {
            await context.close();
          }
        }
      }
    } finally {
      await browser.close();
    }
  },
);
