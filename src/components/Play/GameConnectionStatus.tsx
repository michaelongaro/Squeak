import { useEffect } from "react";
import { useRoomStoreFields } from "~/context/RoomContext";
import { useUserIDContext } from "~/context/UserIDContext";
import { socket } from "~/lib/socket";
import {
  Tooltip,
  TooltipProvider,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import {
  TbAntennaBarsOff,
  TbAntennaBars2,
  TbAntennaBars3,
  TbAntennaBars4,
  TbAntennaBars5,
} from "react-icons/tb";

const pingIntervalMs = 5000;

export default function GameConnectionStatus({
  roomCode,
}: {
  roomCode?: string;
}) {
  const userID = useUserIDContext();
  const { playerPing, setPlayerPing, isMobile } = useRoomStoreFields(
    (state) => ({
      playerPing: state.playerPing,
      setPlayerPing: state.setPlayerPing,
      isMobile: state.viewportLabel.includes("mobile"),
    }),
  );

  useEffect(() => {
    if (!userID || !roomCode) return;

    let active = true;

    function measurePing() {
      if (!socket.connected) return;

      const sentAt = performance.now();
      socket
        .timeout(pingIntervalMs)
        .emit("measurePlayerPing", undefined, (error: Error | null) => {
          if (active && !error && navigator.onLine) {
            setPlayerPing(Math.round(performance.now() - sentAt));
          }
        });
    }

    function markOffline() {
      setPlayerPing(null);
    }

    socket.on("connect", measurePing);
    socket.on("disconnect", markOffline);
    window.addEventListener("offline", markOffline);
    const interval = setInterval(measurePing, pingIntervalMs);
    if (socket.connected) measurePing();
    else markOffline();

    return () => {
      active = false;
      clearInterval(interval);
      socket.off("connect", measurePing);
      socket.off("disconnect", markOffline);
      window.removeEventListener("offline", markOffline);
    };
  }, [roomCode, setPlayerPing, userID]);

  if (isMobile) return null;

  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger
          aria-label={
            playerPing === null ? "Offline" : `Ping: ${playerPing} ms`
          }
          className="absolute top-4 left-4 z-[500] text-lightGreen"
        >
          {playerPing === null && <TbAntennaBarsOff className="size-8" />}

          {playerPing !== null && playerPing < 50 && (
            <TbAntennaBars5 className="size-8" />
          )}

          {playerPing !== null && playerPing >= 50 && playerPing < 150 && (
            <TbAntennaBars4 className="size-8" />
          )}

          {playerPing !== null && playerPing >= 150 && playerPing < 300 && (
            <TbAntennaBars3 className="size-8" />
          )}

          {playerPing !== null && playerPing >= 300 && (
            <TbAntennaBars2 className="size-8" />
          )}
        </TooltipTrigger>

        <TooltipContent
          side={"right"}
          sideOffset={8}
          className="baseFlex z-[500] gap-2 rounded-md border-2 bg-gradient-to-br from-green-800 to-green-850 px-4 py-1 text-lightGreen"
        >
          <p>{playerPing === null ? "Offline" : `${playerPing} ms`}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
