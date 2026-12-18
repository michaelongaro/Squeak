import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { Toaster } from "react-hot-toast";
import Board from "~/components/Play/Board";
import BoardPlays from "~/components/Play/BoardPlays";
import GameConnectionStatus from "~/components/Play/GameConnectionStatus";
import OtherPlayersCardContainers from "~/components/Play/OtherPlayersCardContainers";
import PlayerCardContainer from "~/components/Play/PlayerCardContainer";
import SqueakPulse from "~/components/Play/SqueakPulse";
import TopRightControls from "~/components/TopRightControls/TopRightControls";
import MobileVotingPreview from "~/components/dialogs/MobileVotingPreview";
import RoundDialog from "~/components/dialogs/RoundDialog";
import PlayerIcon from "~/components/playerIcons/PlayerIcon";
import PlayerCustomizationControls from "~/components/playerIcons/PlayerCustomizationControls";
import CreateRoom from "~/pages/create";
import JoinRoom from "~/pages/join";
import JoinRoomByCode from "~/pages/join/[...roomCode]";
import Play from "~/pages/game/[...roomCode]";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import classes from "~/components/Play/Play.module.css";
import { RoomProvider, useRoomStoreFields } from "~/context/RoomContext";
import { UserIDProvider, useUserIDContext } from "~/context/UserIDContext";
import { useInitializeAudioContext } from "~/hooks/useInitializeAudioContext";
import useResetDeckFromCardDraw from "~/hooks/useResetDeckFromCardDraw";
import useScoreboardData from "~/hooks/useScoreboardData";
import useGracefullyReconnectToSocket from "~/hooks/useGracefullyReconnectToSocket";
import usePlayerLeftRoom from "~/hooks/usePlayerLeftRoom";
import useRejoinRoom from "~/hooks/useRejoinRoom";
import { useRoundPauseSync } from "~/hooks/useRoundPause";
import useSharedBoardUpdates from "~/hooks/useSharedBoardUpdates";
import useStartAnotherRoundHandler from "~/hooks/useStartAnotherRoundHandler";
import { socket } from "~/lib/socket";
import { VISIBLE_OPPONENT_SEATS, type IRoomConfig } from "~/types/room";
import type {
  IGameMetadata,
  IRoomPlayersMetadata,
  IScoreboardMetadata,
} from "~/types/socket";
import { acceptGameSnapshot } from "~/utils/animatedGameUpdate";

const params = new URLSearchParams(location.search);
const roomCode = params.get("room")!;
localStorage.setItem("squeak-userID", params.get("player") ?? "host");

interface FixtureSnapshot {
  gameData: IGameMetadata;
  roomConfig: IRoomConfig;
  players: IRoomPlayersMetadata;
}

function DialogFixture() {
  return (
    <>
      <Dialog>
        <DialogTrigger>Open dialog</DialogTrigger>
        <DialogContent className="max-w-sm">
          <DialogTitle>Dialog</DialogTitle>
          <DialogDescription>Dialog content</DialogDescription>
        </DialogContent>
      </Dialog>
      <AlertDialog>
        <AlertDialogTrigger>Open alert dialog</AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogTitle>Alert dialog</AlertDialogTitle>
          <AlertDialogDescription>Alert dialog content</AlertDialogDescription>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function VolumeFixture() {
  const { setConnectedToRoom, setGameData } = useRoomStoreFields((state) => ({
    setConnectedToRoom: state.setConnectedToRoom,
    setGameData: state.setGameData,
  }));
  useInitializeAudioContext();
  useEffect(() => {
    setConnectedToRoom(!params.has("customization"));
    setGameData({
      players: {},
      playerIDsThatLeftMidgame: [],
      currentRound: 1,
      board: [],
    });
  }, [setConnectedToRoom, setGameData]);

  useEffect(() => {
    if (!params.has("ping")) return;
    socket.connect();
    return () => {
      socket.disconnect();
    };
  }, []);

  return (
    <>
      <button type="button" className="m-16">Enable audio</button>
      <TopRightControls />
      {(params.has("customization") || params.has("customization-popover")) && (
        <PlayerCustomizationControls />
      )}
      {params.has("ping") && <GameConnectionStatus roomCode="TEST" />}
    </>
  );
}

function RoomFixture() {
  const [path, setPath] = useState(window.location.pathname);
  usePlayerLeftRoom();
  useRejoinRoom();
  useRoundPauseSync();
  useGracefullyReconnectToSocket();

  useEffect(() => {
    if (!params.has("lobby-start") && !params.has("multiplayer")) return;

    let active = true;
    const handleNavigation = () => setPath(window.location.pathname);
    window.addEventListener("popstate", handleNavigation);
    void fetch("/api/socket").then((response) => {
      if (active && response.ok) socket.connect();
    });
    return () => {
      active = false;
      window.removeEventListener("popstate", handleNavigation);
      socket.disconnect();
    };
  }, []);

  const RoomPage = path.startsWith("/game/")
    ? Play
    : path === "/join"
      ? JoinRoom
      : path.startsWith("/join/")
        ? JoinRoomByCode
        : CreateRoom;
  return (
    <TopRightControls>
      <RoomPage />
    </TopRightControls>
  );
}

function GameFixture() {
  const userID = useUserIDContext();
  const {
    gameData,
    setGameData,
    setPlayerMetadata,
    setRoomConfig,
    setConnectedToRoom,
    showScoreboard,
    setShowScoreboard,
    setScoreboardMetadata,
    viewportLabel,
    otherPlayerCardMoveBuffer,
    successfulMoveBuffer,
  } = useRoomStoreFields((state) => ({
    gameData: state.gameData,
    setGameData: state.setGameData,
    setPlayerMetadata: state.setPlayerMetadata,
    setRoomConfig: state.setRoomConfig,
    setConnectedToRoom: state.setConnectedToRoom,
    showScoreboard: state.showScoreboard,
    setShowScoreboard: state.setShowScoreboard,
    setScoreboardMetadata: state.setScoreboardMetadata,
    viewportLabel: state.viewportLabel,
    otherPlayerCardMoveBuffer: state.otherPlayerCardMoveBuffer,
    successfulMoveBuffer: state.successfulMoveBuffer,
  }));
  const [mounted, setMounted] = useState(false);
  const { clearRoundCards, roundCardPhase } = useStartAnotherRoundHandler();
  useInitializeAudioContext();
  useResetDeckFromCardDraw();
  useScoreboardData();
  useSharedBoardUpdates();
  useGracefullyReconnectToSocket();

  useEffect(() => {
    if (!userID) return;
    const snapshot = (data: FixtureSnapshot) => {
      setGameData(acceptGameSnapshot(data.gameData));
      setPlayerMetadata(data.players);
      setRoomConfig(data.roomConfig);
    };
    const mountTable = () => setMounted(true);
    const startGame = (
      data: Pick<FixtureSnapshot, "gameData" | "roomConfig">,
    ) => {
      setGameData(acceptGameSnapshot(data.gameData));
      setRoomConfig(data.roomConfig);
      setMounted(true);
    };
    let readyOnce = false;
    const ready = () => {
      if (readyOnce && params.has("resume")) return;
      readyOnce = true;
      if (params.has("in-game") || params.has("resume"))
        setConnectedToRoom(true);
      socket.emit("fixtureReady", roomCode);
    };
    const showScores = (scores: IScoreboardMetadata) => {
      setScoreboardMetadata(scores);
      setShowScoreboard(true);
    };
    socket.on("fixtureSnapshot", snapshot);
    socket.on("fixtureMountTable", mountTable);
    socket.on("navigateToPlayScreen", startGame);
    socket.on("fixtureScoreboard", showScores);
    socket.on("connect", ready);
    socket.connect();
    return () => {
      socket.off("fixtureSnapshot", snapshot);
      socket.off("fixtureMountTable", mountTable);
      socket.off("navigateToPlayScreen", startGame);
      socket.off("fixtureScoreboard", showScores);
      socket.off("connect", ready);
      socket.disconnect();
    };
  }, [
    userID,
    setGameData,
    setPlayerMetadata,
    setRoomConfig,
    setConnectedToRoom,
    setScoreboardMetadata,
    setShowScoreboard,
  ]);

  if (!gameData.players) return null;
  if (!mounted && !showScoreboard) {
    return (
      <div data-testid="waiting-for-table">
        <button
          type="button"
          onClick={() =>
            socket.emit("startGame", { roomCode, firstRound: true })
          }
        >
          Start game
        </button>
        {params.has("lobby") && (
          <div className="p-12">
            <PlayerIcon
              avatarPath="/avatars/rabbit.svg"
              borderColor="green"
              size="3rem"
              playerID="guest1"
              username="guest1"
              showRemovePlayerFromRoomButton
            />
          </div>
        )}
      </div>
    );
  }
  const opponentIDs = Object.keys(gameData.players).filter(
    (id) => id !== userID,
  );
  const visiblePlayerIDs = opponentIDs.slice(0, VISIBLE_OPPONENT_SEATS);
  const fullTable = opponentIDs.length >= VISIBLE_OPPONENT_SEATS;
  const boardLayout = fullTable ? classes.fivePlayers : classes.fourPlayers;
  const opponents = (
    <OtherPlayersCardContainers
      otherPlayerIDs={visiblePlayerIDs}
      orderedClassNames={[
        fullTable ? classes.topPlayerCard1 : classes.topPlayerCards,
        classes.leftPlayerCards,
        classes.rightPlayerCards,
        classes.topPlayerCard2,
      ]}
    />
  );
  return (
    <div data-play-screen="" className="baseVertFlex relative desktop:block">
      {mounted && (
        <>
          <main
            key={gameData.currentRound}
            id="playContainer"
            data-remote-sound-ready={Boolean(otherPlayerCardMoveBuffer)}
            data-success-sound-ready={Boolean(successfulMoveBuffer)}
            data-round-card-phase={roundCardPhase}
            className={`${classes.roundCards} ${classes.fullBoardGrid} ${boardLayout} relative z-[150]`}
          >
            {viewportLabel === "desktop" ? (
              <>
                <Board />
                {opponents}
              </>
            ) : (
              <div className={`${classes.boardContainer} ${boardLayout}`}>
                <Board />
                {opponents}
              </div>
            )}
            <PlayerCardContainer
              cardContainerClass={classes.currentPlayerCards}
            />
            <BoardPlays
              offscreenPlayerIDs={opponentIDs.slice(VISIBLE_OPPONENT_SEATS)}
              clearingRoundCards={roundCardPhase === "clearing"}
            />
            <SqueakPulse visiblePlayerIDs={visiblePlayerIDs} />
          </main>
          <MobileVotingPreview />
        </>
      )}
      <RoundDialog
        onStartNextRound={clearRoundCards}
        roundCardPhase={roundCardPhase}
      />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  params.has("dialogs") ? (
    <DialogFixture />
  ) : (
    <UserIDProvider>
      <RoomProvider>
        {params.has("volume") ? (
          <VolumeFixture />
        ) : params.has("create") ||
          params.has("multiplayer") ||
          location.pathname === "/join" ? (
          <RoomFixture />
        ) : params.has("in-game") ? (
          <TopRightControls>
            <GameFixture />
            <Toaster />
          </TopRightControls>
        ) : (
          <GameFixture />
        )}
      </RoomProvider>
    </UserIDProvider>
  ),
);
