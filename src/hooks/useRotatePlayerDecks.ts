import { useEffect } from "react";
import { socket } from "~/lib/socket";
import { useRoomStoreFields } from "../context/RoomContext";
import type { IDecksRotated, IGameMetadata } from "~/types/socket";
import {
  applyAnimatedGameUpdate,
  sequenceGameUpdate,
} from "~/utils/animatedGameUpdate";

function useRotatePlayerDecks() {
  const { setGameData, setDecksAreBeingRotated } = useRoomStoreFields(
    (state) => ({
      setGameData: state.setGameData,
      setDecksAreBeingRotated: state.setDecksAreBeingRotated,
    }),
  );

  useEffect(() => {
    const timers = new Set<ReturnType<typeof setTimeout>>();

    function receiveRotation(data: IDecksRotated | IGameMetadata) {
      const { sequence } = sequenceGameUpdate(data);
      const decks =
        "decks" in data
          ? data.decks
          : Object.fromEntries(
              Object.entries(data.players).map(([id, player]) => [
                id,
                player.deck,
              ]),
            );
      setDecksAreBeingRotated(true);
      const timer = setTimeout(() => {
        timers.delete(timer);
        setGameData((current) => {
          let next = current;
          for (const [playerID, deck] of Object.entries(decks)) {
            next = applyAnimatedGameUpdate(next, {
              sequence,
              data: {
                currentRound: data.currentRound,
                playerID,
                piles: { deck, hand: [] },
              },
            });
          }
          return next;
        });
      }, 1000);
      timers.add(timer);
    }

    socket.on("decksWereRotated", receiveRotation);
    return () => {
      socket.off("decksWereRotated", receiveRotation);
      timers.forEach((timer) => clearTimeout(timer));
    };
  }, [setDecksAreBeingRotated, setGameData]);
}

export default useRotatePlayerDecks;
