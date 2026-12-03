import { useEffect } from "react";
import { socket } from "~/lib/socket";
import { useUserIDContext } from "../context/UserIDContext";
import { useGetRoomState } from "../context/RoomContext";
import { type IScoreboardMetadata } from "~/types/socket";
import toast from "react-hot-toast";

interface IScoreboardMetadataWithSqueakSound extends IScoreboardMetadata {
  playSqueakSound: boolean;
  playerWhoSqueakedID?: string;
}

function useScoreboardData() {
  const userID = useUserIDContext();
  const getRoomState = useGetRoomState();

  useEffect(() => {
    let scoreboardTimeout: ReturnType<typeof setTimeout> | undefined;

    function handleScoreboardMetadata({
      playSqueakSound,
      playerWhoSqueakedID,
      ...scores
    }: IScoreboardMetadataWithSqueakSound) {
      const {
        audioContext,
        masterVolumeGainNode,
        squeakButtonPressBuffer,
        setPlayerIDWhoSqueaked,
        setScoreboardMetadata,
        setShowScoreboard,
      } = getRoomState();
      const squeakerID = playSqueakSound
        ? (playerWhoSqueakedID ?? scores.roundWinnerID)
        : null;

      if (
        squeakerID &&
        userID !== squeakerID &&
        audioContext &&
        masterVolumeGainNode
      ) {
        const squeakButtonPressSoundSource = audioContext.createBufferSource();
        squeakButtonPressSoundSource.buffer = squeakButtonPressBuffer;
        squeakButtonPressSoundSource.connect(masterVolumeGainNode);
        squeakButtonPressSoundSource.start();
      }

      setPlayerIDWhoSqueaked(squeakerID);
      toast.dismiss(); // Clear any active voting toast.

      clearTimeout(scoreboardTimeout);
      scoreboardTimeout = setTimeout(
        () => {
          setScoreboardMetadata(scores);
          setShowScoreboard(true);
        },
        playSqueakSound ? 1000 : 0,
      );
    }

    socket.on("scoreboardMetadata", handleScoreboardMetadata);
    return () => {
      socket.off("scoreboardMetadata", handleScoreboardMetadata);
      clearTimeout(scoreboardTimeout);
      getRoomState().setPlayerIDWhoSqueaked(null);
    };
  }, [getRoomState, userID]);
}

export default useScoreboardData;
