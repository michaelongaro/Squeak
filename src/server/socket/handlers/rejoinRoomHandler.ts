import type { PlayerSocket as Socket } from "~/types/socket";
import { type Server } from "socket.io";
import {
  type IGameMetadata,
  type IGameData,
  type IRejoinData,
  type IPlayerHasRejoinedRoom,
  type IRoomData,
  type IMiscRoomData,
} from "~/types/socket";
import { prisma } from "~/server/db";
import { resumeIfPauseUnavailable } from "./roundPauseHandler";
import { notifyFriendPresence } from "~/server/socket/friendPresence";

interface IJoinRoomConfig {
  code: string;
  userID: string;
}

export function rejoinRoomHandler(
  io: Server,
  socket: Socket,
  gameData: IGameData,
  roomData: IRoomData,
  miscRoomData: IMiscRoomData,
) {
  socket.on(
    "rejoinRoom",
    async (
      { userID, code }: IJoinRoomConfig,
      callback?: (response?: "gameStarted") => void,
    ) => {
      const room = roomData[code];
      const players = roomData[code]?.players;
      const game = gameData[code];
      const miscRoomDataObj = miscRoomData[code];

      if (!room || !players || !players[userID] || !miscRoomDataObj) return;

      if (!players[userID]?.botDifficulty) socket.data.playerID = userID;
      void socket.join(code);

      const restoredSeat = game?.playerIDsThatLeftMidgame.includes(userID);
      if (game && restoredSeat) {
        game.playerIDsThatLeftMidgame = game.playerIDsThatLeftMidgame.filter(
          (id) => id !== userID,
        );

        room.roomConfig.playersInRoom++;
        room.roomConfig.playerIDsInRoom.push(userID);
        resumeIfPauseUnavailable(io, code, game, room, miscRoomDataObj);

        io.in(code).emit("playerHasRejoinedRoom", {
          roomConfig: room.roomConfig,
          playerIDsThatLeftMidgame: game.playerIDsThatLeftMidgame,
        } satisfies IPlayerHasRejoinedRoom);
      }

      const rejoinData: IRejoinData = {
        userID,
        roomConfig: room.roomConfig,
        gameData: game === undefined ? ({} as IGameMetadata) : game,
        players: room.players,
        scoreboardMetadata: miscRoomDataObj.scoreboardMetadata,
      };

      socket.emit("rejoinData", rejoinData);
      notifyFriendPresence(room.roomConfig.playerIDsInRoom);

      callback?.(room.roomConfig.gameStarted ? "gameStarted" : undefined);

      if (restoredSeat) {
        await prisma.room.update({
          where: { code },
          data: {
            playersInRoom: room.roomConfig.playersInRoom,
            playerIDsInRoom: Object.keys(room.players),
          },
        });
      }
    },
  );
}
