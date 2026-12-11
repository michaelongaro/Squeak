import { useFriendsListControls } from "~/hooks/useFriends";
import {
  FriendsListFeedback,
  FriendsListPending,
} from "~/components/FriendsListPending";
import { FiMail } from "react-icons/fi";
import { FaUserFriends } from "react-icons/fa";
import PlayerIcon from "../playerIcons/PlayerIcon";
import { AnimatePresence, motion } from "framer-motion";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "~/components/ui/accordion";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { FaTrashAlt } from "react-icons/fa";
import { TbDoorEnter } from "react-icons/tb";
import { FaMagnifyingGlass } from "react-icons/fa6";
import { Button } from "~/components/ui/button";
import { IoIosArrowForward } from "react-icons/io";
import { useRoomStore } from "~/context/RoomContext";
import { type AllViewLabels } from "~/components/TopRightControls/TopRightControls";

interface IFriendsListSheet {
  setRenderedView: React.Dispatch<
    React.SetStateAction<AllViewLabels | undefined>
  >;
}

function FriendsListSheet({ setRenderedView }: IFriendsListSheet) {
  const setShowSettingsSheet = useRoomStore(
    (state) => state.setShowSettingsSheet,
  );
  const controls = useFriendsListControls(() => setShowSettingsSheet(false));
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

  return (
    <motion.div
      key={"friendsListSheet"}
      initial={{ opacity: 0, scale: 0.95 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.95 }}
      transition={{ duration: 0.15 }}
      className="baseVertFlex min-h-[min(18rem,50dvh)] w-full !items-start !justify-start gap-2"
    >
      <div className="absolute top-0 left-0 z-10 h-8 w-full bg-white">
        <Button
          variant={"text"}
          onClick={() => setRenderedView(undefined)}
          className="baseFlex !absolute top-0 left-2 gap-2 !p-0 text-darkGreen"
        >
          <IoIosArrowForward size={"1rem"} className="rotate-180" />
          Back
        </Button>
      </div>

      <div className="baseFlex mt-10 w-full border-y-2 border-darkGreen">
        <Button
          variant={viewState === "friends" ? "default" : "secondary"}
          onClick={() => setViewState("friends")}
          className="baseFlex w-1/2 gap-2 rounded-none border-r-2 !border-none border-white font-medium active:scale-none"
        >
          <FaUserFriends size={"1.25rem"} />
          Friends
          {data && ` (${data.friends.length})`}
        </Button>

        <Button
          variant={viewState === "pending" ? "default" : "secondary"}
          onClick={() => setViewState("pending")}
          className="baseFlex w-1/2 gap-2 rounded-none !border-none font-medium active:scale-none"
        >
          <FiMail size={"1.25rem"} />
          Pending
          {data && ` (${data.friendInvites.length + data.roomInvites.length})`}
        </Button>
      </div>

      <div className="baseVertFlex relative w-full grow !items-start !justify-start gap-2 text-darkGreen">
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
                  className="baseVertFlex w-full grow !items-start !justify-start gap-4 p-2"
                >
                  <>
                    {data.friends.length === 0 ? (
                      <div className="baseVertFlex my-auto w-full gap-4 py-4">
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
                            className="baseVertFlex w-full !items-start gap-4 transition-all"
                          >
                            <Accordion className="w-full">
                              <AccordionItem
                                value="item-1"
                                className="border-darkGreen text-darkGreen"
                              >
                                <AccordionTrigger className="min-h-16">
                                  <div className="baseFlex gap-4">
                                    <PlayerIcon
                                      avatarPath={friend.avatarPath}
                                      borderColor={friend.color}
                                      size={"2.75rem"}
                                      onlineStatus={friend.online}
                                    />
                                    <div className="baseVertFlex !items-start text-darkGreen">
                                      {friend.username}
                                      <div className="text-sm opacity-70">
                                        {friend.status}
                                      </div>
                                    </div>
                                  </div>
                                </AccordionTrigger>
                                <AccordionContent className="baseFlex my-4 w-full">
                                  <div className={`baseFlex w-full gap-4`}>
                                    <Button
                                      variant={"secondary"}
                                      disabled={
                                        changingFriend ||
                                        roomConfig.gameStarted ||
                                        roomConfig.playersInRoom >=
                                          roomConfig.maxPlayers ||
                                        roomConfig.playerIDsInRoom.includes(
                                          friend.userId,
                                        ) ||
                                        !friend.online ||
                                        friend.status === "in a game" ||
                                        !connectedToRoom ||
                                        friend.roomCode === roomConfig.code
                                      }
                                      className="baseFlex gap-2 !px-2 text-sm"
                                      onClick={() =>
                                        inviteToRoom(friend.userId)
                                      }
                                    >
                                      <FiMail size={"1.25rem"} />
                                      Invite to room
                                    </Button>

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
                                      className="baseFlex gap-2 !px-2 text-sm"
                                      onClick={() => {
                                        if (friend.roomCode)
                                          joinRoom(friend.roomCode);
                                      }}
                                    >
                                      <TbDoorEnter size={"1.25rem"} />
                                      <p>Join room</p>
                                    </Button>

                                    <AlertDialog>
                                      <AlertDialogTrigger
                                        render={
                                          <Button
                                            variant="destructive"
                                            className="gap-2"
                                          >
                                            <FaTrashAlt size={"1rem"} />
                                          </Button>
                                        }
                                      />
                                      <AlertDialogContent>
                                        <AlertDialogHeader className="baseFlex w-full">
                                          <AlertDialogTitle className="w-72">
                                            Are you sure you want to remove
                                            &ldquo;
                                            {friend.username}
                                            &rdquo; as a friend?
                                          </AlertDialogTitle>
                                        </AlertDialogHeader>
                                        <AlertDialogFooter className="baseFlex mt-4 !flex-row gap-8">
                                          <AlertDialogCancel
                                            render={
                                              <Button
                                                variant={"secondary"}
                                                className="m-0 w-24"
                                              >
                                                Cancel
                                              </Button>
                                            }
                                          />
                                          <AlertDialogAction
                                            render={
                                              <Button
                                                variant={"destructive"}
                                                className="m-0 w-24"
                                                disabled={changingFriend}
                                                onClick={() =>
                                                  void changeFriend({
                                                    action: "removeFriend",
                                                    targetId: friend.userId,
                                                  })
                                                }
                                              >
                                                Confirm
                                              </Button>
                                            }
                                          />
                                        </AlertDialogFooter>
                                      </AlertDialogContent>
                                    </AlertDialog>
                                  </div>
                                </AccordionContent>
                              </AccordionItem>
                            </Accordion>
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
                  className="baseVertFlex w-full grow !items-start !justify-start gap-4 p-2"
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

export default FriendsListSheet;
