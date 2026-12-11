import type { PlayerSocket as Socket } from "~/types/socket";
import { Server } from "socket.io";
import type { Server as HTTPServer } from "node:http";
import type { Socket as NetSocket } from "node:net";
import type { NextApiRequest, NextApiResponse } from "next";
import { socketState } from "~/server/socket/state";
import { drawFromDeckHandler } from "~/server/socket/handlers/drawFromDeckHandler";
import { proposedCardDropHandler } from "~/server/socket/handlers/proposedCardDropHandler";
import { roundOverHandler } from "~/server/socket/handlers/roundOverHandler";
import { roundPauseHandler } from "~/server/socket/handlers/roundPauseHandler";
import { resetGameHandler } from "~/server/socket/handlers/resetGameHandler";
import { leaveRoomHandler } from "~/server/socket/handlers/leaveRoomHandler";
import { initializePlayerInFriendsObjectHandler } from "~/server/socket/handlers/initializePlayerInFriendsObjectHandler";
import { modifyFriendDataHandler } from "~/server/socket/handlers/modifyFriendDataHandler";
import { updateRoomConfigHandler } from "~/server/socket/handlers/updateRoomConfigHandler";
import { startGameHandler } from "~/server/socket/handlers/startGameHandler";
import { createRoomHandler } from "~/server/socket/handlers/createRoomHandler";
import { joinRoomHandler } from "~/server/socket/handlers/joinRoomHandler";
import { updatePlayerMetadataHandler } from "~/server/socket/handlers/updatePlayerMetadataHandler";
import { castVoteHandler } from "~/server/socket/handlers/castVoteHandler";
import { rejoinRoomHandler } from "~/server/socket/handlers/rejoinRoomHandler";
import { broadcastRoomActionCountdownHandler } from "~/server/socket/handlers/broadcastRoomActionCountdownHandler";
import { gracefulReconnectHandler } from "~/server/socket/handlers/gracefulReconnectHandler";
import { goOfflineHandler } from "~/server/socket/handlers/goOfflineHandler";

const { roomData, gameData, friendsData, miscRoomData } = socketState;
const configuredServers = new WeakSet<Server>();

type SocketHTTPServer = HTTPServer & {
  io?: Server;
  squeakConnectionHandler?: (socket: Socket) => void;
};

// unsure of if this is necessary
export const config = {
  api: {
    externalResolver: true,
  },
};

export default function SocketHandler(
  _req: NextApiRequest,
  res: NextApiResponse,
) {
  const server = (
    res.socket as (NetSocket & { server: SocketHTTPServer }) | null
  )?.server;
  if (!server) {
    res.status(503).end();
    return;
  }
  const io = (server.io ??= new Server(server, { path: "/api/socket" }));
  if (configuredServers.has(io)) {
    res.end();
    return;
  }

  const onConnection = (socket: Socket) => {
    // pregame/room handlers
    gracefulReconnectHandler(io, socket, roomData, gameData, miscRoomData);

    createRoomHandler(io, socket, roomData, miscRoomData);

    joinRoomHandler(io, socket, roomData);

    updateRoomConfigHandler(io, socket, roomData);

    updatePlayerMetadataHandler(io, socket, roomData);

    const startGame = startGameHandler(
      io,
      socket,
      roomData,
      gameData,
      miscRoomData,
    );

    // game/room handlers
    roundPauseHandler(io, socket, gameData, roomData, miscRoomData);

    drawFromDeckHandler(io, socket, gameData, miscRoomData);

    proposedCardDropHandler(io, socket, gameData, miscRoomData);

    roundOverHandler(io, socket, gameData, roomData, miscRoomData);

    const resetGame = resetGameHandler(
      io,
      socket,
      gameData,
      roomData,
      miscRoomData,
    );
    broadcastRoomActionCountdownHandler(
      io,
      socket,
      roomData,
      gameData,
      miscRoomData,
      resetGame,
      startGame,
    );

    leaveRoomHandler(io, socket, gameData, roomData, miscRoomData);

    castVoteHandler(io, socket, gameData, miscRoomData, roomData);

    rejoinRoomHandler(io, socket, gameData, roomData, miscRoomData);

    socket.on("directlyLeaveRoom", (roomCode: string) => {
      void socket.leave(roomCode);
    });

    socket.on(
      "measurePlayerPing",
      (_: unknown, ack?: (timestamp: number) => void) => {
        if (typeof ack === "function") ack(Date.now());
      },
    );

    // friends handlers
    initializePlayerInFriendsObjectHandler(io, socket, friendsData);

    modifyFriendDataHandler(io, socket, friendsData);

    goOfflineHandler(io, socket, friendsData);
  };

  // Next.js can reload this route while the HTTP server still owns the
  // original Socket.IO instance. Rebind app handlers for new connections.
  const previous =
    server.squeakConnectionHandler ??
    io.sockets
      .listeners("connection")
      .find((listener) => listener.name === "onConnection");
  if (previous) io.off("connection", previous);
  io.on("connection", onConnection);
  server.squeakConnectionHandler = onConnection;
  configuredServers.add(io);

  res.end();
}
