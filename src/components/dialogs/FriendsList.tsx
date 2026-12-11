import { useFriendsListControls } from "~/hooks/useFriends";
import {
  FriendsListFeedback,
  FriendsListPending,
} from "~/components/FriendsListPending";
import { useState, useRef } from "react";
import { FiMail } from "react-icons/fi";
import { FaUserFriends } from "react-icons/fa";
import PlayerIcon from "../playerIcons/PlayerIcon";
import { AnimatePresence, motion } from "framer-motion";
import { FaTrashAlt } from "react-icons/fa";
import { TbDoorEnter } from "react-icons/tb";
import useOnClickOutside from "../../hooks/useOnClickOutside";
import { FaMagnifyingGlass } from "react-icons/fa6";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";
import { Button } from "~/components/ui/button";

interface IFriendsList {
  containerRef: React.RefObject<HTMLDivElement | null>;
  setShowFriendsListDialog: React.Dispatch<React.SetStateAction<boolean>>;
}

function FriendsList({ containerRef, setShowFriendsListDialog }: IFriendsList) {
  const [openPopoverID, setOpenPopoverID] = useState("");
  const popupRef = useRef<HTMLDivElement>(null);
  const controls = useFriendsListControls(() =>
    setShowFriendsListDialog(false),
  );
  const {
    data,
    viewState,
    setViewState,
    roomConfig,
    connectedToRoom,
    changingFriend,
    joining,
    inviteToRoom,
    joinRoom,
    changeFriend,
  } = controls;

  useOnClickOutside({
    ref: containerRef,
    popupRef,
    setShowDialog: setShowFriendsListDialog,
  });

  return (
    <motion.div
      key={"friendsListDialog"}
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.15 }}
      className="baseVertFlex absolute top-16 right-0 w-[400px] !items-start gap-2 rounded-md border-2 border-white bg-gradient-to-br from-green-800 to-green-850 shadow-lg"
    >
      <div className="baseFlex w-full border-b-2 border-white">
        <Button
          variant={viewState === "friends" ? "default" : "secondary"}
          onClick={() => setViewState("friends")}
          className="baseFlex w-[200px] gap-2 rounded-none rounded-tl-sm border-r-2 !border-none border-white font-medium"
        >
          <FaUserFriends size={"1.25rem"} />
          Friends
          {data && ` (${data.friends.length})`}
        </Button>

        <Button
          variant={viewState === "pending" ? "default" : "secondary"}
          onClick={() => setViewState("pending")}
          className="baseFlex w-[200px] gap-2 rounded-none rounded-tr-sm !border-none font-medium"
        >
          <FiMail size={"1.25rem"} />
          Pending
          {data && ` (${data.friendInvites.length + data.roomInvites.length})`}
        </Button>
      </div>

      <div className="baseVertFlex h-72 w-full !items-start !justify-start gap-2 overflow-hidden text-lightGreen">
        <AnimatePresence mode={"popLayout"} initial={false}>
          {!data ? (
            <FriendsListFeedback
              isError={controls.isError}
              refetch={controls.refetch}
            />
          ) : (
            <>
              {viewState === "friends" ? (
                <motion.div
                  key={"friendsListContent"}
                  initial={{ opacity: 0, x: "-15%" }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: "-15%" }}
                  transition={{ duration: 0.35, ease: "easeInOut" }}
                  className="baseVertFlex max-h-72 w-full !items-start !justify-start gap-4 overflow-auto p-2"
                >
                  <>
                    {data.friends.length === 0 ? (
                      <div className="baseVertFlex h-72 w-full gap-4 text-lightGreen">
                        <FaMagnifyingGlass className="size-6" />
                        <p className="text-center">
                          <span>You don&apos;t have any friends yet.</span>
                          <br />
                          Send an invite from a player&apos;s avatar in a lobby.
                        </p>
                      </div>
                    ) : (
                      <>
                        {data.friends.map((friend, index) => (
                          <div
                            key={friend.userId}
                            style={{
                              zIndex: data.friends.length - index,
                            }}
                            className="baseFlex w-full !justify-start gap-4 pl-2 transition-all"
                          >
                            <div className="baseFlex min-w-0 gap-4">
                              <PlayerIcon
                                avatarPath={friend.avatarPath}
                                borderColor={friend.color}
                                size={"2.75rem"}
                                onlineStatus={friend.online}
                              />
                              <div className="baseVertFlex min-w-0 !items-start break-all text-lightGreen">
                                {friend.username}
                                <div className="text-sm opacity-70">
                                  {friend.status}
                                </div>
                              </div>
                            </div>

                            <div
                              className={`baseFlex ${
                                friend.username.length > 13
                                  ? "gap-2"
                                  : "gap-4 pl-2"
                              }`}
                            >
                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger
                                    aria-label="Invite to room"
                                    render={
                                      <Button
                                        variant={"secondary"}
                                        disabled={
                                          !friend.online ||
                                          friend.status === "in a game" ||
                                          !connectedToRoom ||
                                          friend.roomCode === roomConfig.code
                                        }
                                        className="size-9 rounded-full !p-0"
                                        onClick={() =>
                                          inviteToRoom(friend.userId)
                                        }
                                      >
                                        <FiMail size={"1.25rem"} />
                                      </Button>
                                    }
                                  />
                                  <TooltipContent
                                    side={"bottom"}
                                    sideOffset={8}
                                    className="border-2 border-lightGreen bg-gradient-to-br from-green-800 to-green-850 text-lightGreen"
                                  >
                                    <p>Invite to room</p>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>

                              <TooltipProvider>
                                <Tooltip>
                                  <TooltipTrigger
                                    aria-label="Join room"
                                    render={
                                      <Button
                                        variant={"secondary"}
                                        disabled={
                                          !friend.online ||
                                          friend.roomCode === null ||
                                          friend.roomCode === roomConfig.code ||
                                          friend.status === "in a game" ||
                                          joining ||
                                          friend.currentRoomIsFull === true
                                        }
                                        includeMouseEvents
                                        className="size-9 rounded-full !p-0"
                                        onClick={() => {
                                          if (friend.roomCode)
                                            joinRoom(friend.roomCode);
                                        }}
                                      >
                                        <TbDoorEnter size={"1.25rem"} />
                                      </Button>
                                    }
                                  />
                                  <TooltipContent
                                    side={"bottom"}
                                    sideOffset={8}
                                    className="border-2 border-lightGreen bg-gradient-to-br from-green-800 to-green-850 text-lightGreen"
                                  >
                                    <p>Join room</p>
                                  </TooltipContent>
                                </Tooltip>
                              </TooltipProvider>

                              <Popover
                                open={openPopoverID === friend.userId}
                                onOpenChange={(open) => {
                                  setOpenPopoverID(open ? friend.userId : "");
                                }}
                              >
                                <TooltipProvider>
                                  <Tooltip>
                                    <TooltipTrigger
                                      render={
                                        <PopoverTrigger
                                          render={
                                            <Button
                                              variant="destructive"
                                              aria-label="Remove friend"
                                              className="baseFlex size-9 rounded-full !p-0"
                                            >
                                              <FaTrashAlt size="1.23rem" />
                                            </Button>
                                          }
                                        />
                                      }
                                    />
                                    <TooltipContent
                                      side="bottom"
                                      sideOffset={8}
                                      align="end"
                                      className="border-2 border-[hsl(0,84%,60%)] bg-[hsl(0,84%,98%)] text-[hsl(0,84%,40%)]"
                                    >
                                      <p>Remove friend</p>
                                    </TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>
                                <PopoverContent
                                  ref={
                                    openPopoverID === friend.userId
                                      ? popupRef
                                      : undefined
                                  }
                                  redArrow
                                  align={"end"}
                                  className="border-2 border-[hsl(0,84%,60%)] bg-[hsl(0,84%,98%)] bg-none text-[hsl(0,84%,40%)]"
                                >
                                  <div className="baseVertFlex w-64 gap-3 p-2">
                                    <p className="text-center text-sm font-semibold text-[hsl(0,84%,40%)]">
                                      Are you sure you want to remove &ldquo;
                                      {friend.username}
                                      &rdquo; as a friend?
                                    </p>
                                    <Button
                                      variant={"destructive"}
                                      className="text-sm"
                                      disabled={changingFriend}
                                      onClick={() => {
                                        void changeFriend({
                                          action: "removeFriend",
                                          targetId: friend.userId,
                                        }).then((removed) => {
                                          if (removed) setOpenPopoverID("");
                                        });
                                      }}
                                    >
                                      Confirm
                                    </Button>
                                  </div>
                                </PopoverContent>
                              </Popover>
                            </div>
                          </div>
                        ))}
                      </>
                    )}
                  </>
                </motion.div>
              ) : (
                <motion.div
                  key={"pendingListContent"}
                  initial={{ opacity: 0, x: "15%" }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: "15%" }}
                  transition={{ duration: 0.35, ease: "easeInOut" }}
                  className="baseVertFlex max-h-72 w-full !items-start !justify-start gap-4 overflow-auto p-2"
                >
                  <FriendsListPending controls={controls} />
                </motion.div>
              )}
            </>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

export default FriendsList;
