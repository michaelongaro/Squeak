import { useCallback, useEffect, useRef, useState } from "react";
import { socket } from "~/lib/socket";
import { useGetRoomState, useRoomStoreFields } from "../context/RoomContext";
import { useUserIDContext } from "../context/UserIDContext";
import type { IGameMetadata } from "~/types/socket";
import { acceptGameSnapshot } from "~/utils/animatedGameUpdate";

// Matches the card transitions in Play.module.css.
export const roundCardTransitionMs = 350;

interface RoundCardTransition {
  roomCode: string;
  round: number;
  phase: "clearing" | "dealing";
}

function useStartAnotherRoundHandler() {
  const userID = useUserIDContext();
  const getRoomState = useGetRoomState();
  const { roomCode, currentRound } = useRoomStoreFields((state) => ({
    roomCode: state.roomConfig.code,
    currentRound: state.gameData.currentRound,
  }));
  const [transition, setTransition] = useState<RoundCardTransition>();
  const clearing = useRef<
    { roomCode: string; round: number; startedAt: number } | undefined
  >(undefined);

  const clearRoundCards = useCallback(() => {
    const { roomConfig, gameData } = getRoomState();
    const roomCode = roomConfig.code;
    const round = gameData.currentRound;
    const previous = clearing.current;
    if (previous?.roomCode === roomCode && previous.round === round) {
      return previous.startedAt;
    }

    const startedAt = performance.now();
    clearing.current = { roomCode, round, startedAt };
    setTransition({ roomCode, round, phase: "clearing" });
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
        current.setShowScoreboard(false);
        current.setGameData(acceptGameSnapshot(gameData));
        setTransition({ roomCode, round, phase: "dealing" });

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
          setTransition(undefined);
        }, roundCardTransitionMs);
      }, Math.max(0, roundCardTransitionMs - elapsed));
    }

    socket.on("startNewRound", startNewRound);
    return () => {
      socket.off("startNewRound", startNewRound);
      clearTimeout(swapTimer);
      clearTimeout(countdownTimer);
    };
  }, [clearRoundCards, getRoomState, userID]);

  const roundCardPhase =
    transition?.roomCode === roomCode && transition.round === currentRound
      ? transition.phase
      : undefined;
  return { clearRoundCards, roundCardPhase };
}

export default useStartAnotherRoundHandler;
