import { useEffect, useRef, useState } from "react";
import { socket } from "~/lib/socket";
import { startRoomCountdown } from "~/utils/roundTiming";

export default function useLobbyStartCountdown() {
  const [countdown, setCountdown] = useState<number | null>(null);
  const cancelCountdown = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    function handleStartRoundCountdown() {
      cancelCountdown.current ??= startRoomCountdown(setCountdown);
    }

    socket.on("startRoundCountdown", handleStartRoundCountdown);
    return () => {
      socket.off("startRoundCountdown", handleStartRoundCountdown);
      cancelCountdown.current?.();
      cancelCountdown.current = undefined;
    };
  }, []);

  function resetCountdown() {
    cancelCountdown.current?.();
    cancelCountdown.current = undefined;
    setCountdown(null);
  }

  return { countdown, resetCountdown };
}
