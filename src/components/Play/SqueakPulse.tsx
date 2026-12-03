import { useCallback } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { useRoomStoreFields } from "~/context/RoomContext";
import { useUserIDContext } from "~/context/UserIDContext";
import { VISIBLE_OPPONENT_SEATS } from "~/types/room";
import { DEFAULT_COLOR } from "~/utils/playerMetadataDefaults";

const pulseTransition = { duration: 1, ease: "linear" } as const;

function SqueakPulse({ visiblePlayerIDs }: { visiblePlayerIDs: string[] }) {
  const userID = useUserIDContext();
  const { squeakerID, color, isMobile, showScoreboard } = useRoomStoreFields(
    (state) => ({
      squeakerID: state.playerIDWhoSqueaked,
      color: state.playerMetadata[state.playerIDWhoSqueaked ?? ""]?.color,
      isMobile: state.viewportLabel.includes("mobile"),
      showScoreboard: state.showScoreboard,
    }),
  );
  const reduceMotion = useReducedMotion();
  const isLocalSqueak = squeakerID === userID;

  const positionAtBuzzer = useCallback(
    (origin: HTMLDivElement | null) => {
      if (!origin?.parentElement) return;

      origin.style.removeProperty("--pulse-x");
      origin.style.removeProperty("--pulse-y");
      if (isMobile && !isLocalSqueak) return;

      const buzzer = document.getElementById(`${squeakerID}Buzzer`);
      if (!buzzer) return;

      const overlay = origin.parentElement.getBoundingClientRect();
      const bounds = buzzer.getBoundingClientRect();
      const x = bounds.left + bounds.width / 2 - overlay.left;
      const y = bounds.top + bounds.height / 2 - overlay.top;
      if (x < 0 || x > overlay.width || y < 0 || y > overlay.height) return;

      origin.style.setProperty("--pulse-x", `${x}px`);
      origin.style.setProperty("--pulse-y", `${y}px`);
    },
    [isLocalSqueak, isMobile, squeakerID],
  );

  if (!squeakerID || showScoreboard) return null;

  const seat = visiblePlayerIDs.indexOf(squeakerID);
  const splitTopSeats = visiblePlayerIDs.length === VISIBLE_OPPONENT_SEATS;
  let left = "50%";
  let top = isLocalSqueak ? "calc(100% - 28px)" : "-12px";

  if (seat === 1 || seat === 2) {
    left = seat === 1 ? "-12px" : "calc(100% + 12px)";
    top = "45%";
  } else if (splitTopSeats && (seat === 0 || seat === 3)) {
    left = seat === 0 ? "25%" : "75%";
  }

  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-[200] overflow-hidden"
    >
      <div
        key={squeakerID}
        ref={positionAtBuzzer}
        className="absolute"
        style={{
          left: `var(--pulse-x, ${left})`,
          top: `var(--pulse-y, ${top})`,
        }}
      >
        <motion.div
          data-squeak-pulse={squeakerID}
          className="absolute -top-[250px] -left-[250px] size-[500px] rounded-full"
          style={{ backgroundColor: color ?? DEFAULT_COLOR }}
          initial={{ scale: reduceMotion ? 0.6 : 0, opacity: 0.55 }}
          animate={{ scale: reduceMotion ? 0.6 : 1, opacity: [0.55, 0.55, 0] }}
          transition={{
            ...pulseTransition,
            opacity: { ...pulseTransition, times: [0, 0.55, 1] },
          }}
        />
      </div>
    </div>
  );
}

export default SqueakPulse;
