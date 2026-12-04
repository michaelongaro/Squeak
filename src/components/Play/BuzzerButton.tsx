/* eslint-disable @next/next/no-img-element -- The two small sprites form the buzzer. */
import { useState } from "react";
import {
  motion,
  useMotionValue,
  useReducedMotion,
  type MotionStyle,
  type Transition,
} from "framer-motion";
import baseplate from "../../../public/buzzer/baseplate.png";
import squeakBuzzer from "../../../public/buzzer/buzzerButton.png";
import styles from "./BuzzerButton.module.css";

interface BuzzerButtonProps {
  id?: string;
  onPress?: () => void;
  disabled?: boolean;
  remotePress?: boolean;
  showScoreboard: boolean;
}

const pressTransition = {
  duration: 0.09,
  ease: [0.42, 0, 0.7, 0.6],
} satisfies Transition;
const releaseTransition = {
  duration: 0.16,
  ease: [0.15, 0.75, 0.25, 1],
} satisfies Transition;
const strikeTransition = {
  duration: 0.28,
  times: [0, 0.32, 0.43, 1],
  ease: [pressTransition.ease, "linear", releaseTransition.ease],
} satisfies Transition;

function BuzzerButton({
  id,
  onPress,
  disabled = false,
  remotePress = false,
  showScoreboard,
}: BuzzerButtonProps) {
  const [held, setHeld] = useState(false);
  const [striking, setStriking] = useState(false);
  const pressProgress = useMotionValue(0);
  const reduceMotion = useReducedMotion();
  const ready = Boolean(onPress) && !disabled && !showScoreboard;
  const heldDown = ready && held;
  const animateStrike =
    !heldDown && !showScoreboard && !reduceMotion && (striking || remotePress);

  function holdCap() {
    setStriking(false);
    setHeld(true);
  }

  function handlePress() {
    if (!ready) return;
    // Short taps complete the downstroke. A seated cap can start releasing immediately.
    if (!reduceMotion && pressProgress.get() < 0.97) {
      setStriking(true);
    }
    onPress?.();
  }

  return (
    <div
      id={id}
      className={styles.buzzer}
      data-ready={ready ? "" : undefined}
      data-scoreboard={showScoreboard ? "" : undefined}
    >
      <img
        className={styles.baseplate}
        src={baseplate.src}
        alt=""
        draggable={false}
      />
      <motion.div
        className={styles.capTrack}
        initial={false}
        style={{ "--press-progress": pressProgress } as MotionStyle}
        animate={{
          "--press-progress": animateStrike
            ? [null, 1, 1, 0]
            : heldDown
              ? 1
              : 0,
        }}
        transition={
          showScoreboard || reduceMotion
            ? { duration: 0 }
            : animateStrike
              ? strikeTransition
              : heldDown
                ? pressTransition
                : releaseTransition
        }
        onAnimationComplete={() => setStriking(false)}
      >
        <span className={styles.sidewall} />
        <img
          className={styles.cap}
          src={squeakBuzzer.src}
          alt=""
          draggable={false}
        />
      </motion.div>
      {onPress && (
        <button
          className={styles.hitArea}
          type="button"
          aria-label="Squeak"
          disabled={!ready}
          onPointerDown={(event) => {
            if (event.isPrimary && event.button === 0) holdCap();
          }}
          onPointerUp={() => setHeld(false)}
          onPointerLeave={() => setHeld(false)}
          onPointerCancel={() => setHeld(false)}
          onLostPointerCapture={() => setHeld(false)}
          onKeyDown={(event) => {
            if (event.key === " ") holdCap();
          }}
          onKeyUp={(event) => {
            if (event.key === " ") setHeld(false);
          }}
          onBlur={() => setHeld(false)}
          onClick={handlePress}
        />
      )}
    </div>
  );
}

export default BuzzerButton;
