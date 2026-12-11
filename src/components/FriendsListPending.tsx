import { AiOutlineCheck, AiOutlineClose } from "react-icons/ai";
import { FaMagnifyingGlass } from "react-icons/fa6";
import { TbDoorEnter } from "react-icons/tb";
import PlayerIcon from "~/components/playerIcons/PlayerIcon";
import { Button } from "~/components/ui/button";
import type { useFriendsListControls } from "~/hooks/useFriends";

type Controls = ReturnType<typeof useFriendsListControls>;

export function FriendsListFeedback({
  isError,
  refetch,
}: Pick<Controls, "isError" | "refetch">) {
  if (isError) {
    return (
      <div className="baseVertFlex w-full gap-3 py-6">
        <p role="status">Couldn’t load your friends list.</p>
        <Button variant="secondary" onClick={() => void refetch()}>
          Try again
        </Button>
      </div>
    );
  }
  return (
    <div className="baseFlex w-full py-6">
      <div
        className="size-8 animate-spin rounded-full border-2 border-current border-t-transparent"
        role="status"
      >
        <span className="sr-only">Loading friends list</span>
      </div>
    </div>
  );
}

export function FriendsListPending({ controls }: { controls: Controls }) {
  const {
    data,
    roomConfig,
    connectedToRoom,
    changeFriend,
    changingFriend,
    joinRoom,
    joining,
  } = controls;
  if (!data) return null;

  if (!data.friendInvites.length && !data.roomInvites.length) {
    return (
      <div className="baseVertFlex my-auto w-full gap-4 py-4">
        <FaMagnifyingGlass className="size-6" />
        No pending invites.
      </div>
    );
  }

  return (
    <ul className="w-full space-y-3">
      {data.friendInvites.map((friend) => (
        <li key={`friend-${friend.userId}`} className="flex items-center gap-3">
          <PlayerIcon
            avatarPath={friend.avatarPath}
            borderColor={friend.color}
            size="2.75rem"
          />
          <div className="min-w-0 flex-1 break-words">
            {friend.username}
            <p className="text-sm opacity-70">Friend invite</p>
          </div>
          <Button
            variant="secondary"
            className="size-8 shrink-0 rounded-full !p-0"
            aria-label={`Accept friend invite from ${friend.username}`}
            disabled={changingFriend}
            onClick={() =>
              void changeFriend({
                action: "acceptFriendInvite",
                targetId: friend.userId,
              })
            }
          >
            <AiOutlineCheck size="1rem" />
          </Button>
          <Button
            variant="destructive"
            className="size-8 shrink-0 rounded-full !p-0"
            aria-label={`Decline friend invite from ${friend.username}`}
            disabled={changingFriend}
            onClick={() =>
              void changeFriend({
                action: "declineFriendInvite",
                targetId: friend.userId,
              })
            }
          >
            <AiOutlineClose size="1rem" />
          </Button>
        </li>
      ))}
      {data.roomInvites.map(({ id, sender, roomCode, unavailable }) => (
        <li key={`room-${id}`} className="flex items-center gap-3">
          <TbDoorEnter className="size-8 shrink-0" />
          <div className="min-w-0 flex-1 break-words">
            {sender.username}
            <p className="text-sm opacity-70">{unavailable ?? "Room invite"}</p>
          </div>
          <Button
            variant="secondary"
            className="size-8 shrink-0 rounded-full !p-0"
            aria-label={`Join room invited by ${sender.username}`}
            disabled={
              !roomCode ||
              joining ||
              (connectedToRoom && roomCode === roomConfig.code)
            }
            onClick={() => {
              if (roomCode) joinRoom(roomCode, id);
            }}
          >
            <AiOutlineCheck size="1rem" />
          </Button>
          <Button
            variant="destructive"
            className="size-8 shrink-0 rounded-full !p-0"
            aria-label={`Decline room invite from ${sender.username}`}
            disabled={changingFriend}
            onClick={() =>
              void changeFriend({ action: "declineRoomInvite", inviteId: id })
            }
          >
            <AiOutlineClose size="1rem" />
          </Button>
        </li>
      ))}
    </ul>
  );
}
