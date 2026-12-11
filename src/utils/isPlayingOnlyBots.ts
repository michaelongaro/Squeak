import type { IGameMetadata, IRoomPlayersMetadata } from "~/types/socket";

export function isPlayingOnlyBots(
  game: IGameMetadata | undefined,
  players: IRoomPlayersMetadata,
  playerID: string | undefined,
) {
  if (
    !playerID ||
    !game?.players?.[playerID] ||
    !players[playerID] ||
    game.playerIDsThatLeftMidgame.includes(playerID)
  )
    return false;
  const seats = Object.keys(game.players).filter(
    (id) => !game.playerIDsThatLeftMidgame.includes(id),
  );
  return (
    seats.length > 1 &&
    !players[playerID].botDifficulty &&
    seats.every((id) => id === playerID || !!players[id]?.botDifficulty)
  );
}
