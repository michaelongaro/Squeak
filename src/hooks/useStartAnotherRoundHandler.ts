import { useCallback, useEffect, useRef } from "react";
import { socket } from "~/lib/socket";
import { useGetRoomState, useRoomStore } from "../context/RoomContext";
import { useUserIDContext } from "../context/UserIDContext";
import type { IGameMetadata } from "~/types/socket";
import { acceptGameSnapshot } from "~/utils/animatedGameUpdate";

// Matches the card transitions in Play.module.css.
export const roundCardTransitionMs = 350;

function useStartAnotherRoundHandler() {
  const userID = useUserIDContext();
  const getRoomState = useGetRoomState();
  const roundCardPhase = useRoomStore((state) => {
    const transition = state.roundCardTransition;
    return transition?.roomCode === state.roomConfig.code &&
      transition.round === state.gameData.currentRound
      ? transition.phase
      : undefined;
  });
  const clearing = useRef<
    { roomCode: string; round: number; startedAt: number } | undefined
  >(undefined);

  const clearRoundCards = useCallback(() => {
    const { roomConfig, gameData, setRoundCardTransition } = getRoomState();
    const roomCode = roomConfig.code;
    const round = gameData.currentRound;
    const previous = clearing.current;
    if (previous?.roomCode === roomCode && previous.round === round) {
      return previous.startedAt;
    }

    const startedAt = performance.now();
    clearing.current = { roomCode, round, startedAt };
    setRoundCardTransition({ roomCode, round, phase: "clearing" });
    return startedAt;
  }, [getRoomState]);

  useEffect(() => {
    let swapTimer: ReturnType<typeof setTimeout> | undefined;
    let countdownTimer: ReturnType<typeof setTimeout> | undefined;

    function startNewRound({
      roomCode,
      gameData,
    }: {
      roomCode: string;
      gameData: IGameMetadata;
    }) {
      const room = getRoomState();
      if (
        roomCode !== room.roomConfig.code ||
        gameData.currentRound <= room.gameData.currentRound ||
        swapTimer !== undefined
      )
        return;

      const startedAt = clearRoundCards();
      const elapsed = performance.now() - startedAt;
      const round = gameData.currentRound;
      swapTimer = setTimeout(() => {
        swapTimer = undefined;
        const current = getRoomState();
        if (
          current.roomConfig.code !== roomCode ||
          current.gameData.currentRound >= round
        )
          return;

        current.setPlayerIDWhoSqueaked(null);
        // Start dealing before closing the scoreboard so the modal stays open.
        current.setRoundCardTransition({ roomCode, round, phase: "dealing" });
        current.setGameData(acceptGameSnapshot(gameData));
        current.setShowScoreboard(false);

        countdownTimer = setTimeout(() => {
          const current = getRoomState();
          if (
            current.roomConfig.code !== roomCode ||
            current.gameData.currentRound !== round
          )
            return;

          current.setShowShufflingCountdown(true);
          current.setShowPreFirstDeckDrawPulse(true);
          if (current.roomConfig.hostUserID === userID) {
            socket.emit("startGame", { roomCode, firstRound: false });
          }

          clearing.current = undefined;
          current.setRoundCardTransition(undefined);
        }, roundCardTransitionMs);
      }, Math.max(0, roundCardTransitionMs - elapsed));
    }

    socket.on("startNewRound", startNewRound);
    return () => {
      socket.off("startNewRound", startNewRound);
      clearTimeout(swapTimer);
      clearTimeout(countdownTimer);
      clearing.current = undefined;
      getRoomState().setRoundCardTransition(undefined);
    };
  }, [clearRoundCards, getRoomState, userID]);

  return { clearRoundCards, roundCardPhase };
}

export default useStartAnotherRoundHandler;
