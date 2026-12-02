import assert from "node:assert/strict";
import { once } from "node:events";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { relative, resolve } from "node:path";
import { after, before, test } from "node:test";
import { build } from "esbuild";
import { chromium, type Browser, type Page } from "playwright";
import postcss from "postcss";
import { Server, type Socket } from "socket.io";
import tailwindcss from "tailwindcss";
import { drawFromDeckHandler } from "../../src/server/socket/handlers/drawFromDeckHandler";
import { proposedCardDropHandler } from "../../src/server/socket/handlers/proposedCardDropHandler";
import { drawInitialSqueakStackCardFromDeck } from "../../src/server/socket/helpers/drawInitialSqueakStackCardFromDeck";
import { handToBoard } from "../../src/server/socket/helpers/handToBoard";
import type {
  IGameData,
  IGameMetadata,
  IRoomPlayersMetadata,
  IScoreboardMetadata,
  PlayerSocket,
} from "../../src/types/socket";
import { createDeck } from "../../src/utils/generateDeckAndSqueakCards";

const gameData: IGameData = {};
const tableClients = new Map<string, Socket>();
const roomReady = new Map<string, (socket: Socket) => void>();
const openingAce = { value: "A", suit: "H" };
process.env.SKIP_ENV_VALIDATION = "1";
process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:1/test";
Object.assign(globalThis, {
  prisma: {
    room: { update: async () => ({}) },
    analytics: { upsert: async () => ({}) },
  },
});
const { startGameHandler } =
  await import("../../src/server/socket/handlers/startGameHandler");
let browser: Browser;
let io: Server;
let address: string;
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
            { filter: /^(@clerk\/nextjs|~\/utils\/api)$/ },
            ({ path }) => ({ path, namespace: "test-services" }),
          );
          builder.onLoad(
            { filter: /.*/, namespace: "test-services" },
            ({ path }) => ({
              contents:
                path === "@clerk/nextjs"
                  ? "export const useAuth = () => ({isLoaded: true, isSignedIn: false, userId: null});"
                  : "export const api = {users: {getUserByID: {useQuery: () => ({})}}};",
            }),
          );
          builder.onResolve(
            { filter: /\.(webp|png|svg)$/ },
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
  const css = await postcss([tailwindcss("./tailwind.config.ts")]).process(
    globalStyles,
    { from: "src/styles/globals.css" },
  );
  const server = createServer((request, response) => {
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (path === "/") {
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
    } else if (/^\/(cards|avatars|buzzer|scoreboard)\//.test(path)) {
      const file = resolve("public", "." + decodeURIComponent(path));
      const localPath = relative("public", file);
      if (localPath.startsWith("..")) return response.writeHead(404).end();
      const type = path.endsWith(".webp")
        ? "image/webp"
        : path.endsWith(".png")
          ? "image/png"
          : "image/svg+xml";
      response.setHeader("Content-Type", type);
      void readFile(file).then(
        (data) => response.end(data),
        () => response.writeHead(404).end(),
      );
    } else {
      response.writeHead(404).end();
    }
  });
  io = new Server(server, { path: "/api/socket" });
  io.on("connection", (socket: PlayerSocket) => {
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
) {
  const roomCode = `GAME${++nextRoom}`;
  gameData[roomCode] = makeGame(seats);
  const page = await browser.newPage({ viewport });
  page.setDefaultTimeout(5000);
  const errors: Error[] = [];
  page.on("pageerror", (error) => errors.push(error));
  const connected = new Promise<Socket>((resolve) =>
    roomReady.set(roomCode, resolve),
  );
  const scriptError = page.waitForEvent("pageerror").then((error) => {
    throw error;
  });
  const [, socket] = await Promise.all([
    page.goto(`${address}/?room=${roomCode}`),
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
            botIntervals: [],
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

async function dragStackToEmptyCell(page: Page, stack: number) {
  const start = await page.locator(`#hostsqueakHand${stack} img`).boundingBox();
  const target = await page.locator("#cell00").boundingBox();
  assert.ok(start && target);
  await page.mouse.move(start.x + start.width / 2, start.y + start.height / 2);
  await page.mouse.down();
  await page.mouse.move(
    target.x + target.width / 2,
    target.y + target.height / 2,
    { steps: 8 },
  );
  await page.waitForFunction(
    () => document.getElementById("parentCell00")?.style.opacity === "0.35",
  );
  await page.mouse.up();
  await page.waitForFunction(
    () => document.getElementById("parentCell00")?.style.opacity !== "0.35",
  );
}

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
      await dragStackToEmptyCell(table.page, 1);
      await expectPile(table.page, "cell00", []);
      await expectPile(table.page, "hostsqueakHand1", [
        `${otherCard.value}${otherCard.suit} card`,
      ]);
      assert.equal(game.board[0]![0], null);
      assert.deepEqual(player.squeakHand[1], [otherCard]);

      await dragStackToEmptyCell(table.page, 0);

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

void test(
  "simultaneous offscreen plays render on the board and a King clears its pile",
  { timeout: 15_000 },
  async () => {
    const table = await openTable(8, { width: 1600, height: 900 });
    try {
      const game = gameData[table.roomCode]!;
      game.board[0]![0] = { value: "Q", suit: "C" };
      sendSnapshot(table.roomCode);
      await table.mount();
      const king = { value: "K", suit: "C" };
      game.players.guest5!.hand = [king];
      game.players.guest6!.hand = [openingAce];
      for (const [playerID, col, card] of [
        ["guest5", 0, king],
        ["guest6", 1, openingAce],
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
      await expectPile(table.page, "cell00", ["KC card"]);
      await expectPile(table.page, "cell01", ["AH card"]);
      await expectPile(table.page, "cell00", []);
      await expectPile(table.page, "cell01", ["AH card"]);
      assert.equal(
        await table.page.locator("#guest5deck, #guest6deck").count(),
        0,
      );
    } finally {
      await table.close();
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

for (const [device, viewport] of [
  ["mobile", { width: 390, height: 760 }],
  ["desktop", { width: 1600, height: 900 }],
] as const) {
  void test(
    `${device} scoreboard staggers card slides each time a different player is selected`,
    { timeout: 20000 },
    async () => {
      const table = await openTable(8, viewport);
      try {
        const snapshot = sendSnapshot(table.roomCode);
        snapshot.players.guest1!.color = "oklch(55% 0.13 250)";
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
              squeakModifier: 0,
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
        for (const player of ["guest1", "guest2", "guest1"]) {
          await dialog
            .getByRole("button", { name: new RegExp(player) })
            .click();
          await page.waitForFunction((playerID) => {
            const first = document.getElementById(
              `scoreboardAnimatedCard0${playerID}`,
            );
            const second = document.getElementById(
              `scoreboardAnimatedCard1${playerID}`,
            );
            if (!first || !second) return false;
            return (
              new DOMMatrixReadOnly(getComputedStyle(first).transform).m42 >
                -150 &&
              new DOMMatrixReadOnly(getComputedStyle(second).transform).m42 <
                -195
            );
          }, player);
          await page.waitForFunction((playerID) => {
            const second = document.getElementById(
              `scoreboardAnimatedCard1${playerID}`,
            );
            return (
              second &&
              Math.abs(
                new DOMMatrixReadOnly(getComputedStyle(second).transform).m42,
              ) < 1
            );
          }, player);
        }

        await dialog.getByText("2nd Place", { exact: true }).waitFor();

        if (device === "desktop") {
          const scores = dialog.getByRole("group", { name: "Player scores" });
          const detail = dialog.getByRole("group", {
            name: "guest1 score breakdown",
          });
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
          const winner = dialog.getByText(/guest1 won the round/);
          const banner = await winner.locator("..").elementHandle();
          await page.waitForFunction(
            (element) => getComputedStyle(element).opacity === "1",
            banner,
          );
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
            winner.locator("..").boundingBox(),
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
      } finally {
        await table.close();
      }
    },
  );
}
