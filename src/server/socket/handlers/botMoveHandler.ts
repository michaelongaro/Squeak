import type { Server } from "socket.io";
import type { IGameData, IMiscRoomData, IRoomData } from "~/types/socket";
import { chooseBotMove } from "../helpers/chooseBotMove";
import { handToBoard } from "../helpers/handToBoard";
import { handToSqueak } from "../helpers/handToSqueak";
import { scheduleRoundTask } from "../helpers/scheduleRoundTask";
import { squeakToBoard } from "../helpers/squeakToBoard";
import { squeakToSqueak } from "../helpers/squeakToSqueak";
import { drawFromDeck } from "./drawFromDeckHandler";
import { generateAndEmitScoreboard } from "./roundOverHandler";

const minTimestampDelays = {
  Easy: 3500,
  Medium: 3000,
  Hard: 2500,
  Expert: 500,
};

export function botMoveHandler(
  io: Server,
  roomCode: string,
  gameData: IGameData,
  roomData: IRoomData,
  miscRoomData: IMiscRoomData,
  playerID: string,
) {
  const game = gameData[roomCode];
  const bot = game?.players[playerID];
  const difficulty = roomData[roomCode]?.players[playerID]?.botDifficulty;
  const misc = miscRoomData[roomCode];
  if (
    !game ||
    !bot ||
    !difficulty ||
    !misc ||
    misc.preventOtherPlayersFromSqueaking
  )
    return;

  if (bot.squeakDeck.length === 0) {
    generateAndEmitScoreboard({
      io,
      gameData,
      roomData,
      miscRoomData,
      playerWhoSqueakedID: playerID,
      roomCode,
    });
    return;
  }

  const now = Date.now();
  const cooldown = minTimestampDelays[difficulty];
  const move = chooseBotMove(bot, game.board, difficulty, (row, col) =>
    Math.max(0, (misc.boardTimestamps[row]?.[col] ?? 0) + cooldown - now),
  );
  const context = { io, gameData, playerID, roomCode };

  if (!move) {
    if (bot.deck.length || bot.hand.length) drawFromDeck(context);
    return;
  }

  const { card, source, target } = move;
  if (target.kind === "stack") {
    const stackMove = { ...context, card, squeakStackEndIndex: target.stack };
    if (source) {
      squeakToSqueak({ ...stackMove, squeakStackStartIndex: source.stack });
    } else {
      handToSqueak(stackMove);
    }
    return;
  }

  const { row, col, top, waitMs } = target.pile;
  const playOnBoard = () => {
    if (
      misc.preventOtherPlayersFromSqueaking ||
      game.board[row]?.[col] !== top ||
      Date.now() - (misc.boardTimestamps[row]?.[col] ?? 0) < cooldown
    )
      return;

    const boardMove = {
      ...context,
      card,
      miscRoomData,
      boardEndLocation: { row, col },
    };
    if (source) {
      squeakToBoard({ ...boardMove, squeakStackStartIndex: source.stack });
    } else {
      handToBoard(boardMove);
    }
  };

  if (waitMs > 0) {
    scheduleRoundTask(gameData, roomCode, playOnBoard, waitMs);
  } else {
    playOnBoard();
  }
}
