import { FaRobot } from "react-icons/fa6";
import type { IRoomPlayer } from "~/types/socket";

type NamedPlayer = Pick<IRoomPlayer, "username" | "botDifficulty">;

export function getPlayerDisplayName(player?: NamedPlayer) {
  return player?.botDifficulty
    ? player.username.replace(/^Bot(?:\s+|$)/, "")
    : player?.username;
}

export default function PlayerName({
  player,
  fallback,
  trackBaseline,
}: {
  player?: NamedPlayer;
  fallback?: string;
  trackBaseline?: boolean;
}) {
  return (
    <>
      {player?.botDifficulty && (
        <>
          <FaRobot
            aria-hidden="true"
            className="mr-1.5 inline-block h-[0.8em] w-[1em] align-baseline"
          />
          <span className="sr-only">Bot </span>
        </>
      )}
      {trackBaseline && (
        <span
          aria-hidden="true"
          data-username-baseline
          className="inline-block size-0 align-baseline"
        />
      )}
      {getPlayerDisplayName(player) || fallback}
    </>
  );
}
