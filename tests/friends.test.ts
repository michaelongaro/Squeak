import assert from "node:assert/strict";
import test from "node:test";
import type { Server } from "socket.io";
import type { PlayerSocket, JoinRoomSnapshot } from "../src/types/socket";

process.env.SKIP_ENV_VALIDATION = "1";
process.env.DATABASE_URL = "postgresql://test:test@127.0.0.1:1/test";

function user(
  userId: string,
  friendIDs: string[] = [],
  roomInviteIDs: string[] = [],
) {
  return {
    userId,
    username: userId,
    color: "red",
    avatarPath: "/avatars/rabbit.svg",
    friendIDs,
    friendInviteIDs: [] as string[],
    roomInviteIDs,
    desktopNotifications: false,
  };
}

type User = ReturnType<typeof user>;
const users = new Map<string, User>();
const readUser = ({ where: { userId } }: { where: { userId: string } }) =>
  structuredClone(users.get(userId) ?? null);
const findUsers = async ({
  where,
}: {
  where: {
    userId: { in?: string[]; not?: string };
    OR?: [{ userId: { in: string[] } }, { friendInviteIDs: { has: string } }];
  };
}) =>
  [...users.values()]
    .filter((user) =>
      where.OR
        ? user.userId !== where.userId.not &&
          (where.OR[0].userId.in.includes(user.userId) ||
            user.friendInviteIDs.includes(where.OR[1].friendInviteIDs.has))
        : where.userId.in?.includes(user.userId),
    )
    .map((user) => structuredClone(user));

const db = {
  user: {
    findUnique: async (...args: Parameters<typeof readUser>) =>
      readUser(...args),
    findMany: findUsers,
  },
  room: { update: async () => ({}) },
  async $transaction(
    run: (tx: {
      user: {
        findUnique: typeof readUser;
        update: (input: {
          where: { userId: string };
          data: Partial<User>;
        }) => void;
      };
    }) => Promise<unknown>,
  ) {
    const changes = new Map<string, User>();
    const result = await run({
      user: {
        findUnique: readUser,
        update: ({ where: { userId }, data }) => {
          const existing = users.get(userId);
          assert.ok(existing);
          changes.set(userId, { ...existing, ...data });
        },
      },
    });
    for (const [id, user] of changes) users.set(id, user);
    return result;
  },
};
Object.assign(globalThis, { prisma: db });

const { friendsRouter } = await import("../src/server/api/routers/friends");
const { registerFriendPresence, getFriendPresence } =
  await import("../src/server/socket/friendPresence");
const { joinRoomHandler } =
  await import("../src/server/socket/handlers/joinRoomHandler");
const { socketState } = await import("../src/server/socket/state");

function caller(userId: string | null) {
  return friendsRouter.createCaller({
    auth: { userId },
    prisma: db,
  } as unknown as Parameters<typeof friendsRouter.createCaller>[0]);
}

function friendSocket(playerID?: string) {
  const listeners = new Map<string, (...args: unknown[]) => unknown>();
  const rooms = new Set<string>();
  const events: string[] = [];
  const connection = {
    data: { playerID },
    rooms,
    connected: true,
    join: (room: string) => rooms.add(room),
    on: (event: string, listener: (...args: unknown[]) => unknown) =>
      listeners.set(event, listener),
    emit: (event: string) => events.push(event),
  };
  const socket = connection as unknown as PlayerSocket;
  registerFriendPresence(socket);
  return {
    socket,
    events,
    requestChallenge() {
      let challenge = "";
      listeners.get("friendPresenceChallenge")!((value: string) => {
        challenge = value;
      });
      return challenge;
    },
    disconnect() {
      connection.connected = false;
      listeners.get("disconnect")!();
    },
    send: (event: string, ...args: unknown[]) => listeners.get(event)!(...args),
  };
}

void test("friend invites and removal work without either player in the socket cache", async () => {
  users.clear();
  users.set("user_a", user("user_a"));
  users.set("user_b", user("user_b"));
  const alice = caller("user_a");
  const bob = caller("user_b");

  await assert.rejects(caller(null).list("user_a"), /UNAUTHORIZED/);
  await assert.rejects(bob.list("user_a"), /FORBIDDEN/);
  await assert.rejects(
    alice.change({ action: "sendFriendInvite", targetId: "user_a" }),
    /Choose another player/,
  );
  await assert.rejects(
    alice.change({ action: "acceptFriendInvite", targetId: "user_b" }),
    /no longer pending/,
  );

  await alice.change({ action: "sendFriendInvite", targetId: "user_b" });
  await alice.change({ action: "sendFriendInvite", targetId: "user_b" });
  assert.deepEqual(users.get("user_b")?.friendInviteIDs, ["user_a"]);
  assert.deepEqual((await alice.list("user_a")).outgoingIds, ["user_b"]);
  assert.equal((await bob.list("user_b")).friendInvites[0]?.userId, "user_a");

  await bob.change({ action: "acceptFriendInvite", targetId: "user_a" });
  await bob.change({ action: "acceptFriendInvite", targetId: "user_a" });
  assert.deepEqual(users.get("user_a")?.friendIDs, ["user_b"]);
  assert.deepEqual(users.get("user_b")?.friendIDs, ["user_a"]);
  assert.equal((await alice.list("user_a")).friends[0]?.status, "Offline");
  assert.deepEqual((await bob.list("user_b")).friendInvites, []);

  await alice.change({ action: "removeFriend", targetId: "user_b" });
  assert.deepEqual(users.get("user_a")?.friendIDs, []);
  assert.deepEqual(users.get("user_b")?.friendIDs, []);
});

void test("friend presence follows authenticated connections across multiple tabs", async () => {
  const first = friendSocket();
  const second = friendSocket();
  const player = caller("user_a");
  try {
    const oldChallenge = first.requestChallenge();
    const challenge = first.requestChallenge();
    assert.equal(await player.connect(oldChallenge), false);
    await assert.rejects(caller(null).connect(challenge), /UNAUTHORIZED/);
    assert.equal(await player.connect(challenge), true);
    assert.equal(await caller("user_b").connect(challenge), false);
    assert.equal(await player.connect(second.requestChallenge()), true);
    first.disconnect();
    assert.equal(getFriendPresence("user_a").online, true);
  } finally {
    first.disconnect();
    second.disconnect();
  }
  assert.equal(getFriendPresence("user_a").online, false);
});

void test("room invites stay with their lobby and clear only after a successful join", async () => {
  users.clear();
  users.set("user_a", user("user_a", ["user_b"]));
  users.set("user_b", user("user_b", ["user_a"], ["user_a"]));
  const alice = caller("user_a");
  const bob = caller("user_b");
  const host = friendSocket("user_a");
  const guest = friendSocket("user_b");
  const roomConfig = {
    code: "FRIENDS",
    hostUserID: "user_a",
    hostUsername: "Alice",
    isPublic: false,
    playersInRoom: 1,
    maxPlayers: 3,
    pointsToWin: 100,
    gameStarted: false,
    playerIDsInRoom: ["user_a"],
  };
  const player = {
    username: "Alice",
    color: "red",
    avatarPath: "/avatars/rabbit.svg",
    cardBackVariant: "Standard",
    deckHueRotation: 0,
  };
  socketState.roomData.FRIENDS = { roomConfig, players: { user_a: player } };
  host.socket.rooms.add(roomConfig.code);
  try {
    await alice.connect(host.requestChallenge());
    await bob.connect(guest.requestChallenge());
    const legacy = (await bob.list("user_b")).roomInvites[0];
    assert.equal(legacy?.unavailable, "Room no longer available");
    assert.equal((await bob.list("user_b")).friends[0]?.roomCode, null);

    await alice.change({
      action: "sendRoomInvite",
      targetId: "user_b",
      roomCode: roomConfig.code,
    });
    await alice.change({
      action: "sendRoomInvite",
      targetId: "user_b",
      roomCode: roomConfig.code,
    });
    assert.deepEqual(users.get("user_b")?.roomInviteIDs, ["user_a:FRIENDS"]);
    assert.equal(
      (await bob.list("user_b")).roomInvites[0]?.roomCode,
      "FRIENDS",
    );

    host.socket.rooms.delete(roomConfig.code);
    assert.equal((await bob.list("user_b")).roomInvites[0]?.roomCode, null);
    host.socket.rooms.add(roomConfig.code);
    joinRoomHandler(
      { in: () => ({ emit: () => undefined }) } as unknown as Server,
      guest.socket,
      socketState.roomData,
    );

    const request = {
      code: roomConfig.code,
      userID: "user_b",
      playerMetadata: { ...player },
      includeSnapshot: true,
    };
    await guest.send(
      "joinRoom",
      { ...request, publicOnly: true },
      (error: unknown) => assert.equal(error, "roomIsPrivate"),
    );
    const inviteRequest = { ...request, roomInviteId: "user_a:FRIENDS" };
    host.socket.rooms.delete(roomConfig.code);
    await guest.send("joinRoom", inviteRequest, (error: unknown) =>
      assert.equal(error, "inviteUnavailable"),
    );
    host.socket.rooms.add(roomConfig.code);
    assert.deepEqual(users.get("user_b")?.roomInviteIDs, ["user_a:FRIENDS"]);
    await guest.send(
      "joinRoom",
      inviteRequest,
      (error: unknown, snapshot: JoinRoomSnapshot) => {
        assert.equal(error, undefined);
        assert.ok(snapshot.roomConfig.playerIDsInRoom.includes("user_b"));
      },
    );
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.deepEqual(users.get("user_b")?.roomInviteIDs, []);
    assert.ok(guest.events.includes("friendsChanged"));
  } finally {
    guest.disconnect();
    host.disconnect();
    delete socketState.roomData.FRIENDS;
  }
});
