import type { ICard } from "../src/utils/generateDeckAndSqueakCards";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import test from "node:test";
import type { NextApiRequest, NextApiResponse } from "next";
import { Server } from "socket.io";
import { io as connectSocket } from "socket.io-client";
import type {
  IGameData,
  IMiscRoomData,
  IRoomData,
  JoinRoomSnapshot,
  PlayerSocket,
} from "../src/types/socket";
import { createDeck } from "../src/utils/generateDeckAndSqueakCards";
import { boardCardFlightMs } from "../src/utils/roundTiming";
import { scheduleRoundTask } from "../src/server/socket/helpers/scheduleRoundTask";
import { roundPauseHandler } from "../src/server/socket/handlers/roundPauseHandler";
import { drawFromDeckHandler } from "../src/server/socket/handlers/drawFromDeckHandler";

// Never load real credentials or connect to the project database in these tests.
process.env.SKIP_ENV_VALIDATION = "1";
process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:1/test";
process.env.CRON_JOB_SECRET = "test-only-secret";
const unexpectedQuery = () => {
  throw new Error("Unexpected database call in test");
};
Object.assign(globalThis, {
  prisma: {
    room: { update: unexpectedQuery, findMany: unexpectedQuery },
    stats: { findUnique: unexpectedQuery, update: unexpectedQuery },
    user: { upsert: unexpectedQuery },
    analytics: { upsert: async () => ({}) },
  },
});
const { prisma } = await import("../src/server/db");
const { castVoteHandler } =
  await import("../src/server/socket/handlers/castVoteHandler");
const { joinRoomHandler } =
  await import("../src/server/socket/handlers/joinRoomHandler");
const { updateRoomConfigHandler } =
  await import("../src/server/socket/handlers/updateRoomConfigHandler");
const { proposedCardDropHandler } =
  await import("../src/server/socket/handlers/proposedCardDropHandler");
const { leaveRoom } =
  await import("../src/server/socket/handlers/leaveRoomHandler");
const { rejoinRoomHandler } =
  await import("../src/server/socket/handlers/rejoinRoomHandler");
const { resetGameHandler } =
  await import("../src/server/socket/handlers/resetGameHandler");
const { generateAndEmitScoreboard } =
  await import("../src/server/socket/handlers/roundOverHandler");
const { usersRouter } = await import("../src/server/api/routers/users");
const { default: cronHandler } = await import("../src/pages/api/cron");
const { socketState, removeRoomState } =
  await import("../src/server/socket/state");
const { recordAnalytics } = await import("../src/server/analytics");
const { startGameHandler } =
  await import("../src/server/socket/handlers/startGameHandler");
const { botMoveHandler } =
  await import("../src/server/socket/handlers/botMoveHandler");
const { createRoomHandler } =
  await import("../src/server/socket/handlers/createRoomHandler");
const { default: pageViewHandler } =
  await import("../src/pages/api/analytics/page-view");
const { default: socketHandler } = await import("../src/pages/api/socket");

void test("socket bootstrap refreshes the connection handler on an existing HTTP server", async () => {
  const httpServer: ReturnType<typeof createServer> & { io?: Server } =
    createServer((req, res) => {
      socketHandler(req as NextApiRequest, res as NextApiResponse);
    });
  const io = new Server(httpServer, { path: "/api/socket" });
  httpServer.io = io;
  let legacyConnections = 0;
  io.on("connection", function onConnection() {
    legacyConnections++;
  });
  httpServer.listen(0, "127.0.0.1");
  await once(httpServer, "listening");
  const address = httpServer.address();
  assert.ok(address && typeof address === "object");
  const url = `http://127.0.0.1:${address.port}`;
  const client = connectSocket(url, {
    path: "/api/socket",
    autoConnect: false,
    reconnection: false,
  });
  try {
    for (let i = 0; i < 2; i++) {
      assert.equal((await fetch(`${url}/api/socket`)).status, 200);
    }
    assert.equal(httpServer.io, io);
    const connected = new Promise<void>((resolve, reject) => {
      client.once("connect", resolve);
      client.once("connect_error", reject);
    });
    client.connect();
    await connected;
    assert.equal(legacyConnections, 0);
    const ping: unknown = await client
      .timeout(1000)
      .emitWithAck("measurePlayerPing", null);
    assert.equal(typeof ping, "number");
    assert.equal(
      await client
        .timeout(1000)
        .emitWithAck("setRoundPaused", {
          roomCode: "TEST",
          round: 1,
          paused: true,
        }),
      false,
    );
    assert.equal(io.sockets.listenerCount("connection"), 1);
  } finally {
    client.disconnect();
    await io.close();
  }
});

function fixture() {
  const player = {
    username: "Player",
    avatarPath: "/avatars/rabbit.svg",
    color: "red",
    cardBackVariant: "Standard",
    deckHueRotation: 0,
  };
  const roomData: IRoomData = {
    TEST: {
      roomConfig: {
        code: "TEST",
        hostUserID: "a",
        hostUsername: "Player",
        playersInRoom: 2,
        playerIDsInRoom: ["a", "b"],
        maxPlayers: 5,
        pointsToWin: 100,
        isPublic: false,
        gameStarted: true,
      },
      players: { a: { ...player }, b: { ...player } },
    },
  };
  const gameData: IGameData = {
    TEST: {
      board: Array.from({ length: 4 }, () => Array<ICard | null>(5).fill(null)),
      currentRound: 1,
      pausedAt: null,
      playerIDsThatLeftMidgame: [],
      players: Object.fromEntries(
        ["a", "b"].map((id) => [
          id,
          {
            deck: createDeck(),
            hand: [],
            squeakDeck: [],
            squeakHand: [[], [], [], []],
            totalPoints: 0,
            rankInRoom: 1,
          },
        ]),
      ),
    },
  };
  const miscRoomData: IMiscRoomData = {
    TEST: {
      boardTimestamps: Array.from({ length: 4 }, () =>
        Array<number>(5).fill(0),
      ),
      preventOtherPlayersFromSqueaking: false,
      scoreboardMetadata: null,
      currentVotes: [],
      voteType: null,
    },
  };
  const events: string[] = [];
  const io = {
    in: () => ({ emit: (event: string) => events.push(event) }),
  } as unknown as Server;
  function socket(playerID: string) {
    const handlers = new Map<string, (...args: unknown[]) => unknown>();
    const received: string[] = [];
    const value = {
      data: { playerID },
      rooms: new Set(["TEST"]),
      join: () => undefined,
      leave: () => undefined,
      emit: (event: string) => received.push(event),
      on: (event: string, callback: (...args: unknown[]) => unknown) =>
        handlers.set(event, callback),
    } as unknown as PlayerSocket;
    return {
      value,
      received,
      send: (event: string, ...args: unknown[]) =>
        handlers.get(event)!(...args),
    };
  }
  return { roomData, gameData, miscRoomData, io, events, socket };
}

void test("only the human in an active bot game can pause its current round", () => {
  const f = fixture();
  const human = f.socket("a");
  const opponent = f.socket("b");
  for (const { value } of [human, opponent]) {
    roundPauseHandler(f.io, value, f.gameData, f.roomData, f.miscRoomData);
  }
  const request = { roomCode: "TEST", round: 1, paused: true };
  human.send("setRoundPaused", request);
  assert.equal(f.gameData.TEST!.pausedAt, null);
  f.roomData.TEST!.players.b!.botDifficulty = "Medium";
  delete f.gameData.TEST!.pausedAt;
  human.send("setRoundPaused", request);
  assert.equal(f.gameData.TEST!.pausedAt, undefined);
  f.gameData.TEST!.pausedAt = null;
  opponent.send("setRoundPaused", request);
  human.send("setRoundPaused", { ...request, round: 2 });
  human.value.rooms.delete("TEST");
  human.send("setRoundPaused", request);
  assert.deepEqual(f.events, []);
  human.value.rooms.add("TEST");
  f.miscRoomData.TEST!.preventOtherPlayersFromSqueaking = true;
  human.send("setRoundPaused", request);
  assert.deepEqual(f.events, []);
  f.miscRoomData.TEST!.preventOtherPlayersFromSqueaking = false;
  human.send("setRoundPaused", request);
  assert.ok(f.gameData.TEST!.pausedAt);

  const action = { roomCode: "TEST", playerID: "a" };
  const ace = { value: "A", suit: "H" };
  f.gameData.TEST!.players.a!.hand.push(ace);
  drawFromDeckHandler(f.io, human.value, f.gameData, f.miscRoomData);
  proposedCardDropHandler(f.io, human.value, f.gameData, f.miscRoomData);
  castVoteHandler(f.io, human.value, f.gameData, f.miscRoomData, f.roomData);
  human.send("playerDrawFromDeck", action);
  human.send("proposedCardDrop", {
    ...action,
    card: ace,
    handStart: true,
    boardEndLocation: { row: 0, col: 0 },
  });
  human.send("castVote", {
    ...action,
    voteType: "endRound",
    voteDirection: "for",
  });
  generateAndEmitScoreboard({ ...f, ...action, playerWhoSqueakedID: "a" });
  assert.deepEqual(f.gameData.TEST!.players.a!.hand, [ace]);
  assert.deepEqual(human.received, ["cardDropDenied"]);
  assert.deepEqual(f.events, ["roundPauseChanged"]);
  assert.equal(f.miscRoomData.TEST!.scoreboardMetadata, null);
});

void test("pausing preserves the remaining opening deal and bot turn delays", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 10000 });
  t.mock.method(prisma.room, "update", async () => ({}));
  t.mock.method(Math, "random", () => 0.5);
  const f = fixture();
  f.roomData.TEST!.roomConfig.gameStarted = false;
  f.roomData.TEST!.players.b!.botDifficulty = "Expert";
  const human = f.socket("a");
  startGameHandler(f.io, human.value, f.roomData, f.gameData, f.miscRoomData);
  roundPauseHandler(f.io, human.value, f.gameData, f.roomData, f.miscRoomData);
  await human.send("startGame", { roomCode: "TEST", firstRound: true });
  const pause = (paused: boolean) =>
    human.send("setRoundPaused", { roomCode: "TEST", round: 1, paused });
  const { players } = f.gameData.TEST!;
  t.mock.timers.tick(2900);
  pause(true);
  t.mock.timers.tick(10000);
  pause(true);
  t.mock.timers.tick(10000);
  assert.equal(players.a!.squeakHand[0]!.length, 0);
  pause(false);
  pause(false);
  t.mock.timers.tick(99);
  assert.equal(players.a!.squeakHand[0]!.length, 0);
  t.mock.timers.tick(1);
  assert.equal(players.a!.squeakHand[0]!.length, 1);

  t.mock.timers.tick(4900);
  assert.equal(players.b!.squeakHand[3]!.length, 1);
  const turns = () =>
    f.events.filter((event) =>
      ["playerDrawnFromDeck", "cardDropApproved"].includes(event),
    ).length;
  pause(true);
  t.mock.timers.tick(60000);
  assert.equal(turns(), 0);
  pause(false);
  t.mock.timers.tick(99);
  assert.equal(turns(), 0);
  t.mock.timers.tick(1);
  assert.equal(turns(), 1);
  t.mock.timers.tick(3000);
  assert.equal(turns(), 2);
});

void test("an Expert bot follows a planned setup through to a Squeak refill", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 10000 });
  const { io, roomData, gameData, miscRoomData, events } = fixture();
  roomData.TEST!.players.b!.botDifficulty = "Expert";
  const game = gameData.TEST!;
  const bot = game.players.b!;
  const ace = { value: "A", suit: "H" };
  const two = { value: "2", suit: "H" };
  const refill = { value: "3", suit: "D" };
  bot.hand = [ace, { value: "7", suit: "D" }];
  bot.squeakHand = [[two], [{ value: "8", suit: "C" }], [], []];
  bot.squeakDeck = [{ value: "9", suit: "C" }, refill];

  const move = () =>
    botMoveHandler(io, "TEST", gameData, roomData, miscRoomData, "b");
  move();
  assert.deepEqual(bot.hand, [ace]);
  t.mock.timers.tick(3000);
  move();
  const aceRow = game.board.find((row) => row.includes(ace))!;
  const aceCol = aceRow.indexOf(ace);
  assert.ok(aceCol >= 0);

  move();
  t.mock.timers.tick(boardCardFlightMs + 499);
  assert.deepEqual(aceRow[aceCol], ace);
  t.mock.timers.tick(1);
  assert.deepEqual(aceRow[aceCol], two);
  t.mock.timers.tick(500);
  assert.deepEqual(bot.squeakHand[0], [refill]);
  assert.equal(bot.squeakDeck.length, 1);
  assert.deepEqual(events, [
    "cardDropApproved",
    "cardDropApproved",
    "cardDropApproved",
    "cardDrawnFromSqueakDeck",
  ]);
});

void test("bots choose among available cells when starting a board pile", (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: 10000 });
  t.mock.method(Math, "random", () => 0.99);

  for (const difficulty of ["Easy", "Medium", "Hard", "Expert"] as const) {
    const { io, roomData, gameData, miscRoomData } = fixture();
    roomData.TEST!.players.b!.botDifficulty = difficulty;
    const { board, players } = gameData.TEST!;
    const ace = { value: "A", suit: "H" };
    players.b!.hand = [ace];
    players.b!.squeakDeck = [{ value: "3", suit: "D" }];
    board[3]![4] = { value: "A", suit: "C" };
    miscRoomData.TEST!.boardTimestamps[3]![3] = Date.now();

    botMoveHandler(io, "TEST", gameData, roomData, miscRoomData, "b");

    assert.equal(board[3]![2], ace);
    assert.equal(board[3]![3], null);
  }
});

void test("a bot waiting on a board pile leaves the card in hand if the pile changes", (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 10000 });
  const { io, roomData, gameData, miscRoomData, events } = fixture();
  roomData.TEST!.players.b!.botDifficulty = "Hard";
  const game = gameData.TEST!;
  const bot = game.players.b!;
  const two = { value: "2", suit: "H" };
  bot.hand = [two];
  bot.squeakDeck = [{ value: "3", suit: "D" }];
  game.board[0]![0] = { value: "A", suit: "H" };
  miscRoomData.TEST!.boardTimestamps[0]![0] = Date.now();

  botMoveHandler(io, "TEST", gameData, roomData, miscRoomData, "b");
  assert.deepEqual(events, []);
  game.board[0]![0] = { ...two };
  t.mock.timers.tick(boardCardFlightMs + 2500);
  assert.deepEqual(bot.hand, [two]);
  assert.deepEqual(events, []);
});

void test("each player can vote only once and old vote timers cannot clear a later vote", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const f = fixture();
  const a = f.socket("a"),
    b = f.socket("b");
  for (const s of [a, b])
    castVoteHandler(f.io, s.value, f.gameData, f.miscRoomData, f.roomData);
  const vote = {
    roomCode: "TEST",
    voteType: "rotateDecks",
    voteDirection: "for",
  };
  a.send("castVote", vote);
  a.send("castVote", vote);
  assert.deepEqual(f.miscRoomData.TEST!.currentVotes, ["agree"]);
  t.mock.timers.tick(10000);
  b.send("castVote", vote);
  assert.ok(f.events.includes("decksWereRotated"));
  a.send("castVote", vote);
  t.mock.timers.tick(20000);
  assert.deepEqual(f.miscRoomData.TEST!.currentVotes, ["agree"]);
  t.mock.timers.tick(10000);
  assert.deepEqual(f.miscRoomData.TEST!.currentVotes, []);
});

void test("repeated joins do not consume another slot and started games reject new players", async () => {
  const f = fixture();
  f.roomData.TEST!.roomConfig.gameStarted = false;
  const a = f.socket("a");
  joinRoomHandler(f.io, a.value, f.roomData);
  await a.send("joinRoom", {
    code: "TEST",
    userID: "a",
    playerMetadata: f.roomData.TEST!.players.a,
  });
  assert.equal(f.roomData.TEST!.roomConfig.playersInRoom, 2);
  assert.deepEqual(f.roomData.TEST!.roomConfig.playerIDsInRoom, ["a", "b"]);
  f.roomData.TEST!.roomConfig.gameStarted = true;
  let response: unknown;
  await a.send(
    "joinRoom",
    { code: "TEST", userID: "new", playerMetadata: f.roomData.TEST!.players.a },
    (value: unknown) => {
      response = value;
    },
  );
  assert.equal(response, "gameStarted");
  assert.equal(f.roomData.TEST!.players.new, undefined);
});

void test("lobby joins preserve the default acknowledgement and can return a room snapshot", async (t) => {
  t.mock.method(prisma.room, "update", async () => ({}));
  const { roomData } = fixture();
  const room = roomData.TEST!;
  room.roomConfig.gameStarted = false;
  const httpServer = createServer();
  const server = new Server(httpServer);
  server.on("connection", (socket: PlayerSocket) => {
    joinRoomHandler(server, socket, roomData);
  });
  httpServer.listen(0, "127.0.0.1");
  await once(httpServer, "listening");
  const address = httpServer.address();
  assert.ok(address && typeof address === "object");
  const client = connectSocket(`http://127.0.0.1:${address.port}`);

  try {
    const request = {
      code: "TEST",
      userID: "guest",
      playerMetadata: { ...room.players.a, username: "Guest" },
    };
    assert.equal(
      await client.timeout(3000).emitWithAck("joinRoom", request),
      undefined,
    );
    assert.equal(
      await client.timeout(3000).emitWithAck("joinRoom", request),
      undefined,
    );
    const snapshot = await new Promise<JoinRoomSnapshot>((resolve, reject) => {
      client.timeout(3000).emit(
        "joinRoom",
        { ...request, includeSnapshot: true },
        (error: Error | null, response: string | null, state: JoinRoomSnapshot) => {
          if (error || response) reject(error ?? new Error(response ?? "Join failed"));
          else resolve(state);
        },
      );
    });
    assert.ok(snapshot.roomConfig.playerIDsInRoom.includes(request.userID));
    assert.equal(room.roomConfig.playersInRoom, 3);
  } finally {
    client.disconnect();
    await server.close();
  }
});

void test("an eight-seat room fills, rejects a ninth seat, and deals to all eight", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(prisma.room, "update", async () => ({}));
  const f = fixture();
  const room = f.roomData.TEST!;
  room.roomConfig.gameStarted = false;
  const host = f.socket("a");
  updateRoomConfigHandler(f.io, host.value, f.roomData);
  await host.send("updateRoomConfig", { ...room.roomConfig, maxPlayers: 8 });
  for (const playerID of ["c", "d", "e", "f", "g", "h"]) {
    const player = f.socket(playerID);
    joinRoomHandler(f.io, player.value, f.roomData);
    await player.send("joinRoom", {
      code: "TEST",
      userID: playerID,
      playerMetadata: { ...room.players.a },
    });
  }
  assert.equal(room.roomConfig.playersInRoom, 8);
  await host.send("updateRoomConfig", { ...room.roomConfig, maxPlayers: 7 });
  await host.send("updateRoomConfig", { ...room.roomConfig, maxPlayers: 9 });
  assert.equal(room.roomConfig.maxPlayers, 8);

  const ninth = f.socket("i");
  joinRoomHandler(f.io, ninth.value, f.roomData);
  let response: unknown;
  await ninth.send(
    "joinRoom",
    { code: "TEST", userID: "i", playerMetadata: { ...room.players.a } },
    (value: unknown) => { response = value; },
  );
  assert.equal(response, "roomIsFull");

  startGameHandler(f.io, host.value, f.roomData, f.gameData, f.miscRoomData);
  await host.send("startGame", { roomCode: "TEST", firstRound: true });
  t.mock.timers.tick(5200);
  const game = f.gameData.TEST!;
  assert.equal(Object.keys(game.players).length, 8);
  for (const player of Object.values(game.players)) {
    assert.equal(player.deck.length, 35);
    assert.deepEqual(player.squeakHand.map((stack) => stack.length), [1, 1, 1, 1]);
  }
});

void test("a rejected drop is returned only to the proposing socket", () => {
  const f = fixture();
  const player = f.socket("a");
  proposedCardDropHandler(f.io, player.value, f.gameData, f.miscRoomData);
  player.send("proposedCardDrop", {
    roomCode: "TEST",
    playerID: "a",
    handStart: true,
    boardEndLocation: { row: 0, col: 0 },
    card: { value: "A", suit: "H" },
  });
  assert.deepEqual(player.received, ["cardDropDenied"]);
  assert.deepEqual(f.events, []);
});

void test("leaving twice midgame decrements room occupancy only once", async (t) => {
  t.mock.method(prisma.room, "update", async () => ({}));
  const f = fixture();
  const a = f.socket("a");
  const args = {
    ...f,
    socket: a.value,
    roomCode: "TEST",
    playerID: "a",
    playerWasKicked: false,
  };
  await leaveRoom(args);
  await leaveRoom(args);
  assert.equal(f.roomData.TEST!.roomConfig.playersInRoom, 1);
  assert.deepEqual(f.gameData.TEST!.playerIDsThatLeftMidgame, ["a"]);
  assert.equal(f.roomData.TEST!.roomConfig.hostUserID, "b");
});

void test("a midgame rejoin persists restored occupancy and is idempotent", async (t) => {
  const update = t.mock.method(prisma.room, "update", async () => ({}));
  const f = fixture();
  f.gameData.TEST!.playerIDsThatLeftMidgame = ["a"];
  f.roomData.TEST!.roomConfig.playerIDsInRoom = ["b"];
  f.roomData.TEST!.roomConfig.playersInRoom = 1;
  const a = f.socket("a");
  rejoinRoomHandler(f.io, a.value, f.gameData, f.roomData, f.miscRoomData);
  await a.send("rejoinRoom", { code: "TEST", userID: "a" });
  await a.send("rejoinRoom", { code: "TEST", userID: "a" });
  assert.equal(update.mock.callCount(), 1);
  assert.deepEqual(f.events, ["playerHasRejoinedRoom"]);
  assert.deepEqual(a.received, ["rejoinData", "rejoinData"]);
  assert.equal(f.roomData.TEST!.roomConfig.playersInRoom, 2);
  assert.deepEqual(f.gameData.TEST!.playerIDsThatLeftMidgame, []);
});

void test("a round paused after a human left resumes when they reclaim their seat", async (t) => {
  t.mock.method(prisma.room, "update", async () => ({}));
  const f = fixture();
  const room = f.roomData.TEST!;
  const game = f.gameData.TEST!;
  room.players.bot = { ...room.players.a!, botDifficulty: "Easy" };
  game.players.bot = structuredClone(game.players.a!);
  room.roomConfig.playerIDsInRoom = ["a", "b", "bot"];
  room.roomConfig.playersInRoom = 3;
  const a = f.socket("a");
  const b = f.socket("b");
  roundPauseHandler(f.io, a.value, f.gameData, f.roomData, f.miscRoomData);
  rejoinRoomHandler(f.io, b.value, f.gameData, f.roomData, f.miscRoomData);
  const pause = { roomCode: "TEST", round: 1, paused: true };
  a.send("setRoundPaused", pause);
  assert.equal(game.pausedAt, null);
  await leaveRoom({
    ...f,
    socket: b.value,
    roomCode: "TEST",
    playerID: "b",
    playerWasKicked: false,
  });
  a.send("setRoundPaused", pause);
  assert.ok(game.pausedAt);
  await b.send("rejoinRoom", { code: "TEST", userID: "b" });
  assert.equal(game.pausedAt, null);
  a.send("setRoundPaused", pause);
  assert.equal(game.pausedAt, null);
});

void test("returning to the lobby does not deduct departed players a second time", async (t) => {
  t.mock.method(prisma.room, "update", async () => ({}));
  const f = fixture();
  f.gameData.TEST!.playerIDsThatLeftMidgame = ["b"];
  f.roomData.TEST!.roomConfig.playersInRoom = 1;
  f.roomData.TEST!.roomConfig.playerIDsInRoom = ["a"];
  f.miscRoomData.TEST!.scoreboardMetadata = {
    gameWinnerID: "a",
    roundWinnerID: "a",
    playerRoundDetails: {},
  };
  const a = f.socket("a");
  resetGameHandler(f.io, a.value, f.gameData, f.roomData, f.miscRoomData);
  await a.send("resetGame", { gameIsFinished: true, roomCode: "TEST" });
  assert.equal(f.roomData.TEST!.roomConfig.playersInRoom, 1);
  assert.deepEqual(Object.keys(f.roomData.TEST!.players), ["a"]);
  assert.equal(f.roomData.TEST!.roomConfig.gameStarted, false);
});

void test("Squeak stats credit the button presser even when another player scores higher", async (t) => {
  t.mock.method(
    prisma.stats,
    "findUnique",
    async ({ where }: { where: { userID: string } }) => ({
      id: where.userID,
      squeaks: 0,
      allFinishedPlacesValues: [],
      allLeftInSqueakValues: [],
      averageFinishingPlace: 0,
      averageLeftInSqueak: 0,
      highestScore: 0,
      totalGamesPlayed: 0,
      totalRoundsPlayed: 0,
    }),
  );
  const update = t.mock.method(prisma.stats, "update", async () => ({}));
  const f = fixture();
  f.gameData.TEST!.players.b!.deck = [];
  f.gameData.TEST!.players.b!.squeakDeck = [{ value: "A", suit: "H" }];
  const emit = t.mock.fn((_event: string, _payload: unknown) => undefined);
  const result = generateAndEmitScoreboard({
    ...f,
    io: { in: () => ({ emit }) } as unknown as Server,
    roomCode: "TEST",
    playerWhoSqueakedID: "a",
  });
  assert.equal(result?.roundWinnerID, "b");
  assert.deepEqual(emit.mock.calls[0]?.arguments, [
    "scoreboardMetadata",
    { ...result, playSqueakSound: true, playerWhoSqueakedID: "a" },
  ]);
  await new Promise<void>((resolve) => setImmediate(resolve));
  const calls = update.mock.calls as unknown as {
    arguments: [{ where: { id: string }; data: { squeaks: number } }];
  }[];
  assert.equal(
    calls.find((call) => call.arguments[0].where.id === "a")?.arguments[0].data
      .squeaks,
    1,
  );
  assert.equal(
    calls.find((call) => call.arguments[0].where.id === "b")?.arguments[0].data
      .squeaks,
    0,
  );
});

void test("roundOver ignores premature Squeaks without freezing the round", () => {
  const f = fixture();
  f.gameData.TEST!.players.a!.squeakDeck = [{ value: "A", suit: "H" }];
  assert.equal(
    generateAndEmitScoreboard({
      ...f,
      roomCode: "TEST",
      playerWhoSqueakedID: "a",
    }),
    undefined,
  );
  assert.equal(f.miscRoomData.TEST!.preventOtherPlayersFromSqueaking, false);
});

void test("account creation rejects a different user and safely upserts the authenticated user", async (t) => {
  const upsert = t.mock.method(prisma.user, "upsert", async () => ({}));
  const caller = usersRouter.createCaller({
    auth: { userId: "a" },
    prisma,
  } as unknown as Parameters<typeof usersRouter.createCaller>[0]);
  await assert.rejects(
    caller.create("b"),
    (error: unknown) => error instanceof Error && error.message === "FORBIDDEN",
  );
  assert.equal(upsert.mock.callCount(), 0);
  assert.equal(await caller.create("a"), true);
  assert.equal(await caller.create("a"), true);
  assert.equal(upsert.mock.callCount(), 2);
});

void test("cron rejects unauthorized callers without exposing its secret or touching the database", async (t) => {
  const query = t.mock.method(prisma.room, "findMany", async () => []);
  let status: unknown, body: unknown;
  const res = {
    setHeader: () => undefined,
    status(code: number) {
      status = code;
      return this;
    },
    json(value: unknown) {
      body = value;
      return this;
    },
  } as unknown as NextApiResponse;
  await cronHandler(
    { method: "POST", body: { secret: "bad-secret" } } as NextApiRequest,
    res,
  );
  assert.equal(status, 401);
  assert.equal(JSON.stringify(body).includes("test-only-secret"), false);
  assert.equal(JSON.stringify(body).includes("bad-secret"), false);
  assert.equal(query.mock.callCount(), 0);
  await cronHandler({ method: "GET" } as NextApiRequest, res);
  assert.equal(status, 405);
});

void test("room cleanup stops bots and removes every in-memory room record", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout", "setInterval"] });
  const f = fixture();
  let ticks = 0;
  f.miscRoomData.TEST!.botIntervals = [setInterval(() => ticks++, 100)];
  Object.assign(socketState.roomData, f.roomData);
  Object.assign(socketState.gameData, f.gameData);
  Object.assign(socketState.miscRoomData, f.miscRoomData);
  scheduleRoundTask(f.gameData, "TEST", () => ticks++, 100);
  removeRoomState("TEST");
  t.mock.timers.tick(1000);
  assert.equal(ticks, 0);
  assert.equal(socketState.roomData.TEST, undefined);
  assert.equal(socketState.gameData.TEST, undefined);
  assert.equal(socketState.miscRoomData.TEST, undefined);
});

void test("analytics use UTC dates and atomic increments across concurrent events", async (t) => {
  const writes: unknown[] = [];
  t.mock.method(prisma.analytics, "upsert", async (args: unknown) => {
    writes.push(args);
    return {};
  });
  const now = new Date("2026-11-10T23:30:00-06:00");
  await Promise.all([
    recordAnalytics({ pageViews: 1 }, now),
    recordAnalytics({ gamesStarted: 1, roundsStarted: 1 }, now),
  ]);
  assert.deepEqual(writes[0], {
    where: { date: new Date("2026-11-11T00:00:00Z") },
    create: {
      date: new Date("2026-11-11T00:00:00Z"),
      pageViews: 1,
      roomsCreated: 0,
      gamesStarted: 0,
      gamesPlayed: 0,
      roundsStarted: 0,
      roundsPlayed: 0,
    },
    update: { pageViews: { increment: 1 } },
  });
  assert.deepEqual((writes[1] as { update: unknown }).update, {
    gamesStarted: { increment: 1 },
    roundsStarted: { increment: 1 },
  });
  await recordAnalytics({});
  assert.equal(writes.length, 2);
});

void test("page-view endpoint accepts only POSTs and cannot increment game metrics", async (t) => {
  const writes: unknown[] = [];
  t.mock.method(prisma.analytics, "upsert", async (args: unknown) => {
    writes.push(args);
    return {};
  });
  let status: number | undefined;
  const res = {
    setHeader: () => undefined,
    status(code: number) {
      status = code;
      return this;
    },
    end() {
      return this;
    },
  } as unknown as NextApiResponse;
  await pageViewHandler({ method: "GET", headers: {} } as NextApiRequest, res);
  assert.equal(status, 405);
  await pageViewHandler(
    {
      method: "POST",
      headers: { "sec-fetch-site": "cross-site" },
    } as NextApiRequest,
    res,
  );
  assert.equal(status, 403);
  assert.equal(writes.length, 0);
  await pageViewHandler(
    {
      method: "POST",
      headers: {},
      body: { gamesPlayed: 100 },
    } as NextApiRequest,
    res,
  );
  assert.equal(status, 204);
  assert.deepEqual((writes[0] as { update: unknown }).update, {
    pageViews: { increment: 1 },
  });
});

void test("game starts and subsequent rounds count once despite duplicate start events", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  t.mock.method(prisma.room, "update", async () => ({}));
  const writes: unknown[] = [];
  t.mock.method(prisma.analytics, "upsert", async (args: unknown) => {
    writes.push(args);
    return {};
  });
  const f = fixture();
  f.roomData.TEST!.roomConfig.gameStarted = false;
  const a = f.socket("a");
  startGameHandler(f.io, a.value, f.roomData, f.gameData, f.miscRoomData);
  await a.send("startGame", { roomCode: "TEST", firstRound: true });
  await a.send("startGame", { roomCode: "TEST", firstRound: true });
  assert.equal(writes.length, 1);
  assert.deepEqual((writes[0] as { update: unknown }).update, {
    gamesStarted: { increment: 1 },
    roundsStarted: { increment: 1 },
  });
  f.miscRoomData.TEST!.roundStarted = false;
  await a.send("startGame", { roomCode: "TEST", firstRound: false });
  assert.deepEqual((writes[1] as { update: unknown }).update, {
    roundsStarted: { increment: 1 },
  });
});

void test("completed rounds count once and gamesPlayed requires a match winner", (t) => {
  t.mock.method(prisma.stats, "findUnique", async () => null);
  const writes: unknown[] = [];
  t.mock.method(prisma.analytics, "upsert", async (args: unknown) => {
    writes.push(args);
    return {};
  });
  const f = fixture();
  generateAndEmitScoreboard({
    ...f,
    roomCode: "TEST",
    playerWhoSqueakedID: "a",
  });
  generateAndEmitScoreboard({
    ...f,
    roomCode: "TEST",
    playerWhoSqueakedID: "a",
  });
  assert.equal(writes.length, 1);
  assert.deepEqual((writes[0] as { update: unknown }).update, {
    roundsPlayed: { increment: 1 },
  });
  const finished = fixture();
  finished.roomData.TEST!.roomConfig.pointsToWin = 10;
  generateAndEmitScoreboard({
    ...finished,
    roomCode: "TEST",
    playerWhoSqueakedID: "a",
  });
  assert.deepEqual((writes[1] as { update: unknown }).update, {
    gamesPlayed: { increment: 1 },
    roundsPlayed: { increment: 1 },
  });
});

void test("rooms are counted only after the room database write succeeds", async (t) => {
  const writes: unknown[] = [];
  // Prisma model delegates are mocked for the whole suite; add the create method here.
  Object.assign(prisma.room, { create: async () => ({}) });
  t.mock.method(prisma.analytics, "upsert", async (args: unknown) => {
    writes.push(args);
    return {};
  });
  const f = fixture();
  const a = f.socket("a");
  createRoomHandler(f.io, a.value, f.roomData, f.miscRoomData);
  await a.send(
    "createRoom",
    f.roomData.TEST!.roomConfig,
    f.roomData.TEST!.players.a,
  );
  assert.deepEqual((writes[0] as { update: unknown }).update, {
    roomsCreated: { increment: 1 },
  });
  t.mock.method(prisma.room, "create", async () => {
    throw new Error("Database unavailable");
  });
  await assert.rejects(async () =>
    a.send(
      "createRoom",
      f.roomData.TEST!.roomConfig,
      f.roomData.TEST!.players.a,
    ),
  );
  assert.equal(writes.length, 1);
});

void test("analytics failures are contained without preventing a scoreboard", async (t) => {
  t.mock.method(console, "error", () => undefined);
  t.mock.method(prisma.analytics, "upsert", async () => {
    throw new Error("Analytics unavailable");
  });
  t.mock.method(prisma.stats, "findUnique", async () => null);
  assert.equal(await recordAnalytics({ pageViews: 1 }), false);
  const f = fixture();
  assert.ok(
    generateAndEmitScoreboard({
      ...f,
      roomCode: "TEST",
      playerWhoSqueakedID: "a",
    }),
  );
  assert.ok(f.events.includes("scoreboardMetadata"));
  await new Promise<void>((resolve) => setImmediate(resolve));
});
