import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useUserIDContext } from "../../context/UserIDContext";
import { useRoomStoreFields } from "../../context/RoomContext";
import { motion } from "framer-motion";
import AnimatedNumbers from "~/components/ui/AnimatedNumbers";
import { DialogDescription, DialogTitle } from "~/components/ui/dialog";
import StaticCard from "~/components/Play/StaticCard";
import classes from "./ShufflingCountdownDialog.module.css";

const deck = Array.from({ length: 15 }, (_, index) => {
  const offset = (index + 1) * 1.5;
  const movesRight = index + 1 < 7;
  return {
    "--shuffle-card-top": `${offset}px`,
    "--shuffle-card-rest": `${offset / 10}px`,
    "--shuffle-card-fan": `${movesRight ? offset * 2 : offset * 1.75 - 40}px`,
    "--shuffle-card-out": movesRight ? "75px" : "-50%",
  } as CSSProperties;
});

function ShufflingCountdownDialog({ paused }: { paused: boolean }) {
  const userID = useUserIDContext();

  const {
    currentRound,
    roomCode,
    player,
    setShowShufflingCountdown,
    showShufflingCountdown,
  } = useRoomStoreFields((state) => ({
    currentRound: state.gameData.currentRound,
    roomCode: state.roomConfig.code,
    player: state.playerMetadata[userID],
    setShowShufflingCountdown: state.setShowShufflingCountdown,
    showShufflingCountdown: state.showShufflingCountdown,
  }));

  const [countdownTimerValue, setCountdownTimerValue] = useState(5);
  const elapsed = useRef(0);

  useEffect(() => {
    if (!showShufflingCountdown || !currentRound || paused) return;

    const startedAt = performance.now();
    const remaining = (deadline: number) =>
      Math.max(0, deadline - elapsed.current);
    const ticks = [4, 3, 2, 1].map((value, index) =>
      setTimeout(
        () => setCountdownTimerValue(value),
        remaining(1500 + index * 1000),
      ),
    );
    const closeTimer = setTimeout(() => {
      setShowShufflingCountdown(false);
    }, remaining(5500));

    return () => {
      elapsed.current += performance.now() - startedAt;
      ticks.forEach(clearTimeout);
      clearTimeout(closeTimer);
    };
  }, [
    paused,
    currentRound,
    roomCode,
    showShufflingCountdown,
    setShowShufflingCountdown,
  ]);

  if (paused) return null;
  return (
    <motion.div
      key={"shufflingCountdownDialog"}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
    >
      <div className="max-h-[95dvh] w-[95dvw] max-w-80 overflow-x-hidden overflow-y-auto rounded-lg border-2 border-lightGreen bg-gradient-to-br from-green-800 to-green-850 px-8 py-8 font-medium text-lightGreen shadow-md sm:max-w-96 sm:px-16">
        <div className="sr-only">
          <DialogTitle>Shuffling deck for round {currentRound}</DialogTitle>
          <DialogDescription>
            The decks are being shuffled for the upcoming round
          </DialogDescription>
        </div>

        <div className="baseVertFlex gap-8">
          <div className="baseVertFlex gap-2">
            <div className="text-xl">Round {currentRound}</div>
            <div className="text-lightGreen/75">Shuffling decks</div>
          </div>

          <div
            style={{
              perspective: "450px",
              transformStyle: "preserve-3d",
            }}
            className="z-[2] mt-4 h-[115px] w-full tablet:h-[165px]"
          >
            {deck.map((style, index) => (
              <div
                key={index}
                id={`animatedShufflingCard${index + 1}`}
                className={classes.shufflingCard}
                style={style}
              >
                <StaticCard
                  value="2"
                  suit="S"
                  deckVariant="Simple"
                  showCardBack
                  cardBackVariant={player?.cardBackVariant || "Standard"}
                  hueRotation={player?.deckHueRotation || 0}
                />
              </div>
            ))}
          </div>

          <div className="baseFlex gap-2">
            <div>Round will begin in:</div>

            <AnimatedNumbers
              value={countdownTimerValue}
              padding={7}
              fontSize={18}
            />
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export default ShufflingCountdownDialog;
