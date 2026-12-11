import type { Server } from "socket.io";
import type {
  IGameData,
  IGameMetadata,
  IMiscRoomData,
  IRoomData,
  IRoundPauseRequest,
  IRoundPauseChanged,
  PlayerSocket,
} from "~/types/socket";
import { isPlayingOnlyBots } from "~/utils/isPlayingOnlyBots";
import { setRoundPaused } from "../helpers/scheduleRoundTask";

function changeRoundPause(
  io: Server,
  roomCode: string,
  game: IGameMetadata,
  misc: IMiscRoomData[string],
  paused: boolean,
) {
  if (!setRoundPaused(game, paused, misc.boardTimestamps)) return;
  io.in(roomCode).emit("roundPauseChanged", {
    roomCode,
    round: game.currentRound,
    pausedAt: game.pausedAt ?? null,
  } satisfies IRoundPauseChanged);
}

export function resumeIfPauseUnavailable(
  io: Server,
  roomCode: string,
  game: IGameMetadata | undefined,
  room: IRoomData[string],
  misc: IMiscRoomData[string] | undefined,
) {
  if (
    game?.pausedAt != null &&
    misc &&
    !isPlayingOnlyBots(game, room.players, room.roomConfig.hostUserID)
  ) {
    changeRoundPause(io, roomCode, game, misc, false);
  }
}

export function roundPauseHandler(
  io: Server,
  socket: PlayerSocket,
  gameData: IGameData,
  roomData: IRoomData,
  miscRoomData: IMiscRoomData,
) {
  function changePause(request: IRoundPauseRequest) {
    if (
      typeof request?.roomCode !== "string" ||
      !Number.isInteger(request.round) ||
      typeof request.paused !== "boolean"
    )
      return false;
    const { roomCode, round, paused } = request;
    const game = gameData[roomCode];
    const room = roomData[roomCode];
    const misc = miscRoomData[roomCode];
    if (
      game?.currentRound !== round ||
      game.pausedAt === undefined ||
      !room?.roomConfig.gameStarted ||
      !misc ||
      misc.preventOtherPlayersFromSqueaking ||
      misc.scoreboardMetadata ||
      !socket.rooms.has(roomCode) ||
      !room.roomConfig.playerIDsInRoom.includes(socket.data.playerID ?? "") ||
      !isPlayingOnlyBots(game, room.players, socket.data.playerID)
    )
      return false;

    changeRoundPause(io, roomCode, game, misc, paused);
    return true;
  }
  socket.on(
    "setRoundPaused",
    (
      request: IRoundPauseRequest,
      acknowledge?: (accepted: boolean) => void,
    ) => {
      const accepted = changePause(request);
      if (typeof acknowledge === "function") acknowledge(accepted);
    },
  );

  // A suspended phone can lose its connection before sending visibilitychange.
  socket.on("disconnecting", () => {
    for (const roomCode of socket.rooms) {
      const game = gameData[roomCode];
      if (
        game?.currentRound &&
        io.sockets.adapter.rooms.get(roomCode)?.size === 1
      ) {
        changePause({ roomCode, round: game.currentRound, paused: true });
      }
    }
  });
}
