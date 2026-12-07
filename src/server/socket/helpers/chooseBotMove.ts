import type { IRoomPlayer } from "~/types/socket";
import cardPlacementIsValid from "~/utils/cardPlacementIsValid";
import type { ICard, IPlayerCards } from "~/utils/generateDeckAndSqueakCards";

type Difficulty = NonNullable<IRoomPlayer["botDifficulty"]>;

interface BoardPile {
  row: number;
  col: number;
  top: ICard | null;
  waitMs: number;
}

interface Position {
  board: BoardPile[];
  hand: ICard[];
  stacks: ICard[][];
  squeakCardsLeft: number;
}

interface Move {
  card: ICard;
  source: { stack: number; index: number } | null;
  target: { kind: "board"; pile: BoardPile } | { kind: "stack"; stack: number };
  freesStack: boolean;
}

const followUpDiscount = 0.75;
const maxFollowUps = 8;
const followUpDepth = { Medium: 0, Hard: 1, Expert: 3 };

export function chooseBotMove(
  player: IPlayerCards,
  board: (ICard | null)[][],
  difficulty: Difficulty,
  waitForCell: (row: number, col: number) => number = () => 0,
): Move | undefined {
  if (player.squeakDeck.length === 0) return;

  const position: Position = {
    board: board.flatMap((row, rowIndex) =>
      row.map((top, col) => ({
        row: rowIndex,
        col,
        top,
        waitMs: waitForCell(rowIndex, col),
      })),
    ),
    hand: player.hand,
    stacks: player.squeakHand,
    squeakCardsLeft: player.squeakDeck.length,
  };
  const move = pickMove(position, difficulty);
  if (move?.target.kind !== "board" || move.card.value !== "A") return move;

  // Empty cells are equivalent. Randomize only among those available soonest.
  const waitMs = move.target.pile.waitMs;
  const availablePiles = position.board.filter(
    (pile) => pile.top === null && pile.waitMs === waitMs,
  );
  const pile = availablePiles[Math.floor(Math.random() * availablePiles.length)]!;
  return { ...move, target: { kind: "board", pile } };
}

function pickMove(position: Position, difficulty: Difficulty) {
  const moves = legalMoves(position);
  const handToStack = moves.find(
    (move) => !move.source && move.target.kind === "stack",
  );

  if (difficulty === "Easy") {
    return (
      moves.find((move) => move.freesStack) ??
      moves.find((move) => move.target.kind === "board") ??
      handToStack
    );
  }

  let bestMove: Move | undefined;
  let bestScore = 0;
  for (const move of moves) {
    const score = evaluateMove(position, move, followUpDepth[difficulty]);
    const waitMs = move.target.kind === "board" ? move.target.pile.waitMs : 0;
    const adjustedScore = score / (1 + waitMs / 3000);
    if (adjustedScore > bestScore) {
      bestMove = move;
      bestScore = adjustedScore;
    }
  }

  // Parking a hand card changes the next draw cycle. A pile transfer with
  // no payoff can just move the same cards back and forth.
  return bestMove ?? handToStack;
}

function legalMoves({ board, hand, stacks }: Position): Move[] {
  const moves: Move[] = [];

  function addBoardMove(
    card: ICard,
    source: Move["source"],
    freesStack: boolean,
  ) {
    // Equivalent piles give the same follow-ups. Prefer the one open soonest.
    let bestPile: BoardPile | undefined;
    for (const pile of board) {
      if (
        (!bestPile || pile.waitMs < bestPile.waitMs) &&
        cardPlacementIsValid(pile.top, card.value, card.suit, true)
      ) {
        bestPile = pile;
        if (pile.waitMs === 0) break;
      }
    }
    if (bestPile) {
      moves.push({
        card,
        source,
        target: { kind: "board", pile: bestPile },
        freesStack,
      });
    }
  }

  function addStackMoves(card: ICard, source: Move["source"]) {
    for (const [stack, cards] of stacks.entries()) {
      const top = cards.at(-1);
      if (
        top &&
        stack !== source?.stack &&
        cardPlacementIsValid(top, card.value, card.suit, false)
      ) {
        moves.push({
          card,
          source,
          target: { kind: "stack", stack },
          freesStack: source?.index === 0,
        });
      }
    }
  }

  for (const [stack, cards] of stacks.entries()) {
    const top = cards.at(-1);
    if (top)
      addBoardMove(top, { stack, index: cards.length - 1 }, cards.length === 1);
    for (const [index, card] of cards.entries()) {
      addStackMoves(card, { stack, index });
    }
  }

  const top = hand.at(-1);
  if (top) {
    addBoardMove(top, null, false);
    addStackMoves(top, null);
  }
  return moves;
}

function immediateValue(position: Position, move: Move) {
  const boardPoint = move.target.kind === "board" ? 1 : 0;
  // A refill removes a penalty point and advances the race to Squeak.
  const refillValue = move.freesStack
    ? position.squeakCardsLeft === 1
      ? 5
      : 1.5
    : 0;
  return boardPoint + refillValue;
}

function evaluateMove(
  position: Position,
  move: Move,
  followUpDepth: number,
): number {
  const score = immediateValue(position, move);
  if (
    followUpDepth === 0 ||
    (move.freesStack && position.squeakCardsLeft === 1)
  )
    return score;

  const next = afterMove(position, move);
  const followUps = legalMoves(next).map((move) => ({
    move,
    score: immediateValue(next, move),
  }));
  if (followUpDepth === 1)
    return (
      score +
      followUpDiscount * Math.max(0, ...followUps.map(({ score }) => score))
    );

  // Search every first move, then cap deeper branches to keep bot ticks cheap.
  const bestFollowUps = followUps
    .sort((a, b) => b.score - a.score)
    .slice(0, maxFollowUps);
  const continuation = Math.max(
    0,
    ...bestFollowUps.map(({ move }) =>
      evaluateMove(next, move, followUpDepth - 1),
    ),
  );
  return score + followUpDiscount * continuation;
}

function afterMove(
  position: Position,
  { card, source, target, freesStack }: Move,
): Position {
  const stacks = position.stacks.slice();
  let movedCards = [card];
  if (source) {
    const stack = stacks[source.stack]!;
    movedCards = stack.slice(source.index);
    stacks[source.stack] = stack.slice(0, source.index);
  }
  if (target.kind === "stack") {
    stacks[target.stack] = stacks[target.stack]!.concat(movedCards);
  }

  return {
    board:
      target.kind === "board"
        ? position.board.map((pile) =>
            pile === target.pile
              ? { ...pile, top: card.value === "K" ? null : card, waitMs: 0 }
              : pile,
          )
        : position.board,
    hand: source ? position.hand : position.hand.slice(0, -1),
    // A refill is progress. Its unknown card is left out of the search.
    stacks,
    squeakCardsLeft: position.squeakCardsLeft - Number(freesStack),
  };
}
