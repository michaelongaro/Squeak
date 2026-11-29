import type { Server } from "socket.io";
import type { IBoardPileCleared, IGameData } from "~/types/socket";
import { scheduleRoundTask } from "./scheduleRoundTask";

export function scheduleBoardPileClear(
  io: Server,
  gameData: IGameData,
  roomCode: string,
  { row, col }: { row: number; col: number },
) {
  const game = gameData[roomCode];
  const cells = game?.board[row];
  const king = cells?.[col];
  if (!game || !cells || king?.value !== "K") return;

  scheduleRoundTask(
    gameData,
    roomCode,
    () => {
      if (cells[col] !== king) return;
      cells[col] = null;
      io.in(roomCode).emit("boardPileCleared", {
        currentRound: game.currentRound,
        row,
        col,
      } satisfies IBoardPileCleared);
    },
    700,
  );
}
