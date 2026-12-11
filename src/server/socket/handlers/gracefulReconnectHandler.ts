import type { PlayerSocket as Socket } from "~/types/socket";
import type { Server } from "socket.io";
import type { IGameData, IMiscRoomData, IRoomData } from "~/types/socket";
import { notifyFriendPresence } from "~/server/socket/friendPresence";

export function gracefulReconnectHandler(
  io: Server,
  socket: Socket,
  roomData: IRoomData,
  gameData: IGameData,
  miscRoomData: IMiscRoomData,
) {
  socket.on(
    "attemptToGracefullyReconnectToRoom",
    async ({ roomCode, userID }: { roomCode: string; userID: string }) => {
      // checking if the room exists and the user is in the room
      const room = roomData[roomCode];
      if (room?.players[userID]) {
        socket.data.playerID = userID;
        await socket.join(roomCode);
        notifyFriendPresence([userID]);
        socket.emit("currentRoomMetadata", {
          roomConfig: room.roomConfig,
          playerMetadata: room.players,
          gameData: gameData[roomCode] ?? {},
          scoreboardMetadata: miscRoomData[roomCode]?.scoreboardMetadata ?? null,
        });
      } else {
        io.emit("redirectToHomepage", userID);
      }
    },
  );
}
