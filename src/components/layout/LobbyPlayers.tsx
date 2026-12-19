import { useEffect, useRef, useState, type ReactNode } from "react";
import { AnimatePresence } from "framer-motion";
import { FaUsers } from "react-icons/fa";
import PlayerCustomizationControls from "~/components/playerIcons/PlayerCustomizationControls";

export default function LobbyPlayers({
  headingId,
  playerCount,
  playerLimit,
  actions,
  children,
}: {
  headingId: string;
  playerCount: number;
  playerLimit: number;
  actions?: ReactNode;
  children: ReactNode;
}) {
  const playerGridRef = useRef<HTMLDivElement>(null);
  const [rosterHeight, setRosterHeight] = useState<number>();

  useEffect(() => {
    const playerGrid = playerGridRef.current;
    if (!playerGrid) return;

    const observer = new ResizeObserver(([entry]) => {
      setRosterHeight(entry?.borderBoxSize[0]?.blockSize);
    });
    observer.observe(playerGrid, { box: "border-box" });
    return () => observer.disconnect();
  }, []);

  return (
    <section
      data-lobby-players
      className="w-[calc(100vw-1rem)] max-w-[350px] sm:max-w-2xl"
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2
          id={headingId}
          className="flex items-center gap-2 text-lg font-medium"
        >
          <FaUsers size="1.25rem" aria-hidden="true" />
          Players
          <span className="tracking-tighter tabular-nums">
            {`( ${playerCount} / ${playerLimit} )`}
          </span>
        </h2>
        {actions}
      </div>

      <div
        role="group"
        aria-labelledby={headingId}
        className="baseVertFlex gap-6 rounded-md border-2 border-white bg-gradient-to-br from-green-800 to-green-850 p-6"
      >
        <div
          data-lobby-roster
          style={{ height: rosterHeight }}
          className="w-full overflow-clip transition-[height] duration-300 ease-in-out motion-reduce:transition-none"
        >
          <div
            ref={playerGridRef}
            className="grid w-full grid-cols-2 items-start gap-y-8 pt-4 pb-2 sm:grid-cols-4"
          >
            <AnimatePresence>{children}</AnimatePresence>
          </div>
        </div>
        <div className="h-0.5 w-full rounded-md bg-white" />
        <PlayerCustomizationControls />
      </div>
    </section>
  );
}
