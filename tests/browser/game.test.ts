import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import {
  createServer,
  type RequestListener,
  type Server as HttpServer,
} from "node:http";
import type { NextApiRequest, NextApiResponse } from "next";
import { relative, resolve } from "node:path";
import { after, before, test } from "node:test";
import tailwindcss from "@tailwindcss/postcss";
import { build } from "esbuild";
import { chromium, type Browser, type Locator, type Page } from "playwright";
import postcss from "postcss";
import sharp from "sharp";
import { Server, type Socket } from "socket.io";
import { io as connectSocket } from "socket.io-client";
import { broadcastRoomActionCountdownHandler } from "../../src/server/socket/handlers/broadcastRoomActionCountdownHandler";
import { gracefulReconnectHandler } from "../../src/server/socket/handlers/gracefulReconnectHandler";
import {
  drawFromDeck,
  drawFromDeckHandler,
} from "../../src/server/socket/handlers/drawFromDeckHandler";
import { proposedCardDropHandler } from "../../src/server/socket/handlers/proposedCardDropHandler";
import { drawInitialSqueakStackCardFromDeck } from "../../src/server/socket/helpers/drawInitialSqueakStackCardFromDeck";
import { handToBoard } from "../../src/server/socket/helpers/handToBoard";
import { squeakToBoard } from "../../src/server/socket/helpers/squeakToBoard";
import type { IRoomConfig } from "../../src/types/room";
import type {
  IGameData,
  IGameMetadata,
  IMiscRoomData,
  IRoomData,
  IRoomPlayersMetadata,
  IScoreboardMetadata,
  PlayerSocket,
} from "../../src/types/socket";
import { createDeck } from "../../src/utils/generateDeckAndSqueakCards";

const gameData: IGameData = {};
const tableClients = new Map<string, Socket>();
const roomReady = new Map<string, (socket: Socket) => void>();
const storedRooms = new Map<string, IRoomConfig>();
const openingAce = { value: "A", suit: "H" };
process.env.SKIP_ENV_VALIDATION = "1";
process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:1/test";
Object.assign(globalThis, {
  prisma: {
    room: {
      create: async ({ data }: { data: IRoomConfig }) => {
        storedRooms.set(data.code, structuredClone(data));
        return data;
      },
      update: async ({
        where,
        data,
      }: {
        where: { code: string };
        data: Partial<IRoomConfig>;
      }) => {
        const room = storedRooms.get(where.code);
        if (room) Object.assign(room, structuredClone(data));
        return room;
      },
      findUnique: async ({ where }: { where: { code: string } }) =>
        storedRooms.get(where.code) ?? null,
    },
    stats: { findUnique: async () => null },
    analytics: { upsert: async () => ({}) },
  },
});
const { startGameHandler } =
  await import("../../src/server/socket/handlers/startGameHandler");
const { resetGameHandler } =
  await import("../../src/server/socket/handlers/resetGameHandler");
const { default: socketHandler } = await import("../../src/pages/api/socket");
const { prisma } = await import("../../src/server/db");
const { roomsRouter } = await import("../../src/server/api/routers/rooms");
const { generateAndEmitScoreboard } =
  await import("../../src/server/socket/handlers/roundOverHandler");
const { removeRoomState, socketState } =
  await import("../../src/server/socket/state");
const roomCaller = roomsRouter.createCaller({
  auth: { userId: null },
  prisma,
} as Parameters<typeof roomsRouter.createCaller>[0]);
let browser: Browser;
let io: Server;
let address: string;
let serveFixture: RequestListener;
let nextRoom = 0;

before(async () => {
  const bundled = await build({
    entryPoints: ["tests/browser/fixtures/game.tsx"],
    bundle: true,
    outdir: "test-build",
    write: false,
    define: { "process.env.NODE_ENV": '"production"', "process.env": "{}" },
    plugins: [
      {
        name: "test-environment",
        setup(builder) {
          builder.onResolve(
            { filter: /^(@clerk\/nextjs|next\/(image|router)|~\/utils\/api)$/ },
            ({ path }) => ({ path, namespace: "test-services" }),
          );
          builder.onLoad(
            { filter: /.*/, namespace: "test-services" },
            ({ path }) => {
              if (path === "next/router") {
                return {
                  contents: `const push = async (destination) => {
                    document.documentElement.dataset.fixtureRoute = destination;
                    if (new URLSearchParams(location.search).has("multiplayer")) {
                      history.pushState(null, "", destination + location.search);
                      dispatchEvent(new PopStateEvent("popstate"));
                    }
                    return true;
                  };
                  export const useRouter = () => {
                    const params = new URLSearchParams(location.search);
                    const path = params.has("multiplayer") || location.pathname === "/join" ? location.pathname : params.has("in-game") ? "/game/TEST" : params.has("create") ? "/create" : "/";
                    const route = path.startsWith("/join/") ? "/join/[...roomCode]" : path;
                    return { asPath: path, route, push, query: { roomCode: path.split("/").slice(2) } };
                  };`,
                };
              }
              if (path === "next/image") {
                return {
                  contents: `import { createElement } from "react";
                    export default function Image({ src, ...props }) {
                      return createElement("img", { ...props, src: src.src ?? src });
                    }`,
                  resolveDir: process.cwd(),
                };
              }
              return {
                resolveDir: process.cwd(),
                contents:
                  path === "@clerk/nextjs"
                    ? `const isSignedIn = new URLSearchParams(location.search).has("account-customization");
                       export const useAuth = () => ({ isLoaded: true, isSignedIn, userId: isSignedIn ? "host" : null });
                       export const useClerk = () => ({
                         openSignIn: () => { document.documentElement.dataset.clerkModal = "signIn"; },
                       });`
                    : `import { useEffect, useState } from "react";
                       const user = new URLSearchParams(location.search).has("account-customization") ? {
                         username: "host", avatarPath: "/avatars/rabbit.svg", color: "#168216",
                         cardBackVariant: "Standard", deckHueRotation: 0, deckVariant: "Simple",
                         squeakPileOnLeft: true, desktopNotifications: false,
                       } : undefined;
                       const mutation = { useMutation: () => ({ mutate: () => {} }) };
                       function useRoomByCode({ roomCode, playerID }, { enabled }) {
                         const [data, setData] = useState();
                         useEffect(() => {
                           if (!enabled) return;
                           const controller = new AbortController();
                           const query = new URLSearchParams({ roomCode, playerID });
                           void fetch("/fixture-room?" + query, { signal: controller.signal })
                             .then((response) => response.json())
                             .then((result) => {
                               if (!controller.signal.aborted) setData(result);
                             })
                             .catch((error) => {
                               if (!controller.signal.aborted) console.error(error);
                             });
                           return () => controller.abort();
                         }, [enabled, roomCode, playerID]);
                         return { data };
                       }
                       const utils = { rooms: { findRoomByCode: { reset: () => {} } }, friends: { list: { invalidate: async () => {} } } };
                       const showFriends = new URLSearchParams(location.search).has("friends");
                       const friend = { userId: "sam", username: "Sam", avatarPath: "/avatars/rabbit.svg", color: "#168216" };
                       const friendData = {
                         friends: showFriends ? [{ ...friend, status: "Offline", online: false, roomCode: null }] : [],
                         friendInvites: showFriends ? [{ ...friend, userId: "taylor", username: "Taylor" }] : [],
                         roomInvites: showFriends ? [{ id: "sam:OLD", sender: friend, roomCode: null, unavailable: "Room no longer available" }] : [],
                         outgoingIds: [],
                       };
                       export const api = {
                         useUtils: () => utils,
                         friends: {
                           list: { useQuery: () => ({ data: friendData }) },
                           change: { useMutation: () => ({ mutateAsync: async (input) => {
                             document.documentElement.dataset.friendAction = JSON.stringify(input);
                           } }) },
                         },
                         rooms: {
                           findRoomByCode: { useQuery: useRoomByCode },
                           getAllAvailableRooms: { useQuery: () => ({ data: [] }) },
                         },
                         users: { getUserByID: { useQuery: () => ({ data: user }) }, getUsersFromIDList: { useQuery: () => ({ data: [] }) }, updateUser: mutation, delete: mutation },
                       };`,
              };
            },
          );
          builder.onResolve(
            { filter: /\.(webp|png|svg|jpg)$/ },
            ({ path, resolveDir }) => ({
              path: resolve(resolveDir, path),
              namespace: "test-images",
            }),
          );
          builder.onLoad(
            { filter: /.*/, namespace: "test-images" },
            ({ path }) => ({
              contents: JSON.stringify({
                src: "/" + relative("public", path).replaceAll("\\", "/"),
                ...(path.endsWith(".svg") ? { width: 32, height: 32 } : {}),
              }),
              loader: "json",
            }),
          );
        },
      },
    ],
  });
  const files = new Map(
    bundled.outputFiles.map((file) => [
      file.path.endsWith(".css") ? "/game.css" : "/game.js",
      file.text,
    ]),
  );
  const globalStyles = await readFile("src/styles/globals.css", "utf8");
  const css = await postcss([tailwindcss()]).process(
    globalStyles,
    { from: "src/styles/globals.css" },
  );
  serveFixture = (request, response) => {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (path === "/" || path === "/create" || path === "/join" || /^\/(join|game)\/\d+$/.test(path)) {
      response.setHeader("Content-Type", "text/html; charset=utf-8");
      response.end(
        '<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/game.css"><div id="root"></div><script defer src="/game.js"></script>',
      );
    } else if (path === "/styles.css" || files.has(path)) {
      response.setHeader(
        "Content-Type",
        path.endsWith(".css") ? "text/css" : "text/javascript",
      );
      response.end(path === "/styles.css" ? css.css : files.get(path));
    } else if (/^\/(cards|avatars|buzzer|scoreboard|sounds|tutorial)\//.test(path)) {
      const file = resolve("public", "." + decodeURIComponent(path));
      const localPath = relative("public", file);
      if (localPath.startsWith("..")) return response.writeHead(404).end();
      const type = path.startsWith("/sounds/")
        ? (path.endsWith(".wav") ? "audio/wav" : "audio/mpeg")
        : path.endsWith(".webp")
          ? "image/webp"
          : path.endsWith(".png")
            ? "image/png"
            : path.endsWith(".jpg")
              ? "image/jpeg"
              : "image/svg+xml";
      response.setHeader("Content-Type", type);
      void readFile(file).then(
        (data) => response.end(data),
        () => response.writeHead(404).end(),
      );
    } else {
      response.writeHead(404).end();
    }
  };
  const server = createServer(serveFixture);
  io = new Server(server, { path: "/api/socket" });
  io.on("connection", (socket: PlayerSocket) => {
    let pingSamples = 0;
    socket.on(
      "measurePlayerPing",
      (_: unknown, ack: (timestamp: number) => void) => {
        const delay = pingSamples++ === 0 ? 50 : 300;
        // Skew the server clock to verify that elapsed time is measured locally.
        setTimeout(() => ack(Date.now() + 60000), delay);
      },
    );
    socket.on("fixtureReady", (roomCode: string) => {
      socket.data.playerID = "host";
      void socket.join(roomCode);
      tableClients.set(roomCode, socket);
      roomReady.get(roomCode)?.(socket);
    });
    drawFromDeckHandler(io, socket, gameData, {});
    proposedCardDropHandler(io, socket, gameData, {});
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const bound = server.address();
  assert.ok(bound && typeof bound === "object");
  address = `http://127.0.0.1:${bound.port}`;
  browser = await chromium.launch();
});

after(async () => {
  await browser?.close();
  await io?.close();
});

void test("dialogs stay centered while opening and closing", async () => {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  try {
    await page.goto(`${address}/?dialogs`);

    for (const [role, trigger] of [
      ["dialog", "Open dialog"],
      ["alertdialog", "Open alert dialog"],
    ] as const) {
      const pause = await page.addStyleTag({
        content: `[role="${role}"] { animation-play-state: paused !important; }`,
      });
      await page.getByRole("button", { name: trigger }).click();
      const panel = page.locator(`[role="${role}"]`);

      for (const state of ["open", "closed"] as const) {
        const offsets = await panel
          .and(page.locator(`[data-${state}]`))
          .evaluate((element) => {
            const [animation] = element.getAnimations();
            if (!animation?.effect) throw new Error("Missing dialog animation");
            const duration = Number(animation.effect.getTiming().duration);
            const frames = [0, 0.5, 0.99].map((progress) => {
              animation.currentTime = progress * duration;
              const { left, top, width, height } = element.getBoundingClientRect();
              return {
                x: left + width / 2 - window.innerWidth / 2,
                y: top + height / 2 - window.innerHeight / 2,
              };
            });
            animation.currentTime = 0;
            return frames;
          });

        assert.ok(
          offsets.every(({ x, y }) => Math.abs(x) <= 1 && y >= -1 && y <= 5),
          `${role} shifted away from the center when ${state}: ${JSON.stringify(offsets)}`,
        );

        if (state === "open") await page.keyboard.press("Escape");
      }

      await pause.evaluate((style) => {
        style.parentNode?.removeChild(style);
      });
      await panel.waitFor({ state: "detached" });
    }
  } finally {
    await page.close();
  }
});

void test("desktop guest prompts open Clerk from hover and keyboard", async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 844 } });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(`${address}/?volume`);
    const prompt = page.getByRole("dialog", { name: "Sign in to access" });
    const signIn = prompt.getByRole("button", { name: "Sign in", exact: true });
    const settings = page.getByRole("button", { name: "Settings", exact: true });

    assert.equal(
      await settings.evaluate(
        (button) => getComputedStyle(button.parentElement!).opacity,
      ),
      "0.5",
    );
    await settings.hover();
    await prompt.waitFor();
    assert.equal(await prompt.innerText(), "Sign in to access");
    assert.equal(await prompt.locator(":scope > [data-side]").count(), 0);
    assert.equal(
      await signIn.evaluate(
        (button) => getComputedStyle(button).textDecorationLine,
      ),
      "underline",
    );
    await signIn.click();
    await page.waitForFunction(
      () => document.documentElement.dataset.clerkModal === "signIn",
    );
    await prompt.waitFor({ state: "detached" });

    const friends = page.getByRole("button", {
      name: "Friends list",
      exact: true,
    });
    assert.equal(
      await friends.evaluate(
        (button) => getComputedStyle(button.parentElement!).opacity,
      ),
      "0.5",
    );
    await page.evaluate(
      () => delete document.documentElement.dataset.clerkModal,
    );
    await friends.press("Enter");
    await signIn.press("Enter");
    await page.waitForFunction(
      () => document.documentElement.dataset.clerkModal === "signIn",
    );
    await prompt.waitFor({ state: "detached" });
  } finally {
    await page.close();
  }
});

void test("the mobile settings drawer blurs guest options and opens Clerk", async () => {
  const page = await browser.newPage({
    viewport: { width: 320, height: 700 },
    hasTouch: true,
  });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(`${address}/?volume`);
    const drawer = page.getByRole("dialog", { name: "Settings", exact: true });
    const settings = page.getByRole("button", { name: "Settings", exact: true });
    const signIn = drawer.getByRole("button", {
      name: "Sign in to access",
      exact: true,
    });

    await settings.tap();
    await signIn.waitFor();
    assert.equal(await signIn.innerText(), "Sign in to access");
    assert.equal(
      await signIn.evaluate((button) => getComputedStyle(button).backgroundColor),
      "rgb(184, 255, 184)",
    );
    assert.match(
      await signIn.evaluate(
        (button) =>
          getComputedStyle(button.parentElement!).backdropFilter,
      ),
      /blur\(/,
    );
    assert.equal(await drawer.locator("[inert] button").count(), 3);
    await signIn.tap();
    await page.waitForFunction(
      () => document.documentElement.dataset.clerkModal === "signIn",
    );
    await drawer.waitFor({ state: "detached" });
  } finally {
    await page.close();
  }
});

void test("the mobile settings drawer slides fully out of view", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(`${address}/?volume`);
    await page.addStyleTag({
      content: '[role="dialog"] { transition-delay: 5s !important; }',
    });
    const trigger = page.getByRole("button", { name: "Settings", exact: true });
    await trigger.click();
    const panel = page.locator('[role="dialog"][aria-labelledby]');
    await panel.waitFor();
    assert.equal(
      await panel.evaluate((element) => getComputedStyle(element).backgroundColor),
      "rgb(255, 255, 255)",
    );

    for (const state of ["open", "closed"] as const) {
      await page.waitForFunction((phase) => {
        const popup = document.querySelector(`[role="dialog"][data-${phase}]`);
        return popup?.getAnimations().some(
          (animation) => animation instanceof CSSTransition && animation.transitionProperty === "transform",
        );
      }, state);
      const frames = await panel
        .and(page.locator(`[data-${state}]`))
        .evaluate((element) => {
          const animation = element.getAnimations().find(
            (item) => item instanceof CSSTransition && item.transitionProperty === "transform",
          );
          if (!animation?.effect) throw new Error("Missing drawer transition");
          const { delay = 0, duration } = animation.effect.getTiming();
          const frames = [0, 0.5, 0.99].map((progress) => {
            animation.currentTime = delay + progress * Number(duration);
            const { top, height } = element.getBoundingClientRect();
            return { offset: window.innerHeight - top, height };
          });
          animation.finish();
          return frames;
        });

      const [offscreen, halfway, onscreen] =
        state === "open" ? frames : frames.reverse();
      assert.ok(offscreen && halfway && onscreen);
      assert.ok(
        Math.abs(offscreen.offset) <= 1,
        `Drawer did not move fully offscreen from the ${state} state`,
      );
      assert.ok(
        halfway.offset > offscreen.offset && halfway.offset < onscreen.offset,
      );
      assert.ok(Math.abs(onscreen.offset - onscreen.height) <= 1);

      if (state === "open") await page.keyboard.press("Escape");
    }

    await panel.waitFor({ state: "detached" });
    await page.waitForFunction(
      () => document.activeElement?.getAttribute("aria-label") === "Settings",
    );
  } finally {
    await page.close();
  }
});

async function assertBorderedSection(page: Page, name: string | RegExp) {
  const heading = page.getByRole("heading", { name, exact: true });
  const panel = page.getByRole("group", { name, exact: true });
  await panel.waitFor();
  const [headingBox, panelBox] = await Promise.all([
    heading.boundingBox(),
    panel.boundingBox(),
  ]);
  assert.ok(headingBox && panelBox);
  assert.equal(headingBox.x, panelBox.x);
  assert.ok(headingBox.y + headingBox.height < panelBox.y);
  const borders = await panel.evaluate((element) => {
    const style = getComputedStyle(element);
    return [
      style.borderTopWidth,
      style.borderRightWidth,
      style.borderBottomWidth,
      style.borderLeftWidth,
    ];
  });
  assert.deepEqual(borders, ["2px", "2px", "2px", "2px"]);
}

for (const [title, path] of [
  ["Create room", "/?create"],
  ["Join room", "/join"],
] as const) {
  void test(`${title} places desktop help in the header and mobile help beside Settings`, async () => {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    page.setDefaultTimeout(5000);
    try {
      await page.goto(`${address}${path}`);
      const header = page.locator("header").filter({ hasText: title });
      const help = page.getByRole("button", {
        name: "How to play",
        exact: true,
      });
      const settings = page.getByRole("button", {
        name: "Settings",
        exact: true,
      });

      for (const width of [390, 1024, 1500]) {
        const mobile = width === 390;
        await page.setViewportSize({ width, height: 844 });
        await page.waitForFunction((mobile) => {
          const visibleHelp = Array.from(
            document.querySelectorAll('button[aria-label="How to play"]'),
          ).filter((button) => button.getClientRects().length > 0);
          const visibleSettings = Array.from(
            document.querySelectorAll('button[aria-label="Settings"]'),
          ).filter((button) => button.getClientRects().length > 0);
          return (
            visibleHelp.length === 1 &&
            visibleHelp[0]!.closest("header") !== null &&
            visibleSettings.length === 1 &&
            (visibleSettings[0]!.closest("header") !== null) === mobile
          );
        }, mobile);

        const helpBox = await help.boundingBox();
        assert.ok(helpBox);
        if (path === "/join") {
          await assertBorderedSection(page, /^Public rooms/);
        }
        if (mobile) {
          const settingsBox = await settings.boundingBox();
          assert.ok(settingsBox && helpBox.x + helpBox.width < settingsBox.x);
          assert.ok(width - settingsBox.x - settingsBox.width <= 16);
          const home = await header
            .getByRole("button", { name: "Home" })
            .boundingBox();
          assert.ok(home);
          assert.equal(helpBox.y, home.y);
          assert.equal(settingsBox.y, home.y);
        } else {
          const headerBox = await header.boundingBox();
          const home = await header
            .getByRole("button", { name: "Home" })
            .boundingBox();
          assert.ok(headerBox && home);
          assert.equal(helpBox.y, home.y);
          assert.equal(
            headerBox.x + headerBox.width - helpBox.x - helpBox.width,
            8,
          );
          assert.ok(helpBox.x > home.x + home.width);
        }

        await help.click();
        const tutorial = page.getByRole("dialog", {
          name: "How to play",
          exact: true,
        });
        await tutorial
          .getByText(
            "The player who Squeaked receives an additional ten points, other players lose a point for every card left in their Squeak deck.",
            { exact: true },
          )
          .waitFor();
        const headings = tutorial.getByRole("heading", { level: 3 });
        assert.deepEqual(await headings.allTextContents(), [
          "Preparation",
          "Objective",
          "Rules",
          "Scoring",
          "Voting",
        ]);
        for (const heading of await headings.all()) {
          const layout = await heading.evaluate((element) => {
            const style = getComputedStyle(element.parentElement!);
            return [style.textAlign, style.borderWidth];
          });
          assert.deepEqual(layout, ["left", "0px"]);
        }
        await page.keyboard.press("Escape");
        await tutorial.waitFor({ state: "detached" });
        if (mobile) {
          await settings.click();
          const drawer = page.getByRole("dialog", {
            name: "Settings",
            exact: true,
          });
          await drawer.waitFor();
          await page.keyboard.press("Escape");
          await drawer.waitFor({ state: "detached" });
        }
      }
    } finally {
      await page.close();
    }
  });
}

async function clickWithPressScale(
  page: Page,
  locator: Locator,
  expectedScale: string,
) {
  await locator.hover();
  const button = await locator.elementHandle();
  await page.mouse.down();
  try {
    await page.waitForFunction(
      ({ button, expectedScale }) =>
        button.matches(":active") &&
        getComputedStyle(button).scale === expectedScale &&
        !button
          .getAnimations()
          .some((animation) => animation.playState === "running"),
      { button, expectedScale },
    );
  } finally {
    await page.mouse.up();
  }
}

void test("all room settings rows use the full panel width on mobile", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(`${address}/?create`);
    const settings = page.getByRole("group", { name: "Room settings" });
    const button = (name: string) =>
      settings.getByRole("button", { name, exact: true });
    const visibility = button("Public").locator("..");
    const roomCode = button("Copy").locator("..");
    await clickWithPressScale(page, button("Private"), "none");
    await clickWithPressScale(page, button("Public"), "none");
    const rows = [
      ["Points to win:", button("-25"), button("+25"), 16],
      [
        "Players:",
        button("Decrease player limit"),
        button("Increase player limit"),
        16,
      ],
      ["Room visibility:", visibility, visibility, 0],
      ["Room code:", roomCode.getByText(/^\d{6}$/), button("Copy"), 0],
    ] as const;

    for (const width of [390, 320, 1024, 1500]) {
      await page.setViewportSize({ width, height: 844 });
      await assertBorderedSection(page, "Room settings");
      const visibilityBox = await visibility.boundingBox();
      const roomCodeBox = await roomCode.boundingBox();
      assert.ok(visibilityBox && roomCodeBox);
      assert.equal(visibilityBox.width, roomCodeBox.width);
      assert.equal(visibilityBox.height, roomCodeBox.height);

      if (width >= 640) continue;

      const panel = await settings.boundingBox();
      assert.ok(panel && panel.x >= 0 && panel.x + panel.width <= width);
      const columnLeft = visibilityBox.x;
      const columnRight = columnLeft + visibilityBox.width;
      const rightInset = panel.x + panel.width - columnRight;
      for (const [label, firstControl, lastControl, padding] of rows) {
        const [labelBox, first, last] = await Promise.all([
          settings.getByText(label, { exact: true }).boundingBox(),
          firstControl.boundingBox(),
          lastControl.boundingBox(),
        ]);
        assert.ok(labelBox && first && last);
        assert.ok(
          columnLeft - (labelBox.x + labelBox.width) >= 16,
          `${label} should be at least 16px from the control column at ${width}px`,
        );
        assert.ok(
          Math.abs(first.x - columnLeft - padding) <= 1 &&
            Math.abs(columnRight - (last.x + last.width) - padding) <= 1,
          `${label} controls should sit ${padding}px from both column edges at ${width}px`,
        );
        const leftInset = labelBox.x - panel.x;
        assert.ok(
          Math.abs(rightInset - leftInset) <= 1,
          `${label} should use the full panel width at ${width}px`,
        );
      }
    }
  } finally {
    await page.close();
  }
});

void test("the desktop ping tooltip updates while open using round-trip time", async () => {
  const page = await browser.newPage({ viewport: { width: 1500, height: 844 } });
  page.setDefaultTimeout(8000);
  try {
    await page.goto(`${address}/?volume&in-game&ping`);
    const trigger = page.getByRole("button", { name: /^Ping: \d+ ms$/ });
    await trigger.hover();
    const tooltip = page.locator('[data-slot="tooltip-content"]');
    await tooltip.getByText(/^[1-9]\d* ms$/).waitFor();
    const firstPing = parseInt(await tooltip.innerText(), 10);
    await page.waitForFunction((firstPing) => {
      const text = document.querySelector('[data-slot="tooltip-content"]')?.textContent;
      return text && parseInt(text, 10) >= Math.max(firstPing + 100, 275);
    }, firstPing);
  } finally {
    await page.close();
  }
});

void test("mobile asset buttons open their own drawers and regain focus on close", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(`${address}/?volume&customization`);
    assert.equal(await page.getByRole("button", { name: "Customize", exact: true }).count(), 0);

    for (const [name, option] of [
      ["Customize avatar", "Cat"],
      ["Customize card front", "Antique*"],
      ["Customize card back", "Waves"],
    ]) {
      const trigger = page.getByRole("button", { name, exact: true });
      await clickWithPressScale(page, trigger, "0.97");
      const drawer = page.getByRole("dialog", { name, exact: true });
      const choice = drawer.getByRole("button", { name: option, exact: true });
      await choice.click();
      assert.equal(await choice.getAttribute("aria-pressed"), "true");
      assert.equal(await drawer.getByRole("button", { name: "Back", exact: true }).count(), 0);
      await drawer.getByRole("button", { name: "Close drawer" }).click();
      await drawer.waitFor({ state: "detached" });
      assert.ok(await trigger.evaluate((button) => document.activeElement === button));
    }
  } finally {
    await page.close();
  }
});

void test("mobile settings customize assets in the same drawer and retain draft settings", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(`${address}/?volume&account-customization`);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const drawer = page.getByRole("dialog", { name: "Settings", exact: true });
    const openedDrawer = await drawer.elementHandle();
    await drawer.getByRole("button", { name: "Settings", exact: true }).click();
    const username = drawer.getByRole("textbox", { name: "Name", exact: true });
    await username.fill("Draft name");

    const pileSwitch = drawer.getByRole("switch", {
      name: "Show Squeak Pile on left",
    });
    const notificationSwitch = drawer.getByRole("switch", {
      name: "Enable mobile notifications",
    });
    await pileSwitch.click();
    for (const toggle of [pileSwitch, notificationSwitch]) {
      const state = await toggle.evaluate(async (button) => {
        await Promise.allSettled(
          button.getAnimations().map((animation) => animation.finished),
        );
        return {
          checked: button.getAttribute("aria-checked"),
          background: getComputedStyle(button).backgroundColor,
        };
      });
      assert.deepEqual(state, {
        checked: "false",
        background: "rgb(255, 255, 255)",
      });
    }

    for (const [label, option] of [
      ["Avatar", "Cat"],
      ["Card front", "Antique*"],
      ["Card back", "Waves"],
    ] as const) {
      const trigger = drawer.getByRole("button", {
        name: `Customize ${label.toLowerCase()}`,
        exact: true,
      });
      await trigger.press("Enter");
      const heading = drawer.getByRole("heading", { name: label, exact: true });
      const back = heading
        .locator("..")
        .getByRole("button", { name: "Back", exact: true });
      assert.equal(await page.getByRole("dialog").count(), 1);
      assert.ok(
        await drawer.evaluate((element, original) => element === original, openedDrawer),
      );
      assert.ok(
        await back.evaluate((button) => document.activeElement === button),
      );

      const choice = drawer.getByRole("button", { name: option, exact: true });
      await choice.click();
      assert.equal(await choice.getAttribute("aria-pressed"), "true");
      await back.press("Enter");
      await page.waitForFunction(
        (button) => document.activeElement === button,
        await trigger.elementHandle(),
      );
      assert.equal(await username.inputValue(), "Draft name");
      assert.equal(await pileSwitch.getAttribute("aria-checked"), "false");
      assert.ok(
        await drawer.getByRole("button", { name: "Save", exact: true }).isEnabled(),
      );
    }
  } finally {
    await page.close();
  }
});

const emptyFriendsTabs = [
  [/^Friends\s*\(/, "You don't have any friends yet."],
  [/^Pending/, "No pending invites."],
] as const;

async function verifyCenteredFriendsMessage(
  page: Page,
  list: Locator | Page,
  tab: RegExp,
  emptyText: string,
) {
  const button = list.getByRole("button", { name: tab });
  const message = list.getByText(emptyText, { exact: true });
  await clickWithPressScale(page, button, "none");
  await message.waitFor();
  await page.waitForFunction(
    ({ tab, message }) => {
      const panel = tab.parentElement?.nextElementSibling;
      if (!panel) return false;
      const emptyState = message.closest("p")?.parentElement ?? message;
      const panelBounds = panel.getBoundingClientRect();
      const emptyBounds = emptyState.getBoundingClientRect();
      const topInset = emptyBounds.top - panelBounds.top;
      const bottomInset = panelBounds.bottom - emptyBounds.bottom;
      return Math.abs(topInset - bottomInset) < 2;
    },
    {
      tab: await button.elementHandle(),
      message: await message.elementHandle(),
    },
  );
}

void test("the mobile Friends list centers its empty tabs at its minimum height", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(`${address}/?volume&account-customization`);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const drawer = page.getByRole("dialog", { name: "Settings", exact: true });
    await drawer
      .getByRole("button", { name: "Friends list", exact: true })
      .click();
    const content = drawer.locator('[data-slot="drawer-content"]');

    for (const [height, expected] of [
      [844, 288],
      [480, 240],
    ] as const) {
      await page.setViewportSize({ width: 390, height });
      for (const [tab, emptyText] of emptyFriendsTabs) {
        await verifyCenteredFriendsMessage(page, drawer, tab, emptyText);
        await page.waitForFunction(
          ({ element, expected }) => element.clientHeight === expected,
          { element: await content.elementHandle(), expected },
        );
        assert.equal(
          await content.evaluate((element) => element.scrollHeight),
          expected,
        );
      }
    }
  } finally {
    await page.close();
  }
});

void test("the desktop Friends list centers both empty tabs", async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(`${address}/?volume&account-customization`);
    await page.getByRole("button", { name: "Friends list", exact: true }).click();
    for (const [tab, emptyText] of emptyFriendsTabs) {
      await verifyCenteredFriendsMessage(page, page, tab, emptyText);
    }
  } finally {
    await page.close();
  }
});

void test("the friends list exposes invite actions and keeps desktop removal confirmation clickable", async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(`${address}/?volume&account-customization&friends`);
    const toggle = page.getByRole("button", { name: "Friends list", exact: true });
    await toggle.click();
    await page.getByRole("button", { name: "Remove friend", exact: true }).click();
    await page.getByRole("button", { name: "Confirm", exact: true }).click();
    assert.equal(
      await page.locator("html").getAttribute("data-friend-action"),
      JSON.stringify({ action: "removeFriend", targetId: "sam" }),
    );
    await toggle.click();
    assert.equal(await toggle.getAttribute("aria-expanded"), "false");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const drawer = page.getByRole("dialog", { name: "Settings", exact: true });
    await drawer.getByRole("button", { name: "Friends list", exact: true }).click();
    await drawer.getByRole("button", { name: "Pending (2)" }).click();
    await drawer.getByRole("button", { name: "Accept friend invite from Taylor" }).click();
    assert.equal(
      await page.locator("html").getAttribute("data-friend-action"),
      JSON.stringify({ action: "acceptFriendInvite", targetId: "taylor" }),
    );
    assert.ok(await drawer.getByRole("button", { name: "Join room invited by Sam" }).isDisabled());
  } finally {
    await page.close();
  }
});

void test("the settings drawer animates growing and shrinking within its height cap", async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(`${address}/?volume&account-customization`);
    await page.addStyleTag({
      content: '[data-slot="drawer-content"] { transition-delay: 5s !important; }',
    });
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const drawer = page.getByRole("dialog", { name: "Settings", exact: true });
    const body = drawer.locator('[data-slot="drawer-content"]');
    const settings = drawer.getByRole("button", { name: "Settings", exact: true });
    const back = drawer.getByRole("button", { name: "Back", exact: true });

    for (const direction of ["grow", "shrink"] as const) {
      await (direction === "grow" ? settings : back).click();
      await page.waitForFunction(() =>
        document
          .querySelector('[data-slot="drawer-content"]')
          ?.getAnimations()
          .some(
            (animation) =>
              animation instanceof CSSTransition &&
              animation.transitionProperty === "height",
          ),
      );
      const { duration, frames } = await body.evaluate((element) => {
        const transition = element.getAnimations().find(
          (animation) =>
            animation instanceof CSSTransition &&
            animation.transitionProperty === "height",
        );
        if (!transition?.effect) throw new Error("Missing drawer height transition");
        const drawer = element.closest('[role="dialog"]')!;
        const { delay = 0, duration } = transition.effect.getTiming();
        const frames = [0, 0.35, 1].map((progress) => {
          transition.currentTime = delay + progress * Number(duration);
          const { height, bottom } = drawer.getBoundingClientRect();
          return { height, bottom };
        });
        transition.finish();
        return { duration, frames };
      });
      assert.equal(duration, 350);
      const [start, middle, end] =
        direction === "grow" ? frames : frames.reverse();
      assert.ok(start && middle && end);
      assert.ok(start.height < middle.height && middle.height < end.height);
      assert.ok(end.height <= 641);
      assert.ok(frames.every(({ bottom }) => Math.abs(bottom - 844) <= 1));
    }

    const collapsed = await drawer.boundingBox();
    assert.ok(collapsed);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await settings.click();
    await page.waitForFunction((collapsedHeight) => {
      const drawer = document.querySelector('[role="dialog"]');
      return drawer && drawer.getBoundingClientRect().height > collapsedHeight;
    }, collapsed.height);
    assert.equal(await body.evaluate((element) => element.getAnimations().length), 0);
  } finally {
    await page.close();
  }
});

void test("every mobile avatar and card back option has a visible black label", async () => {
  const page = await browser.newPage({
    viewport: { width: 320, height: 568 },
    reducedMotion: "reduce",
  });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(`${address}/?volume&customization`);
    const expectedLabels = {
      "Customize avatar": [
        "Rabbit", "Cat", "Dog", "Elephant", "Hen", "Koala", "Jellyfish",
        "Owl", "Squirrel",
      ],
      "Customize card back": [
        "Standard", "Waves", "Geometric", "Kaleidoscope", "Orbit", "Filigree",
        "Gingham", "Mosaic", "Green", "Teal", "Blue", "Purple", "Pink", "Red",
        "Orange", "Gold",
      ],
    };

    for (const [name, expected] of Object.entries(expectedLabels)) {
      await page.getByRole("button", { name, exact: true }).click();
      const drawer = page.getByRole("dialog", { name, exact: true });
      await drawer.waitFor();
      const labels = await drawer
        .locator("button[aria-pressed] > span")
        .evaluateAll((options) =>
          options.map((label) => ({
            text: label.textContent,
            color: getComputedStyle(label).color,
            visible: label.getBoundingClientRect().height > 1,
          })),
        );
      assert.deepEqual(
        labels,
        expected.map((text) => ({ text, color: "rgb(0, 0, 0)", visible: true })),
      );
      await drawer.getByRole("button", { name: "Close drawer" }).click();
      await drawer.waitFor({ state: "detached" });
    }
  } finally {
    await page.close();
  }
});

for (const entry of ["lobby", "settings"] as const) {
  void test(`the mobile Card back pane scrolls by touch from ${entry}`, async () => {
    const page = await browser.newPage({
      viewport: { width: 320, height: 568 },
      hasTouch: true,
      isMobile: true,
    });
    page.setDefaultTimeout(5000);
    try {
      const accountSettings = entry === "settings";
      await page.goto(
        `${address}/?volume&${accountSettings ? "account-customization" : "customization"}`,
      );
      if (accountSettings) {
        await page.getByRole("button", { name: "Settings", exact: true }).tap();
        await page.getByRole("dialog", { name: "Settings", exact: true })
          .getByRole("button", { name: "Settings", exact: true }).tap();
      }
      const trigger = page.getByRole("button", {
        name: "Customize card back",
        exact: true,
      });
      await trigger.scrollIntoViewIfNeeded();
      const box = await trigger.boundingBox();
      assert.ok(box);
      const touch = await page.context().newCDPSession(page);
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }],
      });
      await page.waitForFunction(
        (button) => getComputedStyle(button).filter === "brightness(0.75)",
        await trigger.elementHandle(),
      );
      await touch.send("Input.dispatchTouchEvent", {
        type: "touchCancel",
        touchPoints: [],
      });
      await page.waitForFunction(
        (button) => getComputedStyle(button).filter === "none",
        await trigger.elementHandle(),
      );
      await trigger.tap();
      const drawer = page.getByRole("dialog", {
        name: accountSettings ? "Settings" : "Customize card back",
        exact: true,
      });
      await drawer
        .getByRole("button", { name: "Standard", exact: true })
        .scrollIntoViewIfNeeded();
      assert.ok(
        await drawer.evaluate(
          (element) =>
            element.getBoundingClientRect().height <= window.innerHeight * 0.8 + 1,
        ),
      );

      const drag = async (x: number, y: number, distance: number) => {
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchStart",
          touchPoints: [{ x, y }],
        });
        for (let step = 1; step <= 6; step++) {
          await touch.send("Input.dispatchTouchEvent", {
            type: "touchMove",
            touchPoints: [{ x, y: y + Math.round((step * distance) / 6) }],
          });
        }
        await touch.send("Input.dispatchTouchEvent", {
          type: "touchEnd",
          touchPoints: [],
        });
      };

      const body = drawer.locator('[data-slot="drawer-content"]');
      const bodyBox = await body.boundingBox();
      assert.ok(bodyBox);
      const x = Math.round(bodyBox.x + bodyBox.width / 2);
      const scrollPicker = async (y: number, distance: number) => {
        const start = await body.evaluate((element) => element.scrollTop);
        await drag(x, y, distance);
        const bodyHandle = await body.elementHandle();
        await page.waitForFunction(
          ({ element, start, distance }) =>
            (element.scrollTop - start) * Math.sign(-distance) > 30,
          { element: bodyHandle, start, distance },
        );
        await body.evaluate(async (element) => {
          let previous = element.scrollTop;
          for (
            let frame = 0, stableFrames = 0;
            frame < 120 && stableFrames < 5;
            frame++
          ) {
            await new Promise(requestAnimationFrame);
            stableFrames = previous === element.scrollTop ? stableFrames + 1 : 0;
            previous = element.scrollTop;
          }
        });
      };

      // Locator taps scroll their target into view, so verify that a real
      // swipe brings the last option onscreen before tapping it.
      const bottomY = Math.round(bodyBox.y + bodyBox.height - 48);
      await scrollPicker(bottomY, -340);
      const gold = drawer.getByRole("button", { name: "Gold card back", exact: true });
      const isGoldOnscreen = () =>
        gold.evaluate((element) => element.getBoundingClientRect().bottom <= window.innerHeight);
      if (!(await isGoldOnscreen())) {
        await scrollPicker(bottomY, -160);
      }
      assert.ok(await isGoldOnscreen());
      await gold.tap();
      // Chromium can consume the first tap to stop momentum scrolling.
      if (await gold.getAttribute("aria-pressed") === "false") await gold.tap();
      await gold.and(page.locator('[aria-pressed="true"]')).waitFor();

      await scrollPicker(Math.round(bodyBox.y + 65), 180);

      const handle = drawer.getByRole("button", { name: "Close drawer" });
      const handleBox = await handle.boundingBox();
      assert.ok(handleBox);
      await drag(x, Math.round(handleBox.y + handleBox.height / 2), 300);
      await drawer.waitFor({ state: "detached" });
    } finally {
      await page.close();
    }
  });
}

void test("desktop customization opens as an anchored popover", async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(5000);
  try {
    await page.goto(`${address}/?volume&customization-popover`);
    const trigger = page.getByRole("button", { name: "Customize card front" });
    await clickWithPressScale(page, trigger, "0.97");
    const popover = page.getByRole("dialog", { name: "Customize card front" });
    const option = popover.getByRole("button", { name: "Antique*" });
    await option.click();
    assert.equal(await option.getAttribute("aria-pressed"), "true");
    const [anchor, popup] = await Promise.all([trigger.boundingBox(), popover.boundingBox()]);
    assert.ok(anchor && popup && popup.y >= anchor.y + anchor.height);
    await page.keyboard.press("Escape");
    await popover.waitFor({ state: "detached" });
    assert.ok(await trigger.evaluate((button) => document.activeElement === button));
  } finally {
    await page.close();
  }
});

void test("the desktop volume panel reveals a stationary slider and keeps its preference on mobile", async () => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(5000);
  try {
    await page.addInitScript(() => {
      if (localStorage.getItem("squeak-volume") === null) {
        localStorage.setItem("squeak-volume", "100");
      }
      window.AudioContext = class extends AudioContext {
        override createGain() {
          const node = super.createGain();
          const setValueAtTime = node.gain.setValueAtTime.bind(node.gain);
          node.gain.setValueAtTime = (value, time) => {
            document.documentElement.dataset.testGain = String(value);
            return setValueAtTime(value, time);
          };
          return node;
        }
      };
    });
    await page.goto(`${address}/?volume`);
    await page.getByRole("button", { name: "Enable audio" }).click();

    const slider = page.getByRole("slider", { name: "Volume slider" });
    const track = slider.locator("xpath=..");
    const panel = slider.locator("xpath=../../..");
    const trigger = panel.locator("xpath=..");
    await panel.evaluate((element) => (element.style.transitionDuration = "2s"));
    await trigger.hover();

    const frames = await panel.evaluate((element) => {
      const thumb = element.querySelector('[role="slider"]')!;
      const icon = element.querySelector("svg")!;
      const transition = element.getAnimations().find(
        (animation): animation is CSSTransition =>
          animation instanceof CSSTransition && animation.transitionProperty === "width",
      );
      if (!transition) throw new Error("Volume panel did not animate its width");

      const frames = [0, 1000, 2000].map((time) => {
        transition.currentTime = time;
        return {
          width: element.getBoundingClientRect().width,
          track: thumb.parentElement!.getBoundingClientRect().width,
          thumb: thumb.getBoundingClientRect().left,
          icon: icon.getBoundingClientRect().left,
        };
      });
      transition.finish();
      return frames;
    });
    assert.equal(frames[0]!.width, 44);
    assert.ok(frames[1]!.width > 44 && frames[1]!.width < frames[2]!.width);
    assert.equal(frames[2]!.width, 244);
    for (const frame of frames) {
      assert.equal(frame.track, frames[0]!.track);
      assert.equal(frame.thumb, frames[0]!.thumb);
      assert.equal(frame.icon, frames[0]!.icon);
    }

    await slider.press("ArrowLeft");
    assert.equal(await slider.getAttribute("aria-valuenow"), "99");
    await track.click({ position: { x: 72, y: 12 } });
    assert.equal(await slider.getAttribute("aria-valuenow"), "50");
    await page.waitForFunction(() => document.documentElement.dataset.testGain === "0.25");

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForFunction(() => document.documentElement.dataset.testGain === "0.5");
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByText("Made by").waitFor();
    assert.equal(await slider.count(), 0);
    assert.equal(await page.evaluate(() => localStorage.getItem("squeak-volume")), "50");

    await page.setViewportSize({ width: 1280, height: 800 });
    await page.waitForFunction(() => document.documentElement.dataset.testGain === "0.25");
    assert.equal(await slider.getAttribute("aria-valuenow"), "50");

    await page.setViewportSize({ width: 390, height: 640 });
    await page.goto(`${address}/?volume&in-game`);
    await page.getByRole("button", { name: "Enable audio" }).click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByText("Voting", { exact: true }).waitFor();
    assert.equal(await slider.count(), 0);
    await page.waitForFunction(() => document.documentElement.dataset.testGain === "0.5");
  } finally {
    await page.close();
  }
});

function makeGame(seats: number, currentRound = 1): IGameMetadata {
  const players: IGameMetadata["players"] = {};
  for (let index = 0; index < seats; index++) {
    const deck = createDeck().filter(
      (card) =>
        card.value !== openingAce.value || card.suit !== openingAce.suit,
    );
    const squeakDeck = deck.splice(0, 13);
    deck.push(openingAce);
    players[index === 0 ? "host" : `guest${index}`] = {
      deck,
      squeakDeck,
      hand: [],
      squeakHand: [[], [], [], []],
      totalPoints: 0,
      rankInRoom: -1,
    };
  }
  return {
    players,
    currentRound,
    playerIDsThatLeftMidgame: [],
    board: Array.from({ length: 4 }, () => Array<null>(5).fill(null)),
  };
}

function sendSnapshot(roomCode: string) {
  const game = gameData[roomCode]!;
  const playerIDs = Object.keys(game.players);
  const players: IRoomPlayersMetadata = Object.fromEntries(
    playerIDs.map((id) => [
      id,
      {
        username: id,
        avatarPath: "/avatars/rabbit.svg",
        color: "oklch(64.45% 0.183 344.51)",
        cardBackVariant: "Standard",
        deckHueRotation: 0,
      },
    ]),
  );
  const snapshot = {
    gameData: game,
    players,
    roomConfig: {
      code: roomCode,
      hostUserID: "host",
      hostUsername: "host",
      playersInRoom: playerIDs.length,
      maxPlayers: playerIDs.length,
      playerIDsInRoom: playerIDs,
      pointsToWin: 100,
      isPublic: false,
      gameStarted: true,
    },
  };
  tableClients.get(roomCode)!.emit("fixtureSnapshot", snapshot);
  return snapshot;
}

async function openTable(
  seats: number,
  viewport: { width: number; height: number },
  options?: { hasTouch?: boolean; inGameControls?: boolean; resume?: boolean },
) {
  const roomCode = `GAME${++nextRoom}`;
  gameData[roomCode] = makeGame(seats);
  const page = await browser.newPage({ viewport, hasTouch: options?.hasTouch });
  page.setDefaultTimeout(5000);
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  const connected = new Promise<Socket>((resolve) =>
    roomReady.set(roomCode, resolve),
  );
  const scriptError = page.waitForEvent("pageerror").then((error) => {
    throw error;
  });
  const params = new URLSearchParams({ room: roomCode });
  if (options?.hasTouch !== undefined) params.set("lobby", "");
  if (options?.inGameControls) params.set("in-game", "");
  if (options?.resume) params.set("resume", "");
  const [, socket] = await Promise.all([
    page.goto(`${address}/?${params}`),
    Promise.race([connected, scriptError]),
  ]);
  roomReady.delete(roomCode);
  sendSnapshot(roomCode);
  await page.getByTestId("waiting-for-table").waitFor({ state: "attached" });
  const mount = async () => {
    socket.emit("fixtureMountTable");
    await page.locator("#hostdeck img").first().waitFor({ state: "visible" });
  };
  return {
    roomCode,
    page,
    errors,
    mount,
    close: async () => {
      await page.close();
      tableClients.delete(roomCode);
      delete gameData[roomCode];
      assert.deepEqual(errors, []);
    },
  };
}

void test("game sounds resume and recover from a stalled audio clock after returning to the page", async () => {
  const table = await openTable(4, { width: 390, height: 844 });
  try {
    const { page, roomCode } = table;
    const nextCard = { value: "2", suit: "H" };
    gameData[roomCode]!.players.guest1!.hand.push(nextCard, openingAce);
    sendSnapshot(roomCode);
    await table.mount();

    let moveSoundRequests = 0;
    page.on("request", (request) => {
      if (request.url().endsWith("/sounds/card-slide.wav")) {
        moveSoundRequests++;
      }
    });
    await page.evaluate(() => {
      const { dataset } = document.documentElement;
      const contexts: AudioContext[] = [];
      Object.defineProperty(document, "hidden", {
        get() {
          return dataset.testAudioHidden === "true";
        },
      });
      document.addEventListener("visibilitychange", () => {
        if (document.hidden && dataset.testAudioMode === "suspend") {
          void contexts.at(-1)?.suspend().then(() => {
            dataset.testAudioSuspended = "true";
          });
        }
      });
      window.AudioContext = class extends AudioContext {
        readonly id = Number(dataset.testAudioContexts ?? "0") + 1;

        constructor() {
          super();
          dataset.testAudioContexts = String(this.id);
          contexts.push(this);
        }

        override get currentTime() {
          return this.id === 1 && dataset.testAudioMode === "stalled"
            ? 0
            : super.currentTime;
        }

        override resume() {
          return super.resume().then(() => {
            dataset.testAudioResumed = String(this.id);
          });
        }

        override close() {
          return super.close().then(() => {
            dataset.testAudioClosed = String(this.id);
          });
        }

        override createBufferSource() {
          const source = super.createBufferSource();
          const start = source.start.bind(source);
          source.start = (...args) => {
            start(...args);
            if (source.buffer) dataset.testAudioPlayed = String(this.id);
          };
          return source;
        }
      };
    });

    const html = page.locator("html");
    assert.equal(await html.getAttribute("data-test-audio-contexts"), null);
    await page.mouse.click(1, 1);
    await page.locator('[data-remote-sound-ready="true"]').waitFor();

    async function setPageVisibility(
      hidden: boolean,
      mode: "suspend" | "stalled",
    ) {
      await page.evaluate(
        ({ hidden, mode }) => {
          const { dataset } = document.documentElement;
          dataset.testAudioHidden = String(hidden);
          dataset.testAudioMode = mode;
          document.dispatchEvent(new Event("visibilitychange"));
        },
        { hidden, mode },
      );
    }

    function play(card: typeof openingAce) {
      assert.equal(
        handToBoard({
          io,
          gameData,
          miscRoomData: {},
          roomCode,
          playerID: "guest1",
          card,
          boardEndLocation: { row: 0, col: 0 },
        }),
        true,
      );
    }

    await setPageVisibility(true, "suspend");
    await page.locator('html[data-test-audio-suspended="true"]').waitFor();
    await setPageVisibility(false, "suspend");
    await page.locator('html[data-test-audio-resumed="1"]').waitFor();
    play(openingAce);
    await page.locator('html[data-test-audio-played="1"]').waitFor();

    await setPageVisibility(true, "stalled");
    await setPageVisibility(false, "stalled");
    await page.locator('html[data-test-audio-closed="1"]').waitFor();
    play(nextCard);
    await page.locator('html[data-test-audio-played="2"]').waitFor();
    assert.equal(await html.getAttribute("data-test-audio-contexts"), "2");
    assert.equal(moveSoundRequests, 1);
  } finally {
    await table.close();
  }
});

void test("mobile settings stay reachable and board cards keep their original size", async () => {
  const table = await openTable(
    5,
    { width: 320, height: 568 },
    { inGameControls: true },
  );
  try {
    const { page, roomCode } = table;
    const game = gameData[roomCode]!;
    game.board[0]![0] = { value: "A", suit: "C" };
    game.board[3]![4] = { value: "A", suit: "S" };
    game.players.host!.squeakHand[0] = [openingAce];
    sendSnapshot(roomCode);
    await table.mount();
    const settings = page.getByRole("button", { name: "Settings", exact: true });
    const boardRegion = page.getByRole("region", { name: "Game board" });
    const playerPanel = page.locator("#playerContainer > div");
    const firstCard = page.locator("#cell00 img");
    const lastCard = page.locator("#cell34 img");

    for (const [width, height, placement] of [
      [320, 568, "bottom"],
      [320, 667, "bottom"],
      [390, 667, "bottom"],
      [844, 390, "bottom"],
      [390, 705, "bottom"],
      [390, 706, "top"],
      [500, 900, "top"],
    ] as const) {
      await page.setViewportSize({ width, height });
      await playerPanel.evaluate(async (panel) => {
        await Promise.allSettled(
          panel.getAnimations().map(({ finished }) => finished),
        );
      });
      const [board, panel, button, icon] = await Promise.all([
        boardRegion.boundingBox(),
        playerPanel.boundingBox(),
        settings.boundingBox(),
        settings.locator("svg").boundingBox(),
      ]);
      assert.ok(board && panel && button && icon);
      assert.equal(panel.x, 12);
      assert.equal(panel.x + panel.width, width - 12);
      assert.equal(board.y, placement === "top" ? 48 : 8);
      assert.ok(
        Math.abs(panel.y - board.y - board.height - (height >= 667 ? 16 : 8)) < 1,
      );
      assert.ok(panel.y + panel.height <= height);

      for (const card of [firstCard, lastCard]) {
        const bounds = await card.boundingBox();
        assert.ok(bounds);
        assert.equal(bounds.width, height >= 667 ? 54 : 50);
        assert.equal(bounds.height, height >= 667 ? 70 : 65);
      }

      const scrollable = await boardRegion.evaluate((element) => ({
        horizontal: element.scrollWidth > element.clientWidth,
        vertical: element.scrollHeight > element.clientHeight,
      }));
      assert.deepEqual(scrollable, {
        horizontal: false,
        vertical: height === 390,
      });
      if (scrollable.vertical) {
        await page.mouse.move(
          board.x + board.width / 2,
          board.y + board.height / 2,
        );
        await page.mouse.wheel(0, 500);
        await page.waitForFunction(() => {
          const board = document.getElementById("board");
          return (
            board && board.scrollTop >= board.scrollHeight - board.clientHeight - 1
          );
        });
        const last = await lastCard.boundingBox();
        assert.ok(
          last && last.y + last.height <= board.y + board.height,
          `The last card should be visible after scrolling. Board ${JSON.stringify(board)} card ${JSON.stringify(last)}`,
        );
        await dragStackToCell(page, 0, "33");
        await expectPile(page, "cell33", ["AH card"]);
      }

      if (placement === "bottom") {
        assert.ok(panel.x + panel.width - button.x - button.width <= 8);
        assert.ok(panel.y + panel.height - button.y - button.height <= 8);
        assert.ok(button.x + button.width <= panel.x + panel.width);
        assert.ok(button.y + button.height <= panel.y + panel.height);
      } else {
        assert.ok(
          Math.abs(width - button.x - button.width - 12) < 1,
          `Settings should be at the top right at ${width}×${height}. Got ${JSON.stringify(button)}`,
        );
        assert.ok(icon.y >= 8, `The settings icon is too close to the top`);
        assert.ok(board.y - icon.y - icon.height >= 8);
      }

      await settings.click();
      await page.getByText("Voting", { exact: true }).waitFor();
      const players = page.getByRole("button", { name: "Players", exact: true });
      assert.equal(await players.getAttribute("aria-expanded"), "false");
      await players.press("Enter");
      assert.equal(await players.getAttribute("aria-expanded"), "true");
      assert.equal(await players.evaluate((element) => getComputedStyle(element).filter), "none");
      await players.press("Enter");
      assert.equal(await players.getAttribute("aria-expanded"), "false");
      await page.keyboard.press("Escape");
      await page.waitForFunction(
        () => document.activeElement?.getAttribute("aria-label") === "Settings",
      );
    }

    await page.setViewportSize({ width: 390, height: 667 });
    const client = tableClients.get(roomCode)!;
    const vote = { voteType: "rotateDecks", currentVotes: ["agree"] };
    client.emit("voteHasBeenCast", { ...vote, voteIsFinished: false });
    const decline = page.getByRole("button", { name: "No", exact: true });
    await decline.waitFor();
    assert.equal((await boardRegion.boundingBox())?.y, 8);
    await decline.click();

    const preview = page.locator("[data-mobile-voting-preview]");
    await preview.waitFor();
    const [voteBounds, boardBounds] = await Promise.all([
      preview.boundingBox(),
      boardRegion.boundingBox(),
    ]);
    assert.ok(voteBounds && boardBounds);
    assert.ok(voteBounds.y + voteBounds.height < boardBounds.y);
    await page.waitForFunction(() => {
      const opponentCards = document.querySelectorAll(
        "#guest1container img, #guest4container img",
      );
      return (
        opponentCards.length > 0 &&
        Array.from(opponentCards).every(
          (card) => card.getBoundingClientRect().bottom <= 0,
        )
      );
    });

    client.emit("voteHasBeenCast", { ...vote, voteIsFinished: true });
    await preview.waitFor({ state: "detached" });
    assert.equal((await boardRegion.boundingBox())?.y, 8);
  } finally {
    await table.close();
  }
});

void test("the ready buzzer glows, travels into its base, and stops on the scoreboard", async () => {
  for (const hasTouch of [true, false]) {
    const viewport = hasTouch
      ? { width: 390, height: 844 }
      : { width: 1600, height: 900 };
    const table = await openTable(2, viewport, { hasTouch });

    try {
      const { page, roomCode } = table;
      gameData[roomCode]!.players.host!.squeakDeck = [];
      sendSnapshot(roomCode);
      await table.mount();

      const buzzer = page.locator("#hostBuzzer");
      const button = buzzer.getByRole("button", { name: "Squeak" });
      const cap = buzzer.locator("img").last();
      const glow = () =>
        buzzer.evaluate((element) => ({
          opacity: getComputedStyle(element).opacity,
          animation: getComputedStyle(element, "::before").animationName,
        }));

      const ready = await glow();
      assert.equal(ready.opacity, "1");
      assert.notEqual(ready.animation, "none");

      const client = tableClients.get(roomCode)!;
      if (!hasTouch) {
        await buzzer.evaluate(async (element) => {
          await Promise.allSettled(
            element
              .getAnimations()
              .filter((animation) => animation.effect?.getTiming().iterations === 1)
              .map((animation) => animation.finished),
          );
        });
        const baseBounds = await buzzer.locator("img").first().boundingBox();
        const faceBounds = await cap.boundingBox();
        assert.ok(baseBounds && faceBounds);
        const clip = {
          ...baseBounds,
          y: faceBounds.y,
          height: baseBounds.y + baseBounds.height - faceBounds.y,
        };
        const readVisibleCap = async () => {
          const { data, info } = await sharp(await page.screenshot({ clip }))
            .removeAlpha()
            .raw()
            .toBuffer({ resolveWithObject: true });
          const rows = new Set<number>();
          for (let offset = 0; offset < data.length; offset += info.channels) {
            const red = data[offset] ?? 0;
            const green = data[offset + 1] ?? 0;
            const blue = data[offset + 2] ?? 0;
            if (red > 100 && red > green + 60 && red > blue + 60) {
              rows.add(Math.floor(offset / info.channels / info.width));
            }
          }
          assert.ok(rows.size > 0);
          return { height: rows.size, bottom: Math.max(...rows) };
        };
        const rest = await readVisibleCap();
        await button.focus();
        await page.keyboard.down("Space");
        await page.waitForFunction((element) => {
          const style = getComputedStyle(element);
          const stroke = Number.parseFloat(style.getPropertyValue("--stroke"));
          const transform = new DOMMatrixReadOnly(style.transform);
          return (
            transform.m42 >= stroke - 0.1 &&
            transform.m11 === 1 &&
            transform.m22 === 1
          );
        }, await cap.elementHandle());
        const pressed = await readVisibleCap();
        assert.ok(pressed.height < rest.height * 0.75);
        assert.ok(Math.abs(pressed.bottom - rest.bottom) <= 2);
      }

      const roundOver = once(client, "roundOver", {
        signal: AbortSignal.timeout(5000),
      });
      if (hasTouch) {
        await button.tap();
      } else {
        await page.keyboard.up("Space");
      }
      assert.deepEqual(await roundOver, [
        { playerWhoSqueakedID: "host", roomCode },
      ]);

      client.emit("fixtureScoreboard", {
        roundWinnerID: "host",
        gameWinnerID: null,
        playerRoundDetails: {},
      } satisfies IScoreboardMetadata);
      await page.getByRole("dialog", { name: "Round over!" }).waitFor();
      assert.equal(await buzzer.locator("button").isDisabled(), true);
      assert.deepEqual(await glow(), { opacity: "1", animation: "none" });
      await page.waitForFunction((element) => {
        return (
          new DOMMatrixReadOnly(getComputedStyle(element).transform).m42 === 0
        );
      }, await cap.elementHandle());
    } finally {
      await table.close();
    }
  }
});

void test("squeak pulses follow the buzzer or a visible edge and use the squeaker's color", async () => {
  const cases = [
    { width: 390, height: 844, squeaker: "guest2", origin: "left" },
    { width: 390, height: 640, squeaker: "host", origin: "buzzer" },
    { width: 1280, height: 800, squeaker: "guest1", origin: "buzzer" },
    { width: 1600, height: 900, squeaker: "guest5", origin: "top" },
  ];
  for (const { width, height, squeaker, origin } of cases) {
    const table = await openTable(6, { width, height });
    try {
      const makeReady = gameData[table.roomCode]!.players[squeaker]!;
      makeReady.squeakDeck = [];
      const snapshot = sendSnapshot(table.roomCode);
      snapshot.players[squeaker]!.color = "#1256ab";
      const socket = tableClients.get(table.roomCode)!;
      socket.emit("fixtureSnapshot", snapshot);
      await table.mount();

      socket.emit("scoreboardMetadata", {
        playSqueakSound: true,
        playerWhoSqueakedID: squeaker,
        roundWinnerID: "guest3",
        gameWinnerID: null,
        playerRoundDetails: {},
      });
      const pulse = table.page.locator(`[data-squeak-pulse="${squeaker}"]`);
      const actual = await pulse.evaluate(async (element, buzzerID) => {
        const start = element.getBoundingClientRect().width;
        while (element.isConnected && element.getBoundingClientRect().width < 200) {
          await new Promise(requestAnimationFrame);
        }
        const circle = element.getBoundingClientRect();
        const buzzer = document.getElementById(buzzerID)?.getBoundingClientRect();
        return {
          start,
          diameter: circle.width,
          centerX: circle.left + circle.width / 2,
          centerY: circle.top + circle.height / 2,
          buzzerX: buzzer && buzzer.left + buzzer.width / 2,
          buzzerY: buzzer && buzzer.top + buzzer.height / 2,
          opacity: Number(getComputedStyle(element).opacity),
          color: getComputedStyle(element).backgroundColor,
        };
      }, `${squeaker}Buzzer`);

      assert.ok(actual.diameter > actual.start && actual.diameter >= 200);
      assert.ok(actual.opacity > 0.25, JSON.stringify(actual));
      assert.equal(actual.color, "rgb(18, 86, 171)");
      if (origin === "buzzer") {
        assert.ok(Math.abs(actual.centerX - actual.buzzerX!) < 2);
        assert.ok(Math.abs(actual.centerY - actual.buzzerY!) < 2);
      } else if (origin === "left") {
        assert.ok(actual.centerX < 0 && actual.centerX + actual.diameter / 2 > 0);
      } else {
        assert.ok(actual.centerY < 0 && actual.centerY + actual.diameter / 2 > 0);
      }
      await pulse.waitFor({ state: "detached" });
    } finally {
      await table.close();
    }
  }
});

void test("kick confirmation uses the same button for mouse and touch", async () => {
  for (const hasTouch of [false, true]) {
    const viewport = hasTouch
      ? { width: 390, height: 844 }
      : { width: 1600, height: 900 };
    const table = await openTable(2, viewport, { hasTouch });
    try {
      const { page, roomCode } = table;
      const socket = tableClients.get(roomCode)!;
      const requests: unknown[] = [];
      socket.on("leaveRoom", (payload: unknown) => requests.push(payload));
      const kickButton = page.getByRole("button", { name: "Kick player" });
      const confirmButton = page.getByRole("button", { name: "Confirm kick" });
      const tooltip = page.locator('[data-slot="tooltip-content"]');
      await kickButton.waitFor();
      await page.waitForFunction(
        (trigger) => {
          const avatar =
            trigger.parentElement?.parentElement?.querySelector("img");
          if (!avatar) return false;
          const anchor = trigger.getBoundingClientRect();
          const bounds = avatar.getBoundingClientRect();
          return (
            Math.abs(anchor.left + anchor.width / 2 - bounds.right) < 2 &&
            Math.abs(anchor.top - bounds.top + 12) < 2
          );
        },
        await kickButton.elementHandle(),
      );

      if (hasTouch) {
        await kickButton.tap();
      } else {
        await kickButton.hover();
        await tooltip.getByText("Kick player").waitFor({ timeout: 350 });
        const trigger = await kickButton.elementHandle();
        const hoverBackground = "oklch(0.505 0.213 27.518)";
        const pressedBackground = "oklch(0.444 0.177 26.899)";
        const expectTriggerStyle = (backgroundColor: string) =>
          page.waitForFunction(
            ({ trigger, backgroundColor }) => {
              const style = getComputedStyle(trigger);
              return (
                style.backgroundColor === backgroundColor &&
                style.color === "rgb(255, 255, 255)" &&
                style.borderTopColor === "rgba(0, 0, 0, 0)" &&
                style.scale === "none"
              );
            },
            { trigger, backgroundColor },
          );

        await expectTriggerStyle(hoverBackground);
        const anchor = await kickButton.boundingBox();
        await page.mouse.down();
        await expectTriggerStyle(pressedBackground);
        assert.deepEqual(await kickButton.boundingBox(), anchor);
        const hintWidth = await tooltip.evaluate(
          (popup: HTMLElement) => popup.offsetWidth,
        );
        const crossfade = page.waitForFunction(() => {
          const popup = document.querySelector(
            '[data-slot="tooltip-content"]',
          );
          if (!popup) return false;

          const labels = Array.from(popup.querySelectorAll("span"));
          const hint = labels.find(
            (label) => label.textContent === "Kick player",
          );
          const confirm = labels.find(
            (label) => label.textContent === "Confirm?",
          );
          if (!hint || !confirm?.parentElement) return false;

          const width = confirm.parentElement.getBoundingClientRect().width;
          return (
            width < hint.offsetWidth &&
            width > confirm.offsetWidth &&
            [hint, confirm].every((label) => {
              const opacity = Number(getComputedStyle(label).opacity);
              return opacity > 0 && opacity < 1;
            })
          );
        });
        await Promise.all([crossfade, page.mouse.up()]);
        await expectTriggerStyle(hoverBackground);
        await tooltip.getByText("Kick player").waitFor({ state: "detached" });
        const confirmWidth = await tooltip.evaluate(
          (popup: HTMLElement) => popup.offsetWidth,
        );
        assert.ok(confirmWidth < hintWidth);
      }
      await tooltip.getByText("Confirm?", { exact: true }).waitFor();
      assert.equal(requests.length, 0);

      await page.addStyleTag({
        content: '[data-slot="tooltip-content"] { transition-duration: 500ms }',
      });
      if (hasTouch) await page.touchscreen.tap(8, 200);
      else await page.keyboard.press("Escape");
      await kickButton.waitFor();
      const closingTooltip = page.locator(
        '[data-slot="tooltip-content"][data-ending-style]',
      );
      assert.equal(await closingTooltip.textContent(), "Confirm?");
      await tooltip.waitFor({ state: "hidden" });

      await (hasTouch ? kickButton.tap() : kickButton.click());
      await tooltip.getByText("Confirm?", { exact: true }).waitFor();
      assert.equal(requests.length, 0);

      const request = once(socket, "leaveRoom", {
        signal: AbortSignal.timeout(5000),
      });
      await (hasTouch ? confirmButton.tap() : confirmButton.click());
      await request;
      assert.deepEqual(requests, [
        { playerID: "guest1", roomCode, playerWasKicked: true },
      ]);
    } finally {
      await table.close();
    }
  }
});

function deal(
  roomCode: string,
  playerIDs = Object.keys(gameData[roomCode]!.players),
) {
  for (let index = 0; index < 4; index++) {
    for (const playerID of playerIDs) {
      drawInitialSqueakStackCardFromDeck({
        io,
        roomCode,
        playerID,
        gameData,
        indexToDrawTo: index,
      });
    }
  }
}

async function expectPile(page: Page, id: string, faces: string[], backs = 0) {
  await page.waitForFunction(
    ({ id, faces, backs }) => {
      const element = document.getElementById(id);
      if (!element) return false;
      const images = Array.from(element.querySelectorAll("img"));
      const actual = images
        .filter((image) => image.alt !== "Back of card")
        .map((image) => image.alt);
      return (
        JSON.stringify(actual) === JSON.stringify(faces) &&
        images.length - actual.length === backs &&
        images.every((image) => {
          if (!image.complete || !image.naturalWidth || !image.currentSrc)
            return false;
          const path = new URL(image.currentSrc).pathname;
          return image.alt === "Back of card"
            ? path.includes("/cards/Backs/")
            : path.endsWith(`/${image.alt.replace(" card", "")}.webp`);
        })
      );
    },
    { id, faces, backs },
    { polling: 50, timeout: 5000 },
  );
}

async function expectOpeningPiles(page: Page, game: IGameMetadata, id: string) {
  const player = game.players[id]!;
  for (const [index, stack] of player.squeakHand.entries()) {
    assert.equal(stack.length, 1);
    const card = stack[0]!;
    await expectPile(page, `${id}squeakHand${index}`, [
      `${card.value}${card.suit} card`,
    ]);
    await page
      .locator(`#${id}squeakHand${index} img`)
      .waitFor({ state: "visible" });
  }
  // Both the main deck and the Squeak deck are face-down. The main deck also renders two back layers.
  await expectPile(page, `${id}deck`, [], 37);
  await expectPile(page, `${id}squeakDeck`, [], 13);
  await expectPile(page, `${id}hand`, []);
}

for (const [seats, viewport] of [
  [2, { width: 390, height: 760 }],
  [5, { width: 1600, height: 900 }],
  [8, { width: 390, height: 760 }],
] as const) {
  void test(
    `${seats} seats deal four face-up stacks and leave both decks face-down`,
    { timeout: 15_000 },
    async () => {
      const table = await openTable(seats, viewport);
      try {
        await table.mount();
        await expectPile(table.page, "hostdeck", [], 41);
        await expectPile(table.page, "hostsqueakDeck", [], 13);
        deal(table.roomCode);
        await expectOpeningPiles(table.page, gameData[table.roomCode]!, "host");
        const visibleIDs = Object.keys(gameData[table.roomCode]!.players).slice(
          1,
          5,
        );
        for (const playerID of visibleIDs) {
          const card =
            gameData[table.roomCode]!.players[playerID]!.squeakHand[0]![0]!;
          await expectPile(table.page, `${playerID}squeakHand0`, [
            `${card.value}${card.suit} card`,
          ]);
        }
        assert.equal(await table.page.locator("#guest5deck").count(), 0);
      } finally {
        await table.close();
      }
    },
  );
}

async function openLobbyServer() {
  const server: HttpServer & { io?: Server } = createServer(
    (request, response) => {
      const url = new URL(request.url ?? "/", "http://localhost");
      if (url.pathname === "/api/socket") {
        socketHandler(request as NextApiRequest, response as NextApiResponse);
      } else if (url.pathname === "/fixture-room") {
        void roomCaller
          .findRoomByCode({
            roomCode: url.searchParams.get("roomCode") ?? "",
            playerID: url.searchParams.get("playerID") ?? undefined,
          })
          .then((room) => {
            response.setHeader("Content-Type", "application/json");
            response.end(JSON.stringify(room ?? null));
          })
          .catch((error: unknown) => {
            console.error(error);
            response.writeHead(500).end();
          });
      } else {
        serveFixture(request, response);
      }
    },
  );
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const bound = server.address();
  assert.ok(bound && typeof bound === "object");
  return {
    server,
    address: `http://127.0.0.1:${bound.port}`,
    close: async (roomCode?: string) => {
      if (roomCode) {
        removeRoomState(roomCode);
        storedRooms.delete(roomCode);
      }
      if (server.io) await server.io.close();
      else server.close();
    },
  };
}

async function expectCountdown(row: Locator) {
  const wheel = await row.locator(":scope > div").elementHandle();
  for (const digit of ["3", "2", "1"]) {
    await row.page().waitForFunction(
      ({ wheel, digit }) => {
        const digits = wheel.querySelectorAll('div[aria-hidden="true"] > span');
        const number = [...digits].find((span) => span.textContent === digit);
        return (
          number &&
          Number(getComputedStyle(wheel.parentElement!).opacity) > 0.6 &&
          Math.abs(
            new DOMMatrixReadOnly(getComputedStyle(number).transform).m42,
          ) < 2
        );
      },
      { wheel, digit },
    );
  }
}

void test(
  "lobby rosters animate their height and keep customization below the players",
  async () => {
    const { address: lobbyAddress, close } = await openLobbyServer();
    const host = await browser.newPage({
      viewport: { width: 1600, height: 1100 },
    });
    const guest = await browser.newPage({ viewport: { width: 390, height: 844 } });
    let roomCode: string | undefined;

    async function getPlayersLayout(page: Page, count: number) {
      const panel = page.getByRole("group", {
        name: new RegExp(`^Players \\( ${count} /`),
      });
      await panel.waitFor({ timeout: 5000 });
      const avatars = panel.getByRole("img", { name: "Player Icon" });
      await avatars.nth(count).waitFor({ state: "attached", timeout: 5000 });
      await avatars.nth(count + 1).waitFor({ state: "detached", timeout: 5000 });
      await page.waitForFunction(() => {
        const roster = document.querySelector("[data-lobby-roster]");
        const grid = roster?.firstElementChild;
        return (
          grid &&
          Math.abs(
            grid.getBoundingClientRect().height -
              roster.getBoundingClientRect().height,
          ) < 0.1
        );
      });
      const [panelBox, rosterBox, triggerBox] = await Promise.all([
        panel.boundingBox(),
        panel.locator("[data-lobby-roster]").boundingBox(),
        panel.getByRole("button", { name: "Customize avatar" }).boundingBox(),
      ]);
      assert.ok(panelBox && rosterBox && triggerBox);
      assert.ok(triggerBox.y > rosterBox.y + rosterBox.height);
      return {
        width: panelBox.width,
        height: panelBox.height,
        triggerX: triggerBox.x,
        triggerTop: triggerBox.y - panelBox.y,
      };
    }

    async function trackHeightTransitions(page: Page) {
      await page.locator("[data-lobby-roster]").evaluate((roster: HTMLElement) => {
        let initialHeight = 0;
        roster.addEventListener("transitionrun", (event) => {
          if (event.target === roster && event.propertyName === "height") {
            initialHeight = roster.getBoundingClientRect().height;
          }
        });
        roster.addEventListener("transitionend", (event) => {
          if (event.target === roster && event.propertyName === "height") {
            const height = roster.getBoundingClientRect().height;
            roster.setAttribute(
              height > initialHeight ? "data-expanded" : "data-collapsed",
              "",
            );
          }
        });
      });
    }

    try {
      await host.goto(`${lobbyAddress}/create?multiplayer`);
      await host.getByRole("textbox", { name: "Name" }).fill("Host");
      await host.getByRole("button", { name: "Create", exact: true }).click();
      const addBot = host.getByRole("button", { name: "Add Bot" });
      await addBot.waitFor({ timeout: 5000 });
      const lobby = host
        .locator("header")
        .filter({ hasText: "Host" })
        .locator("..");
      await host.waitForFunction(
        (lobby) => {
          const { top, height } = lobby.getBoundingClientRect();
          return Math.abs(top + height / 2 - window.innerHeight / 2) < 1;
        },
        await lobby.elementHandle(),
      );
      [roomCode] = Object.keys(socketState.roomData);
      assert.ok(roomCode);

      await guest.goto(
        `${lobbyAddress}/join/${roomCode}?multiplayer&player=guest`,
      );
      await guest.getByRole("textbox", { name: "Name" }).fill("Guest");
      await guest.getByRole("button", { name: "Join room", exact: true }).click();
      const before = await Promise.all([
        getPlayersLayout(host, 2),
        getPlayersLayout(guest, 2),
      ]);
      await Promise.all([host, guest].map(trackHeightTransitions));

      for (const count of [3, 4, 5]) {
        await addBot.click();
        await getPlayersLayout(host, count);
      }

      const after = await Promise.all([
        getPlayersLayout(host, 5),
        getPlayersLayout(guest, 5),
      ]);
      for (const [index, initial] of before.entries()) {
        const expanded = after[index];
        assert.ok(expanded);
        assert.equal(expanded.width, initial.width);
        assert.equal(expanded.triggerX, initial.triggerX);
        assert.equal(
          expanded.triggerTop - initial.triggerTop,
          expanded.height - initial.height,
        );
        assert.ok(expanded.height > initial.height);
      }

      for (const page of [host, guest]) {
        const botName = page
          .locator("[data-lobby-roster] span[title]")
          .filter({ hasText: /^Bot / })
          .first();
        const baselineOffset = await botName.evaluate((label) => {
          const icon = label.querySelector("svg");
          const baseline = label.querySelector("[data-username-baseline]");
          if (!icon || !baseline) {
            throw new Error("Missing bot label geometry");
          }

          return Math.abs(
            icon.getBoundingClientRect().bottom -
              baseline.getBoundingClientRect().top,
          );
        });
        assert.ok(
          baselineOffset < 0.75,
          `Bot icon is ${baselineOffset}px from the text baseline`,
        );
      }

      for (const count of [4, 3, 2]) {
        await host.getByRole("button", { name: "Kick player" }).last().click();
        await host.getByRole("button", { name: "Confirm kick" }).click();
        await getPlayersLayout(host, count);
      }

      assert.deepEqual(
        await Promise.all([getPlayersLayout(host, 2), getPlayersLayout(guest, 2)]),
        before,
      );
      await Promise.all(
        [host, guest].map((page) =>
          page.locator("[data-lobby-roster][data-expanded][data-collapsed]").waitFor(),
        ),
      );

      await host.setViewportSize({ width: 390, height: 480 });
      await host.evaluate(() => window.scrollTo(0, 0));
      const lobbyBounds = await lobby.boundingBox();
      assert.ok(lobbyBounds && lobbyBounds.y >= 0);
      const start = host.getByRole("button", { name: "Start game", exact: true });
      await start.scrollIntoViewIfNeeded();
      const startBounds = await start.boundingBox();
      assert.ok(startBounds && startBounds.y + startBounds.height <= 480);
    } finally {
      await Promise.all([host.close(), guest.close()]);
      await close(roomCode);
    }
  },
);

void test(
  "the real lobby button counts down from three and enters the first round",
  { timeout: 15_000 },
  async () => {
    const { server, address: lobbyAddress, close } = await openLobbyServer();
    const page = await browser.newPage();
    page.setDefaultTimeout(5000);
    const guest = connectSocket(lobbyAddress, {
      path: "/api/socket",
      autoConnect: false,
    });
    let roomCode: string | undefined;
    try {
      await page.goto(`${lobbyAddress}/?create&lobby-start`);
      await page.getByRole("textbox", { name: "Name" }).fill("Host");
      await page.getByRole("button", { name: "Create", exact: true }).click();
      await page.getByRole("button", { name: "Add Bot" }).waitFor();
      await assertBorderedSection(page, /^Players\b/);
      [roomCode] = Object.keys(socketState.roomData);
      assert.ok(roomCode);

      const connected = new Promise<void>((resolve) =>
        guest.once("connect", resolve),
      );
      guest.connect();
      await connected;
      assert.equal(
        await guest.timeout(2000).emitWithAck("joinRoom", {
          code: roomCode,
          userID: "guest",
          playerMetadata: {
            username: "Guest",
            avatarPath: "/avatars/rabbit.svg",
            color: "oklch(64.45% 0.183 344.51)",
            cardBackVariant: "Standard",
            deckHueRotation: 0,
          },
        }),
        undefined,
      );

      assert.equal(
        await guest.timeout(2000).emitWithAck("broadcastRoomActionCountdown", {
          code: roomCode,
          type: "startRound",
        }),
        false,
      );

      const guestCountdown = new Promise<string>((resolve) =>
        guest.once("startRoundCountdown", resolve),
      );
      const gameStarted = new Promise<void>((resolve) =>
        guest.once("navigateToPlayScreen", () => resolve()),
      );
      const firstDeal = new Promise<void>((resolve) =>
        guest.once("initialCardDrawnForSqueakStack", () => resolve()),
      );
      await page.getByRole("button", { name: "Start game", exact: true }).click();
      await page.getByText("Game starting in").waitFor();
      assert.equal(await guestCountdown, "host");

      assert.ok(server.io);
      const host = [...server.io.sockets.sockets.values()].find(
        (socket: PlayerSocket) => socket.data.playerID === "host",
      );
      assert.ok(host);
      const disconnected = once(host, "disconnect");
      await page.context().setOffline(true);
      host.conn.close();
      await disconnected;
      await expectCountdown(page.getByText("Game starting in"));
      await gameStarted;
      await page.context().setOffline(false);

      await page.waitForFunction(
        (route) => document.documentElement.dataset.fixtureRoute === route,
        `/game/${roomCode}`,
      );
      await firstDeal;
      assert.equal(socketState.gameData[roomCode]?.currentRound, 1);
      assert.equal(socketState.roomData[roomCode]?.roomConfig.gameStarted, true);
    } finally {
      guest.disconnect();
      await page.close();
      await close(roomCode);
    }
  },
);

void test(
  "a bot game pauses from the table, mobile settings, and a hidden tab",
  { timeout: 35000 },
  async () => {
    const lobby = await openLobbyServer();
    const page = await browser.newPage({
      viewport: { width: 1600, height: 900 },
    });
    page.setDefaultTimeout(5500);
    let code: string | undefined;
    try {
      await page.goto(`${lobby.address}/create?multiplayer`);
      await page.getByRole("textbox", { name: "Name" }).fill("Host");
      await page.getByRole("button", { name: "Create", exact: true }).click();
      await page.getByRole("button", { name: "Add Bot" }).click();
      [code] = Object.keys(socketState.roomData);
      assert.ok(code);
      await page
        .getByRole("button", { name: "Start game", exact: true })
        .click();
      await page
        .getByRole("dialog", { name: "Shuffling deck for round 1" })
        .waitFor();

      const dialog = page.getByRole("dialog", { name: "Game paused" });
      const resume = dialog.getByRole("button", { name: "Resume", exact: true });
      const visibility = (state: "visible" | "hidden") =>
        page.evaluate((value) => {
          Object.defineProperty(document, "visibilityState", {
            configurable: true,
            value,
          });
          document.dispatchEvent(new Event("visibilitychange"));
        }, state);
      await visibility("hidden");
      await dialog.waitFor();
      assert.ok(socketState.gameData[code]?.pausedAt);
      await visibility("visible");
      await page.keyboard.press("Escape");
      await resume.click();
      await page
        .getByRole("dialog")
        .waitFor({ state: "hidden", timeout: 8500 });
      assert.equal(socketState.gameData[code]?.pausedAt, null);

      const pause = page.getByRole("button", { name: "Pause game" });
      const vote = page.getByRole("button", { name: "Voting" });
      const [pauseBounds, voteBounds] = await Promise.all([
        pause.boundingBox(),
        vote.boundingBox(),
      ]);
      assert.ok(pauseBounds && voteBounds);
      assert.equal(pauseBounds.x, voteBounds.x);
      assert.ok(pauseBounds.y > voteBounds.y + voteBounds.height);
      const pauseIcon = await pause.locator("svg").innerHTML();
      await pause.click();
      await dialog.waitFor();
      const pausedControl = page.getByRole("button", {
        name: "Game paused",
        exact: true,
        includeHidden: true,
      });
      assert.deepEqual(await pausedControl.boundingBox(), pauseBounds);
      assert.ok(await pausedControl.isDisabled());
      const playIcon = await pausedControl.locator("svg").innerHTML();
      assert.notEqual(playIcon, pauseIcon);
      const resumeIcon = resume.locator("svg");
      assert.equal(await resumeIcon.innerHTML(), playIcon);
      assert.equal(
        await resumeIcon.evaluate((icon) => icon.nextSibling?.textContent),
        "Resume",
      );
      await page.mouse.click(
        pauseBounds.x + pauseBounds.width / 2,
        pauseBounds.y + pauseBounds.height / 2,
      );
      assert.ok(socketState.gameData[code]?.pausedAt);
      await resume.click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(socketState.gameData[code]?.pausedAt, null);

      await pause.click();
      await dialog.waitFor();
      await page.reload();
      await resume.click();
      await dialog.waitFor({ state: "hidden" });

      const hostSocket = [...lobby.server.io!.sockets.sockets.values()].find(
        (client: PlayerSocket) => client.data.playerID === "host",
      );
      assert.ok(hostSocket);
      const disconnected = once(hostSocket, "disconnect");
      hostSocket.conn.close();
      await disconnected;
      assert.ok(socketState.gameData[code]?.pausedAt);
      await resume.click();
      await dialog.waitFor({ state: "hidden" });

      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByRole("button", { name: "Settings", exact: true }).click();
      const playersAccordion = page.getByRole("button", {
        name: "Players",
        exact: true,
      });
      await playersAccordion.click();
      const borders = await playersAccordion
        .locator("..")
        .locator("..")
        .evaluate((item) => {
          const style = getComputedStyle(item);
          return {
            top: [style.borderTopWidth, style.borderTopColor],
            bottom: [style.borderBottomWidth, style.borderBottomColor],
          };
        });
      assert.equal(borders.top[0], "1px");
      assert.deepEqual(borders.bottom, borders.top);
      await page.getByRole("button", { name: "Pause game" }).click();
      await dialog.waitFor();
      await resume.click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(socketState.gameData[code]?.pausedAt, null);
    } finally {
      await page.close();
      await lobby.close(code);
    }
  },
);

void test(
  "guests join the lobby, enter the game, and advance through repeated round starts",
  { timeout: 65_000 },
  async () => {
    const { server, address: lobbyAddress, close } = await openLobbyServer();
    const players = await Promise.all(
      [
        { id: "host", name: "Host", viewport: { width: 1600, height: 900 } },
        { id: "guest", name: "Guest", viewport: { width: 390, height: 844 } },
        {
          id: "reconnecting-guest",
          name: "Taylor",
          viewport: { width: 390, height: 844 },
        },
      ].map(async (player) => ({
        ...player,
        page: await browser.newPage({ viewport: player.viewport }),
      })),
    );
    const [host, guest, reconnectingGuest] = players;
    assert.ok(host && guest && reconnectingGuest);
    const errors: Error[] = [];
    for (const { page } of players) {
      page.on("pageerror", (error) => errors.push(error));
    }
    let roomCode: string | undefined;
    try {
      await host.page.goto(`${lobbyAddress}/create?multiplayer`);
      await host.page.getByRole("textbox", { name: "Name" }).fill(host.name);
      await host.page.getByRole("button", { name: "Create", exact: true }).click();
      await host.page.getByRole("button", { name: "Add Bot" }).waitFor();
      [roomCode] = Object.keys(socketState.roomData);
      assert.ok(roomCode);
      const code = roomCode;

      for (const { id, name, page } of [guest, reconnectingGuest]) {
        await page.goto(`${lobbyAddress}/join/${code}?multiplayer&player=${id}`);
        await page.getByRole("textbox", { name: "Name" }).fill(name);
        await page.getByRole("button", { name: "Join room", exact: true }).click();
        await page.getByRole("button", { name: "Copy invite link" }).waitFor();
        await assertBorderedSection(page, "Room settings");
        await assertBorderedSection(page, /^Players\b/);
      }
      assert.deepEqual(
        storedRooms.get(code)?.playerIDsInRoom,
        players.map(({ id }) => id),
      );
      const roomIO = server.io;
      assert.ok(roomIO);

      await host.page.getByRole("button", { name: "Start game", exact: true }).click();
      await guest.page.getByText("Game starting in").waitFor({ timeout: 5000 });
      const guestSocket = [...roomIO.sockets.sockets.values()].find(
        (socket: PlayerSocket) => socket.data.playerID === reconnectingGuest.id,
      );
      assert.ok(guestSocket);
      const disconnected = once(guestSocket, "disconnect");
      await reconnectingGuest.page.context().setOffline(true);
      guestSocket.conn.close();
      await disconnected;

      await expectCountdown(guest.page.getByText("Game starting in"));
      const gamePath = `/game/${code}`;
      await Promise.all(
        [host, guest].map(({ page }) =>
          page.waitForURL((url) => url.pathname === gamePath, { timeout: 8000 }),
        ),
      );
      await reconnectingGuest.page.context().setOffline(false);
      await reconnectingGuest.page.waitForURL(
        (url) => url.pathname === gamePath,
        { timeout: 8000 },
      );

      async function expectReadyRound(round: number) {
        await Promise.all(
          players.map(({ id, page }) =>
            page
              .locator(`#playContainer #${id}squeakHand3 img`)
              .waitFor({ timeout: 8000 }),
          ),
        );
        const game = socketState.gameData[code];
        assert.ok(game);
        assert.equal(game.currentRound, round);
        assert.equal(socketState.miscRoomData[code]?.roundStarted, true);
        await Promise.all(
          players.map(async ({ id, page }) => {
            await expectOpeningPiles(page, game, id);
            await page
              .getByRole("dialog")
              .waitFor({ state: "hidden", timeout: 8500 });
          }),
        );
      }

      await expectReadyRound(1);
      assert.equal(await host.page.getByRole("button", { name: "Pause game" }).count(), 0);
      for (const round of [2, 3]) {
        // Finish the round through the same scoring path as an end-round vote.
        const scores = generateAndEmitScoreboard({
          io: roomIO,
          ...socketState,
          playerWhoSqueakedID: "",
          roomCode: code,
        });
        assert.ok(scores);
        assert.equal(scores.gameWinnerID, null);
        await Promise.all(
          players.map(({ page }) =>
            page
              .getByRole("dialog", { name: "Round over!" })
              .waitFor({ timeout: 5000 }),
          ),
        );
        await host.page.getByRole("button", { name: "Start next round" }).click({
          timeout: 12_000,
        });
        await Promise.all(
          players.map(({ page }) =>
            page
              .getByRole("dialog", { name: `Shuffling deck for round ${round}` })
              .waitFor({ timeout: 6000 }),
          ),
        );
        await expectReadyRound(round);
      }
    } finally {
      await Promise.all(players.map(({ page }) => page.close()));
      await close(roomCode);
      assert.deepEqual(errors, []);
    }
  },
);

void test(
  "starting a game delivers the actual timed opening deal to the browser",
  { timeout: 15_000 },
  async () => {
    const table = await openTable(5, { width: 1600, height: 900 });
    try {
      const { roomConfig, players } = sendSnapshot(table.roomCode);
      roomConfig.gameStarted = false;
      startGameHandler(
        io,
        tableClients.get(table.roomCode)!,
        { [table.roomCode]: { roomConfig, players } },
        gameData,
        {
          [table.roomCode]: {
            boardTimestamps: Array.from({ length: 4 }, () =>
              Array<number>(5).fill(0),
            ),
            preventOtherPlayersFromSqueaking: false,
            scoreboardMetadata: null,
            currentVotes: [],
            voteType: null,
          },
        },
      );
      await table.page.getByRole("button", { name: "Start game" }).click();
      await table.page
        .locator("#guest4squeakHand3 img")
        .waitFor({ state: "attached", timeout: 8500 });
      assert.equal(roomConfig.gameStarted, true);
      await expectOpeningPiles(table.page, gameData[table.roomCode]!, "host");
    } finally {
      await table.close();
    }
  },
);

void test(
  "opening patches still populate all stacks if the game table mounts after the deal",
  { timeout: 15_000 },
  async () => {
    const table = await openTable(5, { width: 1600, height: 900 });
    try {
      deal(table.roomCode);
      await table.mount();
      await expectOpeningPiles(table.page, gameData[table.roomCode]!, "host");
    } finally {
      await table.close();
    }
  },
);

void test(
  "a stalled animation cannot leave a card face-up in the deck",
  { timeout: 15_000 },
  async () => {
    const table = await openTable(2, { width: 1600, height: 900 });
    try {
      await table.mount();
      await table.page.evaluate(() => {
        window.requestAnimationFrame = () => 0;
      });
      deal(table.roomCode);
      await expectOpeningPiles(table.page, gameData[table.roomCode]!, "host");
    } finally {
      await table.close();
    }
  },
);

void test(
  "a connected server using the previous deal payload still renders the correct piles",
  { timeout: 15_000 },
  async () => {
    const table = await openTable(2, { width: 1600, height: 900 });
    try {
      await table.mount();
      const game = gameData[table.roomCode]!;
      const player = game.players.host!;
      for (const [index, stack] of player.squeakHand.entries()) {
        const card = player.deck.pop()!;
        stack.push(card);
        io.in(table.roomCode).emit("initialCardDrawnForSqueakStack", {
          playerID: "host",
          indexToDrawTo: index,
          cardsInInitialPile: player.deck.length,
          cardsInTargetPile: 0,
          newCard: card,
          gameData: game,
        });
      }
      await expectOpeningPiles(table.page, game, "host");
    } finally {
      await table.close();
    }
  },
);

void test(
  "clicking the deck draws face-up cards and recycling restores face-down cards",
  { timeout: 15_000 },
  async () => {
    const table = await openTable(2, { width: 1600, height: 900 });
    try {
      const game = gameData[table.roomCode]!;
      const player = game.players.host!;
      const cards = [
        { value: "3", suit: "H" },
        { value: "4", suit: "C" },
      ];
      player.deck = [...cards];
      sendSnapshot(table.roomCode);
      await table.mount();
      await expectPile(table.page, "hostdeck", [], 4);
      await table.page.locator("#hostdeck").click();
      await expectPile(table.page, "hosthand", ["4C card", "3H card"]);
      assert.deepEqual(player.hand, [...cards].reverse());
      await table.page.locator("#hostdeck").click();
      await expectPile(table.page, "hosthand", []);
      await expectPile(table.page, "hostdeck", [], 4);
      assert.deepEqual(player.deck, cards);
    } finally {
      await table.close();
    }
  },
);

async function dragStackToCell(page: Page, stack: number, cell = "00") {
  const start = await page.locator(`#hostsqueakHand${stack} img`).boundingBox();
  const target = await page.locator(`#cell${cell}`).boundingBox();
  assert.ok(start && target);
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    target.x + target.width / 2,
    target.y + target.height / 2,
    { steps: 8 },
  );
  await page.waitForFunction(
    (cell) =>
      document.getElementById(`parentCell${cell}`)?.style.opacity === "0.35",
    cell,
  );
  await page.mouse.up();
  await page.waitForFunction(
    (cell) =>
      document.getElementById(`parentCell${cell}`)?.style.opacity !== "0.35",
    cell,
  );
}

void test("a squeak pile border tracks the cards left behind and the current card height", async () => {
  const table = await openTable(2, { width: 390, height: 844 });
  const { page, roomCode } = table;
  try {
    gameData[roomCode]!.players.host!.squeakHand[0] = [
      { value: "K", suit: "H" },
      { value: "Q", suit: "C" },
      { value: "J", suit: "H" },
      { value: "10", suit: "C" },
    ];
    sendSnapshot(roomCode);
    await table.mount();

    async function expectDepth(depth: number) {
      await page.waitForFunction((extraHeight) => {
        const stack = document.getElementById("hostsqueakHand0")!;
        const card = document.getElementById("hostsqueakStack00")!;
        return stack.offsetHeight === card.offsetHeight + extraHeight;
      }, depth);
    }

    await expectDepth(48);
    for (const [index, depth] of [
      [2, 18],
      [0, 0],
    ] as const) {
      const card = page.locator(`#hostsqueakStack0${index}`);
      await card.scrollIntoViewIfNeeded();
      const selected = await card.boundingBox();
      assert.ok(selected);
      const x = selected.x + selected.width / 2;
      await page.mouse.move(x, selected.y + 5);
      await page.mouse.down();
      await page.mouse.move(x + 10, selected.y + 55);
      await expectDepth(depth);
      await page.mouse.up();
      await expectDepth(48);
    }

    for (const [width, height] of [
      [390, 640],
      [1600, 750],
      [1600, 900],
      [390, 844],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expectDepth(48);
    }
  } finally {
    await table.close();
  }
});

void test(
  "dragging an opening Ace to the board renders it and refills its Squeak stack",
  { timeout: 15_000 },
  async () => {
    const table = await openTable(2, { width: 1600, height: 900 });
    try {
      const game = gameData[table.roomCode]!;
      const player = game.players.host!;
      await table.mount();
      deal(table.roomCode);
      await expectOpeningPiles(table.page, game, "host");

      const refill = player.squeakDeck.at(-1)!;
      const otherCard = player.squeakHand[1]![0]!;
      await dragStackToCell(table.page, 1);
      await expectPile(table.page, "cell00", []);
      await expectPile(table.page, "hostsqueakHand1", [
        `${otherCard.value}${otherCard.suit} card`,
      ]);
      assert.equal(game.board[0]![0], null);
      assert.deepEqual(player.squeakHand[1], [otherCard]);

      await dragStackToCell(table.page, 0);

      await expectPile(table.page, "cell00", ["AH card"]);
      await expectPile(table.page, "hostsqueakHand0", [
        `${refill.value}${refill.suit} card`,
      ]);
      await expectPile(table.page, "hostsqueakDeck", [], 12);
      await expectPile(table.page, "hostdeck", [], 37);
      assert.deepEqual(game.board[0]![0], openingAce);
      assert.deepEqual(player.squeakHand[0], [refill]);
    } finally {
      await table.close();
    }
  },
);

void test("a mobile squeak refill flips both faces during the flight and lands in the empty pile", async () => {
  const table = await openTable(2, { width: 390, height: 844 });
  const { page, roomCode } = table;
  try {
    const player = gameData[roomCode]!.players.host!;
    player.squeakHand[0] = [openingAce];
    const refill = player.squeakDeck.at(-1)!;
    sendSnapshot(roomCode);
    await table.mount();

    await Promise.all([
      page.waitForFunction(() => {
        const front = document.querySelector(
          '#hostsqueakDeck img[aria-hidden="true"]',
        );
        const back = front?.previousElementSibling;
        return (
          (front?.getAnimations().length ?? 0) > 0 &&
          (back?.getAnimations().length ?? 0) > 0
        );
      }),
      dragStackToCell(page, 0),
    ]);
    await expectPile(page, "hostsqueakHand0", [`${refill.value}${refill.suit} card`]);
    await expectPile(page, "hostsqueakDeck", [], 12);
  } finally {
    await table.close();
  }
});

void test("opponent card flights stay behind the mobile settings backdrop", async () => {
  const table = await openTable(
    3,
    { width: 390, height: 760 },
    { inGameControls: true },
  );
  try {
    const { page, roomCode } = table;
    gameData[roomCode]!.players.guest1!.hand = [openingAce];
    sendSnapshot(roomCode);
    await table.mount();
    await page.addStyleTag({
      content: "[data-remote-board-play] { animation-play-state: paused; }",
    });
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    const drawer = page.getByRole("dialog", { name: "Settings" });
    await drawer.waitFor();

    assert.equal(
      handToBoard({
        io,
        gameData,
        miscRoomData: {},
        roomCode,
        playerID: "guest1",
        card: openingAce,
        boardEndLocation: { row: 0, col: 0 },
      }),
      true,
    );

    const flightLayer = page.locator("[data-remote-board-play]").locator("..");
    const backdrop = drawer.locator(
      "xpath=../preceding-sibling::div[@role='presentation'][1]",
    );
    const [flightZ, backdropZ] = await Promise.all([
      flightLayer.evaluate((layer) => Number(getComputedStyle(layer).zIndex)),
      backdrop.evaluate((layer) => Number(getComputedStyle(layer).zIndex)),
    ]);
    assert.ok(flightZ < backdropZ);
  } finally {
    await table.close();
  }
});

void test(
  "board piles keep their face until local, visible, and offscreen cards land",
  { timeout: 15_000 },
  async () => {
    const table = await openTable(8, { width: 1600, height: 900 });
    try {
      const { page, roomCode } = table;
      const game = gameData[roomCode]!;
      game.board[0]![0] = openingAce;
      const visibleCard = { value: "2", suit: "H" };
      const offscreenCard = { value: "3", suit: "H" };
      game.players.guest1!.hand = [visibleCard];
      game.players.guest5!.hand = [offscreenCard];
      game.players.host!.squeakHand[0] = [{ value: "4", suit: "H" }];
      sendSnapshot(roomCode);
      await table.mount();
      await expectPile(page, "cell00", ["AH card"]);

      await page.evaluate(() => {
        document.addEventListener("animationstart", (event) => {
          const flight = event.target;
          if (!(flight instanceof HTMLElement) || !flight.dataset.boardPlay)
            return;
          const [animation] = flight.getAnimations();
          if (!animation) return;
          animation.pause();
          flight.dataset.pausedAt = String(performance.now());
        });
        document.addEventListener(
          "animationend",
          (event) => {
            const flight = event.target;
            if (!(flight instanceof HTMLElement) || !flight.dataset.boardPlay)
              return;
            const face = flight.querySelector("img")?.getBoundingClientRect();
            const pile = document
              .getElementById("cell00")
              ?.getBoundingClientRect();
            if (!face || !pile) return;
            document.documentElement.dataset.landingOffset = String(
              Math.hypot(face.x - pile.x, face.y - pile.y),
            );
          },
          true,
        );
      });

      async function expectLanding(oldFace: string, newFace: string) {
        const flight = page.locator("[data-board-play][data-paused-at]");
        const element = await flight.elementHandle();
        await page.waitForFunction(
          (node) => performance.now() - Number(node.dataset.pausedAt) > 500,
          element,
        );
        assert.equal(
          await page.locator("#cell00 img").getAttribute("alt"),
          oldFace,
        );
        assert.equal(
          await flight.locator("img").first().getAttribute("alt"),
          newFace,
        );
        await flight.evaluate((node) => node.getAnimations()[0]?.play());
        await expectPile(page, "cell00", [newFace]);
        assert.ok(
          Number(
            await page.locator("html").getAttribute("data-landing-offset"),
          ) < 1,
        );
      }

      for (const [playerID, card, oldFace] of [
        ["guest1", visibleCard, "AH card"],
        ["guest5", offscreenCard, "2H card"],
      ] as const) {
        assert.equal(
          handToBoard({
            io,
            gameData,
            miscRoomData: {},
            roomCode,
            playerID,
            card,
            boardEndLocation: { row: 0, col: 0 },
          }),
          true,
        );
        if (playerID === "guest5") {
          await page.locator("[data-board-play][data-paused-at]").waitFor();
          await page.setViewportSize({ width: 1400, height: 840 });
        }
        await expectLanding(oldFace, `${card.value}${card.suit} card`);
        if (playerID === "guest1") {
          assert.equal(await page.locator("[data-move-toast]").count(), 0);
        }
      }
      await page.mouse.click(1, 1);
      await page.locator('[data-success-sound-ready="true"]').waitFor();
      await page.evaluate(() => {
        const start = Reflect.get(AudioBufferSourceNode.prototype, "start");
        AudioBufferSourceNode.prototype.start = function (...args) {
          start.apply(this, args);
          const flight = document.querySelector(
            "[data-board-play]:not([data-remote-board-play])",
          );
          const score = flight?.lastElementChild;
          const scoreStarted =
            score?.textContent === "+1" &&
            getComputedStyle(score).visibility === "visible" &&
            score.getAnimations().length > 0;
          const { dataset } = document.documentElement;
          dataset.scoreStartedWithSound = String(scoreStarted);
          dataset.scoreSoundCount = String(
            Number(dataset.scoreSoundCount ?? 0) + 1,
          );
        };
      });
      await dragStackToCell(page, 0);
      await page
        .locator('html[data-score-sound-count="1"]')
        .waitFor({ state: "attached" });
      const score = page
        .locator('[data-board-target="cell00"]')
        .getByText("+1", { exact: true });
      const { duration, startOpacity, midOpacity, fullOpacity } =
        await score.evaluate((node) => {
          const [animation] = node.getAnimations();
          if (!animation) throw new Error("Expected a score animation");
          animation.pause();
          const [startOpacity, midOpacity, fullOpacity] = [0, 230, 460].map(
            (time) => {
              animation.currentTime = time;
              return Number(getComputedStyle(node).opacity);
            },
          );
          return {
            duration: animation.effect?.getTiming().duration,
            startOpacity,
            midOpacity,
            fullOpacity,
          };
        });
      assert.equal(duration, 1150);
      assert.equal(startOpacity, 0);
      assert.equal(midOpacity, 0.5);
      assert.equal(fullOpacity, 1);
      await expectLanding("3H card", "4H card");
      await score.waitFor({ state: "visible" });
      assert.ok(
        await score.evaluate((node) => Number(getComputedStyle(node).opacity) > 0),
      );
      assert.equal(
        await page.locator("html").getAttribute("data-score-started-with-sound"),
        "true",
      );
      assert.equal(
        await page.locator("html").getAttribute("data-score-sound-count"),
        "1",
      );
      assert.equal(
        await page.locator("#board").getByText("+1", { exact: true }).count(),
        0,
      );
      await score.evaluate((node) => node.getAnimations()[0]?.finish());
      await score.waitFor({ state: "detached" });
    } finally {
      await table.close();
    }
  },
);

for (const viewport of [
  { width: 1600, height: 900 },
  { width: 390, height: 844 },
]) {
  void test(`incoming cards cover and reset active scores at ${viewport.width}px`, async () => {
    const table = await openTable(2, viewport);
    try {
      const { page, roomCode } = table;
      const player = gameData[roomCode]!.players.host!;
      const clubAce = { value: "A", suit: "C" };
      player.hand = [{ value: "2", suit: "H" }];
      player.squeakHand = [
        [openingAce],
        [clubAce],
        [{ value: "3", suit: "H" }],
        [],
      ];
      player.squeakDeck = [];
      gameData[roomCode]!.players.guest1!.hand = [{ value: "4", suit: "H" }];
      sendSnapshot(roomCode);
      await table.mount();
      await page.addStyleTag({
        content:
          "[data-board-play], [data-board-target] > div { animation-play-state: paused !important; }",
      });

      const pileScore = (cell: string) =>
        page
          .locator(`[data-board-target="cell${cell}"]`)
          .getByText("+1", { exact: true });
      async function finishFlight(face: string) {
        const flight = page.locator("[data-board-play]").filter({
          has: page.locator(`img[alt="${face}"]`),
        });
        await flight.waitFor({ state: "attached" });
        await flight.evaluate((node) => node.getAnimations()[0]!.finish());
      }

      for (const [stack, card] of [
        [0, openingAce],
        [1, clubAce],
      ] as const) {
        assert.equal(
          squeakToBoard({
            io,
            gameData,
            miscRoomData: {},
            roomCode,
            playerID: "host",
            card,
            squeakStackStartIndex: stack,
            boardEndLocation: { row: 0, col: stack },
          }),
          true,
        );
        await finishFlight(`${card.value}${card.suit} card`);
        await expectPile(page, `cell0${stack}`, [
          `${card.value}${card.suit} card`,
        ]);
      }
      const unrelatedScore = await pileScore("01").elementHandle();
      assert.ok(unrelatedScore);

      for (const [source, face] of [
        ["hosthand", "2H card"],
        ["hostsqueakHand2", "3H card"],
      ] as const) {
        const score = await pileScore("00").elementHandle();
        assert.ok(score);
        await score.evaluate((node) => {
          node.getAnimations()[0]!.currentTime = 460;
        });
        const image = page.locator(`#${source} img`).first();
        const start = await image.boundingBox();
        const target = await page.locator("#cell00").boundingBox();
        assert.ok(start && target);
        await page.mouse.move(
          start.x + start.width / 2,
          start.y + start.height / 2,
        );
        await page.mouse.down();
        await page.mouse.move(
          target.x + target.width / 2,
          target.y + target.height / 2,
          { steps: 8 },
        );
        await page.waitForFunction(
          () =>
            document.getElementById("parentCell00")?.style.opacity === "0.35",
        );

        const dragged = await image.elementHandle();
        assert.ok(dragged);
        assert.equal(
          await page.evaluate(
            ({ dragged, score }) => {
              // Include both painted layers in hit testing despite their normal pointer rules.
              dragged.style.pointerEvents = "auto";
              score.style.pointerEvents = "auto";
              try {
                const box = score.getBoundingClientRect();
                const layers = document.elementsFromPoint(
                  box.x + box.width / 2,
                  box.y + box.height / 2,
                );
                return (
                  layers.includes(dragged) &&
                  layers.indexOf(dragged) < layers.indexOf(score)
                );
              } finally {
                dragged.style.removeProperty("pointer-events");
                score.style.removeProperty("pointer-events");
              }
            },
            { dragged, score },
          ),
          true,
          "The dragged card must paint above the green score",
        );

        await page.mouse.up();
        const flight = page.locator("[data-board-play]").filter({
          has: page.locator(`img[alt="${face}"]`),
        });
        await flight.waitFor({ state: "attached" });
        assert.equal(await score.evaluate((node) => node.isConnected), false);
        assert.equal(await pileScore("00").count(), 1);
        assert.equal(
          await pileScore("00").evaluate((node) =>
            Number(getComputedStyle(node).opacity),
          ),
          0,
        );
        assert.equal(
          await unrelatedScore.evaluate((node) => node.isConnected),
          true,
        );
        if (face === "2H card") {
          await finishFlight(face);
          await expectPile(page, "cell00", [face]);
        }
      }

      // A remote acceptance must also cancel a score whose card has not landed yet.
      const inFlightScore = await pileScore("00").elementHandle();
      assert.ok(inFlightScore);
      assert.equal(
        handToBoard({
          io,
          gameData,
          miscRoomData: {},
          roomCode,
          playerID: "guest1",
          card: { value: "4", suit: "H" },
          boardEndLocation: { row: 0, col: 0 },
        }),
        true,
      );
      await page
        .locator("[data-remote-board-play]")
        .waitFor({ state: "attached" });
      assert.equal(
        await inFlightScore.evaluate((node) => node.isConnected),
        false,
      );
      await finishFlight("3H card");
      await expectPile(page, "cell00", ["3H card"]);
      assert.equal(await pileScore("00").count(), 0);
      await finishFlight("4H card");
      await expectPile(page, "cell00", ["4H card"]);
      assert.equal(
        await unrelatedScore.evaluate((node) => node.isConnected),
        true,
      );
    } finally {
      await table.close();
    }
  });
}

void test(
  "simultaneous offscreen plays show desktop side toasts and settle on the board",
  { timeout: 15_000 },
  async () => {
    const table = await openTable(8, { width: 1500, height: 800 });
    try {
      const { page } = table;
      const game = gameData[table.roomCode]!;
      game.board[0]![0] = { value: "Q", suit: "C" };
      game.board[0]![2] = { value: "9", suit: "D" };
      const snapshot = sendSnapshot(table.roomCode);
      snapshot.players.guest7!.username = "Game Night Champion";
      snapshot.players.guest7!.avatarPath = "/avatars/owl.svg";
      tableClients.get(table.roomCode)!.emit("fixtureSnapshot", snapshot);
      await table.mount();
      const king = { value: "K", suit: "C" };
      const ten = { value: "10", suit: "D" };
      game.players.guest5!.hand = [king];
      game.players.guest6!.hand = [openingAce];
      game.players.guest7!.hand = [ten];
      for (const [playerID, col, card] of [
        ["guest5", 0, king],
        ["guest6", 1, openingAce],
        ["guest7", 2, ten],
      ] as const) {
        assert.equal(
          handToBoard({
            io,
            gameData,
            miscRoomData: {},
            roomCode: table.roomCode,
            playerID,
            card,
            boardEndLocation: { row: 0, col },
          }),
          true,
        );
      }
      const toasts = page.locator("[data-move-toast]");
      await toasts.nth(2).waitFor();
      assert.deepEqual(
        await toasts.evaluateAll((nodes) =>
          nodes.map((node) => ({
            side: node.parentElement?.getAttribute("data-move-toast-side"),
            username: node.querySelector("[title]")?.textContent,
            avatar: node.querySelector("img")?.getAttribute("src"),
            card: node.querySelector('[aria-hidden="true"]')?.textContent,
          })),
        ),
        [
          {
            side: "left",
            username: "guest5",
            avatar: "/avatars/rabbit.svg",
            card: "♣K",
          },
          {
            side: "left",
            username: "Game Night Champion",
            avatar: "/avatars/owl.svg",
            card: "♦10",
          },
          {
            side: "right",
            username: "guest6",
            avatar: "/avatars/rabbit.svg",
            card: "♥A",
          },
        ],
      );
      assert.ok(
        await toasts.evaluateAll((nodes) => {
          const left = document
            .getElementById("guest2container")!
            .getBoundingClientRect();
          const right = document
            .getElementById("guest3container")!
            .getBoundingClientRect();
          const bounds = nodes.map((node) => node.getBoundingClientRect());
          return (
            bounds.every(
              ({ left, right }) => left >= 4 && right <= window.innerWidth - 4,
            ) &&
            bounds[0]!.right < left.left &&
            bounds[1]!.right < left.left &&
            bounds[0]!.bottom < bounds[1]!.top &&
            bounds[2]!.left > right.right
          );
        }),
      );
      for (const username of ["guest5", "guest6"]) {
        const label = toasts.locator(`[title="${username}"]`);
        assert.ok(
          await label.evaluate((node) => node.scrollWidth <= node.clientWidth),
          `${username} should fit in a toast at the desktop breakpoint`,
        );
      }
      await expectPile(page, "cell00", ["KC card"]);
      await expectPile(page, "cell01", ["AH card"]);
      await expectPile(page, "cell02", ["10D card"]);
      await expectPile(page, "cell00", []);
      assert.equal(
        await page.locator("#guest5deck, #guest6deck, #guest7deck").count(),
        0,
      );
      await toasts.first().waitFor({ state: "detached" });
    } finally {
      await table.close();
    }
  },
);

void test(
  "each play in an eight-player burst finishes its animation and starts its sound",
  { timeout: 15_000 },
  async () => {
    const table = await openTable(8, { width: 1600, height: 900 });
    try {
      const { page, roomCode } = table;
      const game = gameData[roomCode]!;
      const moves = (
        [
          ["guest1", "A"],
          ["guest1", "2"],
          ["guest2", "3"],
          ["guest3", "4"],
          ["guest4", "5"],
          ["guest5", "6"],
          ["guest6", "7"],
          ["guest7", "8"],
          ["guest7", "9"],
        ] as const
      ).map(([playerID, value]) => ({
        playerID,
        card: { value, suit: "H" },
      }));
      for (const { playerID, card } of moves) {
        game.players[playerID]!.hand.unshift(card);
      }
      game.players.guest1!.squeakHand[0] = [game.players.guest1!.hand.shift()!];
      game.players.guest2!.deck = game.players.guest2!.hand.splice(0);
      sendSnapshot(roomCode);
      await table.mount();
      await expectPile(page, "guest1hand", ["AH card"]);
      await expectPile(page, "guest1squeakHand0", ["2H card"]);
      await expectPile(page, "guest2hand", []);

      await page.mouse.click(1, 1);
      await page.locator('[data-remote-sound-ready="true"]').waitFor();
      await page.evaluate(() => {
        const { dataset } = document.documentElement;
        for (const name of [
          "animationstart",
          "animationend",
          "animationcancel",
        ]) {
          document.addEventListener(name, (event) => {
            if (
              !(event.target instanceof HTMLElement) ||
              !event.target.dataset.remoteBoardPlay
            )
              return;
            const face = event.target.querySelector("img")?.alt;
            if (face) dataset[name] = `${dataset[name] ?? ""}${face},`;
          });
        }
        const start = Reflect.get(AudioBufferSourceNode.prototype, "start");
        AudioBufferSourceNode.prototype.start = function (...args) {
          start.apply(this, args);
          dataset.moveSounds = String(Number(dataset.moveSounds ?? 0) + 1);
          dataset.slideOffsets = `${dataset.slideOffsets ?? ""}${args[1]},`;
          dataset.slideDuration = String(args[2]);
          dataset.fullSlideDuration = String(this.buffer?.duration);
        };
      });

      for (const { playerID, card } of moves) {
        const play = {
          io,
          gameData,
          miscRoomData: {},
          roomCode,
          playerID,
          card,
          boardEndLocation: { row: 0, col: 0 },
        };
        if (card.value === "3") {
          drawFromDeck({ io, gameData, playerID, roomCode });
        }
        assert.equal(
          card.value === "2"
            ? squeakToBoard({ ...play, squeakStackStartIndex: 0 })
            : handToBoard(play),
          true,
        );
      }

      await page.waitForFunction(
        (total) => Number(document.documentElement.dataset.moveSounds) >= total,
        moves.length,
      );
      await page.waitForFunction(
        (total) =>
          document.documentElement.dataset.animationend?.split(",").length ===
          total + 1,
        moves.length,
      );
      const observed = await page.evaluate(() => ({
        ...document.documentElement.dataset,
      }));
      const faces = moves
        .map(({ card }) => `${card.value}${card.suit} card`)
        .sort();
      assert.deepEqual(
        observed.animationstart?.split(",").filter(Boolean).sort(),
        faces,
      );
      assert.deepEqual(
        observed.animationend?.split(",").filter(Boolean).sort(),
        faces,
      );
      assert.equal(observed.animationcancel, undefined);
      assert.equal(Number(observed.moveSounds), moves.length);
      const duration = Number(observed.fullSlideDuration) / 4;
      assert.equal(Number(observed.slideDuration), duration);
      const offsets = observed.slideOffsets!.split(",").filter(Boolean).map(Number);
      for (const [index, offset] of offsets.entries()) {
        assert.ok([0, duration, 2 * duration, 3 * duration].includes(offset));
        assert.notEqual(offset, offsets[index - 1]);
      }
      await expectPile(page, "cell00", ["9H card"]);
      await expectPile(page, "guest2hand", []);
    } finally {
      await table.close();
    }
  },
);

void test(
  "a refreshed round snapshot reveals the decks after a missed round-start event",
  { timeout: 15_000 },
  async () => {
    const table = await openTable(2, { width: 390, height: 760 });
    try {
      const { page, roomCode } = table;
      const client = tableClients.get(roomCode)!;
      await table.mount();
      client.emit("fixtureScoreboard", {
        gameWinnerID: null,
        roundWinnerID: "host",
        playerRoundDetails: {},
      } satisfies IScoreboardMetadata);
      await page.getByRole("dialog", { name: "Round over!" }).waitFor();
      client.emit("startRoundCountdown", "guest1");
      const tableRoot = page.locator("#playContainer");
      await tableRoot.and(page.locator("[data-round-card-phase='clearing']")).waitFor();

      gameData[roomCode] = makeGame(2, 2);
      sendSnapshot(roomCode);
      await page.waitForFunction(() => {
        const table = document.getElementById("playContainer");
        return (
          table &&
          !table.dataset.roundCardPhase &&
          [...table.querySelectorAll("[data-round-deck]")].every(
            (deck) => getComputedStyle(deck).opacity === "1",
          )
        );
      });
    } finally {
      await table.close();
    }
  },
);

function scoreboardHandlers(
  roomCode: string,
  { roomConfig, players }: ReturnType<typeof sendSnapshot>,
  gameWinnerID: string | null = null,
) {
  const scoreboardMetadata: IScoreboardMetadata = {
    gameWinnerID,
    roundWinnerID: "host",
    playerRoundDetails: Object.fromEntries(
      Object.keys(players).map((playerID, index) => [
        playerID,
        {
          playerID,
          cardsPlayed: [openingAce],
          squeakModifier: 0,
          oldScore: 0,
          newScore: 1,
          oldRanking: index + 1,
          newRanking: index + 1,
        },
      ]),
    ),
  };
  const roomData: IRoomData = { [roomCode]: { roomConfig, players } };
  const misc: IMiscRoomData = {
    [roomCode]: {
      boardTimestamps: Array.from({ length: 4 }, () => Array<number>(5).fill(0)),
      preventOtherPlayersFromSqueaking: false,
      scoreboardMetadata,
      currentVotes: [],
      voteType: null,
    },
  };

  return (socket: PlayerSocket) => {
    gracefulReconnectHandler(io, socket, roomData, gameData, misc);
    const reset = resetGameHandler(io, socket, gameData, roomData, misc);
    const start = startGameHandler(io, socket, roomData, gameData, misc);
    broadcastRoomActionCountdownHandler(
      io,
      socket,
      roomData,
      gameData,
      misc,
      reset,
      start,
    );
    if (socket.rooms.has(roomCode))
      socket.emit("fixtureScoreboard", scoreboardMetadata);
  };
}

void test(
  "the mobile scoreboard can start the next round after reconnecting",
  { timeout: 25_000 },
  async () => {
    const table = await openTable(
      2,
      { width: 390, height: 844 },
      { resume: true },
    );
    const { page, roomCode } = table;
    const client = tableClients.get(roomCode)!;
    const configure = scoreboardHandlers(roomCode, sendSnapshot(roomCode));
    io.on("connection", configure);
    try {
      await table.mount();
      configure(client);
      const start = page.getByRole("button", { name: "Start next round" });
      await start.waitFor();

      const disconnected = once(client, "disconnect");
      await page.context().setOffline(true);
      client.conn.close();
      await disconnected;
      await start.click({ timeout: 11_000 });
      await page.getByRole("status", { name: "loading" }).waitFor();
      assert.equal(gameData[roomCode]!.currentRound, 1);

      const reconnected = once(io, "connection");
      await page.context().setOffline(false);
      const [resumed] = (await reconnected) as [PlayerSocket];
      await page.getByText("Next round starting in").waitFor();

      // The server should still finish the round transition if the host drops again.
      resumed.conn.close();
      await expectCountdown(
        page.getByText("Next round starting in").locator(".."),
      );
      await page.locator("#hostsqueakHand0 img").waitFor({ timeout: 8000 });
      assert.equal(gameData[roomCode]!.currentRound, 2);
    } finally {
      io.off("connection", configure);
      await table.close();
    }
  },
);

void test(
  "returning to the room shows all three countdown numbers",
  { timeout: 20_000 },
  async () => {
    const table = await openTable(2, { width: 1600, height: 900 });
    try {
      const { page, roomCode } = table;
      const client = tableClients.get(roomCode)!;
      const snapshot = sendSnapshot(roomCode);
      const configure = scoreboardHandlers(roomCode, snapshot, "host");
      await table.mount();
      configure(client);

      const returned = new Promise<void>((resolve) => {
        function onOutgoing(event: string) {
          if (event !== "moveBackToLobby") return;
          client.offAnyOutgoing(onOutgoing);
          resolve();
        }
        client.onAnyOutgoing(onOutgoing);
      });
      await page.getByRole("button", { name: "Return to room" }).click({
        timeout: 12_000,
      });
      await expectCountdown(page.getByText("Returning to room in").locator(".."));
      await returned;
      assert.equal(snapshot.roomConfig.gameStarted, false);
    } finally {
      await table.close();
    }
  },
);

void test(
  "starting the next round clears gameplay cards while scoreboard cards stay visible",
  { timeout: 25_000 },
  async () => {
    const table = await openTable(3, { width: 1600, height: 900 });
    try {
      const { page, roomCode } = table;
      const client = tableClients.get(roomCode)!;
      const previousRound = gameData[roomCode]!;
      previousRound.board[0]![0] = openingAce;
      previousRound.players.host!.hand = [{ value: "K", suit: "H" }];
      previousRound.players.guest1!.squeakHand[0] = [{ value: "Q", suit: "H" }];
      previousRound.players.guest2!.deck = [];
      const configure = scoreboardHandlers(roomCode, sendSnapshot(roomCode));
      await table.mount();
      configure(client);

      const oldDecks = await page
        .locator("#playContainer [data-round-deck]")
        .elementHandles();
      assert.equal(oldDecks.length, 6);

      const start = page.getByRole("button", { name: "Start next round" });
      await Promise.all([
        page.waitForFunction(
          () => {
            const piles = document.querySelectorAll(
              "#playContainer [data-round-card]:has(img), #playContainer [data-round-deck]",
            );
            const scoreboardCards = document.getElementById(
              "scoreboardAnimatedCardContainerhost",
            );
            return (
              scoreboardCards !== null &&
              getComputedStyle(scoreboardCards).opacity === "1" &&
              getComputedStyle(scoreboardCards).scale === "none" &&
              piles.length === 9 &&
              [...piles].every((pile) => {
                const { opacity, scale } = getComputedStyle(pile);
                return (
                  Number(opacity) > 0 &&
                  Number(opacity) < 1 &&
                  Number(scale) < 1
                );
              })
            );
          },
          undefined,
          { timeout: 12_000 },
        ),
        start.click({ timeout: 12_000 }),
      ]);

      const fadedAt = await page.waitForFunction(() => {
        const decks = document.querySelectorAll(
          "#playContainer[data-round-card-phase='clearing'] [data-round-deck]",
        );
        if (
          decks.length === 6 &&
          [...decks].every((deck) => getComputedStyle(deck).opacity === "0")
        ) {
          return performance.now();
        }
      });
      const revealAt = await page.waitForFunction(() => {
        const piles = document.querySelectorAll(
          "#playContainer[data-round-card-phase='dealing'] [data-round-deck]",
        );
        if (
          piles.length === 6 &&
          [...piles].every((pile) => {
            const { opacity, scale } = getComputedStyle(pile);
            return (
              Number(opacity) > 0 && Number(opacity) < 1 && Number(scale) < 1
            );
          })
        ) {
          return performance.now();
        }
      });
      const gapMs =
        Number(await revealAt.jsonValue()) - Number(await fadedAt.jsonValue());
      assert.ok(
        gapMs >= 750 && gapMs <= 1600,
        `Decks were hidden for ${gapMs}ms`,
      );

      const shuffle = page.getByRole("dialog", {
        name: "Shuffling deck for round 2",
      });
      await shuffle.waitFor();
      assert.equal(
        await page.locator("#playContainer [data-round-card] img").count(),
        0,
      );
      assert.equal(
        await page.locator("[id^='scoreboardAnimatedCardContainer'] img").count(),
        0,
      );
      for (const oldDeck of oldDecks) {
        assert.equal(await oldDeck.evaluate((deck) => deck.isConnected), false);
      }
      assert.equal(
        await page.locator("#playContainer [data-round-deck]:has(img)").count(),
        6,
      );
      const opened = page.locator("#hostsqueakHand0 img");
      await opened.waitFor({ state: "attached" });
      assert.equal(gameData[roomCode]!.currentRound, 2);
    } finally {
      await table.close();
    }
  },
);

for (const [device, viewport] of [
  ["desktop", { width: 1600, height: 900 }],
  ["mobile", { width: 390, height: 760 }],
  ["short mobile", { width: 320, height: 568 }],
] as const) {
  void test(
    `${device} offscreen card flights start beyond the viewport edge`,
    { timeout: 15_000 },
    async () => {
      const table = await openTable(8, viewport);
      try {
        const { page, roomCode } = table;
        const game = gameData[roomCode]!;
        const plays = [
          { playerID: "guest5", card: { value: "A", suit: "H" }, col: 4 },
          { playerID: "guest6", card: { value: "A", suit: "S" }, col: 0 },
          { playerID: "guest7", card: { value: "A", suit: "C" }, col: 2 },
        ];
        for (const { playerID, card } of plays) {
          game.players[playerID]!.hand = [card];
        }
        sendSnapshot(roomCode);
        await table.mount();

        await page.evaluate(() => {
          document.addEventListener("animationstart", ({ target }) => {
            if (
              !(target instanceof HTMLElement) ||
              !target.dataset.remoteBoardPlay
            )
              return;
            target.getAnimations()[0]?.pause();
            target.dataset.paused = "true";
          });
        });

        for (const { playerID, card, col } of plays) {
          assert.equal(
            handToBoard({
              io,
              gameData,
              miscRoomData: {},
              roomCode,
              playerID,
              card,
              boardEndLocation: { row: 3, col },
            }),
            true,
          );
          const flight = page.locator("[data-remote-board-play][data-paused]");
          const { cardOnly, fitsTarget, frames, handTop, width } =
            await flight.evaluate((node) => {
              const animation = node.getAnimations()[0]!;
              const duration = Number(animation.effect!.getTiming().duration);
              const face = node.querySelector("img")!;
              const target = document.getElementById(node.dataset.boardTarget!);
              const frames = [0, 0.1, 0.33, 0.66, 0.99].map((progress) => {
                animation.currentTime = progress * duration;
                const { left, right, bottom } = face.getBoundingClientRect();
                return { left, right, bottom };
              });
              return {
                cardOnly:
                  node.children.length === 1 && node.firstElementChild === face,
                fitsTarget:
                  target?.clientWidth === face.clientWidth &&
                  target.clientHeight === face.clientHeight,
                frames,
                handTop: document
                  .getElementById("playerContainer")!
                  .getBoundingClientRect().top,
                width: window.innerWidth,
              };
            });
          assert.ok(cardOnly, "The flight should contain only the card face");
          const start = frames[0]!;
          if (playerID === "guest6") {
            assert.ok(
              start.left >= width,
              "The card should start beyond the right edge",
            );
          } else {
            assert.ok(
              start.right <= 0,
              "The card should start beyond the left edge",
            );
          }
          if (device !== "desktop") {
            assert.equal(await page.locator("[data-move-toast]").count(), 0);
            assert.ok(fitsTarget, "The flying card should fit its board cell");
            assert.ok(
              handTop - start.bottom >= 1 && handTop - start.bottom <= 12,
            );
            assert.ok(frames.every((frame) => frame.bottom <= handTop));
          }
          await flight.evaluate((node) => node.getAnimations()[0]?.play());
          await expectPile(page, `cell3${col}`, [
            `${card.value}${card.suit} card`,
          ]);
        }
      } finally {
        await table.close();
      }
    },
  );
}

void test(
  "player badges align with each seat's bottom edge and stay clear of the board",
  { timeout: 15_000 },
  async () => {
    for (const seats of [4, 8]) {
      const table = await openTable(seats, { width: 1024, height: 700 });
      try {
        const { page, roomCode } = table;
        const snapshot = sendSnapshot(roomCode);
        const ids = Object.keys(snapshot.players).slice(0, 5);
        for (const id of ids) {
          snapshot.players[id]!.username = `Long username for ${id}`;
          snapshot.players[id]!.color = "#ff00ff";
        }
        if (seats === 4) snapshot.players.host!.username = "Manny";
        tableClients.get(roomCode)!.emit("fixtureSnapshot", snapshot);
        await table.mount();
        await page
          .locator("#hosticon span[title]")
          .filter({ hasText: snapshot.players.host!.username })
          .waitFor();
        await page.addStyleTag({
          content: "#hosticon span[title] { color: #ff00ff; }",
        });

        for (const viewport of [
          { width: 1024, height: 700 },
          { width: 1500, height: 800 },
          { width: 1600, height: 900 },
          { width: 1920, height: 1080 },
          { width: 1400, height: 840 },
        ]) {
          await page.setViewportSize(viewport);
          const desktop = viewport.width >= 1500;
          await page.waitForFunction((desktop) => {
            const seat = document.getElementById("guest1container");
            return seat && seat.getBoundingClientRect().width > 50 === desktop;
          }, desktop);
          await page.evaluate(async () => {
            await document.fonts.ready;
            await new Promise<void>((resolve) => {
              requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
            });
          });
          const panelSelectors = [
            "#board",
            "#playerContainer > div",
            ...ids.slice(1).map((id) => `#${id}container`),
          ];
          const [board, localPanel, ...opponentPanels] = await Promise.all(
            panelSelectors.map((selector) =>
              page.locator(selector).boundingBox(),
            ),
          );
          assert.ok(board && localPanel);
          if (desktop) {
            const [top, left, right, secondTop] = opponentPanels;
            assert.ok(top && left && right);
            const leftGap = board.x - (left.x + left.width);
            const rightGap = right.x - (board.x + board.width);
            assert.ok(leftGap >= 60);
            assert.ok(Math.abs(leftGap - rightGap) < 1);
            assert.ok(board.width <= 850);
            if (viewport.height >= 900) {
              assert.ok(top.y >= 8);
              assert.ok(viewport.height - localPanel.y - localPanel.height >= 8);
              if (secondTop) assert.ok(secondTop.y >= 8);
            }
            if (secondTop) {
              assert.ok(top.y + top.height < left.y);
              assert.ok(secondTop.y + secondTop.height < right.y);
            }
          }
          const visiblePanels = desktop
            ? [board, localPanel, ...opponentPanels]
            : [board, localPanel];
          for (const [index, id] of ids.entries()) {
            const badge = page.locator(`#${id}icon`);
            const [bounds, avatar, name] = await Promise.all([
              badge.boundingBox(),
              badge.locator("img").boundingBox(),
              badge.locator("span[title]").boundingBox(),
            ]);
            assert.ok(bounds && avatar && name);
            const { x, y, width, height } = bounds;
            assert.ok(x >= 4 && x + width <= viewport.width - 4);
            assert.ok(y >= 4 && y + height <= viewport.height - 4);
            assert.ok(
              Math.abs(
                avatar.x + avatar.width / 2 - (name.x + name.width / 2),
              ) < 1,
            );
            const seat = index === 0 ? localPanel : opponentPanels[index - 1];
            assert.ok(seat);
            const edgeOffsets = [
              y + height - Math.min(seat.y + seat.height, viewport.height - 4),
              y - Math.max(seat.y, 4),
              desktop
                ? x - Math.max(seat.x, 4)
                : y + height - (seat.y + seat.height),
              desktop
                ? x + width - Math.min(seat.x + seat.width, viewport.width - 4)
                : y + height - (seat.y + seat.height),
              y - Math.max(seat.y, 4),
            ];
            assert.ok(
              Math.abs(edgeOffsets[index]!) < 1,
              `${id}'s badge should align with the seat's bottom edge at ${viewport.width}×${viewport.height} (offset ${edgeOffsets[index]})`,
            );
            if (index === 0 || index === 1 || index === 4) {
              const top =
                index === 0
                  ? Math.floor(name.y - 4)
                  : Math.max(0, Math.floor(y - 6));
              const { data, info } = await sharp(
                await page.screenshot({
                  animations: "disabled",
                  clip: {
                    x: Math.floor(x - 4),
                    y: top,
                    width: Math.ceil(width + 8),
                    height: Math.min(
                      viewport.height - top,
                      Math.ceil(y + height + 8 - top),
                    ),
                  },
                }),
              )
                .removeAlpha()
                .raw()
                .toBuffer({ resolveWithObject: true });
              const paintedRows: number[] = [];
              for (
                let offset = 0;
                offset < data.length;
                offset += info.channels
              ) {
                if (
                  data[offset]! >= 180 &&
                  data[offset + 1]! <= 85 &&
                  data[offset + 2]! >= 180
                ) {
                  paintedRows.push(
                    top + Math.floor(offset / (info.width * info.channels)),
                  );
                }
              }
              const paintedEdge =
                index === 0 ? paintedRows.at(-1)! + 1 : paintedRows[0]!;
              const panelEdge =
                index === 0
                  ? Math.min(seat.y + seat.height, viewport.height - 4)
                  : Math.max(seat.y, 4);
              assert.ok(
                Math.abs(paintedEdge - panelEdge) <= 1,
                `${id}'s painted edge should meet its panel at ${viewport.width}×${viewport.height} (painted ${paintedEdge}, panel ${panelEdge})`,
              );
            }
            for (const panel of visiblePanels) {
              assert.ok(panel);
              assert.ok(
                x + width + 4 <= panel.x ||
                  x >= panel.x + panel.width + 4 ||
                  y + height + 2 <= panel.y ||
                  y >= panel.y + panel.height + 4,
                `${id}'s badge should clear the panel at ${panel.x},${panel.y}`,
              );
            }
          }
        }
      } finally {
        await table.close();
      }
    }
  },
);

void test(
  "a pending old deal cannot fill the new round's stacks",
  { timeout: 15_000 },
  async () => {
    const table = await openTable(2, { width: 1600, height: 900 });
    try {
      await table.mount();
      deal(table.roomCode);
      gameData[table.roomCode] = makeGame(2, 2);
      sendSnapshot(table.roomCode);
      const nextRound = gameData[table.roomCode]!;
      const deck = nextRound.players.host!.deck;
      deck.unshift(deck.pop()!);
      deal(table.roomCode);
      await expectOpeningPiles(table.page, nextRound, "host");
      assert.notDeepEqual(nextRound.players.host!.squeakHand[0], [openingAce]);
    } finally {
      await table.close();
    }
  },
);

void test("the mobile scoreboard uses a compact heading and fades only scrollable edges", async () => {
  const table = await openTable(4, { width: 390, height: 760 });
  try {
    const { page, roomCode } = table;
    const { players } = sendSnapshot(roomCode);
    tableClients.get(roomCode)!.emit("fixtureScoreboard", {
      gameWinnerID: null,
      roundWinnerID: "host",
      playerRoundDetails: Object.fromEntries(
        Object.keys(players).map((playerID, index) => [
          playerID,
          {
            playerID,
            cardsPlayed: [],
            oldScore: 0,
            newScore: 0,
            squeakModifier: 0,
            oldRanking: index + 1,
            newRanking: index + 1,
          },
        ]),
      ),
    } satisfies IScoreboardMetadata);

    const header = page.getByText("Score breakdown", { exact: true });
    await header.waitFor();
    assert.ok((await header.boundingBox())!.height <= 36);

    const scores = await page
      .getByRole("group", { name: "Player scores" })
      .elementHandle();
    const waitForFades = (top: boolean, bottom: boolean) =>
      page.waitForFunction(
        ({ scores, top, bottom }) => {
          const style = getComputedStyle(scores);
          return (
            style.getPropertyValue("--player-scores-top-mask").trim() ===
              (top ? "rgba(0, 0, 0, 0)" : "rgb(0, 0, 0)") &&
            style.getPropertyValue("--player-scores-bottom-mask").trim() ===
              (bottom ? "rgba(0, 0, 0, 0)" : "rgb(0, 0, 0)")
          );
        },
        { scores, top, bottom },
      );

    await waitForFades(false, false);
    await page.setViewportSize({ width: 390, height: 568 });
    await waitForFades(false, true);
    await scores.evaluate((list) => {
      list.scrollTop = (list.scrollHeight - list.clientHeight) / 2;
    });
    await page.waitForFunction(
      (list) =>
        list.getAnimations().some(
          (animation) =>
            animation instanceof CSSTransition &&
            animation.transitionProperty === "--player-scores-top-mask",
        ),
      scores,
    );
    await waitForFades(true, true);
    await scores.evaluate((list) => {
      list.scrollTop = list.scrollHeight;
    });
    await waitForFades(true, false);
    await page.setViewportSize({ width: 390, height: 760 });
    await waitForFades(false, false);
  } finally {
    await table.close();
  }
});

void test("scoreboard panes align on mobile and card counts fit in the horizontal layout", async () => {
  const table = await openTable(5, { width: 390, height: 760 });
  try {
    const { page, roomCode } = table;
    const snapshot = sendSnapshot(roomCode);
    const cardsPlayed = createDeck().slice(0, 12);
    const playerRoundDetails = Object.fromEntries(
      Object.keys(snapshot.players).map((playerID, index) => [
        playerID,
        {
          playerID,
          cardsPlayed,
          oldScore: index === 0 ? 100 : 30 - index,
          newScore: index === 0 ? 99 : 42 - index,
          squeakModifier: index === 0 ? -13 : 0,
          oldRanking: index + 1,
          newRanking: index + 1,
        },
      ]),
    );
    tableClients.get(roomCode)!.emit("fixtureScoreboard", {
      gameWinnerID: null,
      roundWinnerID: "host",
      playerRoundDetails,
    } satisfies IScoreboardMetadata);

    const dialog = page.getByRole("dialog");
    await dialog.getByText("Score breakdown", { exact: true }).waitFor();
    const hostCards = dialog.locator("#scoreboardAnimatedCardContainerhost");
    const mobileFontSize = await page.addStyleTag({
      content: "html { font-size: 20px; }",
    });
    const edges = await hostCards.evaluate((cards) => {
      const animation = cards.getBoundingClientRect();
      const scores = cards.previousElementSibling!.getBoundingClientRect();
      return {
        top: scores.top - animation.top,
        bottom: scores.bottom - animation.bottom,
      };
    });
    assert.ok(
      Math.abs(edges.top) < 1 && Math.abs(edges.bottom) < 1,
      "The score panel should share the animation's top and bottom edges",
    );
    await mobileFontSize.evaluate((style) => {
      style.parentNode?.removeChild(style);
    });

    const hostBreakdown = dialog.getByRole("group", {
      name: "host score breakdown",
    });
    for (const width of [1024, 1600]) {
      await page.setViewportSize({ width, height: 900 });
      await hostBreakdown.waitFor();
      const plus = hostBreakdown.getByText("+", { exact: true });
      await page.waitForFunction(
        (element) => getComputedStyle(element).opacity === "1",
        await plus.elementHandle(),
      );
      const total = hostBreakdown.getByText("-1", { exact: true });
      await total.waitFor({ state: "attached" });
      assert.equal(
        await total.evaluate((label) => {
          const wheel = label.parentElement!;
          const [sign, digit] = wheel.querySelectorAll(":scope > div");
          return (
            sign?.textContent === "-" &&
            wheel.clientHeight === digit?.clientHeight &&
            getComputedStyle(wheel).overflowY === "hidden"
          );
        }),
        true,
      );
      const counts = dialog.getByText("Cards played");
      assert.equal(await counts.count(), 5);
      for (const count of await counts.all()) {
        const { lines, fits } = await count.evaluate((element) => {
          const text = document.createRange();
          text.selectNode(element.firstChild!);
          const row = element.getBoundingClientRect();
          const number = element.lastElementChild!.getBoundingClientRect();
          return {
            lines: text.getClientRects().length,
            fits:
              text.getBoundingClientRect().right <= number.left &&
              number.right <=
                row.right - parseFloat(getComputedStyle(element).paddingRight) + 1,
          };
        });
        assert.equal(lines, 1, `Cards played should fit at ${width}px`);
        assert.ok(fits, `The card count should fit at ${width}px`);
      }
    }
  } finally {
    await table.close();
  }
});

void test(
  "mobile scoreboard borders and digit spacing fit long names and large scores",
  { timeout: 15_000 },
  async () => {
    const table = await openTable(8, { width: 320, height: 760 });
    try {
      const { page, roomCode } = table;
      const snapshot = sendSnapshot(roomCode);
      snapshot.players.host!.username = "averylongplayernamewithoutspaces";
      tableClients.get(roomCode)!.emit("fixtureSnapshot", snapshot);
      const oldScores = [99, 100, -99, -100, 999, 9999, -9999, 0];
      tableClients.get(roomCode)!.emit("fixtureScoreboard", {
        gameWinnerID: null,
        roundWinnerID: "host",
        playerRoundDetails: Object.fromEntries(
          Object.keys(snapshot.players).map((playerID, index) => [
            playerID,
            {
              playerID,
              cardsPlayed: createDeck().slice(0, 12),
              oldScore: oldScores[index]!,
              newScore: oldScores[index]! + 22,
              squeakModifier: 10,
              oldRanking: index + 1,
              newRanking: index + 1,
            },
          ]),
        ),
      } satisfies IScoreboardMetadata);

      const scores = page.getByRole("group", { name: "Player scores" });
      await scores.waitFor();
      const selected = scores.locator('button[aria-pressed="true"]');
      await page.waitForFunction(
        (button) => {
          for (
            let element: Element | null = button;
            element;
            element = element.parentElement
          ) {
            if (getComputedStyle(element).opacity !== "1") return false;
          }
          return true;
        },
        await selected.elementHandle(),
      );
      for (const width of [320, 360, 390, 430]) {
        await page.setViewportSize({ width, height: 760 });
        await page.waitForFunction(
          (list) =>
            [...list.querySelectorAll("button")].every((row) => {
              const wheel = row.lastElementChild!.firstElementChild!;
              return [
                ...wheel.querySelectorAll(':scope > div[aria-hidden="true"]'),
              ].every((digit) => digit.getBoundingClientRect().width >= 7);
            }),
          await scores.elementHandle(),
        );
        const layouts = await scores.evaluate((list) =>
          [...list.querySelectorAll("button")].map((row) => {
            const bounds = row.getBoundingClientRect();
            const wheel = row.lastElementChild!.firstElementChild!;
            const digits = [
              ...wheel.querySelectorAll(':scope > div[aria-hidden="true"]'),
            ];
            return {
              rowFits:
                row.scrollWidth <= row.clientWidth &&
                bounds.right <= list.getBoundingClientRect().right + 0.1,
              wheelFits:
                digits.reduce(
                  (total, digit) => total + digit.getBoundingClientRect().width,
                  0,
                ) <=
                wheel.getBoundingClientRect().width + 0.1,
              tabular: getComputedStyle(wheel).fontVariantNumeric,
            };
          }),
        );
        for (const layout of layouts) {
          assert.ok(layout.rowFits, `The row should fit at ${width}px`);
          assert.ok(
            layout.wheelFits,
            `The digits should keep their full width at ${width}px`,
          );
          assert.equal(layout.tabular, "tabular-nums");
        }

        const { data, info } = await sharp(await selected.screenshot())
          .removeAlpha()
          .raw()
          .toBuffer({ resolveWithObject: true });
        for (const edge of [0, info.width - 3]) {
          const pixels = [edge, edge + 1, edge + 2].map((x) => {
            const start =
              (Math.floor(info.height / 2) * info.width + x) * info.channels;
            return [...data.subarray(start, start + 3)];
          });
          assert.ok(
            pixels.some((pixel) => pixel.every((channel) => channel > 220)),
            `The selection border should be visible at x=${edge} on a ${width}px screen: ${JSON.stringify(pixels)}`,
          );
        }
      }
      const roundTotal = page.getByText("Round total");
      await roundTotal
        .getByText("22", { exact: true })
        .waitFor({ state: "attached" });
      await selected
        .getByText("121", { exact: true })
        .waitFor({ state: "attached" });
      await scores.getByRole("button", { name: /guest1/ }).click();
      await roundTotal
        .getByText("22", { exact: true })
        .waitFor({ state: "attached" });
    } finally {
      await table.close();
    }
  },
);

for (const hasTouch of [false, true]) {
  void test(
    `${hasTouch ? "touch" : "mouse"} deck presses finish scaling down after a quick release`,
    { timeout: 15_000 },
    async () => {
      const table = await openTable(
        2,
        { width: 390, height: 760 },
        { hasTouch },
      );
      try {
        const { page, roomCode } = table;
        await table.mount();
        deal(roomCode);
        await expectOpeningPiles(page, gameData[roomCode]!, "host");
        const deck = page.locator("#hostdeck");
        for (const resetDeck of [false, true]) {
          if (resetDeck) {
            const player = gameData[roomCode]!.players.host!;
            player.hand.push(...player.deck);
            player.deck = [];
            sendSnapshot(roomCode);
            await expectPile(page, "hostdeck", [], 1);
          }
          await deck.evaluate((element) =>
            element.setAttribute("data-min-press-scale", "1"),
          );
          const drawn = once(tableClients.get(roomCode)!, "playerDrawFromDeck");
          if (hasTouch) await deck.tap();
          else await deck.click();
          await drawn;
          await page.waitForFunction(
            (element) => {
              const scale = new DOMMatrixReadOnly(
                getComputedStyle(element.firstElementChild!).transform,
              ).a;
              const minimum = Math.min(
                Number(element.getAttribute("data-min-press-scale")),
                scale,
              );
              element.setAttribute("data-min-press-scale", String(minimum));
              return minimum <= 0.951 && Math.abs(scale - 1) < 0.001;
            },
            await deck.elementHandle(),
          );
        }

        await deck.hover();
        await page.mouse.down();
        await page.waitForFunction(
          (element) =>
            Math.abs(
              new DOMMatrixReadOnly(
                getComputedStyle(element.firstElementChild!).transform,
              ).a - 0.95,
            ) < 0.001,
          await deck.elementHandle(),
        );
        await deck.dispatchEvent("pointercancel");
        await page.mouse.move(0, 0);
        await page.mouse.up();
        await page.waitForFunction(
          (element) =>
            getComputedStyle(element.firstElementChild!).transform === "none",
          await deck.elementHandle(),
        );
      } finally {
        await table.close();
      }
    },
  );
}

for (const [device, viewport] of [
  ["mobile", { width: 390, height: 760 }],
  ["desktop", { width: 1600, height: 900 }],
] as const) {
  void test(
    `${device} scoreboard rows slide into their new ranks after the opening cards land`,
    { timeout: 15_000 },
    async () => {
      const table = await openTable(8, viewport);
      try {
        const { page, roomCode } = table;
        const snapshot = sendSnapshot(roomCode);
        const cardsPlayed = [openingAce, { value: "2", suit: "H" }];
        const playerRoundDetails = Object.fromEntries(
          Object.keys(snapshot.players).map((playerID, index) => [
            playerID,
            {
              playerID,
              cardsPlayed,
              oldScore: 30 - index,
              newScore: playerID === "guest1" ? 33 : 32 - index,
              squeakModifier: playerID === "guest1" ? 2 : 0,
              oldRanking: index + 1,
              newRanking: index < 2 ? 2 - index : index + 1,
            },
          ]),
        );
        tableClients.get(roomCode)!.emit("fixtureScoreboard", {
          gameWinnerID: null,
          roundWinnerID: "guest1",
          playerRoundDetails,
        } satisfies IScoreboardMetadata);

        const rows = page
          .getByRole("group", { name: "Player scores" })
          .getByRole("button");
        await rows.first().getByText("host", { exact: true }).waitFor();
        const promotedRow = rows.filter({ hasText: "guest1" });
        assert.match(await promotedRow.innerText(), /2nd/);

        await page.waitForFunction(
          () => {
            const row = document.querySelector(
              '[aria-label="Player scores"] button',
            );
            const lastCard = document.getElementById(
              "scoreboardAnimatedCard1host",
            );
            return (
              row?.textContent?.includes("guest1") &&
              row.textContent.includes("1st") &&
              new DOMMatrixReadOnly(getComputedStyle(row).transform).m42 > 1 &&
              lastCard &&
              Math.abs(
                new DOMMatrixReadOnly(getComputedStyle(lastCard).transform).m42,
              ) < 1
            );
          },
          undefined,
          { timeout: 7000 },
        );
        await page.waitForFunction(() => {
          const row = document.querySelector(
            '[aria-label="Player scores"] button',
          );
          return (
            row &&
            Math.abs(
              new DOMMatrixReadOnly(getComputedStyle(row).transform).m42,
            ) < 1
          );
        });
        assert.match(await rows.first().innerText(), /1st.*guest1/s);
        assert.match(await rows.nth(1).innerText(), /2nd.*host/s);
      } finally {
        await table.close();
      }
    },
  );

  void test(
    `${device} scoreboard drops only the opening player's cards and confetti falls below it`,
    { timeout: 20000 },
    async () => {
      const table = await openTable(8, viewport);
      try {
        const snapshot = sendSnapshot(table.roomCode);
        snapshot.players.guest1!.color = "oklch(55% 0.13 250)";
        snapshot.players.guest2!.botDifficulty = "Medium";
        const client = tableClients.get(table.roomCode)!;
        client.emit("fixtureSnapshot", snapshot);
        const playerRoundDetails = Object.fromEntries(
          Object.keys(snapshot.players).map((playerID, index) => [
            playerID,
            {
              playerID,
              cardsPlayed: [
                openingAce,
                { value: "2", suit: "C" },
                { value: "3", suit: "D" },
                { value: "4", suit: "S" },
              ],
              oldScore: 30 - index,
              newScore: 31 - index,
              squeakModifier: playerID === "guest1" ? 2 : -2,
              oldRanking: index + 1,
              newRanking: index + 1,
            },
          ]),
        );
        client.emit("fixtureScoreboard", {
          gameWinnerID: null,
          roundWinnerID: "guest1",
          playerRoundDetails,
        } satisfies IScoreboardMetadata);

        const { page } = table;
        const dialog = page.getByRole("dialog");
        await dialog.waitFor();
        await page.waitForFunction(() => {
          const first = document.getElementById("scoreboardAnimatedCard0host");
          const second = document.getElementById("scoreboardAnimatedCard1host");
          return (
            first &&
            second &&
            new DOMMatrixReadOnly(getComputedStyle(first).transform).m42 >
              -150 &&
            new DOMMatrixReadOnly(getComputedStyle(second).transform).m42 <
              -195
          );
        });

        const modifierWidth = (label: string) =>
          dialog
            .getByText(label, { exact: true })
            .filter({ visible: true })
            .evaluate((element) => element.parentElement!.offsetWidth);
        const penaltyWidth = await modifierWidth("Squeak penalty");
        for (const player of ["guest1", "guest2", "host", "guest1"]) {
          await dialog
            .getByRole("button", { name: new RegExp(player) })
            .click();
          const cards = dialog.locator(
            `#scoreboardAnimatedCardContainer${player} > div`,
          );
          await cards.first().waitFor();
          assert.deepEqual(
            await cards.evaluateAll((elements) =>
              elements.map(
                (card) =>
                  new DOMMatrixReadOnly(getComputedStyle(card).transform).m42,
              ),
            ),
            [0, 0, 0, 0],
          );
        }

        assert.equal(await modifierWidth("Squeak bonus"), penaltyWidth);
        await dialog.getByText("2nd Place", { exact: true }).waitFor();

        const winner = dialog.getByText(/guest1 won the round/);
        const banner = winner.locator(device === "desktop" ? ".." : "../..");
        const winnerAvatar = banner.getByRole("img", { name: "Player Icon" });
        assert.deepEqual(
          await winnerAvatar.evaluate((image) => ({
            circle: image.parentElement!.clientWidth,
            padding: getComputedStyle(image).padding,
          })),
          { circle: 32, padding: "4px" },
        );
        const botIcon = dialog
          .getByRole("button", { name: /Bot guest2/ })
          .locator("svg");
        assert.equal(
          await botIcon.evaluate((icon) => {
            const { width, height } = icon.getBoundingClientRect();
            return Math.abs(width / height - 640 / 512) < 0.01;
          }),
          true,
        );

        if (device === "desktop") {
          const scores = dialog.getByRole("group", { name: "Player scores" });
          const detail = dialog.getByRole("group", {
            name: "guest1 score breakdown",
          });
          const [avatarHeader, scoreRows] = await Promise.all([
            detail
              .getByText("guest1", { exact: true })
              .locator("..")
              .boundingBox(),
            detail.getByText("Cards played").locator("..").boundingBox(),
          ]);
          assert.ok(avatarHeader && scoreRows);
          assert.ok(
            Math.abs(avatarHeader.y + avatarHeader.height - scoreRows.y) < 1,
            "The score rows should start directly below the avatar header",
          );
          const playerHeader = await scores
            .getByText("Player", { exact: true })
            .boundingBox();
          const guestButton = scores.getByRole("button", { name: /guest1/ });
          const guestName = await guestButton
            .getByText("guest1", { exact: true })
            .boundingBox();
          assert.ok(playerHeader && guestName);
          assert.ok(Math.abs(playerHeader.x - guestName.x) < 1);
          assert.equal(
            await guestButton.evaluate(
              (button) => getComputedStyle(button).backgroundColor,
            ),
            "oklch(0.55 0.13 250)",
          );
          await page.waitForFunction(
            (element) => getComputedStyle(element).opacity === "1",
            await banner.elementHandle(),
            { timeout: 8000 },
          );
          await page.locator("canvas").waitFor({ timeout: 8000 });
          for (const [side, direction] of [
            ["left", 1],
            ["right", -1],
          ] as const) {
            const cannon = banner.getByRole("img", {
              name: `${side} celebratory confetti cannon`,
            });
            assert.equal(
              await cannon.evaluate((image, inward) => {
                const { c, d } = new DOMMatrixReadOnly(
                  getComputedStyle(image).transform,
                );
                // The mouth points down in the unrotated SVG.
                return inward * c > 0 && d < 0;
              }, direction),
              true,
            );
          }
          const [title, round] = await Promise.all([
            dialog.getByText("Scoreboard", { exact: true }).boundingBox(),
            dialog.getByText("Round 1", { exact: true }).boundingBox(),
          ]);
          assert.ok(
            title &&
              round &&
              title.x < round.x &&
              Math.abs(title.y - round.y) < 8,
          );
          const [modalBox, bannerBox, detailBox] = await Promise.all([
            dialog.boundingBox(),
            banner.boundingBox(),
            detail.boundingBox(),
          ]);
          assert.ok(modalBox && bannerBox && detailBox);
          assert.ok(modalBox.width <= 680);
          assert.ok(detailBox.width <= 290);
          assert.ok(bannerBox.x < detailBox.x);
          assert.ok(
            Math.abs(
              bannerBox.y + bannerBox.height - detailBox.y - detailBox.height,
            ) < 2,
          );
        }

        await page.locator("canvas").waitFor({ timeout: 8500 });
        await page.waitForFunction(
          (scoreboard) => {
            const canvas = document.querySelector("canvas");
            if (!canvas?.width || !canvas.height) return false;
            const bounds = canvas.getBoundingClientRect();
            const bottom = scoreboard.getBoundingClientRect().bottom + 16;
            if (bounds.bottom <= bottom) return false;
            const startY = Math.ceil(
              ((bottom - bounds.top) * canvas.height) / bounds.height,
            );
            const sample = document.createElement("canvas");
            sample.width = canvas.width;
            sample.height = canvas.height - startY;
            const context = sample.getContext("2d")!;
            context.drawImage(canvas, 0, -startY);
            const pixels = context.getImageData(
              0,
              0,
              sample.width,
              sample.height,
            ).data;
            return pixels.some((value, index) => index % 4 === 3 && value > 64);
          },
          await dialog.elementHandle(),
          { polling: 100, timeout: 6000 },
        );
      } finally {
        await table.close();
      }
    },
  );
}

void test(
  "resizing through the next-round handoff keeps the play screen contained and dimmed",
  { timeout: 15_000 },
  async () => {
    const table = await openTable(5, { width: 1600, height: 900 });
    try {
      const { page, roomCode } = table;
      const client = tableClients.get(roomCode)!;
      await table.mount();
      client.emit("fixtureScoreboard", {
        gameWinnerID: null,
        roundWinnerID: "host",
        playerRoundDetails: {},
      } satisfies IScoreboardMetadata);
      await page.getByRole("dialog", { name: "Round over!" }).waitFor();

      const backdrop = await page
        .locator('[data-open][class~="bg-black/70"]')
        .elementHandle();
      assert.ok(backdrop);
      await page.waitForFunction(
        (element) => getComputedStyle(element).opacity === "1",
        backdrop,
      );
      const stopSampling = await page.evaluateHandle((overlay) => {
        const failures = new Set<string>();
        const timer = setInterval(() => {
          const root = document.documentElement;
          if (
            root.scrollWidth > root.clientWidth ||
            root.scrollHeight > root.clientHeight
          ) {
            failures.add(
              `The page overflowed at ${root.clientWidth}×${root.clientHeight}`,
            );
          }
          if (
            !overlay.isConnected ||
            Number(getComputedStyle(overlay).opacity) < 0.99
          ) {
            failures.add("The backdrop faded or was replaced during the handoff");
          }
        }, 10);
        return () => {
          clearInterval(timer);
          return [...failures];
        };
      }, backdrop);

      await page.setViewportSize({ width: 390, height: 760 });
      gameData[roomCode] = makeGame(5, 2);
      client.emit("startNewRound", { roomCode, gameData: gameData[roomCode] });
      await page.setViewportSize({ width: 300, height: 220 });

      const shuffle = page.getByRole("dialog", {
        name: "Shuffling deck for round 2",
      });
      await shuffle.getByText("Shuffling decks").waitFor();
      const bounds = await shuffle.boundingBox();
      assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 300);
      assert.ok(bounds.y >= 0 && bounds.y + bounds.height <= 220);
      assert.deepEqual(await stopSampling.evaluate((stop) => stop()), []);

      const shuffleFrames = await shuffle
        .locator("#animatedShufflingCard1")
        .evaluate((card) => {
          const animation = card.getAnimations()[0]!;
          const previousTime = animation.currentTime;
          const transforms = [3000, 4300, 5200].map((time) => {
            animation.currentTime = time;
            return getComputedStyle(card).transform;
          });
          animation.currentTime = previousTime;
          return transforms;
        });
      assert.notEqual(shuffleFrames[0], shuffleFrames[1]);
      assert.equal(shuffleFrames[0], shuffleFrames[2]);

      await page.getByRole("dialog").waitFor({ state: "detached", timeout: 8000 });

      await page.setViewportSize({ width: 700, height: 365 });
      await page.mouse.wheel(400, 400);
      assert.deepEqual(
        await page.evaluate(() => {
          const root = document.documentElement;
          return [
            root.scrollWidth - root.clientWidth,
            root.scrollHeight - root.clientHeight,
            scrollX,
            scrollY,
          ];
        }),
        [0, 0, 0, 0],
      );
    } finally {
      await table.close();
    }
  },
);
