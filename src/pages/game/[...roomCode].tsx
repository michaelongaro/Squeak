import { useState, useEffect, useCallback, useMemo } from "react";
import { socket } from "~/lib/socket";
import Board from "~/components/Play/Board";
import PlayerCardContainer from "~/components/Play/PlayerCardContainer";
import OtherPlayersCardContainers from "~/components/Play/OtherPlayersCardContainers";
import SqueakPulse from "~/components/Play/SqueakPulse";
import Scoreboard from "~/components/dialogs/Scoreboard/Scoreboard";
import ShufflingCountdownDialog from "~/components/dialogs/ShufflingCountdownDialog";
import useStartAnotherRoundHandler from "../../hooks/useStartAnotherRoundHandler";
import useReturnToRoomHandler from "../../hooks/useReturnToRoomHandler";
import { AnimatePresence, motion } from "framer-motion";
import { useUserIDContext } from "../../context/UserIDContext";
import { useRoomStore, useRoomStoreFields } from "../../context/RoomContext";
import useResetDeckFromCardDraw from "../../hooks/useResetDeckFromCardDraw";
import useScoreboardData from "../../hooks/useScoreboardData";
import BoardPlays from "~/components/Play/BoardPlays";
import classes from "~/components/Play/Play.module.css";
import useSharedBoardUpdates from "../../hooks/useSharedBoardUpdates";
import MobileVotingPreview from "~/components/dialogs/MobileVotingPreview";
import { type Room } from "~/generated/browser";
import { useRouter } from "next/router";
import { useAuth } from "@clerk/nextjs";
import { api } from "~/utils/api";
import { Dialog } from "~/components/ui/dialog";
import UnableToJoinRoom from "~/components/Play/UnableToJoinRoom";
import {
  Tooltip,
  TooltipProvider,
  TooltipContent,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import {
  TbAntennaBarsOff,
  TbAntennaBars2,
  TbAntennaBars3,
  TbAntennaBars4,
  TbAntennaBars5,
} from "react-icons/tb";
import useRotatePlayerDecks from "~/hooks/useRotatePlayerDecks";
import { VISIBLE_OPPONENT_SEATS } from "~/types/room";

function Play() {
  const { isLoaded } = useAuth();
  const userID = useUserIDContext();
  const { query } = useRouter();

  const roomCode = query?.roomCode?.[0];

  const {
    roomConfig,
    gameData,
    playerMetadata,
    setGameData,
    showScoreboard,
    setShowShufflingCountdown,
    showShufflingCountdown,
    voteType,
    showVotingDialog,
    setShowVotingDialog,
    connectedToRoom,
    viewportLabel,
    setShowScoreboard,
    setPlayerPing,
  } = useRoomStoreFields((state) => ({
    roomConfig: state.roomConfig,
    gameData: state.gameData,
    playerMetadata: state.playerMetadata,
    setGameData: state.setGameData,
    showScoreboard: state.showScoreboard,
    setShowShufflingCountdown: state.setShowShufflingCountdown,
    showShufflingCountdown: state.showShufflingCountdown,
    voteType: state.voteType,
    showVotingDialog: state.showVotingDialog,
    setShowVotingDialog: state.setShowVotingDialog,
    connectedToRoom: state.connectedToRoom,
    viewportLabel: state.viewportLabel,
    setShowScoreboard: state.setShowScoreboard,
    setPlayerPing: state.setPlayerPing,
  }));

  const { data: roomResult } = api.rooms.findRoomByCode.useQuery(
    {
      roomCode: roomCode ?? "",
      playerID: userID,
    },
    {
      enabled: Boolean(roomCode && typeof roomCode === "string" && userID),
    },
  );

  const [room, setRoom] = useState<Room | null>(null);
  const [initialEffectRan, setInitialEffectRan] = useState(false);

  useEffect(() => {
    if (roomResult && typeof roomResult === "object") {
      setRoom(roomResult);
    } else {
      if (roomResult === "Room not found.") {
        setShowRoomNotFoundDialog(true);
      } else if (roomResult === "Room is full.") {
        setShowRoomIsFullDialog(true);
      } else if (roomResult === "Game has already started.") {
        setShowGameAlreadyStartedDialog(true);
      }
    }
  }, [roomResult]);

  // dynamic initialization flow state
  const [
    dynamicInitializationFlowStarted,
    setDynamicInitializationFlowStarted,
  ] = useState(false);
  const [showRoomNotFoundDialog, setShowRoomNotFoundDialog] = useState(false);
  const [showRoomIsFullDialog, setShowRoomIsFullDialog] = useState(false);
  const [showGameAlreadyStartedDialog, setShowGameAlreadyStartedDialog] =
    useState(false);

  const { clearRoundCards, roundCardPhase } = useStartAnotherRoundHandler();
  useReturnToRoomHandler();
  useResetDeckFromCardDraw();
  useRotatePlayerDecks();
  useScoreboardData();
  useSharedBoardUpdates();

  const dynamicallyHandleInitializationFlow = useCallback(() => {
    // player was a part of the room already, rejoining.
    if (room && room.playerIDsInRoom.includes(userID) && !connectedToRoom) {
      socket.emit("rejoinRoom", {
        userID,
        code: room.code,
      });
    }
  }, [connectedToRoom, room, userID]);

  useEffect(() => {
    if (
      dynamicInitializationFlowStarted ||
      !isLoaded ||
      !userID ||
      !playerMetadata[userID] ||
      !room ||
      connectedToRoom
    )
      return;

    setDynamicInitializationFlowStarted(true);

    dynamicallyHandleInitializationFlow();
  }, [
    dynamicInitializationFlowStarted,
    dynamicallyHandleInitializationFlow,
    room,
    userID,
    isLoaded,
    playerMetadata,
    connectedToRoom,
  ]);

  // will only actually show shuffling countdown dialog if user renders this component with
  // the init game state in gameData, instead of always showing whenever connecting/reconnecting to game
  useEffect(() => {
    if (initialEffectRan) return;

    setInitialEffectRan(true);

    if (Object.keys(gameData).length === 0) return;

    function checkIfGameHasJustStarted() {
      for (const playerID in gameData.players) {
        if (
          gameData.players[playerID]?.squeakDeck.length !== 13 ||
          gameData.players[playerID]?.deck.length !== 39
        ) {
          return false;
        }
      }

      return true;
    }

    if (checkIfGameHasJustStarted()) {
      setShowShufflingCountdown(true);
    }

    socket.emit("modifyFriendData", {
      action: "startGame",
      initiatorID: userID,
    });
  }, [
    initialEffectRan,
    gameData,
    roomConfig.code,
    setGameData,
    setShowShufflingCountdown,
    userID,
    playerMetadata,
  ]);

  // heartbeat ping interval to update player's ping to the server
  useEffect(() => {
    if (!userID || roomCode === undefined) return;

    const pingInterval = setInterval(() => {
      socket.emit("measurePlayerPing", undefined, (serverTimestamp: number) => {
        if (typeof serverTimestamp === "number") {
          setPlayerPing(Math.max(Date.now() - serverTimestamp, 0));
        }
      });
    }, 5000);

    return () => {
      clearInterval(pingInterval);
    };
  }, [userID, roomCode, setPlayerPing]);

  useEffect(() => {
    function handleGoingOffline() {
      setPlayerPing(null);
    }

    // don't need to add "online" listener because the ping will be updated when the user goes back online
    window.addEventListener("offline", handleGoingOffline);

    return () => {
      window.removeEventListener("offline", handleGoingOffline);
    };
  }, [setPlayerPing]);

  useEffect(() => {
    return () => {
      setShowScoreboard(false); // makes sure to reset this state when leaving the page
    };
  }, [setShowScoreboard]);

  const otherPlayerIDs = useMemo(
    () =>
      Object.keys(gameData.players ?? {}).filter((playerID) => playerID !== userID),
    [gameData.players, userID],
  );
  const visiblePlayerIDs = useMemo(
    () => otherPlayerIDs.slice(0, VISIBLE_OPPONENT_SEATS),
    [otherPlayerIDs],
  );
  const offscreenPlayerIDs = useMemo(
    () => otherPlayerIDs.slice(VISIBLE_OPPONENT_SEATS),
    [otherPlayerIDs],
  );
  const useFivePlayerLayout = visiblePlayerIDs.length === VISIBLE_OPPONENT_SEATS;
  const boardContainerClass = useFivePlayerLayout
    ? classes.fivePlayers
    : classes.fourPlayers;
  const playerClassNames = useFivePlayerLayout
    ? [
        classes.topPlayerCard1,
        classes.leftPlayerCards,
        classes.rightPlayerCards,
        classes.topPlayerCard2,
      ]
    : [classes.topPlayerCards, classes.leftPlayerCards, classes.rightPlayerCards];

  if (
    showRoomNotFoundDialog ||
    showRoomIsFullDialog ||
    showGameAlreadyStartedDialog
  ) {
    const headerText = showRoomNotFoundDialog
      ? "Room not found"
      : showRoomIsFullDialog
        ? "Room is full"
        : "Game in progress";

    const bodyText = showRoomNotFoundDialog
      ? "The room you are looking for does not exist."
      : showRoomIsFullDialog
        ? "The room you are trying to join is full."
        : "The room you are trying to join is has already started its game.";

    return <UnableToJoinRoom header={headerText} body={bodyText} />;
  }

  if (
    Object.keys(gameData).length === 0 ||
    boardContainerClass === undefined ||
    playerClassNames === undefined
  ) {
    return null;
  }

  return (
    <motion.div
      key={"play"}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
      className="baseVertFlex relative h-dvh w-screen select-none desktop:block"
    >
      <div
        key={gameData.currentRound}
        id={"playContainer"}
        data-round-card-phase={roundCardPhase}
        className={`${classes.roundCards} ${classes.fullBoardGrid} ${boardContainerClass} relative z-[150]`}
        onClick={() => {
          if (showVotingDialog && voteType === null) setShowVotingDialog(false);
        }}
      >
        {viewportLabel !== "desktop" ? (
          <div className={`${classes.boardContainer} ${boardContainerClass}`}>
            <Board />
            <OtherPlayersCardContainers
              orderedClassNames={playerClassNames}
              otherPlayerIDs={visiblePlayerIDs}
            />
          </div>
        ) : (
          <>
            <Board />
            <OtherPlayersCardContainers
              orderedClassNames={playerClassNames}
              otherPlayerIDs={visiblePlayerIDs}
            />
          </>
        )}

        <PlayerCardContainer cardContainerClass={classes.currentPlayerCards} />
        <SqueakPulse visiblePlayerIDs={visiblePlayerIDs} />
      </div>

      {!viewportLabel.includes("mobile") && <PlayerPingIndicator />}

      <BoardPlays
        offscreenPlayerIDs={offscreenPlayerIDs}
        clearingRoundCards={roundCardPhase === "clearing"}
      />

      <AnimatePresence mode={"wait"}>
        {voteType !== null && viewportLabel === "mobileLarge" && (
          <MobileVotingPreview />
        )}
      </AnimatePresence>

      <Dialog open={showShufflingCountdown}>
        <AnimatePresence>
          {showShufflingCountdown && <ShufflingCountdownDialog />}
        </AnimatePresence>
      </Dialog>

      <Dialog open={showScoreboard}>
        <AnimatePresence>
          {showScoreboard && (
            <Scoreboard
              onStartNextRound={clearRoundCards}
              clearingRoundCards={roundCardPhase === "clearing"}
            />
          )}
        </AnimatePresence>
      </Dialog>
    </motion.div>
  );
}

function PlayerPingIndicator() {
  const playerPing = useRoomStore((state) => state.playerPing);
  return (
    <TooltipProvider>
      <Tooltip>
        <TooltipTrigger className="absolute left-4 top-4 z-[500] text-lightGreen">
          {playerPing === null && <TbAntennaBarsOff className="size-8" />}

          {playerPing !== null && playerPing < 50 && (
            <TbAntennaBars5 className="size-8" />
          )}

          {playerPing !== null &&
            playerPing >= 50 &&
            playerPing < 150 && <TbAntennaBars4 className="size-8" />}

          {playerPing !== null &&
            playerPing >= 150 &&
            playerPing < 300 && <TbAntennaBars3 className="size-8" />}

          {playerPing !== null && playerPing >= 300 && (
            <TbAntennaBars2 className="size-8" />
          )}
        </TooltipTrigger>

        <TooltipContent
          side={"right"}
          sideOffset={8}
          className="baseFlex z-[500] gap-2 rounded-md border-2 bg-gradient-to-br from-green-800 to-green-850 px-4 py-1 text-lightGreen"
        >
          <p>{playerPing === null ? "Offline" : `${playerPing} ms`}</p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export default Play;
