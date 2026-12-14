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
  iconAlignment = "baseline",
}: {
  player?: NamedPlayer;
  fallback?: string;
  trackBaseline?: boolean;
  iconAlignment?: "baseline" | "center";
}) {
  const centerIcon = iconAlignment === "center" && player?.botDifficulty;
  const name = (
    <>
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
  const content = (
    <>
      {player?.botDifficulty && (
        <>
          <FaRobot
            aria-hidden="true"
            className={`mr-1.5 inline-block h-[0.8em] w-[1em] align-baseline ${centerIcon ? "shrink-0 self-center" : ""}`}
          />
          <span className="sr-only">Bot </span>
        </>
      )}
      {centerIcon ? <span className="min-w-0 truncate">{name}</span> : name}
    </>
  );

  // Let the name set the inline baseline while the icon centers on its line box.
  return centerIcon ? (
    <span className="inline-flex max-w-full items-baseline align-baseline">
      {content}
    </span>
  ) : (
    content
  );
}
