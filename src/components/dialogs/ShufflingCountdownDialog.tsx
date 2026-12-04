import { useEffect, useRef, useState } from "react";
import { useUserIDContext } from "../../context/UserIDContext";
import { useRoomStoreFields } from "../../context/RoomContext";
import { motion, useAnimation } from "framer-motion";
import AnimatedNumbers from "~/components/ui/AnimatedNumbers";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { DialogDescription, DialogTitle } from "~/components/ui/dialog";
import StaticCard from "~/components/Play/StaticCard";

const deck = Array.from({ length: 15 }, () => ({ suit: "S", value: "2" }));
const repeatCount = 2;
const delayBetweenIterations = 1000;

function ShufflingCountdownDialog() {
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

  useEffect(() => {
    if (!showShufflingCountdown || !currentRound) return;

    const ticks = [4, 3, 2, 1].map((value, index) =>
      setTimeout(() => setCountdownTimerValue(value), 1500 + index * 1000),
    );
    const closeTimer = setTimeout(() => {
      setShowShufflingCountdown(false);
    }, 5500);

    return () => {
      ticks.forEach(clearTimeout);
      clearTimeout(closeTimer);
    };
  }, [
    currentRound,
    roomCode,
    showShufflingCountdown,
    setShowShufflingCountdown,
  ]);

  return (
    <motion.div
      key={"shufflingCountdownDialog"}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.25 }}
    >
      <div className="max-h-[95dvh] w-[95dvw] max-w-80 overflow-x-hidden overflow-y-auto rounded-lg border-2 border-lightGreen bg-gradient-to-br from-green-800 to-green-850 px-8 py-8 font-medium text-lightGreen shadow-md sm:max-w-96 sm:px-16">
        <VisuallyHidden>
          <DialogTitle>Shuffling deck for round {currentRound}</DialogTitle>
          <DialogDescription>
            The decks are being shuffled for the upcoming round
          </DialogDescription>
        </VisuallyHidden>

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
            {deck.map((_, index) => (
              <AnimatedShufflingCard
                key={`animatedShufflingCard${index}`}
                index={index + 1} // seems to fix bug where the first card skipped animation entirely
                hueRotation={player?.deckHueRotation || 0}
                cardBackVariant={player?.cardBackVariant || "Standard"}
              />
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

function AnimatedShufflingCard({
  index,
  hueRotation,
  cardBackVariant,
}: {
  index: number;
  hueRotation: number;
  cardBackVariant: string;
}) {
  const controls = useAnimation();
  const topPosition = index * 1.5; // Ensuring each card gets a unique initial top position
  const halfDeckLength = Math.floor(deck.length / 2);
  const isMountedRef = useRef(true);

  // trying to be extra cautious with cleanup here since a client side error
  // would obviously not be tolerable during a real game.

  // also the + 0.01 is a hacky fix to get the animation to still work (maybe delays could
  // have been used instead) since framer motion doesn't seem to play the animation if the
  // property value is the same as the previous one.

  useEffect(() => {
    async function startAnimationSequence() {
      if (!isMountedRef.current) return;

      await controls.start({
        top: topPosition,
        opacity: 1,
        x: "-50%",
        rotateX: 25,
        rotateZ: 50,
        transition: { duration: 1, ease: "easeInOut" },
      });

      for (let i = 0; i < repeatCount; i++) {
        if (!isMountedRef.current) return;

        if (index < halfDeckLength) {
          // Top half of the deck
          await controls.start({
            x: 75, // Move the top half to the right
            y: topPosition / 10,
            transition: {
              duration: 0.5,
              ease: "easeInOut",
            },
          });
          if (!isMountedRef.current) return;
          await controls.start({
            x: 75, // Move the top half to the right
            y: topPosition * 2, // Fan out vertically
            transition: {
              duration: 0.5,
              ease: "easeInOut",
            },
          });
          if (!isMountedRef.current) return;
          await controls.start({
            x: "-50%",
            y: topPosition * 2,
            transition: {
              duration: 0.35,
              ease: "easeInOut",
            },
          });
          if (!isMountedRef.current) return;
          await controls.start({
            x: "-50%",
            y: topPosition / 10 + 0.01, // necessary?
            transition: { duration: 0.5, ease: "easeInOut" },
          });
        } else {
          // Bottom half of the deck
          if (!isMountedRef.current) return;
          await controls.start({
            y: topPosition / 10,
            transition: { duration: 0.5, ease: "easeInOut" },
          });
          if (!isMountedRef.current) return;
          await controls.start({
            y: topPosition * 1.75 - 40,
            transition: { duration: 0.5, ease: "easeInOut" },
          });
          if (!isMountedRef.current) return;
          await controls.start({
            y: topPosition * 1.75 - 40.01,
            transition: { duration: 0.35, ease: "easeInOut" },
          });
          if (!isMountedRef.current) return;
          await controls.start({
            x: "-50%",
            y: topPosition / 10 + 0.01,
            transition: { duration: 0.5, ease: "easeInOut" },
          });
        }

        await new Promise((resolve) =>
          setTimeout(resolve, delayBetweenIterations),
        ); // Adding delay between iterations
      }
    }

    startAnimationSequence();

    return () => {
      isMountedRef.current = false;
      controls.stop();
    };
  }, [controls, index, topPosition, halfDeckLength]);

  return (
    <motion.div
      initial={{ top: 0, opacity: 0 }}
      animate={controls}
      style={{
        position: "absolute",
        left: "50%",
        transform: "translateX(-50%) rotateX(25deg) rotateZ(50deg)",
      }}
      id={`animatedShufflingCard${index}`}
    >
      <StaticCard
        value={"2"} // not important, placeholder vals
        suit={"S"} // not important, placeholder vals
        deckVariant={"Simple"} // not important, placeholder vals
        showCardBack={true}
        cardBackVariant={cardBackVariant}
        hueRotation={hueRotation}
      />
    </motion.div>
  );
}
