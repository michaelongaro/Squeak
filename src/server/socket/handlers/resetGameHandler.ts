import type { PlayerSocket as Socket } from "~/types/socket";
import { type Server } from "socket.io";
import generateDeckAndSqueakCards from "../../../utils/generateDeckAndSqueakCards";
import {
  type IMoveBackToLobby,
  type IGameData,
  type IRoomData,
  type IGameMetadata,
  type IMiscRoomData,
  type IPlayerCardsMetadata,
} from "~/types/socket";
import { prisma } from "~/server/db";
import { notifyFriendPresence } from "~/server/socket/friendPresence";
import { cancelRoundTasks } from "../helpers/scheduleRoundTask";

interface IResetGame {
  gameIsFinished: boolean;
  roomCode: string;
}

export function resetGameHandler(
  io: Server,
  socket: Socket,
  gameData: IGameData,
  roomData: IRoomData,
  miscRoomData: IMiscRoomData,
) {
  async function resetGame({ gameIsFinished, roomCode }: IResetGame) {
    const room = roomData[roomCode];
    const game = gameData[roomCode];
    const misc = miscRoomData[roomCode];
    if (!room || !game || !misc?.scoreboardMetadata) return;
    cancelRoundTasks(game, misc);

    miscRoomData[roomCode] = {
      boardTimestamps: Array.from({ length: 4 }, () =>
        Array.from({ length: 5 }, () => 0),
      ),
      preventOtherPlayersFromSqueaking: false,
      scoreboardMetadata: null,
      currentVotes: [],
      voteType: null,
    };

    if (gameIsFinished) {
      for (const playerID of game.playerIDsThatLeftMidgame) {
        // remove player from room
        delete room.players[playerID];

        const playerIDsPresentlyInRoom = Object.keys(room.players).filter(
          (playerID) =>
            game.playerIDsThatLeftMidgame.includes(playerID) === false &&
            room.players[playerID]?.botDifficulty === undefined,
        );

        // assign a new host (if available) if the host left
        if (
          playerID === room.roomConfig.hostUserID &&
          playerIDsPresentlyInRoom.length > 0
          // TODO: sanity check: is this even necessary to check since wouldn't all the players
          // leaving have gone through the leaveRoomHandler and deleted the whole room/game?
        ) {
          const newHostID = playerIDsPresentlyInRoom[0] as string; // we know this will exist and be a string

          room.roomConfig.hostUserID = newHostID;
          room.roomConfig.hostUsername =
            room.players[newHostID]?.username || "";
        }
      }

      room.roomConfig.playerIDsInRoom = Object.keys(room.players);
      room.roomConfig.playersInRoom = room.roomConfig.playerIDsInRoom.length;

      gameData[roomCode] = {} as IGameMetadata;

      room.roomConfig.gameStarted = false;
      notifyFriendPresence(room.roomConfig.playerIDsInRoom);

      const emitData: IMoveBackToLobby = {
        roomConfig: room.roomConfig,
        players: room.players,
        gameData: {} as IGameMetadata,
      };

      io.in(roomCode).emit("moveBackToLobby", emitData);

      if (prisma) {
        await prisma.room.update({
          where: {
            code: roomCode,
          },
          data: {
            playersInRoom: room.roomConfig.playersInRoom,
            playerIDsInRoom: Object.keys(room.players),
            hostUserID: room.roomConfig.hostUserID,
            hostUsername: room.roomConfig.hostUsername,
            gameStarted: room.roomConfig.gameStarted,
          },
        });
      }
      return;
    }

    // resetting the board
    game.board = Array.from({ length: 4 }, () =>
      Array.from({ length: 5 }, () => null),
    );

    const tempNewPlayerCardMetadata = {} as IPlayerCardsMetadata;

    // giving each player a new deck and updating their total points/rank
    for (const playerID of Object.keys(game.players)) {
      const player = game.players[playerID];

      if (!player) return;

      const newCards = generateDeckAndSqueakCards();

      tempNewPlayerCardMetadata[playerID] = {
        ...newCards,
        totalPoints: player.totalPoints,
        rankInRoom: player.rankInRoom,
      };
    }

    // appending the new player card metadata to the game object
    game.players = tempNewPlayerCardMetadata;
    game.currentRound += 1;
    game.pausedAt = null;

    io.in(roomCode).emit("startNewRound", {
      roomCode: roomCode,
      gameData: game,
    });
  }

  socket.on("resetGame", (request: IResetGame) => {
    if (
      socket.rooms.has(request.roomCode) &&
      socket.data.playerID === roomData[request.roomCode]?.roomConfig.hostUserID
    )
      return resetGame(request);
  });
  return resetGame;
}
