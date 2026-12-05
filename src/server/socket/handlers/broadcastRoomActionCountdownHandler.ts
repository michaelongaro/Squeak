import type { Server } from "socket.io";
import type {
  IGameData,
  IMiscRoomData,
  IRoomData,
  IScoreboardAction,
  PlayerSocket,
} from "~/types/socket";
import { roundCardTransitionMs } from "~/utils/roundTiming";
import { scheduleRoundTask } from "../helpers/scheduleRoundTask";
import type { resetGameHandler } from "./resetGameHandler";
import type { startGameHandler } from "./startGameHandler";

export function broadcastRoomActionCountdownHandler(
  io: Server,
  socket: PlayerSocket,
  roomData: IRoomData,
  gameData: IGameData,
  miscRoomData: IMiscRoomData,
  resetGame: ReturnType<typeof resetGameHandler>,
  startGame: ReturnType<typeof startGameHandler>,
) {
  socket.on(
    "broadcastRoomActionCountdown",
    (
      { roomCode, round }: IScoreboardAction,
      acknowledge?: (accepted: boolean) => void,
    ) => {
      const hostUserID = roomData[roomCode]?.roomConfig.hostUserID;
      const misc = miscRoomData[roomCode];
      if (
        !hostUserID ||
        !socket.rooms.has(roomCode) ||
        socket.data.playerID !== hostUserID ||
        gameData[roomCode]?.currentRound !== round ||
        !misc?.scoreboardMetadata
      ) {
        acknowledge?.(false);
        return;
      }

      if (misc.roundActionPending) {
        acknowledge?.(true);
        return;
      }
      misc.roundActionPending = true;
      acknowledge?.(true);

      const gameIsFinished = misc.scoreboardMetadata.gameWinnerID !== null;
      const room = io.in(roomCode);
      if (gameIsFinished) {
        scheduleRoundTask(
          gameData,
          roomCode,
          () => {
            room.emit("returnToRoomCountdown", hostUserID);
          },
          1000,
        );
      } else {
        room.emit("startRoundCountdown", hostUserID);
      }

      // Once accepted, the round advances even if the host's phone disconnects.
      scheduleRoundTask(
        gameData,
        roomCode,
        () => {
          void resetGame({ roomCode, gameIsFinished })
            .then(() => {
              if (
                !gameIsFinished &&
                gameData[roomCode]?.currentRound === round + 1
              ) {
                scheduleRoundTask(
                  gameData,
                  roomCode,
                  () => {
                    void startGame({ roomCode, firstRound: false });
                  },
                  roundCardTransitionMs,
                );
              }
            })
            .catch((error: unknown) => console.error(error));
        },
        gameIsFinished ? 4000 : roundCardTransitionMs + 1000,
      );
    },
  );
}
