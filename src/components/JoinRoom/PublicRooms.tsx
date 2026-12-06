import { useState } from "react";
import { socket } from "~/lib/socket";
import { useUserIDContext } from "../../context/UserIDContext";
import { useRoomStoreFields } from "../../context/RoomContext";
import { api } from "~/utils/api";
import { HiOutlineRefresh } from "react-icons/hi";
import {
  RegExpMatcher,
  englishDataset,
  englishRecommendedTransformers,
} from "obscenity";
import { Button } from "~/components/ui/button";
import { FaUsers } from "react-icons/fa";
import { BiArrowBack } from "react-icons/bi";
import { TbCards } from "react-icons/tb";
import { useRouter } from "next/router";
import { AnimatePresence, motion } from "framer-motion";
import toast from "react-hot-toast";

const obscenityMatcher = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});

function PublicRooms() {
  const userID = useUserIDContext();
  const { push } = useRouter();

  const {
    playerMetadata,
    setConnectedToRoom,
    friendData,
    viewportLabel,
  } = useRoomStoreFields((state) => ({
    playerMetadata: state.playerMetadata,
    setConnectedToRoom: state.setConnectedToRoom,
    friendData: state.friendData,
    viewportLabel: state.viewportLabel,
  }));

  const { data: roomInviteIDs } = api.users.getUsersFromIDList.useQuery(
    friendData?.roomInviteIDs ?? [],
  );

  const {
    data: publicRooms,
    refetch,
    isFetching,
  } = api.rooms.getAllAvailableRooms.useQuery(undefined, {
    refetchInterval: 30000,
  });

  const [fetchingNewRooms, setFetchingNewRooms] = useState<boolean>(false);
  const [hoveredIndex, setHoveredIndex] = useState<number>(-1);
  const [showExitRoomSpinnerIndex, setShowExitRoomSpinnerIndex] =
    useState<number>(-1);

  const player = playerMetadata[userID];

  function joinRoom(code: string) {
    if (!player?.username) {
      setShowExitRoomSpinnerIndex(-1);
      return;
    }

    socket.timeout(5000).emit(
      "joinRoom",
      {
        userID,
        code,
        playerMetadata: player,
      },
      (error: Error | null, response?: "roomIsFull" | "gameStarted" | null) => {
        if (error || response) {
          setShowExitRoomSpinnerIndex(-1);
          const message =
            response === "roomIsFull"
              ? "Room is full."
              : response === "gameStarted"
                ? "Game has already started."
                : "Couldn't join the room. Try again.";
          toast.error(message, { duration: 4000 });
          void refetch();
          return;
        }

        setConnectedToRoom(true);
        for (const friend of roomInviteIDs ?? []) {
          if (friend.roomCode !== code) continue;
          socket.emit("modifyFriendData", {
            action: "acceptRoomInvite",
            initiatorID: userID,
            targetID: friend.id,
            roomCode: code,
            currentRoomIsPublic: true,
          });
        }

        void push(`/join/${code}`)
          .catch(() => {
            toast.error("Couldn't open the room. Try again.", { duration: 4000 });
          })
          .finally(() => setShowExitRoomSpinnerIndex(-1));
      },
    );
  }

  return (
    <section className="mt-8 w-full">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <h2
          id="public-rooms-heading"
          className="flex items-center gap-2 text-left text-lg font-medium whitespace-nowrap text-lightGreen"
        >
          Public rooms
          {publicRooms && <span>{`(${publicRooms.length})`}</span>}
        </h2>

        <Button
          variant={"secondary"}
          onClick={() => {
            setFetchingNewRooms(true);
            setTimeout(() => {
              setFetchingNewRooms(false);
              void refetch();
            }, 500);
          }}
          className="gap-2 !px-4 text-sm font-medium"
        >
          Refresh
          <HiOutlineRefresh
            size={"1.5rem"}
            aria-hidden="true"
            style={{
              transform:
                isFetching || fetchingNewRooms
                  ? "rotate(540deg)"
                  : "rotate(0deg)",
              transition: "transform 0.5s ease-in-out",
            }}
          />
        </Button>
      </div>

      <div
        role="group"
        aria-labelledby="public-rooms-heading"
        className="rounded-md border-2 border-white bg-gradient-to-br from-green-800 to-green-850 p-2 xs:p-4"
      >
        <AnimatePresence mode="wait">
          {publicRooms ? (
            <>
              {publicRooms.length > 0 ? (
                <motion.div
                  key={"publicRoomsFound"}
                  initial={{ opacity: 0, height: "176px" }} // height of loading spinner
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: "176px" }} // height of loading spinner
                  transition={{ duration: 0.5 }}
                  className="baseVertFlex max-h-[400px] w-full !justify-start rounded-md border-2 border-lightGreen"
                >
                  <div className="grid w-full grid-cols-3 place-items-center bg-lightGreen p-4 pl-2 pr-10 text-sm font-semibold text-darkGreen sm:text-base">
                    <div>Owner</div>
                    <div>Points to win</div>
                    {viewportLabel.includes("mobile") ? (
                      <FaUsers className="size-5" />
                    ) : (
                      <div>Players</div>
                    )}
                  </div>

                  <div className="h-full w-full overflow-y-auto">
                    {publicRooms.map((room, index) => (
                      <div
                        key={room.code}
                        style={{
                          backgroundColor:
                            hoveredIndex === index
                              ? "hsl(120deg 100% 18%)"
                              : "hsl(120deg 100% 15%)",
                          borderBottomWidth:
                            index === publicRooms.length - 1 ? "0px" : "2px ",
                          borderRadius:
                            index === publicRooms.length - 1
                              ? "0 0 0.375rem 0.375rem"
                              : "none",
                        }}
                        className="relative grid w-full grid-cols-3 place-items-center border-b-2 border-darkGreen p-4 pr-10 pl-2 text-lightGreen transition-colors"
                        onPointerEnter={() => setHoveredIndex(index)}
                        onPointerLeave={() => setHoveredIndex(-1)}
                      >
                        <div className="max-w-24 truncate sm:max-w-full tablet:max-w-none">
                          {room.hostUsername}
                        </div>
                        <div>{room.pointsToWin}</div>
                        <div className="baseFlex gap-2">
                          {room.playersInRoom} / {room.maxPlayers}
                        </div>

                        <div className="absolute right-2 sm:right-4">
                          <Button
                            variant={"secondary"}
                            aria-label={`Join ${room.hostUsername}'s room`}
                            disabled={
                              !player?.username ||
                              obscenityMatcher.hasMatch(player.username) ||
                              showExitRoomSpinnerIndex !== -1
                            }
                            className="w-[40px] !px-2 text-sm tablet:w-[49px]"
                            onClick={() => {
                              setShowExitRoomSpinnerIndex(index);

                              setTimeout(() => {
                                joinRoom(room.code);
                              }, 500);
                            }}
                          >
                            <AnimatePresence mode={"popLayout"} initial={false}>
                              {showExitRoomSpinnerIndex === index ? (
                                <motion.div
                                  key={"exitRoomSpinner"}
                                  initial={{ opacity: 0, y: -20 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={{ opacity: 0, y: 20 }}
                                  transition={{ duration: 0.25 }}
                                  className="baseFlex"
                                >
                                  <div
                                    className="inline-block size-4 animate-spin rounded-full border-[2px] border-lightGreen/25 border-t-transparent text-lightGreen"
                                    role="status"
                                    aria-label="loading"
                                  >
                                    <span className="sr-only">Loading...</span>
                                  </div>
                                </motion.div>
                              ) : (
                                <motion.div
                                  key={"returnHomeButton"}
                                  initial={{ opacity: 0, y: -20 }}
                                  animate={{ opacity: 1, y: 0 }}
                                  exit={{ opacity: 0, y: 20 }}
                                  transition={{ duration: 0.25 }}
                                  className="baseFlex"
                                >
                                  {viewportLabel.includes("mobile") ? (
                                    <BiArrowBack
                                      size={"1rem"}
                                      className="rotate-180"
                                    />
                                  ) : (
                                    "Join"
                                  )}
                                </motion.div>
                              )}
                            </AnimatePresence>
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              ) : (
                <motion.div
                  key={"noRoomsFound"}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.5 }}
                  className="baseVertFlex w-full py-4 text-lightGreen"
                >
                  <TbCards className="size-16 text-lightGreen" />
                  <div className="baseVertFlex mt-4 w-full gap-2">
                    <p className="font-semibold">No rooms found</p>
                  </div>
                  <div className="baseFlex w-full gap-1.5">
                    <Button
                      variant={"text"}
                      onClick={() => push("/create")}
                      className="!p-0 underline underline-offset-2"
                    >
                      Create one
                    </Button>
                    <p>or refresh to find more.</p>
                  </div>
                </motion.div>
              )}
            </>
          ) : (
            <motion.div
              key={"loading"}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.5 }}
              className="baseFlex w-full py-16"
            >
              <div
                className="inline-block size-12 animate-spin rounded-full border-[2px] border-lightGreen border-t-transparent text-lightGreen"
                role="status"
                aria-label="loading"
              >
                <span className="sr-only">Loading...</span>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}

export default PublicRooms;
