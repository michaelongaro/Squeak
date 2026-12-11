import { useAuth } from "@clerk/nextjs";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useRouter } from "next/router";
import toast from "react-hot-toast";
import { useGetRoomState, useRoomStoreFields } from "~/context/RoomContext";
import { useUserIDContext } from "~/context/UserIDContext";
import { socket } from "~/lib/socket";
import type {
  IGameMetadata,
  JoinRoomError,
  JoinRoomSnapshot,
} from "~/types/socket";
import { api, type RouterInputs, type RouterOutputs } from "~/utils/api";

type FriendsList = RouterOutputs["friends"]["list"];

export function useFriendsList() {
  const { userId } = useAuth();
  return api.friends.list.useQuery(userId ?? "", {
    enabled: Boolean(userId),
    refetchOnWindowFocus: true,
  });
}

export function useFriendUpdates() {
  const { userId } = useAuth();
  const { data } = useFriendsList();
  const utils = api.useUtils();
  const { mutateAsync: connect } = api.friends.connect.useMutation();
  const getRoomState = useGetRoomState();
  const previous = useRef<{ userId: string; data: FriendsList } | undefined>(
    undefined,
  );
  const refresh = useEffectEvent(() => {
    if (userId) void utils.friends.list.invalidate(userId);
  });

  useEffect(() => {
    getRoomState().setNewInviteNotification(false);
    if (!userId) return;
    let stopped = false;

    async function register() {
      try {
        const socketId = socket.id;
        const challenge: unknown = await socket
          .timeout(5000)
          .emitWithAck("friendPresenceChallenge");
        if (
          !stopped &&
          socket.id === socketId &&
          typeof challenge === "string"
        ) {
          await connect(challenge);
        }
      } catch (error) {
        if (!stopped && socket.connected)
          console.error("Unable to connect friend updates", error);
      }
      if (!stopped) refresh();
    }

    socket.on("connect", register);
    socket.on("friendsChanged", refresh);
    if (socket.connected) void register();
    return () => {
      stopped = true;
      socket.off("connect", register);
      socket.off("friendsChanged", refresh);
      if (socket.connected) socket.emit("disconnectFriendPresence");
    };
  }, [connect, getRoomState, userId]);

  useEffect(() => {
    if (!userId || !data) {
      previous.current = undefined;
      return;
    }
    const old =
      previous.current?.userId === userId ? previous.current.data : undefined;
    previous.current = { userId, data };

    const newFriendInvite = data.friendInvites.some(
      (invite) =>
        !old?.friendInvites.some(({ userId }) => userId === invite.userId),
    );
    const newRoomInvite = data.roomInvites.some(
      (invite) => !old?.roomInvites.some(({ id }) => id === invite.id),
    );
    if (!data.friendInvites.length && !data.roomInvites.length) {
      getRoomState().setNewInviteNotification(false);
    } else if (newFriendInvite || newRoomInvite) {
      getRoomState().setNewInviteNotification(true);
      if (
        old &&
        data.desktopNotifications &&
        typeof Notification !== "undefined" &&
        Notification.permission === "granted"
      ) {
        try {
          new Notification(
            newFriendInvite
              ? "You have a new friend invite"
              : "You have a new room invite",
          );
        } catch {
          // Some browsers allow permission but require notifications from a service worker.
        }
      }
    }
  }, [data, getRoomState, userId]);
}

export function useFriendAction() {
  const { userId } = useAuth();
  const utils = api.useUtils();
  const { mutateAsync, isPending } = api.friends.change.useMutation({
    onSuccess: () => {
      if (userId) void utils.friends.list.invalidate(userId);
    },
  });

  async function changeFriend(input: RouterInputs["friends"]["change"]) {
    try {
      await mutateAsync(input);
      return true;
    } catch (error) {
      toast.error(
        error instanceof Error
          ? error.message
          : "Couldn’t update your friends list. Try again.",
      );
      return false;
    }
  }

  return { changeFriend, isPending };
}

const joinErrors: Record<JoinRoomError, string> = {
  roomNotFound: "This room is no longer available.",
  roomIsFull: "The room is full.",
  gameStarted: "The game has already started.",
  roomIsPrivate: "The room is now private.",
  inviteUnavailable: "This room invite is no longer available.",
};

export function useFriendsListControls(close: () => void) {
  const userId = useUserIDContext();
  const { push } = useRouter();
  const { data, isError, refetch } = useFriendsList();
  const { changeFriend, isPending: changingFriend } = useFriendAction();
  const getRoomState = useGetRoomState();
  const { roomConfig, connectedToRoom, newInviteNotification } =
    useRoomStoreFields((state) => ({
      roomConfig: state.roomConfig,
      connectedToRoom: state.connectedToRoom,
      newInviteNotification: state.newInviteNotification,
    }));
  const [viewState, setViewState] = useState<"friends" | "pending">(
    newInviteNotification ? "pending" : "friends",
  );
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (viewState === "pending" && data && newInviteNotification) {
      getRoomState().setNewInviteNotification(false);
    }
  }, [data, getRoomState, newInviteNotification, viewState]);

  function joinRoom(code: string, roomInviteId?: string) {
    const current = getRoomState();
    const player = current.playerMetadata[userId];
    if (
      joining ||
      (current.connectedToRoom && current.roomConfig.code === code)
    )
      return;
    if (!socket.connected || !player) {
      toast.error("The connection isn’t ready. Try again in a moment.");
      return;
    }
    setJoining(true);
    socket
      .timeout(5000)
      .emit(
        "joinRoom",
        {
          userID: userId,
          code,
          playerMetadata: player,
          publicOnly: !roomInviteId,
          includeSnapshot: true,
          roomInviteId,
        },
        (
          error: Error | null,
          response?: JoinRoomError | null,
          snapshot?: JoinRoomSnapshot,
        ) => {
          if (error || response || !snapshot) {
            setJoining(false);
            toast.error(
              response
                ? joinErrors[response]
                : "Couldn’t join the room. Try again.",
            );
            void refetch();
            return;
          }
          if (current.connectedToRoom && current.roomConfig.code !== code) {
            socket.emit("leaveRoom", {
              playerID: userId,
              roomCode: current.roomConfig.code,
              playerWasKicked: false,
            });
          }
          current.setRoomConfig(snapshot.roomConfig);
          current.setPlayerMetadata(snapshot.players);
          current.setGameData({} as IGameMetadata);
          current.setConnectedToRoom(true);
          void push(`/join/${code}`)
            .then((opened) => {
              if (opened) close();
            })
            .catch(() => toast.error("Couldn’t open the room. Try again."))
            .finally(() => setJoining(false));
        },
      );
  }

  function inviteToRoom(targetId: string) {
    void changeFriend({
      action: "sendRoomInvite",
      targetId,
      roomCode: roomConfig.code,
    }).then((sent) => {
      if (sent) toast.success("Room invite sent");
    });
  }

  return {
    data,
    isError,
    refetch,
    viewState,
    setViewState,
    joinRoom,
    joining,
    changeFriend,
    changingFriend,
    inviteToRoom,
    connectedToRoom,
    roomConfig,
  };
}
