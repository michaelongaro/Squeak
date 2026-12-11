import { AnimatePresence } from "framer-motion";
import { IoPlay } from "react-icons/io5";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/components/ui/dialog";
import { useRoomStoreFields } from "~/context/RoomContext";
import { useRoundPauseControls } from "~/hooks/useRoundPause";
import { Button } from "~/components/ui/button";
import Scoreboard from "./Scoreboard/Scoreboard";
import ShufflingCountdownDialog from "./ShufflingCountdownDialog";

function RoundDialog({
  onStartNextRound,
  roundCardPhase,
}: {
  onStartNextRound: () => number;
  roundCardPhase: "clearing" | "dealing" | undefined;
}) {
  const { showScoreboard, showShufflingCountdown, currentRound } =
    useRoomStoreFields((state) => ({
      showScoreboard: state.showScoreboard,
      showShufflingCountdown: state.showShufflingCountdown,
      currentRound: state.gameData.currentRound,
    }));

  const { paused, offline, setPaused } = useRoundPauseControls();
  const dealingRoundCards = roundCardPhase === "dealing";
  return (
    <Dialog
      open={
        paused || showScoreboard || dealingRoundCards || showShufflingCountdown
      }
    >
      <DialogContent className="w-fit border-none bg-transparent shadow-none">
        <AnimatePresence mode="wait">
          {showShufflingCountdown ? (
            <ShufflingCountdownDialog
              key={`shuffle-${currentRound}`}
              paused={paused}
            />
          ) : paused ? null : showScoreboard ? (
            <Scoreboard key="scoreboard" onStartNextRound={onStartNextRound} />
          ) : dealingRoundCards ? (
            <div className="sr-only" key="dealing">
              <DialogTitle>Starting round {currentRound}</DialogTitle>
              <DialogDescription>
                The decks are being prepared for the upcoming round
              </DialogDescription>
            </div>
          ) : null}
        </AnimatePresence>
        {paused && (
          <div className="baseVertFlex w-[min(20rem,90vw)] gap-6 rounded-lg border-2 border-lightGreen bg-gradient-to-br from-green-800 to-green-850 p-8 text-lightGreen shadow-md">
            <DialogTitle className="text-2xl">Game paused</DialogTitle>
            <Button
              disabled={offline}
              onClick={() => setPaused(false)}
              className="w-full gap-2"
            >
              {!offline && <IoPlay aria-hidden="true" className="size-5" />}
              {offline ? "Reconnecting…" : "Resume"}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

export default RoundDialog;
