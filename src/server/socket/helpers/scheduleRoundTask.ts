import type { IGameData, IGameMetadata, IMiscRoomData } from "~/types/socket";

// The cron route and Socket.IO can be bundled separately. A symbol shares the
// timers on the server's game object without including them in wire snapshots.
const roundTasks = Symbol.for("squeak.roundTasks");
interface TimedGame extends IGameMetadata {
  [roundTasks]?: Set<{ stop: (now: number) => void; start: () => void }>;
}

export function scheduleRoundTask(
  gameData: IGameData,
  roomCode: string,
  task: () => void,
  delay: number,
) {
  const game: TimedGame | undefined = gameData[roomCode];
  if (!game) return;
  const { board, players, currentRound } = game;
  const tasks = (game[roundTasks] ??= new Set());
  let remaining = delay;
  let dueAt: number;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const pending = {
    stop(now: number) {
      if (timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      remaining = Math.max(0, dueAt - now);
    },
    start() {
      dueAt = Date.now() + remaining;
      timer = setTimeout(() => {
        tasks.delete(pending);
        if (
          gameData[roomCode] === game &&
          game.board === board &&
          game.players === players &&
          game.currentRound === currentRound
        )
          task();
      }, remaining);
    },
  };
  tasks.add(pending);
  if (game.pausedAt == null) pending.start();
}

export function setRoundPaused(
  game: TimedGame,
  paused: boolean,
  boardTimestamps: number[][],
) {
  const now = Date.now();
  if (paused) {
    if (game.pausedAt != null) return false;
    game.pausedAt = now;
    game[roundTasks]?.forEach((task) => task.stop(now));
  } else {
    if (game.pausedAt == null) return false;
    // Bot reaction delays use the time of the last play on each pile.
    const elapsed = now - game.pausedAt;
    for (const row of boardTimestamps) {
      row.forEach((playedAt, col) => {
        if (playedAt) row[col] = playedAt + elapsed;
      });
    }
    game.pausedAt = null;
    game[roundTasks]?.forEach((task) => task.start());
  }
  return true;
}

export function cancelRoundTasks(
  game: TimedGame | undefined,
  misc: IMiscRoomData[string] | undefined,
) {
  // A development reload can leave intervals scheduled by the original handler.
  if (misc?.botIntervals) {
    misc.botIntervals.forEach((interval) => clearInterval(interval));
    misc.botIntervals.length = 0;
  }
  const tasks = game?.[roundTasks];
  if (!tasks) return;
  const now = Date.now();
  tasks.forEach((task) => task.stop(now));
  tasks.clear();
}
