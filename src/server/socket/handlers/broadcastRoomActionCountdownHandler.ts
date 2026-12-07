import type { Server } from "socket.io";
import type {
  IGameData,
  ILobbyStartAction,
  IMiscRoomData,
  IRoomData,
  IScoreboardAction,
  PlayerSocket,
} from "~/types/socket";
import { MIN_ROOM_PLAYERS } from "~/types/room";
import { roomCountdownMs, roundCardTransitionMs } from "~/utils/roundTiming";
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
      action: ILobbyStartAction | IScoreboardAction,
      acknowledge?: (accepted: boolean) => void,
    ) => {
      if (!action || typeof action !== "object") {
        acknowledge?.(false);
        return;
      }
      const startingGame = "code" in action;
      const roomCode = startingGame ? action.code : action.roomCode;
      const room = roomData[roomCode];
      const misc = miscRoomData[roomCode];
      const hostUserID = room?.roomConfig.hostUserID;
      if (
        !room ||
        !misc ||
        !hostUserID ||
        !socket.rooms.has(roomCode) ||
        socket.data.playerID !== hostUserID
      ) {
        acknowledge?.(false);
        return;
      }

      const scoreboard = misc.scoreboardMetadata;
      const canStart = startingGame
        ? action.type === "startRound" &&
          !room.roomConfig.gameStarted &&
          room.roomConfig.playersInRoom >= MIN_ROOM_PLAYERS
        : scoreboard !== null &&
          gameData[roomCode]?.currentRound === action.round;
      if (!canStart) {
        acknowledge?.(false);
        return;
      }

      if (misc.roundActionPending) {
        acknowledge?.(true);
        return;
      }
      misc.roundActionPending = true;
      acknowledge?.(true);

      const recipients = io.in(roomCode);
      if (startingGame) {
        recipients.emit("startRoundCountdown", hostUserID);
        setTimeout(() => {
          if (roomData[roomCode] !== room || miscRoomData[roomCode] !== misc)
            return;
          misc.roundActionPending = false;
          void startGame({ roomCode, firstRound: true }).catch(
            (error: unknown) => console.error(error),
          );
        }, roomCountdownMs);
        return;
      }

      const { round } = action;
      const gameIsFinished = scoreboard?.gameWinnerID != null;
      const returnCountdownDelayMs = 1000;
      if (gameIsFinished) {
        scheduleRoundTask(
          gameData,
          roomCode,
          () => {
            recipients.emit("returnToRoomCountdown", hostUserID);
          },
          returnCountdownDelayMs,
        );
      } else {
        recipients.emit("startRoundCountdown", hostUserID);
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
        roomCountdownMs +
          (gameIsFinished ? returnCountdownDelayMs : roundCardTransitionMs),
      );
    },
  );
}
