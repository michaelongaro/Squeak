import { useGetRoomState, useRoomStoreFields } from "~/context/RoomContext";
import { socket } from "~/lib/socket";
import BuzzerButton from "./BuzzerButton";

interface IBuzzer {
  playerID: string;
  roomCode: string;
  interactive: boolean;
}

function Buzzer({ playerID, roomCode, interactive }: IBuzzer) {
  const getRoomState = useGetRoomState();
  const { playerIDWhoSqueaked, showScoreboard } = useRoomStoreFields(
    (state) => ({
      playerIDWhoSqueaked: state.playerIDWhoSqueaked,
      showScoreboard: state.showScoreboard,
    }),
  );

  function squeak() {
    const {
      audioContext,
      masterVolumeGainNode,
      squeakButtonPressBuffer,
      playerIDWhoSqueaked,
      showScoreboard,
    } = getRoomState();
    if (playerIDWhoSqueaked || showScoreboard) return;

    socket.emit("roundOver", { playerWhoSqueakedID: playerID, roomCode });

    if (audioContext && masterVolumeGainNode) {
      const sound = audioContext.createBufferSource();
      sound.buffer = squeakButtonPressBuffer;
      sound.connect(masterVolumeGainNode);
      sound.start();
    }
  }

  return (
    <BuzzerButton
      id={`${playerID}Buzzer`}
      onPress={interactive ? squeak : undefined}
      disabled={Boolean(playerIDWhoSqueaked)}
      remotePress={!interactive && playerIDWhoSqueaked === playerID}
      showScoreboard={showScoreboard}
    />
  );
}

export default Buzzer;
