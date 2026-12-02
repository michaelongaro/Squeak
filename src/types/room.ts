export interface IRoomConfig {
  pointsToWin: number;
  maxPlayers: number;
  playersInRoom: number;
  playerIDsInRoom: string[];
  isPublic: boolean;
  code: string;
  hostUsername: string;
  hostUserID: string;
  gameStarted: boolean;
}

export const ROOM_CAPACITIES = [2, 3, 4, 5, 6, 7, 8] as const;
export const MIN_ROOM_PLAYERS = ROOM_CAPACITIES[0];
export const MAX_ROOM_PLAYERS = ROOM_CAPACITIES[ROOM_CAPACITIES.length - 1]!;
export const VISIBLE_OPPONENT_SEATS = 4;

export function isRoomCapacity(value: number) {
  return (
    Number.isInteger(value) &&
    value >= MIN_ROOM_PLAYERS &&
    value <= MAX_ROOM_PLAYERS
  );
}
