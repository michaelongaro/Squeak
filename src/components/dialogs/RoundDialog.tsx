import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { AnimatePresence } from "framer-motion";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "~/components/ui/dialog";
import { useRoomStoreFields } from "~/context/RoomContext";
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

  const dealingRoundCards = roundCardPhase === "dealing";
  return (
    <Dialog
      open={showScoreboard || dealingRoundCards || showShufflingCountdown}
    >
      <DialogContent className="w-fit border-none bg-transparent shadow-none">
        <AnimatePresence mode="wait">
          {showShufflingCountdown ? (
            <ShufflingCountdownDialog key="shuffle" />
          ) : showScoreboard ? (
            <Scoreboard
              key="scoreboard"
              onStartNextRound={onStartNextRound}
              clearingRoundCards={roundCardPhase === "clearing"}
            />
          ) : dealingRoundCards ? (
            <VisuallyHidden key="dealing">
              <DialogTitle>Starting round {currentRound}</DialogTitle>
              <DialogDescription>
                The decks are being prepared for the upcoming round
              </DialogDescription>
            </VisuallyHidden>
          ) : null}
        </AnimatePresence>
      </DialogContent>
    </Dialog>
  );
}

export default RoundDialog;
