import type { PlayerSocket as Socket } from "~/types/socket";
import { type Server } from "socket.io";
import { isRoomCapacity, type IRoomConfig } from "~/types/room";
import { type IRoomData } from "~/types/socket";
import { prisma } from "~/server/db";
import { notifyFriendPresence } from "~/server/socket/friendPresence";

export function updateRoomConfigHandler(
  io: Server,
  socket: Socket,
  roomData: IRoomData,
) {
  socket.on("updateRoomConfig", async (roomConfig: IRoomConfig) => {
    const room = roomData[roomConfig.code];

    if (
      !room ||
      !prisma ||
      !socket.rooms.has(roomConfig.code) ||
      socket.data.playerID !== room.roomConfig.hostUserID ||
      room.roomConfig.gameStarted
    )
      return;

    if (
      !isRoomCapacity(roomConfig.maxPlayers) ||
      roomConfig.maxPlayers < room.roomConfig.playersInRoom
    ) {
      socket.emit("roomConfigUpdated", room.roomConfig);
      return;
    }

    Object.assign(room.roomConfig, {
      maxPlayers: roomConfig.maxPlayers,
      pointsToWin: roomConfig.pointsToWin,
      isPublic: roomConfig.isPublic,
      hostUsername: roomConfig.hostUsername,
    });
    io.in(roomConfig.code).emit("roomConfigUpdated", room.roomConfig);
    notifyFriendPresence(room.roomConfig.playerIDsInRoom);

    await prisma.room.update({
      where: {
        code: roomConfig.code,
      },
      data: {
        pointsToWin: room.roomConfig.pointsToWin,
        maxPlayers: room.roomConfig.maxPlayers,
        isPublic: room.roomConfig.isPublic,
        playersInRoom: room.roomConfig.playersInRoom,
        playerIDsInRoom: Object.keys(room.players),
        code: room.roomConfig.code,
        hostUsername: room.roomConfig.hostUsername,
        hostUserID: room.roomConfig.hostUserID,
        gameStarted: room.roomConfig.gameStarted,
      },
    });
  });
}
