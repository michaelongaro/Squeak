import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import Board from "~/components/Play/Board";
import BoardPlays from "~/components/Play/BoardPlays";
import OtherPlayersCardContainers from "~/components/Play/OtherPlayersCardContainers";
import PlayerCardContainer from "~/components/Play/PlayerCardContainer";
import Scoreboard from "~/components/dialogs/Scoreboard/Scoreboard";
import { Dialog } from "~/components/ui/dialog";
import classes from "~/components/Play/Play.module.css";
import { RoomProvider, useRoomStoreFields } from "~/context/RoomContext";
import { UserIDProvider, useUserIDContext } from "~/context/UserIDContext";
import { useInitializeAudioContext } from "~/hooks/useInitializeAudioContext";
import useResetDeckFromCardDraw from "~/hooks/useResetDeckFromCardDraw";
import useSharedBoardUpdates from "~/hooks/useSharedBoardUpdates";
import { socket } from "~/lib/socket";
import { VISIBLE_OPPONENT_SEATS, type IRoomConfig } from "~/types/room";
import type {
  IGameMetadata,
  IRoomPlayersMetadata,
  IScoreboardMetadata,
} from "~/types/socket";
import { acceptGameSnapshot } from "~/utils/animatedGameUpdate";

const roomCode = new URLSearchParams(location.search).get("room")!;
localStorage.setItem("squeak-userID", "host");

interface FixtureSnapshot {
  gameData: IGameMetadata;
  roomConfig: IRoomConfig;
  players: IRoomPlayersMetadata;
}

function GameFixture() {
  const userID = useUserIDContext();
  const {
    gameData,
    setGameData,
    setPlayerMetadata,
    setRoomConfig,
    scoreboardMetadata,
    setScoreboardMetadata,
    viewportLabel,
    otherPlayerCardMoveBuffer,
  } = useRoomStoreFields((state) => ({
    gameData: state.gameData,
    setGameData: state.setGameData,
    setPlayerMetadata: state.setPlayerMetadata,
    setRoomConfig: state.setRoomConfig,
    scoreboardMetadata: state.scoreboardMetadata,
    setScoreboardMetadata: state.setScoreboardMetadata,
    viewportLabel: state.viewportLabel,
    otherPlayerCardMoveBuffer: state.otherPlayerCardMoveBuffer,
  }));
  const [mounted, setMounted] = useState(false);
  useInitializeAudioContext();
  useResetDeckFromCardDraw();
  useSharedBoardUpdates();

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
    const ready = () => socket.emit("fixtureReady", roomCode);
    socket.on("fixtureSnapshot", snapshot);
    socket.on("fixtureMountTable", mountTable);
    socket.on("navigateToPlayScreen", startGame);
    socket.on("fixtureScoreboard", setScoreboardMetadata);
    socket.on("connect", ready);
    socket.connect();
    return () => {
      socket.off("fixtureSnapshot", snapshot);
      socket.off("fixtureMountTable", mountTable);
      socket.off("navigateToPlayScreen", startGame);
      socket.off("fixtureScoreboard", setScoreboardMetadata);
      socket.off("connect", ready);
      socket.disconnect();
    };
  }, [
    userID,
    setGameData,
    setPlayerMetadata,
    setRoomConfig,
    setScoreboardMetadata,
  ]);

  if (!gameData.players) return null;
  if (scoreboardMetadata) {
    return (
      <Dialog open>
        <Scoreboard />
      </Dialog>
    );
  }
  if (!mounted) {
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
      </div>
    );
  }
  const opponentIDs = Object.keys(gameData.players).filter(
    (id) => id !== userID,
  );
  const fullTable = opponentIDs.length >= VISIBLE_OPPONENT_SEATS;
  const boardLayout = fullTable ? classes.fivePlayers : classes.fourPlayers;
  const opponents = (
    <OtherPlayersCardContainers
      otherPlayerIDs={opponentIDs.slice(0, VISIBLE_OPPONENT_SEATS)}
      orderedClassNames={[
        fullTable ? classes.topPlayerCard1 : classes.topPlayerCards,
        classes.leftPlayerCards,
        classes.rightPlayerCards,
        classes.topPlayerCard2,
      ]}
    />
  );
  return (
    <div className="baseVertFlex relative h-dvh w-screen desktop:block">
      <main
        id="playContainer"
        data-remote-sound-ready={Boolean(otherPlayerCardMoveBuffer)}
        className={`${classes.fullBoardGrid} ${boardLayout} relative`}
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
        <PlayerCardContainer cardContainerClass={classes.currentPlayerCards} />
      </main>
      <BoardPlays
        offscreenPlayerIDs={opponentIDs.slice(VISIBLE_OPPONENT_SEATS)}
      />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <UserIDProvider>
    <RoomProvider>
      <GameFixture />
    </RoomProvider>
  </UserIDProvider>,
);
