import { useState, useEffect } from "react";
import { useAuth } from "@clerk/nextjs";
import cryptoRandomString from "crypto-random-string";
import { api } from "~/utils/api";
import { socket } from "~/lib/socket";
import { useUserIDContext } from "../../context/UserIDContext";
import { useRoomStoreFields } from "../../context/RoomContext";
import {
  type IRoomPlayersMetadata,
  type IGameMetadata,
  type IRoomPlayer,
} from "~/types/socket";
import { IoSettingsSharp } from "react-icons/io5";
import { FaRobot } from "react-icons/fa6";
import PlayerName from "~/components/playerIcons/PlayerName";
import { FaUsers } from "react-icons/fa";
import { Dialog, DialogTrigger } from "~/components/ui/dialog";
import PlayerIcon from "~/components/playerIcons/PlayerIcon";
import Radio from "~/components/ui/Radio";
import { MdCopyAll, MdQuestionMark } from "react-icons/md";
import { IoHome } from "react-icons/io5";
import { BiArrowBack } from "react-icons/bi";
import AnimatedNumbers from "~/components/ui/AnimatedNumbers";
import { AnimatePresence, motion } from "framer-motion";
import { Input } from "~/components/ui/input";
import {
  RegExpMatcher,
  englishDataset,
  englishRecommendedTransformers,
} from "obscenity";
import useLeaveRoom from "../../hooks/useLeaveRoom";
import PlayerCustomizationPopover from "~/components/popovers/PlayerCustomizationPopover";
import PlayerCustomizationPreview from "~/components/playerIcons/PlayerCustomizationPreview";
import PlayerCustomizationDrawer from "~/components/drawers/PlayerCustomizationDrawer";
import { Label } from "~/components/ui/label";
import { Button } from "~/components/ui/button";
import { useRouter } from "next/router";
import { avatarPaths } from "~/utils/avatarPaths";
import { oklchToDeckHueRotations } from "~/utils/oklchToDeckHueRotations";
import { cardBackVariants } from "~/utils/playerMetadataDefaults";
import TutorialDialog from "~/components/dialogs/TutorialDialog";
import {
  MAX_ROOM_PLAYERS,
  MIN_ROOM_PLAYERS,
  type IRoomConfig,
} from "~/types/room";

const obscenityMatcher = new RegExpMatcher({
  ...englishDataset.build(),
  ...englishRecommendedTransformers,
});

const botNames = [
  "Bot Eric",
  "Bot John",
  "Bot Tyrus",
  "Bot Antonio",
  "Bot Galvin",
  "Bot Owen",
  "Bot Alex",
  "Bot Ritz",
  "Bot George",
  "Bot Michael",
  "Bot Andrew",
  "Bot Gilbert",
  "Bot Anthony",
  "Bot Amber",
  "Bot Nathan",
  "Bot Joey",
  "Bot Jackie",
  "Bot Cole",
  "Bot Justin",
  "Bot Jacqueline",
  "Bot Aiden",
  "Bot Kevin",
  "Bot Lili",
  "Bot Lilly",
];

const roomStepperClassName =
  "baseFlex w-full gap-4 sm:!justify-between sm:gap-2 sm:px-4";
const roomStepperValueClassName = "w-8 shrink-0 text-center tabular-nums";

function CreateRoom() {
  const { isSignedIn } = useAuth();
  const { push } = useRouter();

  const userID = useUserIDContext();

  const {
    roomConfig,
    setRoomConfig,
    playerMetadata,
    setPlayerMetadata,
    connectedToRoom,
    setConnectedToRoom,
    friendData,
    setGameData,
    viewportLabel,
  } = useRoomStoreFields((state) => ({
    roomConfig: state.roomConfig,
    setRoomConfig: state.setRoomConfig,
    playerMetadata: state.playerMetadata,
    setPlayerMetadata: state.setPlayerMetadata,
    connectedToRoom: state.connectedToRoom,
    setConnectedToRoom: state.setConnectedToRoom,
    friendData: state.friendData,
    setGameData: state.setGameData,
    viewportLabel: state.viewportLabel,
  }));

  const leaveRoom = useLeaveRoom({
    routeToNavigateTo: connectedToRoom ? "/create" : "/",
  });

  const { data: authenticatedUsers } = api.users.getUsersFromIDList.useQuery(
    Object.keys(playerMetadata),
    {
      enabled: Object.keys(playerMetadata).length > 0,
    },
  );

  const [configAndMetadataInitialized, setConfigAndMetadataInitialized] =
    useState<boolean>(false);
  const [focusedInInput, setFocusedInInput] = useState<boolean>(false);
  const [usernameIsProfane, setUsernameIsProfane] = useState<boolean>(false);
  const [showExitRoomSpinner, setShowExitRoomSpinner] =
    useState<boolean>(false);
  const [createButtonText, setCreateButtonText] = useState<string>("Create");
  const [startGameButtonText, setStartGameButtonText] =
    useState<string>("Start game");
  const [hoveringOnStartGameButton, setHoveringOnStartGameButton] =
    useState<boolean>(false);
  const [copyRoomCodeButtonText, setCopyRoomCodeButtonText] =
    useState<string>("Copy");

  const [startRoundCountdownValue, setStartRoundCountdownValue] =
    useState<number>(3);
  const [showCountdown, setShowCountdown] = useState<boolean>(false);
  const [showTutorialDialog, setShowTutorialDialog] = useState(false);

  // needs !connectedToRoom for when player inherits ownership of room after prev
  // host leaves, otherwise this effect would be overwriting the current room config
  useEffect(() => {
    if (!configAndMetadataInitialized && userID && !connectedToRoom) {
      setConfigAndMetadataInitialized(true);

      setRoomConfig({
        ...roomConfig,
        code: cryptoRandomString({ length: 6, type: "numeric" }),
        playerIDsInRoom: [userID],
        hostUsername: playerMetadata[userID]?.username ?? "",
        hostUserID: userID,
      });
    }
  }, [
    configAndMetadataInitialized,
    userID,
    connectedToRoom,
    playerMetadata,
    roomConfig,
    setRoomConfig,
  ]);

  useEffect(() => {
    function handleRoomWasCreated({
      roomConfig,
      playerMetadata,
    }: {
      roomConfig: IRoomConfig;
      playerMetadata: IRoomPlayersMetadata;
    }) {
      setConnectedToRoom(true);
      setRoomConfig(roomConfig);
      setPlayerMetadata(playerMetadata);

      if (isSignedIn) {
        socket.emit("modifyFriendData", {
          action: "createRoom",
          initiatorID: userID,
          roomCode: roomConfig.code,
          currentRoomIsPublic: roomConfig.isPublic,
        });
      }
    }

    function handlePlayerMetadataUpdated(newUsers: IRoomPlayersMetadata) {
      setPlayerMetadata(newUsers);
    }

    function handleRoomConfigUpdated(roomConfig: IRoomConfig) {
      setRoomConfig(roomConfig);
    }

    function handleNavigateToPlayScreen({
      gameData,
      roomConfig,
    }: {
      gameData: IGameMetadata;
      roomConfig: IRoomConfig;
    }) {
      push(`/game/${roomConfig.code}`);
      setGameData(gameData);
      setRoomConfig(roomConfig);
    }

    function handleStartRoundCountdown() {
      setShowCountdown(true);

      setTimeout(() => {
        setStartRoundCountdownValue(3);

        setTimeout(() => {
          setStartRoundCountdownValue(2);

          setTimeout(() => {
            setStartRoundCountdownValue(1);

            setTimeout(() => {
              socket.emit("startGame", {
                roomCode: roomConfig.code,
                firstRound: true,
              });
            }, 500);
          }, 1000);
        }, 1000);
      }, 500);
    }

    socket.on("roomWasCreated", handleRoomWasCreated);
    socket.on("playerMetadataUpdated", handlePlayerMetadataUpdated);
    socket.on("roomConfigUpdated", handleRoomConfigUpdated);
    socket.on("navigateToPlayScreen", handleNavigateToPlayScreen);
    socket.on("startRoundCountdown", handleStartRoundCountdown);

    return () => {
      socket.off("roomWasCreated", handleRoomWasCreated);
      socket.off("playerMetadataUpdated", handlePlayerMetadataUpdated);
      socket.off("roomConfigUpdated", handleRoomConfigUpdated);
      socket.off("navigateToPlayScreen", handleNavigateToPlayScreen);
      socket.off("startRoundCountdown", handleStartRoundCountdown);
    };
  }, [
    setConnectedToRoom,
    setGameData,
    setPlayerMetadata,
    setRoomConfig,
    push,
    roomConfig.code,
    isSignedIn,
    userID,
  ]);

  function createRoom() {
    if (roomConfig && userID) {
      setTimeout(() => {
        socket.emit("createRoom", roomConfig, playerMetadata[userID]);
      }, 1000);
    }
  }

  function updateRoomConfig(key: string, value: any) {
    setRoomConfig({ ...roomConfig, [key]: value });
    if (connectedToRoom) {
      socket.emit("updateRoomConfig", {
        ...roomConfig,
        [key]: value,
      });
    }
  }

  // dislike this effect, there should 100% be a better approach than this...
  // fyi: only ever happens when user is logged in, and their playerMetadata info isn't present
  // on init load of /create. Otherwise user typing username in input field will update everything
  // as expected. timeout is necessary because otherwise it's just a race condition between this setting
  // roomConfig and the initial setting of roomConfig in the useEffect above
  useEffect(() => {
    if (
      userID &&
      playerMetadata[userID] &&
      roomConfig.code &&
      playerMetadata[userID].username !== roomConfig.hostUsername
    ) {
      setTimeout(
        () => {
          setRoomConfig({
            ...roomConfig,
            hostUsername: playerMetadata[userID]!.username,
          });
          if (connectedToRoom) {
            socket.emit("updateRoomConfig", {
              ...roomConfig,
              hostUsername: playerMetadata[userID]!.username,
            });
          }
        },
        roomConfig.code ? 0 : 1500,
      );
    }
  }, [userID, playerMetadata, roomConfig, connectedToRoom, setRoomConfig]);

  function getNewBotMetadata() {
    let randomBotName = "";
    do {
      randomBotName = botNames[
        Math.floor(Math.random() * botNames.length)
      ] as string;
    } while (
      Object.values(playerMetadata).findIndex(
        (player) => player?.username === randomBotName,
      ) !== -1
    );

    const randomAvatarPath =
      avatarPaths[Math.floor(Math.random() * avatarPaths.length)];

    const oklchToDeckArray = Object.entries(oklchToDeckHueRotations);
    const [randomColor, randomDeckHueRotation] = oklchToDeckArray[
      Math.floor(Math.random() * oklchToDeckArray.length)
    ] as [string, number];

    const randomCardBackVariant =
      cardBackVariants[Math.floor(Math.random() * cardBackVariants.length)];

    return {
      username: randomBotName,
      avatarPath: randomAvatarPath,
      color: randomColor,
      cardBackVariant: randomCardBackVariant,
      deckHueRotation: randomDeckHueRotation,
      botDifficulty: "Medium",
    } as IRoomPlayer;
  }

  return (
    <motion.div
      key={"createRoom"}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
      className="baseVertFlex relative min-h-[100dvh] !justify-start pb-16 tablet:!justify-center tablet:pt-16"
    >
      <div className="baseVertFlex relative gap-8">
        <div className="baseFlex sticky top-0 left-0 z-[105] w-screen !justify-start gap-4 border-b-2 border-white bg-gradient-to-br from-green-800 to-green-850 p-2 shadow-lg tablet:relative tablet:w-full tablet:bg-none tablet:shadow-none">
          <Button
            variant={"secondary"}
            disabled={showExitRoomSpinner}
            aria-label={connectedToRoom ? "Leave room" : "Home"}
            className="size-9 shrink-0"
            onClick={() => {
              if (connectedToRoom) setShowExitRoomSpinner(true);

              setTimeout(
                () => {
                  leaveRoom();

                  // don't bother resetting these states if returning to
                  // the homepage
                  if (connectedToRoom) {
                    setShowExitRoomSpinner(false);
                    setConfigAndMetadataInitialized(false);
                    setShowCountdown(false);
                    setCreateButtonText("Create");
                    setStartGameButtonText("Start game");
                    setStartRoundCountdownValue(3);
                  }
                },
                connectedToRoom ? 500 : 0,
              );
            }}
          >
            <AnimatePresence mode={"popLayout"} initial={false}>
              {showExitRoomSpinner ? (
                <motion.div
                  key={"exitRoomSpinner"}
                  initial={{ opacity: 0, y: -20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: 20 }}
                  transition={{ duration: 0.25 }}
                  className="baseFlex"
                >
                  <div
                    className="inline-block size-[14px] animate-spin rounded-full border-[2px] border-lightGreen/25 border-t-transparent text-lightGreen"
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
                  {connectedToRoom ? (
                    <BiArrowBack className="size-5" />
                  ) : (
                    <IoHome className="size-5" />
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </Button>

          <div
            style={{
              filter: "drop-shadow(2px 3px 2px rgba(0, 0, 0, 0.2))",
            }}
            className="mr-6 min-w-0 truncate text-xl font-medium text-lightGreen tablet:mr-0"
          >
            {connectedToRoom ? (
              <>
                <PlayerName player={playerMetadata[roomConfig.hostUserID]} />
                {"'s room"}
              </>
            ) : (
              "Create room"
            )}
          </div>

          <Dialog
            open={showTutorialDialog}
            onOpenChange={(isOpen) => setShowTutorialDialog(isOpen)}
          >
            <DialogTrigger
              render={
                <Button
                  variant={"text"}
                  aria-label="How to play"
                  includeMouseEvents
                  onClick={() => setShowTutorialDialog(true)}
                  className="baseFlex z-[500] ml-auto size-9 shrink-0 !p-0 tablet:hidden"
                >
                  <MdQuestionMark className="size-5" />
                </Button>
              }
            />

            <TutorialDialog setShowDialog={setShowTutorialDialog} />
          </Dialog>
        </div>

        {!connectedToRoom && (
          <div className="baseVertFlex gap-4 rounded-md border-2 border-white bg-gradient-to-br from-green-800 to-green-850 p-4">
            <div className="baseFlex gap-2">
              <Label htmlFor="create-player-name" className="text-lightGreen">
                Name
              </Label>
              <div className="relative">
                <Input
                  id="create-player-name"
                  type="text"
                  autoComplete="off"
                  placeholder="Your name here..."
                  maxLength={16}
                  onFocus={() => setFocusedInInput(true)}
                  onBlur={() => setFocusedInInput(false)}
                  onChange={(e) => {
                    setUsernameIsProfane(
                      obscenityMatcher.hasMatch(e.target.value),
                    );

                    if (!isSignedIn) {
                      localStorage.setItem("squeak-username", e.target.value);
                    }

                    setPlayerMetadata({
                      ...playerMetadata,
                      [userID]: {
                        ...playerMetadata[userID],
                        username: e.target.value,
                      } as IRoomPlayer,
                    });

                    updateRoomConfig("hostUsername", e.target.value);
                  }}
                  value={playerMetadata[userID]?.username || ""}
                />
                <div
                  style={{
                    opacity:
                      focusedInInput ||
                      playerMetadata[userID]?.username?.length === 0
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
                      key={"createRoomProfanityWarning"}
                      initial={{ opacity: 0 }}
                      animate={{ opacity: 1 }}
                      exit={{ opacity: 0 }}
                      transition={{ duration: 0.15 }}
                      className="baseVertFlex absolute top-11 -right-2 z-[200] rounded-md border-2 border-[hsl(0,84%,60%)] bg-gradient-to-br from-red-50 to-red-100 px-4 py-2 text-sm whitespace-nowrap text-[hsl(0,84%,40%)] shadow-md tablet:top-0 tablet:right-[-255px]"
                    >
                      <div>Name not allowed,</div>
                      <div className="text-center">
                        please choose another one
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            </div>

            {viewportLabel === "tablet" || viewportLabel === "desktop" ? (
              <div className="baseFlex gap-12 text-lightGreen">
                <div className="baseVertFlex gap-2">
                  <PlayerCustomizationPopover type={"avatar"} />
                  <p className="mt-[0.3rem]">Avatar</p>
                </div>
                <div className="baseVertFlex gap-2">
                  <PlayerCustomizationPopover type={"front"} />
                  <p>Front</p>
                </div>
                <div className="baseVertFlex gap-2">
                  <PlayerCustomizationPopover type={"back"} />
                  <p>Back</p>
                </div>
              </div>
            ) : (
              <div className="baseVertFlex gap-4">
                <div className="baseFlex gap-12">
                  <div className="baseVertFlex gap-[15px]">
                    <PlayerCustomizationPreview
                      renderedView={"avatar"}
                      forCreateAndJoin
                    />
                  </div>
                  <div className="baseVertFlex gap-2">
                    <PlayerCustomizationPreview
                      renderedView={"front"}
                      forCreateAndJoin
                    />
                  </div>
                  <div className="baseVertFlex gap-2">
                    <PlayerCustomizationPreview
                      renderedView={"back"}
                      forCreateAndJoin
                    />
                  </div>
                </div>
                <PlayerCustomizationDrawer />
              </div>
            )}
          </div>
        )}

        <fieldset className="w-[350px] rounded-md border-2 border-white p-2 sm:min-w-[450px] sm:p-4">
          <legend className="baseFlex gap-2 pr-4 pl-4 text-left text-lg text-lightGreen">
            <IoSettingsSharp size={"1.25rem"} />
            Room settings
          </legend>

          <div className="grid grid-cols-[0.42fr_0.58fr] grid-rows-4 items-center gap-y-4 p-1 text-lightGreen sm:grid-cols-2 sm:p-2">
            <Label>Points to win:</Label>
            <div className={roomStepperClassName}>
              <Button
                variant={"secondary"}
                disabled={roomConfig.pointsToWin <= 25}
                onClick={() =>
                  updateRoomConfig("pointsToWin", roomConfig.pointsToWin - 25)
                }
                className="size-12"
              >
                -25
              </Button>

              <div className={roomStepperValueClassName}>
                {roomConfig.pointsToWin}
              </div>

              <Button
                variant={"secondary"}
                disabled={roomConfig.pointsToWin >= 300}
                onClick={() =>
                  updateRoomConfig("pointsToWin", roomConfig.pointsToWin + 25)
                }
                className="size-12"
              >
                +25
              </Button>
            </div>

            <Label htmlFor="lobby-player-limit">Players:</Label>
            <div className={roomStepperClassName}>
              <Button
                type="button"
                variant="secondary"
                aria-label="Decrease player limit"
                disabled={
                  roomConfig.maxPlayers <=
                  Math.max(MIN_ROOM_PLAYERS, roomConfig.playersInRoom)
                }
                onClick={() =>
                  updateRoomConfig("maxPlayers", roomConfig.maxPlayers - 1)
                }
                className="size-12"
              >
                -1
              </Button>
              <output
                id="lobby-player-limit"
                className={roomStepperValueClassName}
              >
                {roomConfig.maxPlayers}/{MAX_ROOM_PLAYERS}
              </output>
              <Button
                type="button"
                variant="secondary"
                aria-label="Increase player limit"
                disabled={roomConfig.maxPlayers >= MAX_ROOM_PLAYERS}
                onClick={() =>
                  updateRoomConfig("maxPlayers", roomConfig.maxPlayers + 1)
                }
                className="size-12"
              >
                +1
              </Button>
            </div>

            <Label>Room visibility:</Label>
            <Radio
              values={["Public", "Private"]}
              currentValueIndex={["Public", "Private"].indexOf(
                roomConfig.isPublic ? "Public" : "Private",
              )}
              onClickFunctions={[
                () => updateRoomConfig("isPublic", true),
                () => updateRoomConfig("isPublic", false),
              ]}
            />

            <Label>Room code:</Label>
            <div className="baseFlex gap-2 sm:gap-4">
              <div className="text-lightGreen">{roomConfig.code}</div>

              <Button
                variant={"secondary"}
                disabled={copyRoomCodeButtonText !== "Copy"}
                onClick={() => {
                  setCopyRoomCodeButtonText("Copied");
                  navigator.clipboard.writeText(
                    `${process.env.NEXT_PUBLIC_DOMAIN_URL}/join/${roomConfig.code}`,
                  );
                  setTimeout(() => setCopyRoomCodeButtonText("Copy"), 1750);
                }}
              >
                <AnimatePresence mode={"popLayout"} initial={false}>
                  <motion.div
                    key={copyRoomCodeButtonText}
                    initial={{ opacity: 0, y: -20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: 20 }}
                    transition={{
                      duration: 0.25,
                    }}
                    className="baseFlex h-12 w-[7rem] gap-2 text-sm"
                  >
                    {copyRoomCodeButtonText}
                    {copyRoomCodeButtonText === "Copy" && (
                      <MdCopyAll size={"1.25rem"} />
                    )}
                    {copyRoomCodeButtonText === "Copied" && (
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
        </fieldset>

        {connectedToRoom ? (
          <div className="baseVertFlex gap-8 pt-4 text-lightGreen">
            <fieldset className="w-[350px] rounded-md border-2 border-white p-4 sm:w-auto sm:max-w-full">
              <legend className="baseFlex h-7 gap-4 px-2 sm:px-4">
                <div className="baseFlex gap-2 text-lg">
                  <FaUsers size={"1.25rem"} className="ml-1" />
                  Players
                  <div className="tracking-tighter">{`( ${roomConfig.playersInRoom} / ${roomConfig.maxPlayers} )`}</div>
                </div>

                <Button
                  variant={"secondary"}
                  disabled={
                    Object.keys(playerMetadata).length === roomConfig.maxPlayers
                  }
                  onClick={() => {
                    const botID = cryptoRandomString({ length: 16 });

                    socket.emit("joinRoom", {
                      code: roomConfig.code,
                      userID: botID,
                      playerMetadata: getNewBotMetadata(),
                    });
                  }}
                  className="baseFlex gap-2.5 !px-4 text-sm whitespace-nowrap"
                >
                  <FaRobot size={"1.25rem"} />
                  Add Bot
                </Button>
              </legend>
              <div className="baseVertFlex gap-6 p-2">
                <div
                  style={{
                    gridTemplateRows: "auto",
                  }}
                  className="grid w-full grid-cols-2 items-start gap-y-8 sm:grid-cols-4 sm:p-4 sm:pb-0"
                >
                  <AnimatePresence mode="popLayout">
                    {Object.keys(playerMetadata)?.map((playerID) => (
                      <PlayerIcon
                        key={playerID}
                        avatarPath={
                          playerMetadata[playerID]?.avatarPath ||
                          "/avatars/rabbit.svg"
                        }
                        borderColor={
                          playerMetadata[playerID]?.color ||
                          "oklch(64.02% 0.171 15.38)"
                        }
                        playerID={playerID}
                        size={"3rem"}
                        playerIsHost={playerID === roomConfig.hostUserID}
                        showAddFriendButton={
                          isSignedIn &&
                          userID !== playerID &&
                          friendData !== undefined &&
                          friendData.friendIDs.indexOf(playerID) === -1 &&
                          authenticatedUsers
                            ? authenticatedUsers.findIndex(
                                (player) => player.userId === playerID,
                              ) !== -1
                            : false
                        }
                        showRemovePlayerFromRoomButton={userID !== playerID}
                        playerMetadata={playerMetadata[playerID]}
                        showBotDifficulty
                        roomHostIsRendering={true}
                        animatePresence={true}
                      />
                    ))}
                  </AnimatePresence>
                </div>

                <div className="h-[2px] w-full rounded-md bg-white"></div>

                {viewportLabel === "tablet" || viewportLabel === "desktop" ? (
                  <div className="baseFlex gap-12 text-lightGreen">
                    <div className="baseVertFlex gap-2">
                      <PlayerCustomizationPopover type={"avatar"} />
                      <p className="mt-[0.3rem]">Avatar</p>
                    </div>
                    <div className="baseVertFlex gap-2">
                      <PlayerCustomizationPopover type={"front"} />
                      <p>Front</p>
                    </div>
                    <div className="baseVertFlex gap-2">
                      <PlayerCustomizationPopover type={"back"} />
                      <p>Back</p>
                    </div>
                  </div>
                ) : (
                  <div className="baseVertFlex gap-4">
                    <div className="baseFlex gap-12">
                      <div className="baseVertFlex gap-[15px]">
                        <PlayerCustomizationPreview
                          renderedView={"avatar"}
                          forCreateAndJoin
                        />
                      </div>
                      <div className="baseVertFlex gap-2">
                        <PlayerCustomizationPreview
                          renderedView={"front"}
                          forCreateAndJoin
                        />
                      </div>
                      <div className="baseVertFlex gap-2">
                        <PlayerCustomizationPreview
                          renderedView={"back"}
                          forCreateAndJoin
                        />
                      </div>
                    </div>
                    <PlayerCustomizationDrawer />
                  </div>
                )}
              </div>
            </fieldset>

            <AnimatePresence mode="wait">
              {!showCountdown ? (
                <motion.div
                  key={"waitingForHostToStart"}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.5 }}
                  onPointerEnter={() => {
                    if (roomConfig.playersInRoom < 2) return;
                    setHoveringOnStartGameButton(true);
                  }}
                  onPointerLeave={() => {
                    setHoveringOnStartGameButton(false);
                  }}
                  onPointerCancel={() => {
                    setHoveringOnStartGameButton(false);
                  }}
                  className="baseFlex"
                >
                  <Button
                    disabled={roomConfig.playersInRoom < 2}
                    onClick={() => {
                      setStartGameButtonText("Loading");
                      socket.emit("broadcastRoomActionCountdown", {
                        code: roomConfig.code,
                        hostUserID: userID,
                        type: "startRound",
                      });
                    }}
                    className="h-11 w-[14rem] font-medium"
                  >
                    <AnimatePresence mode={"popLayout"} initial={false}>
                      <motion.div
                        key={startGameButtonText}
                        initial={{ opacity: 0, y: -20 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: 20 }}
                        transition={{
                          duration: 0.25,
                        }}
                        className="baseFlex h-11 w-[14rem] gap-2"
                      >
                        {startGameButtonText}
                        {startGameButtonText === "Start game" && (
                          <BiArrowBack
                            className={`relative size-4 scale-x-flip transition-all ${hoveringOnStartGameButton ? "translate-x-1" : ""}`}
                          />
                        )}
                        {startGameButtonText === "Loading" && (
                          <div
                            className="ml-1 inline-block size-4 animate-spin rounded-full border-[2px] border-darkGreen border-t-transparent text-darkGreen"
                            role="status"
                            aria-label="loading"
                          >
                            <span className="sr-only">Loading...</span>
                          </div>
                        )}
                      </motion.div>
                    </AnimatePresence>
                  </Button>
                </motion.div>
              ) : (
                <motion.div
                  key={"startRoundCountdown"}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.5 }}
                  className="baseFlex h-11 gap-2"
                >
                  Game starting in{" "}
                  <AnimatedNumbers
                    value={startRoundCountdownValue}
                    fontSize={16}
                    padding={2}
                  />
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        ) : (
          <Button
            disabled={
              createButtonText !== "Create" ||
              playerMetadata[userID]?.username.length === 0 ||
              usernameIsProfane
            }
            onClick={() => {
              setCreateButtonText("Creating");
              createRoom();
            }}
            className="h-12 w-[12rem]"
          >
            <AnimatePresence mode={"popLayout"} initial={false}>
              <motion.div
                key={createButtonText}
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 20 }}
                transition={{
                  duration: 0.25,
                }}
                className="baseFlex h-12 w-[12rem] gap-4 text-[1.05rem] font-medium"
              >
                {createButtonText}
                {createButtonText === "Creating" && (
                  <div
                    className="inline-block size-4 animate-spin rounded-full border-[2px] border-darkGreen border-t-transparent text-darkGreen"
                    role="status"
                    aria-label="loading"
                  >
                    <span className="sr-only">Loading...</span>
                  </div>
                )}
              </motion.div>
            </AnimatePresence>
          </Button>
        )}
      </div>
    </motion.div>
  );
}

export default CreateRoom;
