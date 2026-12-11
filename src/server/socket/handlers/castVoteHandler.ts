import type { PlayerSocket as Socket } from "~/types/socket";
import { type Server } from "socket.io";
import {
  type IRoomData,
  type IMiscRoomData,
  type IGameData,
  type IDecksRotated,
} from "~/types/socket";
import { generateAndEmitScoreboard } from "./roundOverHandler";
import { scheduleRoundTask } from "../helpers/scheduleRoundTask";
import { type ICard } from "~/utils/generateDeckAndSqueakCards";

interface IVoteReceived {
  io: Server;
  roomCode: string;
  gameData: IGameData;
  miscRoomData: IMiscRoomData;
  roomData: IRoomData;
  voteType: "rotateDecks" | "endRound";
  voteDirection: "for" | "against";
  voterID: string;
}

export function castVoteHandler(
  io: Server,
  socket: Socket,
  gameData: IGameData,
  miscRoomData: IMiscRoomData,
  roomData: IRoomData,
) {
  socket.on(
    "castVote",
    ({
      roomCode,
      voteType,
      voteDirection,
    }: {
      roomCode: string;
      voteType: "rotateDecks" | "endRound";
      voteDirection: "for" | "against";
    }) =>
      voteReceived({
        io,
        roomCode,
        gameData,
        miscRoomData,
        roomData,
        voteType,
        voteDirection,
        voterID: socket.rooms.has(roomCode) ? (socket.data.playerID ?? "") : "",
      }),
  );
}

function voteReceived({
  io,
  roomCode,
  gameData,
  miscRoomData,
  roomData,
  voteType,
  voteDirection,
  voterID,
}: IVoteReceived) {
  const players = roomData[roomCode]?.players;
  const game = gameData[roomCode];
  const miscRoomDataObj = miscRoomData[roomCode];

  if (!players || !game || !miscRoomDataObj) return;
  if (
    !roomData[roomCode]?.roomConfig.playerIDsInRoom.includes(voterID) ||
    players[voterID]?.botDifficulty ||
    game.pausedAt != null ||
    miscRoomDataObj.preventOtherPlayersFromSqueaking ||
    (voteType !== "rotateDecks" && voteType !== "endRound") ||
    (voteDirection !== "for" && voteDirection !== "against")
  )
    return;

  // immediately return if vote is for a different category than the current one
  // being voted on (this would only happen during a race condition)
  if (
    miscRoomDataObj.voteType !== null &&
    miscRoomDataObj.voteType !== voteType
  )
    return;

  // starting a new vote
  if (miscRoomDataObj.currentVotes.length === 0) {
    if (voteDirection !== "for") return;
    miscRoomDataObj.voteType = voteType;
    const voterIDs = [voterID];
    miscRoomDataObj.voterIDs = voterIDs;
    miscRoomDataObj.currentVotes.push("agree");

    // any players who left midgame/bots in the room will automatically vote yes
    const playerIDs = Object.keys(players);
    playerIDs.forEach((playerID) => {
      if (
        game.playerIDsThatLeftMidgame.includes(playerID) ||
        players[playerID]?.botDifficulty !== undefined
      ) {
        miscRoomDataObj.currentVotes.push("agree");
        voterIDs.push(playerID);
      }
    });

    // start countdown to reset voting metadata if timer runs out
    const votes = miscRoomDataObj.currentVotes;
    scheduleRoundTask(
      gameData,
      roomCode,
      () => {
        // technically all the players could have left, and room's objects would be deleted,
        // so trying to set undefined fields would result in a runtime error.
        if (
          miscRoomData[roomCode] !== miscRoomDataObj ||
          miscRoomDataObj.currentVotes !== votes
        )
          return;

        miscRoomDataObj.voteType = null;
        miscRoomDataObj.currentVotes = [];
        miscRoomDataObj.voterIDs = [];
      },
      30000,
    );
  }

  // if not the first vote, then this is a subsequent vote from a player
  else {
    if (miscRoomDataObj.voterIDs?.includes(voterID)) return;
    miscRoomDataObj.voterIDs?.push(voterID);
    if (voteDirection === "for") {
      miscRoomDataObj.currentVotes.push("agree");
    } else {
      miscRoomDataObj.currentVotes.push("disagree");
    }
  }

  // if all players have voted
  if (miscRoomDataObj.currentVotes.length === Object.keys(players).length) {
    const agreeVotes = miscRoomDataObj.currentVotes.filter(
      (vote) => vote === "agree",
    ).length;

    // if the vote passed (100% of players voted yes)
    // fyi: technically could do majority wins, but that isn't how I
    // grew up playing the game.
    if (agreeVotes === Object.keys(players).length) {
      if (miscRoomDataObj.voteType === "rotateDecks") {
        const players = gameData[roomCode]?.players;

        if (!players) return;

        const decks: IDecksRotated["decks"] = {};
        for (const [playerID, player] of Object.entries(players)) {
          // merge all cards in hand back into deck + clear hand
          player.deck.unshift(...player.hand.reverse());
          player.hand = [];

          player.deck = rotateDeckByOneCard(player.deck);
          decks[playerID] = player.deck;
        }
        io.in(roomCode).emit("decksWereRotated", {
          currentRound: game.currentRound,
          decks,
        } satisfies IDecksRotated);
      } else if (miscRoomDataObj.voteType === "endRound") {
        generateAndEmitScoreboard({
          io,
          roomCode,
          gameData,
          miscRoomData,
          roomData,
          playerWhoSqueakedID: "", // no player won since the round was ended early
        });
      }
    }

    // still need to emit "voteHasBeenCast" so client can update ui
    io.in(roomCode).emit("voteHasBeenCast", {
      voteType,
      currentVotes: miscRoomDataObj.currentVotes,
      voteIsFinished: true,
    });

    // reset voting metadata
    miscRoomDataObj.voteType = null;
    miscRoomDataObj.currentVotes = [];
    miscRoomDataObj.voterIDs = [];
    return;
  }

  io.in(roomCode).emit("voteHasBeenCast", {
    voteType,
    currentVotes: miscRoomDataObj.currentVotes,
    voteIsFinished: miscRoomDataObj.voteType === null,
  });
}

function rotateDeckByOneCard(deck: ICard[]): ICard[] {
  if (deck.length === 0 || deck.length === 1) return deck;
  deck.push(deck.shift()!); // deck isn't empty here, so this should be fine
  return deck;
}
