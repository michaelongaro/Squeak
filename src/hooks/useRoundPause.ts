import { useCallback, useEffect } from "react";
import { useGetRoomState, useRoomStoreFields } from "~/context/RoomContext";
import { useUserIDContext } from "~/context/UserIDContext";
import { socket } from "~/lib/socket";
import type { IRoundPauseChanged, IRoundPauseRequest } from "~/types/socket";
import { isPlayingOnlyBots } from "~/utils/isPlayingOnlyBots";
import toast from "react-hot-toast";

export function useRoundPauseControls() {
  const userID = useUserIDContext();
  const { canPause, paused, offline, roomCode, round } = useRoomStoreFields(
    (state) => ({
      canPause:
        state.connectedToRoom &&
        state.roomConfig.gameStarted &&
        state.gameData.pausedAt !== undefined &&
        !state.showScoreboard &&
        isPlayingOnlyBots(state.gameData, state.playerMetadata, userID),
      paused: state.gameData.pausedAt != null,
      offline: state.playerPing === null,
      roomCode: state.roomConfig.code,
      round: state.gameData.currentRound,
    }),
  );
  const setPaused = useCallback(
    (paused: boolean, notifyOnFailure = true) => {
      if (!canPause || !socket.connected) return;
      const request = { roomCode, round, paused } satisfies IRoundPauseRequest;
      if (!notifyOnFailure) {
        socket.emit("setRoundPaused", request);
        return;
      }
      socket
        .timeout(4000)
        .emit(
          "setRoundPaused",
          request,
          (error: Error | null, accepted?: boolean) => {
            if (!error && accepted) return;
            toast.error(
              paused ? "Couldn’t pause the game." : "Couldn’t resume the game.",
              { id: "round-pause-request", duration: 4000 },
            );
          },
        );
    },
    [canPause, roomCode, round],
  );
  return { canPause, paused, offline, setPaused };
}

export function useRoundPauseSync() {
  const { canPause, setPaused } = useRoundPauseControls();
  const getRoomState = useGetRoomState();

  useEffect(() => {
    function updatePause({ roomCode, round, pausedAt }: IRoundPauseChanged) {
      const room = getRoomState();
      if (
        room.roomConfig.code !== roomCode ||
        room.gameData.currentRound !== round
      )
        return;
      room.setGameData((game) => ({ ...game, pausedAt }));
    }
    socket.on("roundPauseChanged", updatePause);
    return () => {
      socket.off("roundPauseChanged", updatePause);
    };
  }, [getRoomState]);

  useEffect(() => {
    if (!canPause) return;
    function pauseIfHidden() {
      if (document.visibilityState === "hidden") setPaused(true, false);
    }
    pauseIfHidden();
    document.addEventListener("visibilitychange", pauseIfHidden);
    socket.on("currentRoomMetadata", pauseIfHidden);
    return () => {
      document.removeEventListener("visibilitychange", pauseIfHidden);
      socket.off("currentRoomMetadata", pauseIfHidden);
    };
  }, [canPause, setPaused]);
}
