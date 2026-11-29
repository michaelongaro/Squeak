import type { IGameMetadata, IPlayer } from "../types/socket";
import type { ICard } from "./generateDeckAndSqueakCards";

type PlayerPile = "deck" | "hand" | "squeakDeck";

interface BoardLocation {
  row: number;
  col: number;
}

interface PlayerPiles {
  piles?: readonly PlayerPile[];
  squeakStacks?: readonly number[];
  boardEndLocation?: BoardLocation;
}

// Socket events arrive in order, but their animations may finish out of order.
// Keep the order for each pile and cell so independent animations can finish
// without replacing one another's state.
const updateOrder = Symbol("updateOrder");
type AnimatedGameData = IGameMetadata & {
  [updateOrder]?: Record<string, number>;
};

let nextSequence = 0;

export interface GameUpdate<T> {
  data: T;
  sequence: number;
}

export function sequenceGameUpdate<T>(data: T): GameUpdate<T> {
  return { data, sequence: ++nextSequence };
}

export function applyAnimatedGameUpdate(
  current: AnimatedGameData,
  {
    sequence,
    data: { playerID, gameData },
  }: GameUpdate<{
    playerID: string;
    gameData: IGameMetadata;
  }>,
  { piles = [], squeakStacks = [], boardEndLocation }: PlayerPiles,
): AnimatedGameData {
  if (current.currentRound !== gameData.currentRound) return current;

  const source = gameData.players[playerID];
  const player = current.players?.[playerID];
  let next = current;

  if (player && source) {
    const updatedPlayer: IPlayer = { ...player };
    const order = { ...current[updateOrder] };
    let changed = false;

    for (const pile of piles) {
      const key = `${playerID}:${pile}`;
      if (sequence <= (order[key] ?? 0)) continue;
      updatedPlayer[pile] = source[pile];
      order[key] = sequence;
      changed = true;
    }

    for (const index of squeakStacks) {
      const key = `${playerID}:squeakHand:${index}`;
      const stack = source.squeakHand[index];
      if (!stack || sequence <= (order[key] ?? 0)) continue;
      if (updatedPlayer.squeakHand === player.squeakHand) {
        updatedPlayer.squeakHand = [...player.squeakHand];
      }
      updatedPlayer.squeakHand[index] = stack;
      order[key] = sequence;
      changed = true;
    }

    if (changed) {
      next = {
        ...current,
        players: { ...current.players, [playerID]: updatedPlayer },
        [updateOrder]: order,
      };
    }
  }

  if (!boardEndLocation) return next;

  const { row, col } = boardEndLocation;
  const card = gameData.board[row]?.[col];
  return card === undefined
    ? next
    : applyBoardCellUpdate(
        next,
        gameData.currentRound,
        sequence,
        { row, col },
        card,
      );
}

export function applyBoardCellUpdate(
  current: AnimatedGameData,
  round: number,
  sequence: number,
  { row, col }: BoardLocation,
  card: ICard | null,
): AnimatedGameData {
  const cells = current.board?.[row];
  const key = `board:${row}:${col}`;
  if (
    current.currentRound !== round ||
    cells?.[col] === undefined ||
    sequence <= (current[updateOrder]?.[key] ?? 0)
  ) {
    return current;
  }

  const board = [...current.board];
  board[row] = [...cells];
  board[row][col] = card;
  return {
    ...current,
    board,
    [updateOrder]: { ...current[updateOrder], [key]: sequence },
  };
}
