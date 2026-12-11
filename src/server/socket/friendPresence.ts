import { randomUUID } from "node:crypto";
import { socketState } from "~/server/socket/state";
import type { PlayerSocket } from "~/types/socket";

const globalState = globalThis as typeof globalThis & {
  squeakFriendPresence?: {
    challenges: Map<string, PlayerSocket>;
    sockets: Map<string, Set<PlayerSocket>>;
  };
};

const { challenges, sockets } = (globalState.squeakFriendPresence ??= {
  challenges: new Map<string, PlayerSocket>(),
  sockets: new Map<string, Set<PlayerSocket>>(),
});

export function registerFriendPresence(socket: PlayerSocket) {
  let challenge: string | undefined;

  function clearChallenge() {
    if (challenge) challenges.delete(challenge);
    challenge = undefined;
  }

  function disconnect() {
    clearChallenge();
    const userId = socket.data.friendUserID;
    if (!userId) return;
    delete socket.data.friendUserID;
    const connections = sockets.get(userId);
    connections?.delete(socket);
    if (connections?.size === 0) sockets.delete(userId);
    notifyFriendPresence([userId], true);
  }

  socket.on("friendPresenceChallenge", (ack: (challenge: string) => void) => {
    if (typeof ack !== "function") return;
    clearChallenge();
    challenge = randomUUID();
    challenges.set(challenge, socket);
    ack(challenge);
  });
  socket.on("disconnectFriendPresence", disconnect);
  socket.on("disconnect", disconnect);
}

export function connectFriendPresence(userId: string, challenge: string) {
  const socket = challenges.get(challenge);
  if (!socket?.connected) return false;
  challenges.delete(challenge);
  if (socket.data.friendUserID) return socket.data.friendUserID === userId;

  socket.data.friendUserID = userId;
  const connections = sockets.get(userId) ?? new Set<PlayerSocket>();
  connections.add(socket);
  sockets.set(userId, connections);
  notifyFriendPresence([userId]);
  return true;
}

export function getFriendPresence(userId: string, roomCode?: string) {
  const connections = sockets.get(userId);
  if (connections) {
    for (const socket of connections) {
      if (socket.data.playerID !== userId) continue;
      for (const code of socket.rooms) {
        if (roomCode && code !== roomCode) continue;
        const room = socketState.roomData[code]?.roomConfig;
        if (room?.playerIDsInRoom.includes(userId)) {
          return { online: true, room };
        }
      }
    }
  }
  return { online: Boolean(connections?.size), room: undefined };
}

export function notifyFriends(userIds: Iterable<string>) {
  for (const userId of new Set(userIds)) {
    for (const socket of sockets.get(userId) ?? []) {
      socket.emit("friendsChanged");
    }
  }
}

export function notifyFriendPresence(
  userIds: string[],
  includeDisconnected = false,
) {
  const ids = [...new Set(userIds)].filter(
    (id) => includeDisconnected || sockets.has(id),
  );
  if (!ids.length || !sockets.size) return;
  void import("~/server/db")
    .then(({ prisma }) =>
      prisma.user.findMany({
        where: { userId: { in: ids } },
        select: { friendIDs: true },
      }),
    )
    .then((users) =>
      notifyFriends([...ids, ...users.flatMap((user) => user.friendIDs)]),
    )
    .catch((error: unknown) =>
      console.error("Unable to refresh friend presence", error),
    );
}
