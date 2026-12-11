import type { PlayerSocket as Socket } from "~/types/socket";
import { scheduleRoundTask } from "../helpers/scheduleRoundTask";
import { type Server } from "socket.io";
import {
  type IMiscRoomData,
  type IGameData,
  type IRoomData,
  type IPlayerCardsMetadata,
} from "~/types/socket";
import { prisma } from "~/server/db";
import { notifyFriendPresence } from "~/server/socket/friendPresence";
import { recordAnalytics } from "~/server/analytics";
import { drawInitialSqueakStackCardFromDeck } from "../helpers/drawInitialSqueakStackCardFromDeck";
import { botMoveHandler } from "./botMoveHandler";
import generateDeckAndSqueakCards from "../../../utils/generateDeckAndSqueakCards";

const botDifficultyDelay = {
  Easy: 9000,
  Medium: 7000,
  Hard: 4500,
  Expert: 3000,
};

export function startGameHandler(
  io: Server,
  socket: Socket,
  roomData: IRoomData,
  gameData: IGameData,
  miscRoomData: IMiscRoomData,
) {
  interface StartGame {
    roomCode: string;
    firstRound: boolean;
  }

  async function startGame({ roomCode, firstRound }: StartGame) {
    const room = roomData[roomCode];
    const players = roomData[roomCode]?.players;

    if (!room || !players) return;
    const misc = miscRoomData[roomCode];
    if (
      !misc ||
      misc.roundStarted ||
      (firstRound && room.roomConfig.gameStarted)
    )
      return;
    if (!firstRound && !gameData[roomCode]?.players) return;
    misc.roundStarted = true;

    if (firstRound) {
      const board = Array.from({ length: 4 }, () =>
        Array.from({ length: 5 }, () => null),
      );

      const playerCards: IPlayerCardsMetadata = {};
      // loop through players and create + get their cards
      for (const playerID of Object.keys(players)) {
        playerCards[playerID] = {
          ...generateDeckAndSqueakCards(),
          totalPoints: 0,
          rankInRoom: -1,
        };
      }

      gameData[roomCode] = {
        board,
        players: playerCards,
        currentRound: 1,
        pausedAt: null,
        playerIDsThatLeftMidgame: [],
      };

      room.roomConfig.gameStarted = true;
      notifyFriendPresence(room.roomConfig.playerIDsInRoom);
    }

    void recordAnalytics({
      gamesStarted: firstRound ? 1 : 0,
      roundsStarted: 1,
    });

    const currentRoomPlayers = roomData[roomCode]?.players;
    if (!currentRoomPlayers) return;

    const playerIDs = Object.keys(currentRoomPlayers);
    const dealStagger = playerIDs.length > 5 ? 100 : 400;
    const navigationDelay = firstRound ? 1500 : 0;
    playerIDs.forEach((playerID, seatIndex) => {
      for (let stack = 0; stack < 4; stack++) {
        scheduleRoundTask(
          gameData,
          roomCode,
          () =>
            drawInitialSqueakStackCardFromDeck({
              indexToDrawTo: stack,
              playerID,
              roomCode,
              gameData,
              io,
            }),
          navigationDelay + 1500 + stack * 500 + seatIndex * dealStagger,
        );
      }
    });

    playerIDs.forEach((playerID, seatIndex) => {
      const difficulty = currentRoomPlayers[playerID]?.botDifficulty;
      if (!difficulty) return;
      const delay =
        botDifficultyDelay[difficulty] + Math.floor(Math.random() * 1000) - 500;
      const takeTurn = () => {
        botMoveHandler(
          io,
          roomCode,
          gameData,
          roomData,
          miscRoomData,
          playerID,
        );
        if (!misc.preventOtherPlayersFromSqueaking) {
          scheduleRoundTask(gameData, roomCode, takeTurn, delay);
        }
      };
      scheduleRoundTask(
        gameData,
        roomCode,
        takeTurn,
        3500 + 1500 * seatIndex + delay,
      );
    });

    if (firstRound && prisma) {
      io.in(roomCode).emit("navigateToPlayScreen", {
        gameData: gameData[roomCode],
        roomConfig: roomData[roomCode]?.roomConfig,
      });

      await prisma.room.update({
        where: {
          code: roomCode,
        },
        data: {
          gameStarted: true,
        },
      });
    }
  }

  socket.on("startGame", (request: StartGame) => {
    if (
      socket.rooms.has(request.roomCode) &&
      socket.data.playerID === roomData[request.roomCode]?.roomConfig.hostUserID
    )
      return startGame(request);
  });
  return startGame;
}
