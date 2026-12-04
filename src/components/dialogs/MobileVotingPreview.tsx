import { AnimatePresence, motion } from "framer-motion";
import { useRoomStoreFields } from "~/context/RoomContext";

function MobileVotingPreview() {
  const { playerMetadata, currentVotes, showPreview, previewIsVisible } =
    useRoomStoreFields((state) => ({
      playerMetadata: state.playerMetadata,
      currentVotes: state.currentVotes,
      showPreview:
        state.voteType !== null && state.viewportLabel === "mobileLarge",
      previewIsVisible: !state.showVotingOptionButtons,
    }));

  return (
    <AnimatePresence mode="wait">
      {showPreview && (
        <motion.div
          key="miniMobileVotingDialog"
          data-mobile-voting-preview={previewIsVisible ? "" : undefined}
          aria-hidden={!previewIsVisible}
          initial={{ opacity: 0 }}
          animate={{ opacity: previewIsVisible ? 1 : 0 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.25 }}
          className="baseFlex pointer-events-none absolute top-2.5 left-4 z-[200] w-3/4 max-w-xl !justify-start gap-2"
        >
          <div className="countdownTimerMobileVotingPreview"></div>
          <p className="text-sm text-lightGreen">Vote</p>

          <div className="baseFlex w-full max-w-64 gap-4 px-4 py-2">
            {Object.keys(playerMetadata).map((playerID, idx) => (
              <div
                key={playerID}
                style={{
                  backgroundColor:
                    currentVotes[idx] !== undefined
                      ? currentVotes[idx] === "agree"
                        ? "#15803d"
                        : "#b91c1c"
                      : "#e2e2e2",
                }}
                className={`h-3 w-full rounded-md ${
                  currentVotes[idx] === undefined ? "animate-pulse" : ""
                } transition-colors`}
              ></div>
            ))}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

export default MobileVotingPreview;
