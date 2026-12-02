import { useEffect, useEffectEvent, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useRoomContext } from "~/context/RoomContext";
import { socket } from "~/lib/socket";
import type { ICardDropAccepted } from "~/types/socket";
import { sequenceCardPacket } from "~/utils/animatedGameUpdate";
import PlayerIcon from "../playerIcons/PlayerIcon";
import StaticCard from "./StaticCard";

const corners = [
  "left-2 top-12 sm:left-4 sm:top-16",
  "right-2 top-12 sm:right-4 sm:top-16",
  "bottom-2 left-2 sm:bottom-4 sm:left-4",
];

interface CornerPlay {
  card: ICardDropAccepted["card"];
  playerID: string;
  sequence: number;
}

export default function OffscreenPlayerMoves({
  playerIDs,
}: {
  playerIDs: string[];
}) {
  const { gameData, playerMetadata, deckVariant, showScoreboard } =
    useRoomContext();
  const [plays, setPlays] = useState<Record<number, CornerPlay>>({});
  const reducedMotion = useReducedMotion();
  const nextCue = useRef(0);

  const onPlay = useEffectEvent((data: ICardDropAccepted) => {
    const corner = playerIDs.indexOf(data.playerID);
    const { boardEndLocation, card, currentRound, playerID } =
      sequenceCardPacket("cardDropApproved", data).data;
    if (
      corner < 0 ||
      !boardEndLocation ||
      currentRound !== gameData.currentRound
    )
      return;

    if (!showScoreboard) {
      const sequence = ++nextCue.current;
      setPlays((current) => ({
        ...current,
        [corner]: { card, playerID, sequence },
      }));
    }
  });

  useEffect(() => {
    socket.on("cardDropApproved", onPlay);
    return () => {
      socket.off("cardDropApproved", onPlay);
    };
  }, []);

  return (
    <div
      className="pointer-events-none fixed inset-0 z-[300] overflow-hidden"
      aria-hidden="true"
    >
      {corners.map((position, index) => {
        const play = plays[index];
        if (!play) return null;
        const player = playerMetadata[play.playerID];
        const offscreenX = index === 1 ? "110%" : "-110%";
        return (
          <motion.div
            key={play.sequence}
            className={`absolute ${position} flex max-w-[42vw] items-center gap-1.5 rounded-md border border-lightGreen bg-green-850 p-1.5 text-xs text-lightGreen shadow-md`}
            initial={{
              opacity: 0,
              x: reducedMotion ? 0 : offscreenX,
            }}
            animate={{
              opacity: [0, 1, 1, 0],
              x: reducedMotion ? 0 : [offscreenX, "0%", "0%", offscreenX],
            }}
            transition={{ duration: 1.3, times: [0, 0.15, 0.8, 1] }}
            onAnimationComplete={() => {
              setPlays((current) => {
                if (current[index]?.sequence !== play.sequence) return current;
                const next = { ...current };
                delete next[index];
                return next;
              });
            }}
          >
            <PlayerIcon
              avatarPath={player?.avatarPath ?? "/avatars/rabbit.svg"}
              borderColor={player?.color ?? "white"}
              size="1.4rem"
            />
            <span className="truncate">{player?.username ?? "Player"}</span>
            <StaticCard
              {...play.card}
              deckVariant={deckVariant}
              width={20}
              height={26}
            />
          </motion.div>
        );
      })}
    </div>
  );
}
