import { socket } from "~/lib/socket";
import { useUserIDContext } from "../context/UserIDContext";
import { useRoomStoreFields } from "../context/RoomContext";
import { useRouter } from "next/router";

interface IUseLeaveRoom {
  routeToNavigateTo: string;
}

function useLeaveRoom({ routeToNavigateTo }: IUseLeaveRoom) {
  const userID = useUserIDContext();
  const { push } = useRouter();

  const {
    roomConfig,
    connectedToRoom,
    setResetPlayerStateUponPageLoad,
    setShowUserWasKickedDialog,
  } = useRoomStoreFields((state) => ({
    roomConfig: state.roomConfig,
    connectedToRoom: state.connectedToRoom,
    setResetPlayerStateUponPageLoad: state.setResetPlayerStateUponPageLoad,
    setShowUserWasKickedDialog: state.setShowUserWasKickedDialog,
  }));

  function leaveRoom(playerWasKicked = false) {
    setResetPlayerStateUponPageLoad(true);
    push(routeToNavigateTo);

    if (connectedToRoom) {
      // Emit "leaveRoom" event only if the player is leaving voluntarily.
      // If the player was kicked, the server will automatically emit
      // a "playerHasLeftRoom" event.

      if (playerWasKicked) {
        setShowUserWasKickedDialog(true);
      } else {
        socket.emit("leaveRoom", {
          playerID: userID,
          roomCode: roomConfig.code,
          playerWasKicked: false,
        });
      }

    }
  }

  return leaveRoom;
}

export default useLeaveRoom;
