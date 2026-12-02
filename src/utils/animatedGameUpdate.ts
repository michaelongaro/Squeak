import type {
  ICardDropAccepted,
  IGameCardUpdate,
  IGameMetadata,
  IPlayer,
  IDrawFromSqueakDeck,
} from "../types/socket";
import type { ICard } from "./generateDeckAndSqueakCards";

type PlayerPile = "deck" | "hand" | "squeakDeck";

interface BoardLocation {
  row: number;
  col: number;
}

// Socket events arrive in order, but their animations may finish out of order.
// Keep the order for each pile and cell so independent animations can finish
// without replacing one another's state.
const updateOrder = Symbol("updateOrder");
const snapshotOrder = Symbol("snapshotOrder");
type AnimatedGameData = IGameMetadata & {
  [updateOrder]?: Record<string, number>;
  [snapshotOrder]?: number;
};

let nextSequence = 0;

export interface GameUpdate<T> {
  data: T;
  sequence: number;
}

export function sequenceGameUpdate<T>(data: T): GameUpdate<T> {
  return { data, sequence: ++nextSequence };
}

const cardPacketOrder = new WeakMap<IGameCardUpdate, number>();
// The table owns the commit for these approvals until the card lands.
export const animatedBoardPackets = new WeakSet<IGameCardUpdate>();

export const cardUpdateEvents = [
  "initialCardDrawnForSqueakStack",
  "cardDrawnFromSqueakDeck",
  "playerDrawnFromDeck",
  "resetDeckFromCardDraw",
  "cardDropApproved",
] as const;

type CardUpdateEvent = (typeof cardUpdateEvents)[number];
type LegacyCardSnapshot = {
  gameData?: IGameMetadata;
} & Partial<
  Pick<IDrawFromSqueakDeck, "indexToDrawTo"> &
    Pick<ICardDropAccepted, "startingCardMetadata">
>;

// The room listener and the card animation receive the same Socket.IO packet.
export function sequenceCardPacket<T extends IGameCardUpdate>(
  event: CardUpdateEvent,
  data: T & LegacyCardSnapshot,
): GameUpdate<T> {
  let sequence = cardPacketOrder.get(data);
  if (sequence === undefined) {
    sequence = ++nextSequence;
    cardPacketOrder.set(data, sequence);
  }
  // Already connected sockets can still be served by the previous handler.
  // Extract only the touched piles so a legacy snapshot can't undo another play.
  const game = data.gameData;
  const player = game?.players[data.playerID];
  if (!game || !player || data.piles) return { data, sequence };

  const piles: IGameCardUpdate["piles"] = {};
  const squeakStacks: NonNullable<IGameCardUpdate["squeakStacks"]> = {};
  const addStack = (index: number | undefined) => {
    if (index === undefined) return;
    const cards = player.squeakHand[index];
    if (cards) squeakStacks[index] = cards;
  };
  switch (event) {
    case "initialCardDrawnForSqueakStack":
    case "cardDrawnFromSqueakDeck": {
      const pile =
        event === "initialCardDrawnForSqueakStack" ? "deck" : "squeakDeck";
      piles[pile] = player[pile];
      addStack(data.indexToDrawTo);
      break;
    }
    case "playerDrawnFromDeck":
    case "resetDeckFromCardDraw":
      piles.deck = player.deck;
      piles.hand = player.hand;
      break;
    case "cardDropApproved": {
      const { originSqueakStackIdx, destinationSqueakStackIdx } =
        data.startingCardMetadata ?? {};
      if (originSqueakStackIdx === undefined) piles.hand = player.hand;
      else addStack(originSqueakStackIdx);
      addStack(destinationSqueakStackIdx);
      break;
    }
  }
  return {
    data: { ...data, currentRound: game.currentRound, piles, squeakStacks },
    sequence,
  };
}

export function acceptGameSnapshot(game: IGameMetadata): AnimatedGameData {
  return { ...game, [snapshotOrder]: ++nextSequence };
}

export function getGameSnapshotOrder(game: AnimatedGameData) {
  return game[snapshotOrder] ?? 0;
}

export function applyAnimatedGameUpdate(
  current: AnimatedGameData,
  {
    sequence,
    data: {
      playerID,
      currentRound,
      piles,
      squeakStacks = {},
      boardEndLocation,
      card,
    },
  }: GameUpdate<
    IGameCardUpdate &
      Pick<Partial<ICardDropAccepted>, "boardEndLocation" | "card">
  >,
): AnimatedGameData {
  if (
    current.currentRound !== currentRound ||
    sequence <= (current[snapshotOrder] ?? 0)
  )
    return current;

  const player = current.players?.[playerID];
  let next = current;

  if (player) {
    const updatedPlayer: IPlayer = { ...player };
    const order = { ...current[updateOrder] };
    let changed = false;

    for (const pile of Object.keys(piles) as PlayerPile[]) {
      const key = `${playerID}:${pile}`;
      const cards = piles[pile];
      if (!cards || sequence <= (order[key] ?? 0)) continue;
      updatedPlayer[pile] = cards;
      order[key] = sequence;
      changed = true;
    }

    for (const [index, stack] of Object.entries(squeakStacks)) {
      const key = `${playerID}:squeakHand:${index}`;
      if (sequence <= (order[key] ?? 0)) continue;
      if (updatedPlayer.squeakHand === player.squeakHand) {
        updatedPlayer.squeakHand = [...player.squeakHand];
      }
      updatedPlayer.squeakHand[Number(index)] = stack;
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

  return boardEndLocation && card
    ? applyBoardCellUpdate(next, currentRound, sequence, boardEndLocation, card)
    : next;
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
    sequence <= (current[snapshotOrder] ?? 0) ||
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
