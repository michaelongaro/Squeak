import React, {
  useState,
  useEffect,
  useLayoutEffect,
  useRef,
  Fragment,
} from "react";
import { useRoomStoreFields } from "../../context/RoomContext";
import { useAuth, useClerk } from "@clerk/nextjs";
import { socket } from "~/lib/socket";
import { api } from "~/utils/api";
import { type IRoomPlayersMetadata, type IRoomPlayer } from "~/types/socket";
import UserSettingsAndStatsDialog, {
  type ILocalPlayerSettings,
} from "../dialogs/SettingsAndStats/UserSettingsAndStatisticsDialog";
import { IoSettingsSharp } from "react-icons/io5";
import { TbDoorExit } from "react-icons/tb";
import { FaUserFriends } from "react-icons/fa";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { FaTrashAlt } from "react-icons/fa";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import AudioLevelSlider from "./AudioLevelSlider";
import useLeaveRoom from "../../hooks/useLeaveRoom";
import { MdHowToVote, MdQuestionMark } from "react-icons/md";
import { FaArrowsRotate } from "react-icons/fa6";
import { IoIosCheckmark } from "react-icons/io";
import { IoClose, IoSave } from "react-icons/io5";
import useVoteHasBeenCast from "~/hooks/useVoteHasBeenCast";
import toast from "react-hot-toast";
import { HiOutlineExternalLink } from "react-icons/hi";
import { IoIosArrowForward } from "react-icons/io";
import { FaUsers } from "react-icons/fa";
import FriendsList from "../dialogs/FriendsList";
import { useRouter } from "next/router";
import { Label } from "~/components/ui/label";
import { Button } from "~/components/ui/button";
import { Switch } from "~/components/ui/switch";
import { FaForwardStep } from "react-icons/fa6";
import { Input } from "~/components/ui/input";
import { IoStatsChart } from "react-icons/io5";
import PlayerCustomizationPreview from "../playerIcons/PlayerCustomizationPreview";
import PlayerCustomizationPicker from "../playerIcons/PlayerCustomizationPicker";
import { useUserIDContext } from "~/context/UserIDContext";
import {
  RegExpMatcher,
  englishDataset,
  englishRecommendedTransformers,
} from "obscenity";
import PlayerIcon from "../playerIcons/PlayerIcon";
import { type User } from "~/generated/browser";
import { Dialog, DialogTrigger } from "~/components/ui/dialog";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "~/components/ui/accordion";
import DisconnectIcon from "~/components/ui/DisconnectIcon";
import { Drawer, DrawerContent, DrawerTrigger } from "~/components/ui/drawer";
import { Drawer as DrawerPrimitive } from "@base-ui/react/drawer";
import { SettingsDrawerContext } from "~/components/drawers/SettingsDrawerContext";
import {
  TbAntennaBarsOff,
  TbAntennaBars2,
  TbAntennaBars3,
  TbAntennaBars4,
  TbAntennaBars5,
} from "react-icons/tb";
import TutorialDialog, {
  TutorialButton,
} from "~/components/dialogs/TutorialDialog";
import FriendsListSheet from "~/components/sheets/FriendsListSheet";
import { AccountAccessPopover, SignInPrompt } from "./AccountAccess";

const obscenityMatcher = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});

export type AllViewLabels =
  | "Settings"
  | "Statistics"
  | "Friends list"
  | "Friend actions";
const mainViewLabels = ["Settings", "Statistics", "Friends list"] as const;
const settingsCustomizationOptions = [
  { type: "avatar", label: "Avatar" },
  { type: "front", label: "Card front" },
  { type: "back", label: "Card back" },
] as const;
type SettingsCustomizationOption =
  (typeof settingsCustomizationOptions)[number];

function TopRightControls({ children }: { children?: React.ReactNode }) {
  const [drawerHandle] = useState(() => DrawerPrimitive.createHandle());

  return (
    <SettingsDrawerContext value={drawerHandle}>
      {children}
      <Controls drawerHandle={drawerHandle} />
    </SettingsDrawerContext>
  );
}

function Controls({
  drawerHandle,
}: {
  drawerHandle: DrawerPrimitive.Handle<unknown>;
}) {
  const { isSignedIn } = useAuth();
  const { openSignIn } = useClerk();
  const { route, asPath } = useRouter();
  const userID = useUserIDContext();

  const {
    showSettingsDialog,
    setShowSettingsDialog,
    newInviteNotification,
    voteType,
    votingIsLockedOut,
    showVotingDialog,
    setShowVotingDialog,
    showVotingOptionButtons,
    setShowVotingOptionButtons,
    viewportLabel,
    connectedToRoom,
    hasPlayerCards,
    showSettingsSheet,
    setShowSettingsSheet,
  } = useRoomStoreFields((state) => ({
    showSettingsDialog: state.showSettingsDialog,
    setShowSettingsDialog: state.setShowSettingsDialog,
    newInviteNotification: state.newInviteNotification,
    voteType: state.voteType,
    votingIsLockedOut: state.votingIsLockedOut,
    showVotingDialog: state.showVotingDialog,
    setShowVotingDialog: state.setShowVotingDialog,
    showVotingOptionButtons: state.showVotingOptionButtons,
    setShowVotingOptionButtons: state.setShowVotingOptionButtons,
    viewportLabel: state.viewportLabel,
    connectedToRoom: state.connectedToRoom,
    hasPlayerCards: Boolean(state.gameData.players?.[userID]),
    showSettingsSheet: state.showSettingsSheet,
    setShowSettingsSheet: state.setShowSettingsSheet,
  }));

  const { data: user } = api.users.getUserByID.useQuery(userID, {
    enabled: isSignedIn && userID !== "",
  });

  const leaveRoom = useLeaveRoom({
    routeToNavigateTo: "/",
  });
  useVoteHasBeenCast();

  const [showFriendsList, setShowFriendsList] = useState<boolean>(false);
  const [voteWasStarted, setVoteWasStarted] = useState(false);
  const [showTutorialDialog, setShowTutorialDialog] = useState(false);
  const pendingSignIn = useRef(false);

  useEffect(() => {
    if (
      window.innerWidth <= 1024 &&
      voteType !== null &&
      showVotingOptionButtons
    ) {
      toast.custom((t: any) => (
        <VotingDialogToast
          isVisible={t.visible}
          showVotingOptionButtons={showVotingOptionButtons}
          setShowVotingOptionButtons={setShowVotingOptionButtons}
        />
      ));
    }
  }, [voteType, showVotingOptionButtons, setShowVotingOptionButtons]);

  // TODO: make sure that this logic actually works... definitely doesn't bring up
  // voting modal 100% of time, maybe unless the page was already focused?
  useEffect(() => {
    if (!voteWasStarted && voteType !== null) {
      setVoteWasStarted(true);
      setShowVotingDialog(true);
    } else if (voteWasStarted && voteType === null) {
      setVoteWasStarted(false);
      setShowVotingDialog(false);

      setTimeout(() => {
        setShowVotingOptionButtons(true);
      }, 1000); // resetting this to true after the modal has finished animating out
    }
  }, [
    voteWasStarted,
    voteType,
    setShowVotingDialog,
    setShowVotingOptionButtons,
  ]);

  const isLobbyRoute =
    route === "/create" || route === "/join" || route === "/join/[...roomCode]";

  if (viewportLabel.includes("mobile")) {
    const isGameRoute = asPath.includes("/game");
    const hasLobbyHeader =
      isLobbyRoute && (route !== "/join/[...roomCode]" || connectedToRoom);

    return (
      <Drawer
        handle={drawerHandle}
        open={showSettingsSheet}
        onOpenChange={setShowSettingsSheet}
        onOpenChangeComplete={(open) => {
          if (open || !pendingSignIn.current) return;
          pendingSignIn.current = false;
          openSignIn();
        }}
      >
        {(!isGameRoute || !hasPlayerCards) && (
          <div
            className={`baseFlex fixed right-2 z-[150] ${
              hasLobbyHeader
                ? "top-2 gap-1"
                : isGameRoute
                  ? "top-1.5 size-8"
                  : "top-3 size-8"
            }`}
          >
            {hasLobbyHeader && (
              <Dialog
                open={showTutorialDialog}
                onOpenChange={setShowTutorialDialog}
              >
                <DialogTrigger
                  render={
                    <Button
                      variant="text"
                      aria-label="How to play"
                      className="size-9 !p-0"
                    >
                      <MdQuestionMark className="size-5" />
                    </Button>
                  }
                />
                <TutorialDialog setShowDialog={setShowTutorialDialog} />
              </Dialog>
            )}
            <DrawerTrigger
              aria-label="Settings"
              className={`group ${hasLobbyHeader ? "baseFlex size-9" : ""}`}
              disabled={isGameRoute && !connectedToRoom}
            >
              <div className="baseFlex relative">
                <IoSettingsSharp className="size-5 text-lightGreen transition-all duration-200 group-data-popup-open:rotate-[25deg] active:brightness-50" />

                <AnimatePresence mode={"wait"}>
                  {!isGameRoute && newInviteNotification && (
                    <motion.div
                      key={"friendsListInviteNotificationMobile"}
                      initial={{ opacity: 0, scale: 0.5 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.5 }}
                      transition={{ duration: 0.25 }}
                      className="baseFlex absolute top-[-5px] right-[-5px] size-3"
                    >
                      <div
                        style={{
                          animationDuration: "2s",
                        }}
                        className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75"
                      ></div>
                      <div className="relative size-3 rounded-[50%] bg-red-600"></div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </DrawerTrigger>
          </div>
        )}
        <DrawerContent title="Settings">
          {isGameRoute ? (
            <WhilePlayingSheet
              setShowSettingsSheet={setShowSettingsSheet}
              leaveRoom={leaveRoom}
              showVotingOptionButtons={showVotingOptionButtons}
              setShowVotingOptionButtons={setShowVotingOptionButtons}
            />
          ) : (
            <MainSheet
              user={user}
              setShowSettingsSheet={setShowSettingsSheet}
              newInviteNotification={newInviteNotification}
              onSignIn={() => {
                pendingSignIn.current = true;
                setShowSettingsSheet(false);
              }}
            />
          )}
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <>
      <div
        style={{
          alignItems: !asPath.includes("/game") ? "flex-end" : "center",
        }}
        className={`${
          asPath.includes("/game") ? "baseFlex" : "baseVertFlex"
        } fixed top-1 right-1 z-[190] !min-w-fit gap-3 sm:gap-4 lg:top-4 lg:right-4`}
      >
        {route === "/join/[...roomCode]" && !connectedToRoom && (
          <TutorialButton />
        )}
        {!asPath.includes("/game") && (
          <div className="relative h-[40px] w-[40px] md:h-[44px] md:w-[44px]">
            {isSignedIn === false ? (
              <AccountAccessPopover
                label="Settings"
                onSignIn={openSignIn}
              >
                <IoSettingsSharp size="1.5rem" />
              </AccountAccessPopover>
            ) : (
              <Dialog
                open={showSettingsDialog}
                onOpenChange={setShowSettingsDialog}
              >
                <DialogTrigger
                  render={
                    <Button
                      variant="secondary"
                      disabled={!user}
                      includeMouseEvents
                      aria-label="Settings"
                      className="size-10 md:size-11"
                    >
                      <IoSettingsSharp size="1.5rem" />
                    </Button>
                  }
                />
                <UserSettingsAndStatsDialog
                  setShowDialog={setShowSettingsDialog}
                />
              </Dialog>
            )}
          </div>
        )}

        <AudioLevelSlider />

        {asPath.includes("/game") && (
          <>
            <AlertDialog>
              <AlertDialogTrigger
                render={
                  <Button
                    variant="secondary"
                    disabled={!connectedToRoom}
                    className="size-11 !shrink-0"
                  >
                    <TbDoorExit size={"1.5rem"} />
                  </Button>
                }
              />
              <AlertDialogContent className="baseVertFlex gap-8">
                <AlertDialogHeader>
                  <AlertDialogTitle className="text-center">
                    Are you sure you want to leave the game?
                  </AlertDialogTitle>
                </AlertDialogHeader>
                <AlertDialogFooter className="baseFlex !justify-center gap-4 sm:gap-8">
                  <AlertDialogCancel
                    render={
                      <Button variant={"secondary"} className="w-24">
                        Cancel
                      </Button>
                    }
                  />
                  <AlertDialogAction
                    render={
                      <Button
                        variant={"destructive"}
                        className="w-24"
                        onClick={() => {
                          leaveRoom();
                        }}
                      >
                        Confirm
                      </Button>
                    }
                  />
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            <div className="absolute top-[60px] right-0">
              <Button
                variant={"secondary"}
                disabled={!connectedToRoom}
                onClick={() => setShowVotingDialog(true)}
                className="absolute top-0 right-0 size-11"
              >
                <MdHowToVote size={"1.5rem"} />
              </Button>

              {votingIsLockedOut && (
                <motion.div
                  key={"desktopVotingCooldownTimer"}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  transition={{ duration: 0.15 }}
                  className="cooldownVoteTimer absolute top-0 right-0"
                ></motion.div>
              )}

              <AnimatePresence mode="wait">
                {showVotingDialog && (
                  <VotingDialog
                    showVotingOptionButtons={showVotingOptionButtons}
                    setShowVotingOptionButtons={setShowVotingOptionButtons}
                  />
                )}
              </AnimatePresence>
            </div>
          </>
        )}

        {!asPath.includes("/game") && (
          <div className="relative h-[40px] w-[40px] md:h-[44px] md:w-[44px]">
            {isSignedIn === false ? (
              <AccountAccessPopover
                label="Friends list"
                onSignIn={openSignIn}
              >
                <FaUserFriends size="1.5rem" />
              </AccountAccessPopover>
            ) : (
              <Button
                variant="secondary"
                disabled={!user}
                includeMouseEvents
                aria-label="Friends list"
                className="absolute top-0 right-0 size-11"
                onClick={() => setShowFriendsList((open) => !open)}
              >
                <FaUserFriends size="1.5rem" />
              </Button>
            )}

            <AnimatePresence mode={"wait"}>
              {newInviteNotification && (
                <motion.div
                  key={"friendsListInviteNotification"}
                  initial={{ opacity: 0, scale: 0.5 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.5 }}
                  transition={{ duration: 0.25 }}
                  className="baseFlex absolute top-[-5px] right-[-5px] size-4"
                >
                  <div
                    style={{
                      animationDuration: "2s",
                    }}
                    className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75"
                  ></div>
                  <div className="relative size-4 rounded-[50%] bg-red-600"></div>
                </motion.div>
              )}
            </AnimatePresence>

            <AnimatePresence mode={"wait"}>
              {showFriendsList && (
                <FriendsList setShowFriendsListDialog={setShowFriendsList} />
              )}
            </AnimatePresence>
          </div>
        )}
      </div>

      {route !== "/" && route !== "/how-to-play" && !isLobbyRoute && (
        <TutorialButton
          className="!absolute right-3 bottom-3 z-[500]"
          label="Rules"
          tooltipSide="right"
        />
      )}
    </>
  );
}

export default TopRightControls;

interface IVotingDialog {
  showVotingOptionButtons: boolean;
  setShowVotingOptionButtons: React.Dispatch<React.SetStateAction<boolean>>;
  setShowSettingsSheet?: React.Dispatch<React.SetStateAction<boolean>>;
  forMobile?: boolean;
  forSheet?: boolean;
}

function VotingDialog({
  showVotingOptionButtons,
  setShowVotingOptionButtons,
  setShowSettingsSheet,
  forMobile,
  forSheet,
}: IVotingDialog) {
  const {
    roomConfig,
    playerMetadata,
    currentVotes,
    voteType,
    votingIsLockedOut,
    votingLockoutStartTimestamp,
    connectedToRoom,
  } = useRoomStoreFields((state) => ({
    roomConfig: state.roomConfig,
    playerMetadata: state.playerMetadata,
    currentVotes: state.currentVotes,
    voteType: state.voteType,
    votingIsLockedOut: state.votingIsLockedOut,
    votingLockoutStartTimestamp: state.votingLockoutStartTimestamp,
    connectedToRoom: state.connectedToRoom,
  }));

  const rotateDecksButtonRef = useRef<HTMLDivElement | null>(null);
  const endRoundButtonRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (
      forSheet &&
      votingLockoutStartTimestamp &&
      rotateDecksButtonRef.current &&
      endRoundButtonRef.current
    ) {
      const elapsedSeconds = (Date.now() - votingLockoutStartTimestamp) / 1000;

      rotateDecksButtonRef.current!.style.animation = `timer 30s linear -${elapsedSeconds}s`;
      rotateDecksButtonRef.current!.style.animationPlayState = "running";

      endRoundButtonRef.current!.style.animation = `timer 30s linear -${elapsedSeconds}s`;
      endRoundButtonRef.current!.style.animationPlayState = "running";
    }
  }, [
    forSheet,
    votingLockoutStartTimestamp,
    endRoundButtonRef,
    rotateDecksButtonRef,
  ]);

  return (
    <motion.div
      key={"votingDialog"}
      initial={{
        opacity: forMobile ? 1 : 0,
        width: forMobile ? "100%" : "10rem",
      }}
      animate={{ opacity: 1, width: forMobile ? "100%" : "15rem" }}
      exit={{
        opacity: forMobile ? 1 : 0,
        width: forMobile ? "100%" : "10rem",
      }}
      transition={{ duration: forMobile ? 0 : 0.15 }}
      className={`z-200 ${forSheet ? "" : "shadow-xl"} ${!forMobile ? "absolute top-0 right-0" : ""}`}
    >
      {/* voting modal */}
      <div
        className={`baseVertFlex rounded-md border-2 bg-darkGreen ${forSheet ? "border-darkGreen" : "border-lightGreen"} `}
      >
        <div
          className={`baseFlex w-full gap-4 bg-lightGreen px-4 py-2 text-darkGreen ${
            forSheet ? "rounded-sm" : ""
          }`}
        >
          <AnimatePresence mode="wait">
            {voteType !== null && (
              <motion.div
                key={"votingDialogProgressRing"}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="h-5 w-5"
              >
                <div className="countdownTimerToast"></div>
              </motion.div>
            )}
          </AnimatePresence>

          {voteType === null ? (
            <p className="font-semibold">Start a vote to...</p>
          ) : (
            <p className="font-semibold">
              {voteType === "rotateDecks" ? "Rotate decks?" : "End the round?"}
            </p>
          )}
        </div>

        <AnimatePresence mode="wait">
          {voteType !== null && (
            <motion.div
              key={"votingDialogVoteCount"}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ duration: 0.3 }}
              className={`baseFlex w-full gap-4 ${
                showVotingOptionButtons ? "px-4 pt-4 pb-2" : "p-4"
              }`}
            >
              {Object.keys(playerMetadata).map((playerID, idx) => {
                return (
                  <div
                    key={`${playerID}${idx}`}
                    style={{
                      backgroundColor:
                        currentVotes[idx] !== undefined
                          ? currentVotes[idx] === "agree"
                            ? "#15803d"
                            : "#b91c1c"
                          : "#e2e2e2",
                    }}
                    className={`h-4 w-full rounded-full ${
                      currentVotes[idx] === undefined ? "animate-pulse" : ""
                    } transition-colors`}
                  ></div>
                );
              })}
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence mode="wait">
          {showVotingOptionButtons && (
            <motion.div
              key={"votingDialogVoteButtons"}
              initial={{
                opacity: 1,
                height: "auto",
                paddingTop: "1rem",
                paddingBottom: "1rem",
              }}
              animate={{
                opacity: 1,
                height: "auto",
                paddingTop: "1rem",
                paddingBottom: "1rem",
              }}
              exit={{
                opacity: 0,
                height: 0,
                paddingTop: 0,
                paddingBottom: 0,
              }}
              transition={{
                opacity: { duration: 0 },
                height: { duration: 0.3 },
                paddingTop: { duration: 0.3 },
                paddingBottom: { duration: 0.3 },
              }}
              className="baseFlex w-full px-3 xs:px-4"
            >
              {voteType === null ? (
                <div className="baseFlex w-full gap-2 xs:gap-4 tablet:!flex-col">
                  <div className="relative h-12 w-full">
                    <Button
                      variant={"secondary"}
                      disabled={!connectedToRoom}
                      onClick={() => {
                        setShowVotingOptionButtons(false);

                        toast.dismiss();
                        setShowSettingsSheet?.(false);

                        socket.emit("castVote", {
                          roomCode: roomConfig.code,
                          voteType: "rotateDecks",
                          voteDirection: "for",
                        });
                      }}
                      className="absolute top-0 left-0 h-12 w-full gap-[0.8rem] text-sm"
                    >
                      Rotate decks
                      <FaArrowsRotate className="size-4" />
                    </Button>

                    {votingIsLockedOut && (
                      <motion.div
                        key={"rotateDecksCooldownTimer"}
                        ref={rotateDecksButtonRef}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.15 }}
                        className="sheetCooldownVoteTimer absolute top-0 right-0"
                      ></motion.div>
                    )}
                  </div>

                  <div className="relative h-12 w-full">
                    <Button
                      variant={"secondary"}
                      disabled={!connectedToRoom}
                      onClick={() => {
                        setShowVotingOptionButtons(false);

                        toast.dismiss();
                        setShowSettingsSheet?.(false);

                        socket.emit("castVote", {
                          roomCode: roomConfig.code,
                          voteType: "endRound",
                          voteDirection: "for",
                        });
                      }}
                      className="absolute top-0 left-0 h-12 w-full gap-[0.8rem] text-sm whitespace-nowrap"
                    >
                      End the round
                      <FaForwardStep className="size-4" />
                    </Button>

                    {votingIsLockedOut && (
                      <motion.div
                        key={"endRoundCooldownTimer"}
                        ref={endRoundButtonRef}
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        transition={{ duration: 0.15 }}
                        className="sheetCooldownVoteTimer absolute top-0 right-0"
                      ></motion.div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="baseFlex w-full gap-2">
                  <Button
                    variant={"secondary"}
                    disabled={!connectedToRoom}
                    onClick={() => {
                      setShowVotingOptionButtons(false);

                      toast.dismiss();
                      setShowSettingsSheet?.(false);

                      socket.emit("castVote", {
                        roomCode: roomConfig.code,
                        voteType,
                        voteDirection: "for",
                      });
                    }}
                    className="h-8 w-1/2 gap-2"
                  >
                    Yes
                    <IoIosCheckmark size={"2rem"} />
                  </Button>

                  <Button
                    variant={"secondary"}
                    disabled={!connectedToRoom}
                    onClick={() => {
                      setShowVotingOptionButtons(false);

                      toast.dismiss();
                      setShowSettingsSheet?.(false);

                      socket.emit("castVote", {
                        roomCode: roomConfig.code,
                        voteType,
                        voteDirection: "against",
                      });
                    }}
                    className="h-8 w-1/2 gap-2"
                  >
                    No
                    <IoClose size={"1.25rem"} />
                  </Button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  );
}

interface IVotingDialogToast {
  isVisible: boolean;
  showVotingOptionButtons: boolean;
  setShowVotingOptionButtons: React.Dispatch<React.SetStateAction<boolean>>;
}

// needed to extract this to custom component because the exit animations weren't working on the toast
function VotingDialogToast({
  isVisible,
  showVotingOptionButtons,
  setShowVotingOptionButtons,
}: IVotingDialogToast) {
  return (
    <AnimatePresence>
      {isVisible && (
        <motion.div
          key={"votingDialogToast"}
          initial={{ opacity: 0, translateY: "-100%" }}
          animate={{ opacity: 1, translateY: "0%" }}
          exit={{ opacity: 0, translateY: "-100%" }}
          transition={{
            opacity: { duration: 0.15 },
            translateY: { duration: 0.35 },
          }}
          className={`baseFlex ring-opacity-5 pointer-events-auto h-full w-full max-w-96 rounded-lg bg-white shadow-lg ring-1 ring-black`}
        >
          <VotingDialog
            showVotingOptionButtons={showVotingOptionButtons}
            setShowVotingOptionButtons={setShowVotingOptionButtons}
            forMobile
          />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

interface IMainSheet {
  user: User | undefined | null;
  setShowSettingsSheet: React.Dispatch<React.SetStateAction<boolean>>;
  newInviteNotification: boolean;
  onSignIn: () => void;
}

function MainSheet({
  user,
  setShowSettingsSheet,
  newInviteNotification,
  onSignIn,
}: IMainSheet) {
  const { isSignedIn, signOut } = useAuth();

  const [renderedView, setRenderedView] = useState<AllViewLabels | undefined>();

  const [localPlayerMetadata, setLocalPlayerMetadata] =
    useState<IRoomPlayersMetadata>({} as IRoomPlayersMetadata);
  const [localPlayerSettings, setLocalPlayerSettings] =
    useState<ILocalPlayerSettings>({} as ILocalPlayerSettings);

  return (
    <div className="baseVertFlex relative w-full">
      <AnimatePresence mode="popLayout" initial={false}>
        {renderedView === undefined && (
          <motion.div
            key="mainSheetTopButtons"
            initial={{ opacity: 0, translateX: "-100%" }}
            animate={{ opacity: 1, translateX: "0%" }}
            exit={{ opacity: 0, translateX: "-100%" }}
            transition={{
              duration: 0.3,
            }}
            className="baseVertFlex w-full"
          >
            <div className="relative w-full">
              <div inert={isSignedIn === false} className="baseVertFlex w-full">
                {mainViewLabels.map((label) => (
                  <Button
                    key={label}
                    variant="drawer"
                    disabled={!user}
                    style={{
                      borderTopWidth: label === "Settings" ? "0px" : "1px",
                    }}
                    showArrow
                    className="baseFlex relative h-20 w-full !justify-start"
                    onClick={() => setRenderedView(label)}
                  >
                    <div className="baseFlex gap-4 text-lg font-semibold">
                      {label === "Settings" && <IoSettingsSharp size={"1.5rem"} />}
                      {label === "Statistics" && <IoStatsChart size={"1.5rem"} />}
                      {label === "Friends list" && (
                        <FaUserFriends size={"1.5rem"} />
                      )}
                      {label}
                      {label === "Friends list" && newInviteNotification && (
                        <AnimatePresence mode={"wait"}>
                          {newInviteNotification && (
                            <motion.div
                              key={"friendsListInviteNotificationMobile"}
                              initial={{ opacity: 0, scale: 0.5 }}
                              animate={{ opacity: 1, scale: 1 }}
                              exit={{ opacity: 0, scale: 0.5 }}
                              transition={{ duration: 0.25 }}
                              className="baseFlex size-3"
                            >
                              <div
                                style={{
                                  animationDuration: "2s",
                                }}
                                className="absolute inline-flex size-3 animate-ping rounded-full bg-red-500 opacity-75"
                              ></div>
                              <div className="relative size-3 rounded-[50%] bg-red-600"></div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      )}
                    </div>
                  </Button>
                ))}
              </div>
              {isSignedIn === false && (
                <div className="baseFlex absolute inset-0 z-10 bg-white/40 backdrop-blur-xs">
                  <SignInPrompt onSignIn={onSignIn} />
                </div>
              )}
            </div>

            <div className="baseFlex my-2 h-8 w-full max-w-sm !justify-around">
              {user && (
                <Button
                  variant={"text"}
                  onClick={() => {
                    setShowSettingsSheet(false);
                    signOut();
                  }}
                  className="h-8 !px-0 !py-0 text-darkGreen underline underline-offset-4"
                >
                  Log out
                </Button>
              )}

              <div className="baseFlex !flex-nowrap gap-1.5 text-sm">
                Made by
                <a
                  href="https://www.michaelongaro.com"
                  target="_blank"
                  rel="noreferrer"
                  className="baseFlex !items-end gap-1 underline underline-offset-4"
                >
                  Michael Ongaro
                  <HiOutlineExternalLink
                    size={"0.95rem"}
                    className="mb-[2px]"
                  />
                </a>
              </div>
            </div>
          </motion.div>
        )}

        {/* inner content "views" */}
        {(renderedView === "Settings" ||
          renderedView === "Statistics" ||
          renderedView === "Friends list") && (
          <motion.div
            key={`${renderedView}Content`}
            initial={{ opacity: 0, translateX: "100%" }}
            animate={{ opacity: 1, translateX: "0%" }}
            exit={{ opacity: 0, translateX: "100%" }}
            transition={{
              duration: 0.3,
            }}
            className="baseVertFlex relative w-full bg-white"
          >
            {renderedView === "Settings" && (
              <SheetSettings
                setRenderedView={setRenderedView}
                localPlayerMetadata={localPlayerMetadata}
                setLocalPlayerMetadata={setLocalPlayerMetadata}
                localPlayerSettings={localPlayerSettings}
                setLocalPlayerSettings={setLocalPlayerSettings}
              />
            )}

            {renderedView === "Statistics" && (
              <SheetStatistics setRenderedView={setRenderedView} />
            )}

            {renderedView === "Friends list" && (
              <FriendsListSheet setRenderedView={setRenderedView} />
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface ISheetSettings {
  localPlayerMetadata: IRoomPlayersMetadata;
  setLocalPlayerMetadata: React.Dispatch<
    React.SetStateAction<IRoomPlayersMetadata>
  >;
  localPlayerSettings: ILocalPlayerSettings;
  setLocalPlayerSettings: React.Dispatch<
    React.SetStateAction<ILocalPlayerSettings>
  >;
  setRenderedView: React.Dispatch<
    React.SetStateAction<AllViewLabels | undefined>
  >;
}

function SheetSettings({
  localPlayerMetadata,
  localPlayerSettings,
  setLocalPlayerMetadata,
  setLocalPlayerSettings,
  setRenderedView,
}: ISheetSettings) {
  const userID = useUserIDContext();
  const { signOut } = useAuth();

  const {
    playerMetadata,
    setPlayerMetadata,
    connectedToRoom,
    setMirrorPlayerContainer,
  } = useRoomStoreFields((state) => ({
    playerMetadata: state.playerMetadata,
    setPlayerMetadata: state.setPlayerMetadata,
    connectedToRoom: state.connectedToRoom,
    setMirrorPlayerContainer: state.setMirrorPlayerContainer,
  }));

  const utils = api.useUtils();
  const { data: user } = api.users.getUserByID.useQuery(userID);
  const updateUser = api.users.updateUser.useMutation({
    onSettled: () => {
      setTimeout(() => {
        setSaveButtonText("Saved");

        utils.users.getUserByID.invalidate(userID);
        utils.users.getUsersFromIDList.invalidate();
        utils.users.getLeaderboardStats.invalidate();

        setTimeout(() => {
          setSaveButtonText("Save");
        }, 1000);
      }, 1000);
    },
  });

  const [ableToSave, setAbleToSave] = useState<boolean>(false);
  const [saveButtonText, setSaveButtonText] = useState<string>("Save");
  const [usernameIsProfane, setUsernameIsProfane] = useState<boolean>(false);

  useEffect(() => {
    if (
      user === undefined ||
      user === null ||
      localPlayerMetadata[userID] ||
      localPlayerSettings.desktopNotifications !== undefined // prob delete, even necessary to check this?
    )
      return;
    setLocalPlayerMetadata({
      [userID]: {
        username: user.username,
        avatarPath: user.avatarPath,
        color: user.color,
        cardBackVariant: user.cardBackVariant,
        deckHueRotation: user.deckHueRotation,
      } as IRoomPlayer,
    });
    setLocalPlayerSettings({
      deckVariant: user.deckVariant,
      squeakPileOnLeft: user.squeakPileOnLeft,
      desktopNotifications: user.desktopNotifications,
    });
  }, [
    user,
    userID,
    localPlayerMetadata,
    localPlayerSettings,
    setLocalPlayerMetadata,
    setLocalPlayerSettings,
  ]);

  useEffect(() => {
    if (user === undefined || user === null) return;

    if (
      (localPlayerMetadata[userID]?.username !== user.username &&
        localPlayerMetadata[userID]?.username.length !== 0) ||
      localPlayerMetadata[userID]?.avatarPath !== user.avatarPath ||
      localPlayerMetadata[userID]?.color !== user.color ||
      localPlayerMetadata[userID]?.cardBackVariant !== user.cardBackVariant ||
      localPlayerMetadata[userID]?.deckHueRotation !== user.deckHueRotation ||
      localPlayerSettings.deckVariant !== user.deckVariant ||
      localPlayerSettings.squeakPileOnLeft !== user.squeakPileOnLeft ||
      localPlayerSettings.desktopNotifications !== user.desktopNotifications
    ) {
      setAbleToSave(true);
      return;
    }

    setAbleToSave(false);
  }, [localPlayerMetadata, userID, user, localPlayerSettings]);

  function updateUserHandler() {
    const updatedMetadata = localPlayerMetadata[userID];
    if (user === undefined || user === null || updatedMetadata === undefined)
      return;

    updateUser.mutate({
      userId: userID,
      username: updatedMetadata.username,
      avatarPath: updatedMetadata.avatarPath,
      color: updatedMetadata.color,
      cardBackVariant: updatedMetadata.cardBackVariant,
      deckHueRotation: updatedMetadata.deckHueRotation,
      deckVariant: localPlayerSettings.deckVariant,
      squeakPileOnLeft: localPlayerSettings.squeakPileOnLeft,
      desktopNotifications: localPlayerSettings.desktopNotifications,
    });

    setMirrorPlayerContainer(!localPlayerSettings.squeakPileOnLeft);

    // cannot update while connected to room because it could show incorrect/out of date
    // metadata compared to what the server has
    if (!connectedToRoom) {
      setPlayerMetadata({
        ...playerMetadata,
        [userID]: {
          username: updatedMetadata.username,
          avatarPath: updatedMetadata.avatarPath,
          color: updatedMetadata.color,
          cardBackVariant: updatedMetadata.cardBackVariant,
          deckHueRotation: updatedMetadata.deckHueRotation,
        },
      });
    }

    // Reset the ableToSave state after the user is updated
    setAbleToSave(false);
  }

  const { mutate: deleteUser } = api.users.delete.useMutation({
    onSuccess: async () => {
      setTimeout(() => setDeleteButtonText("Account deleted"), 2000);

      setTimeout(() => {
        void signOut({ redirectUrl: "/" });
      }, 4000);
    },
    onError: (error) => {
      console.log(error);
    },
  });

  const [showDeleteUserDialog, setShowDeleteUserDialog] = useState(false);
  const [deleteButtonText, setDeleteButtonText] = useState("Delete account");

  const [focusedInInput, setFocusedInInput] = useState<boolean>(false);
  const [customization, setCustomization] =
    useState<SettingsCustomizationOption | null>(null);
  const [pressedCustomization, setPressedCustomization] = useState<
    SettingsCustomizationOption["type"] | null
  >(null);
  const customizationButtons = useRef<
    Partial<
      Record<SettingsCustomizationOption["type"], HTMLButtonElement | null>
    >
  >({});
  const lastCustomization = useRef<SettingsCustomizationOption["type"] | null>(
    null,
  );
  const pickerBackButton = useRef<HTMLButtonElement>(null);
  const paneTransition = { duration: useReducedMotion() ? 0 : 0.3 };

  function releaseCustomizationPress() {
    setPressedCustomization(null);
  }

  useLayoutEffect(() => {
    if (customization) {
      const backButton = pickerBackButton.current;
      const scrollArea = backButton?.closest<HTMLElement>(
        '[data-slot="drawer-content"]',
      );
      if (scrollArea) scrollArea.scrollTop = 0;
      backButton?.focus({ preventScroll: true });
    } else if (lastCustomization.current) {
      customizationButtons.current[lastCustomization.current]?.focus();
      lastCustomization.current = null;
    }
  }, [customization]);

  const settingsPane = (
    <>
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

      <div className="baseVertFlex w-full">
        <div className="baseFlex mt-16 mb-4 w-full gap-2">
          <div className="baseFlex w-full !justify-between gap-2 px-4">
            <Label htmlFor="drawerUsername" className="font-semibold">
              Name
            </Label>
            <div className="relative">
              <Input
                id="drawerUsername"
                disabled={saveButtonText !== "Save"}
                type="text"
                autoComplete="off"
                placeholder="Your name here..."
                className="!ring-offset-white focus-visible:ring-2"
                maxLength={16}
                onFocus={() => setFocusedInInput(true)}
                onBlur={() => setFocusedInInput(false)}
                onChange={(e) => {
                  setUsernameIsProfane(
                    obscenityMatcher.hasMatch(e.target.value),
                  );

                  setLocalPlayerMetadata((prevMetadata) => ({
                    ...prevMetadata,
                    [userID]: {
                      ...prevMetadata?.[userID],
                      username: e.target.value,
                    } as IRoomPlayer,
                  }));
                }}
                value={localPlayerMetadata[userID]?.username || ""}
              />

              <div
                style={{
                  opacity:
                    focusedInInput ||
                    localPlayerMetadata[userID]?.username?.length === 0
                      ? 1
                      : 0,
                }}
                className="absolute top-0 right-1 text-xl text-red-600 transition-opacity"
              >
                *
              </div>

              <AnimatePresence>
                {usernameIsProfane && (
                  <motion.div
                    key={"settingsProfanityWarning"}
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                    className="baseVertFlex absolute top-12 -right-2 z-[501] rounded-md border-2 border-[hsl(0,84%,60%)] bg-gradient-to-br from-red-50 to-red-100 px-4 py-2 text-sm whitespace-nowrap text-[hsl(0,84%,40%)] shadow-md tablet:top-0 tablet:right-[-255px]"
                  >
                    <div>Name not allowed,</div>
                    <div className="text-center">please choose another one</div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        </div>

        <div
          className={`baseVertFlex w-full transition-opacity ${saveButtonText !== "Save" ? "opacity-50" : "opacity-100"}`}
        >
          {settingsCustomizationOptions.map((option) => (
            <Button
              key={option.type}
              ref={(button) => {
                customizationButtons.current[option.type] = button;
              }}
              variant="drawer"
              aria-label={`Customize ${option.label.toLowerCase()}`}
              style={{
                borderBottomWidth: option.type === "back" ? "1px" : "0px",
              }}
              showArrow
              className="baseFlex h-24 w-full !justify-start border-t active:brightness-75 data-pressed:brightness-75"
              data-pressed={
                pressedCustomization === option.type ? "" : undefined
              }
              onPointerDown={(event) => {
                if (event.pointerType === "touch") {
                  setPressedCustomization(option.type);
                }
              }}
              onPointerUp={releaseCustomizationPress}
              onPointerCancel={releaseCustomizationPress}
              onLostPointerCapture={releaseCustomizationPress}
              onClick={() => {
                lastCustomization.current = option.type;
                setCustomization(option);
              }}
            >
              <div className="baseFlex gap-4">
                <PlayerCustomizationPreview
                  renderedView={option.type}
                  forSheet
                  useDarkerFont
                  transparentAvatarBackground
                  localPlayerMetadata={localPlayerMetadata}
                />
              </div>
            </Button>
          ))}
        </div>

        <div className="baseVertFlex mt-4 w-full gap-4 px-4">
          <div className="baseFlex w-full !justify-between gap-2">
            <Label htmlFor="squeakPileOnLeft">Show Squeak Pile on left</Label>
            <Switch
              id="squeakPileOnLeft"
              disabled={saveButtonText !== "Save"}
              checked={
                localPlayerSettings.squeakPileOnLeft ??
                user?.squeakPileOnLeft ??
                false
              }
              onCheckedChange={(checked) =>
                setLocalPlayerSettings((prevSettings) => ({
                  ...prevSettings,
                  squeakPileOnLeft: checked,
                }))
              }
              className="self-center border-darkGreen data-unchecked:bg-white"
            />
          </div>
        </div>

        <div className="baseVertFlex my-4 w-full gap-4 px-4">
          <div className="baseFlex w-full !justify-between gap-2">
            <Label htmlFor="enableDesktopNotifications">
              Enable mobile notifications
            </Label>
            <Switch
              id="enableDesktopNotifications"
              disabled={saveButtonText !== "Save"}
              checked={
                localPlayerSettings.desktopNotifications ??
                user?.desktopNotifications ??
                false
              }
              onCheckedChange={(checked) => {
                Notification.requestPermission().then((result) => {
                  if (result === "granted") {
                    setLocalPlayerSettings((prevSettings) => ({
                      ...prevSettings,
                    desktopNotifications: checked,
                    }));
                  }
                });
              }}
              className="self-center border-darkGreen data-unchecked:bg-white"
            />
          </div>
        </div>

        <div className="baseFlex my-4 w-full gap-4">
          <AlertDialog open={showDeleteUserDialog}>
            <AlertDialogTrigger
              render={
                <Button
                  variant={"destructive"}
                  disabled={saveButtonText !== "Save"}
                  className={`baseFlex h-11 gap-2 text-destructive`}
                  onClick={() => setShowDeleteUserDialog(true)}
                >
                  Delete account
                  <FaTrashAlt />
                </Button>
              }
            />

            <AlertDialogContent>
              <AlertDialogTitle className="font-semibold">
                Delete account
              </AlertDialogTitle>

              <AlertDialogDescription className="baseVertFlex mb-8 gap-4">
                <p>
                  Are you sure you want to delete your account? This action is
                  <span className="font-semibold italic">
                    {" "}
                    irreversible
                  </span>{" "}
                  and all of your data will be lost.
                </p>
              </AlertDialogDescription>

              <AlertDialogFooter className="baseFlex w-full !flex-row !justify-between gap-2">
                <Button
                  variant="secondary"
                  onClick={() => setShowDeleteUserDialog(false)}
                  className="!px-4"
                >
                  Cancel
                </Button>
                <Button
                  variant={"destructive"}
                  disabled={deleteButtonText !== "Delete account"}
                  onClick={() => {
                    setDeleteButtonText("Deleting account");
                    deleteUser(userID);
                  }}
                >
                  <AnimatePresence mode={"popLayout"} initial={false}>
                    <motion.div
                      key={deleteButtonText}
                      layout
                      initial={{ opacity: 0, y: -20 }}
                      animate={{ opacity: 1, y: 0 }}
                      exit={{ opacity: 0, y: 20 }}
                      transition={{
                        duration: 0.25,
                      }}
                      className="baseFlex gap-2"
                    >
                      {deleteButtonText}

                      {deleteButtonText === "Delete account" && <FaTrashAlt />}

                      {deleteButtonText === "Deleting account" && (
                        <div
                          className="text-offwhite inline-block size-4 animate-spin rounded-full border-[2px] border-white border-t-transparent"
                          role="status"
                          aria-label="loading"
                        >
                          <span className="sr-only">Loading...</span>
                        </div>
                      )}
                      {deleteButtonText === "Account deleted" && (
                        <svg
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                          strokeWidth={2}
                          className="text-offwhite size-4"
                        >
                          <motion.path
                            initial={{ pathLength: 0 }}
                            animate={{ pathLength: 1 }}
                            transition={{
                              delay: 0.2,
                              type: "tween",
                              ease: "easeOut",
                              duration: 0.3,
                            }}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M5 13l4 4L19 7"
                          />
                        </svg>
                      )}
                    </motion.div>
                  </AnimatePresence>
                </Button>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>

          <Button
            variant={"outline"}
            disabled={
              !ableToSave || usernameIsProfane || saveButtonText === "Saving"
            }
            onClick={() => {
              setSaveButtonText("Saving");
              updateUserHandler();
            }}
            className="h-11 w-[10rem]"
          >
            <AnimatePresence mode={"popLayout"} initial={false}>
              <motion.div
                key={saveButtonText}
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 20 }}
                transition={{
                  duration: 0.25,
                }}
                className="baseFlex h-[2.75rem] w-[10rem] gap-2 !py-6"
              >
                {saveButtonText}
                {saveButtonText === "Save" && <IoSave size={"1.25rem"} />}
                {saveButtonText === "Saving" && (
                  <div
                    className="inline-block size-4 animate-spin rounded-full border-[2px] border-darkGreen border-t-transparent text-darkGreen"
                    role="status"
                    aria-label="loading"
                  >
                    <span className="sr-only">Loading...</span>
                  </div>
                )}
                {saveButtonText === "Saved" && (
                  <svg
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                    className="text-offwhite size-5"
                  >
                    <motion.path
                      initial={{ pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{
                        delay: 0.2,
                        type: "tween",
                        ease: "easeOut",
                        duration: 0.3,
                      }}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 13l4 4L19 7"
                    />
                  </svg>
                )}
              </motion.div>
            </AnimatePresence>
          </Button>
        </div>
      </div>
    </>
  );

  return (
    <AnimatePresence mode="popLayout" initial={false}>
      {customization ? (
        <motion.div
          key={customization.type}
          initial={{ opacity: 0, translateX: "100%" }}
          animate={{ opacity: 1, translateX: "0%" }}
          exit={{ opacity: 0, translateX: "100%" }}
          transition={paneTransition}
          className="flex w-full flex-col items-center bg-white pb-4"
        >
          <div className="baseFlex sticky top-0 z-10 h-10 w-full bg-white">
            <Button
              ref={pickerBackButton}
              variant="text"
              className="!absolute left-2 gap-2 !p-0 text-darkGreen"
              onClick={() => setCustomization(null)}
            >
              <IoIosArrowForward size="1rem" className="rotate-180" />
              Back
            </Button>
            <h2 className="font-semibold">{customization.label}</h2>
          </div>
          <div
            data-base-ui-swipe-ignore=""
            className="flex w-full flex-col items-center"
          >
            <PlayerCustomizationPicker
              type={customization.type}
              localPlayerMetadata={localPlayerMetadata}
              setLocalPlayerMetadata={setLocalPlayerMetadata}
              setLocalPlayerSettings={setLocalPlayerSettings}
              forDrawer
            />
          </div>
        </motion.div>
      ) : (
        <motion.div
          key="settings"
          initial={{ opacity: 0, translateX: "-100%" }}
          animate={{ opacity: 1, translateX: "0%" }}
          exit={{ opacity: 0, translateX: "-100%" }}
          transition={paneTransition}
          className="relative w-full bg-white"
        >
          {settingsPane}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const rowNames = [
  "Total Squeaks",
  "Average cards left in Squeak pile",
  "Average rank per round",
  "Highest score per round",
  "Total games played",
];

interface IFilteredStats {
  squeaks: number;
  avgPlace: number;
  avgLeftInSqueak: number;
  highestScore: number;
  totalGamesPlayed: number;
}

interface ISheetStatistics {
  setRenderedView: React.Dispatch<
    React.SetStateAction<AllViewLabels | undefined>
  >;
}

function SheetStatistics({ setRenderedView }: ISheetStatistics) {
  const userID = useUserIDContext();

  const { data: userStats } = api.stats.getStatsByID.useQuery(userID);

  const [filteredStats, setFilteredStats] = useState<IFilteredStats>();

  useEffect(() => {
    if (userStats && filteredStats === undefined) {
      const filteredStats: IFilteredStats = {
        squeaks: userStats.squeaks,
        avgPlace: userStats.averageFinishingPlace,
        avgLeftInSqueak: userStats.averageLeftInSqueak,
        highestScore: userStats.highestScore,
        totalGamesPlayed: userStats.totalGamesPlayed,
      };

      setTimeout(() => {
        setFilteredStats(filteredStats);
      }, 1000);
    }
  }, [userStats, filteredStats]);

  return (
    <>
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

      <p className="mt-11 text-lg font-medium underline underline-offset-2">
        Statistics
      </p>

      <div className="baseVertFlex m-4 mt-8 gap-3 rounded-md border-2 border-darkGreen p-4">
        {rowNames.map((rowName, index) => (
          <Fragment key={index}>
            <div key={index} className="baseFlex w-full !justify-between gap-8">
              <div className="font-semibold">{rowName}</div>

              <div className="w-16 text-right">
                <AnimatePresence mode="wait">
                  {filteredStats ? (
                    <motion.div
                      key={`filteredStats${rowName}`}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="font-semibold"
                    >
                      {Object.values(filteredStats)[index]}
                    </motion.div>
                  ) : (
                    <motion.div
                      key={`loadingSpinner${rowName}`}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      className="inline-block size-4 animate-spin rounded-full border-[2px] border-darkGreen border-t-transparent text-darkGreen"
                      role="status"
                      aria-label="loading"
                    >
                      <span className="sr-only">Loading...</span>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            <div className="h-[1px] w-full bg-darkGreen/70 last:hidden"></div>
          </Fragment>
        ))}
      </div>
    </>
  );
}

interface IWhilePlayingSheet {
  setShowSettingsSheet: React.Dispatch<React.SetStateAction<boolean>>;
  leaveRoom: () => void;
  showVotingOptionButtons: boolean;
  setShowVotingOptionButtons: React.Dispatch<React.SetStateAction<boolean>>;
}

function WhilePlayingSheet({
  setShowSettingsSheet,
  leaveRoom,
  showVotingOptionButtons,
  setShowVotingOptionButtons,
}: IWhilePlayingSheet) {
  const { playerMetadata, roomConfig, gameData, playerPing } =
    useRoomStoreFields((state) => ({
      playerMetadata: state.playerMetadata,
      roomConfig: state.roomConfig,
      gameData: state.gameData,
      playerPing: state.playerPing,
    }));

  const [showTutorialDialog, setShowTutorialDialog] = useState(false);

  return (
    <div className="baseVertFlex w-full">
      <div className="baseFlex absolute top-1.5 left-[9px] z-[500] gap-2 text-xs text-darkGreen">
        {playerPing === null && <TbAntennaBarsOff className="size-5" />}

        {playerPing !== null && playerPing < 50 && (
          <TbAntennaBars5 className="size-5" />
        )}

        {playerPing !== null && playerPing >= 50 && playerPing < 150 && (
          <TbAntennaBars4 className="size-5" />
        )}

        {playerPing !== null && playerPing >= 150 && playerPing < 300 && (
          <TbAntennaBars3 className="size-5" />
        )}

        {playerPing !== null && playerPing >= 300 && (
          <TbAntennaBars2 className="size-5" />
        )}

        <p>{playerPing === null ? "Offline" : `${playerPing} ms`}</p>
      </div>

      <div className="baseVertFlex w-full !items-start gap-2 px-2 py-4">
        <Label className="baseFlex gap-2 pl-1 text-base">
          <MdHowToVote className="size-5" />
          Voting
        </Label>
        <VotingDialog
          showVotingOptionButtons={showVotingOptionButtons}
          setShowVotingOptionButtons={setShowVotingOptionButtons}
          setShowSettingsSheet={setShowSettingsSheet}
          forMobile
          forSheet
        />
      </div>

      <Accordion className="w-full">
        <AccordionItem value="item-1" className="text-darkGreen">
          <AccordionTrigger className="border-t border-darkGreen/20">
            <span className="flex items-center gap-2">
              <FaUsers aria-hidden="true" className="size-5" />
              Players
            </span>
          </AccordionTrigger>
          <AccordionContent className="baseFlex w-full">
            <div
              style={{
                gridTemplateRows: "auto",
              }}
              className="grid w-full max-w-sm grid-cols-2 items-start justify-start py-4 text-darkGreen"
            >
              {Object.keys(playerMetadata)?.map((playerID) => (
                <div className="relative" key={playerID}>
                  <div
                    style={{
                      opacity: gameData.playerIDsThatLeftMidgame.includes(
                        playerID,
                      )
                        ? 0.25
                        : 1,
                    }}
                  >
                    <PlayerIcon
                      avatarPath={
                        playerMetadata[playerID]?.avatarPath ||
                        "/avatars/rabbit.svg"
                      }
                      borderColor={
                        playerMetadata[playerID]?.color ||
                        "oklch(64.02% 0.171 15.38)"
                      }
                      playerID={playerID}
                      playerIsHost={playerID === roomConfig.hostUserID}
                      showAddFriendButton={false}
                      size={"3rem"}
                      playerMetadata={playerMetadata[playerID]}
                      forWhilePlayingSheet
                    />
                  </div>

                  {gameData.playerIDsThatLeftMidgame.includes(playerID) && (
                    <DisconnectIcon
                      darkGreenStroke
                      className="absolute top-[27%] left-1/2 size-8 -translate-x-1/2 -translate-y-1/2"
                    />
                  )}
                </div>
              ))}
            </div>
          </AccordionContent>
        </AccordionItem>
      </Accordion>

      <div className="baseFlex w-full gap-8 border-t-[1px] border-darkGreen px-2 py-4">
        <Dialog
          open={showTutorialDialog}
          onOpenChange={(isOpen) => setShowTutorialDialog(isOpen)}
        >
          <DialogTrigger
            render={
              <Button
                variant={"outline"}
                onClick={() => setShowTutorialDialog(true)}
                className="baseFlex z-[500] gap-1"
              >
                <MdQuestionMark size={"1.35rem"} />
                Rules
              </Button>
            }
          />

          <TutorialDialog setShowDialog={setShowTutorialDialog} />
        </Dialog>

        <AlertDialog>
          <AlertDialogTrigger
            render={
              <Button variant="destructive" className="gap-2">
                <TbDoorExit size={"1.5rem"} />
                Leave game
              </Button>
            }
          />
          <AlertDialogContent>
            <AlertDialogHeader className="baseFlex w-full">
              <AlertDialogTitle className="w-64 sm:w-auto">
                Are you sure you want to leave the game?
              </AlertDialogTitle>
            </AlertDialogHeader>
            <AlertDialogFooter className="baseFlex mt-4 !flex-row gap-8">
              <AlertDialogCancel
                render={
                  <Button variant={"secondary"} className="m-0 w-24">
                    Cancel
                  </Button>
                }
              />
              <AlertDialogAction
                render={
                  <Button
                    variant={"destructive"}
                    className="m-0 w-24"
                    onClick={() => {
                      setShowSettingsSheet(false);
                      leaveRoom();
                    }}
                  >
                    Confirm
                  </Button>
                }
              />
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}
