import { type SetStateAction } from "react";
import { createStore } from "zustand/vanilla";
import { type IRoomConfig } from "~/types/room";
import {
  type IFriendsMetadata,
  type IGameMetadata,
  type IRoomPlayersMetadata,
  type IScoreboardMetadata,
} from "~/types/socket";

type HeldSqueakStackLocations = Record<
  string,
  {
    squeakStack: [number, number];
    location: { x: number; y: number };
  } | null
>;

interface IProposedCardBoxShadow {
  id: string;
  boxShadowValue: string;
  durationMs?: number;
}
interface ICardBeingMovedProgrammatically {
  hand: string[]; // of playerIDs
  squeakDeck: string[]; // of playerIDs
  deck: string[]; // of playerIDs
}

interface DraggedStack {
  squeakStackIdx: number;
  indexWithinStartStack: number;
  length: number;
  lengthOfTargetStack: number;
}
interface SqueakStackDragAlterations {
  squeakStackDepthAlterations: number[]; // -2 means decreasing effective length of stack by 2 (allowing gaps between cards to expand)
  draggedStack?: DraggedStack;
}

export type ViewportLabel = "mobile" | "mobileLarge" | "tablet" | "desktop";

interface RoundCardTransition {
  roomCode: string;
  round: number;
  phase: "clearing" | "dealing";
}

interface RoomState {
  viewportLabel: ViewportLabel;
  audioContext: AudioContext | null;
  masterVolumeGainNode: GainNode | null;
  showSettingsDialog: boolean;
  showUserWasKickedDialog: boolean;
  roomConfig: IRoomConfig;
  playerMetadata: IRoomPlayersMetadata;
  gameData: IGameMetadata;
  resetPlayerStateUponPageLoad: boolean;
  friendData: IFriendsMetadata | undefined;
  showPreFirstDeckDrawPulse: boolean;
  hoveredCell: [number, number] | null;
  hoveredSqueakStack: number | null;
  holdingADeckCard: boolean;
  holdingASqueakCard: boolean;
  originIndexForHeldSqueakCard: number | null;
  heldSqueakStackLocation: HeldSqueakStackLocations | null;
  proposedCardBoxShadow: IProposedCardBoxShadow | null;
  decksAreBeingRotated: boolean;
  playerIDWhoSqueaked: string | null;
  showScoreboard: boolean;
  showShufflingCountdown: boolean;
  roundCardTransition: RoundCardTransition | undefined;
  connectedToRoom: boolean;
  otherPlayerIDsDrawingFromDeck: string[];
  currentPlayerIsDrawingFromDeck: boolean;
  fallbackPlayerIsDrawingFromDeckTimerIdRef: {
    current: NodeJS.Timeout | undefined;
  };
  showSettingsSheet: boolean;
  currentVolume: number | null;
  deckVariant: string;
  cardsBeingMovedProgrammatically: ICardBeingMovedProgrammatically;
  newInviteNotification: boolean;
  mirrorPlayerContainer: boolean;
  playerPing: number | null;
  scoreboardMetadata: IScoreboardMetadata | null;
  squeakStackDragAlterations: Record<string, SqueakStackDragAlterations>;
  currentVotes: ("agree" | "disagree")[];
  voteType: "rotateDecks" | "endRound" | null;
  votingIsLockedOut: boolean;
  showVotingDialog: boolean;
  passiveVoteResolutionTimerId: NodeJS.Timeout | undefined;
  votingLockoutStartTimestamp: number | null;
  showVotingOptionButtons: boolean;
  successfulMoveBuffer: AudioBuffer | null;
  notAllowedMoveBuffer: AudioBuffer | null;
  otherPlayerCardMoveBuffer: AudioBuffer | null;
  squeakButtonPressBuffer: AudioBuffer | null;
  confettiPopBuffer: AudioBuffer | null;
}

type RoomActions = {
  [
    Key in Exclude<
      keyof RoomState,
      "fallbackPlayerIsDrawingFromDeckTimerIdRef"
    > as `set${Capitalize<Key>}`
  ]: (update: SetStateAction<RoomState[Key]>) => void;
};

export type RoomStore = RoomState & RoomActions;

export function createRoomStore(userID: string) {
  return createStore<RoomStore>()((set) => {
    // Match useState's functional updates and skip writes that keep the same value.
    function setField<Key extends keyof RoomState>(key: Key) {
      return (update: SetStateAction<RoomState[Key]>) => {
        set((state) => {
          const previous = state[key];
          const next = typeof update === "function" ? update(previous) : update;
          return Object.is(previous, next) ? state : { [key]: next };
        });
      };
    }

    return {
      viewportLabel: "mobile",
      audioContext: null,
      masterVolumeGainNode: null,
      showSettingsDialog: false,
      showUserWasKickedDialog: false,
      roomConfig: {
        pointsToWin: 100,
        maxPlayers: 5,
        playersInRoom: 1,
        playerIDsInRoom: [userID],
        isPublic: true,
        code: "",
        hostUsername: "",
        hostUserID: "",
        gameStarted: false,
      },
      playerMetadata: {},
      // A room snapshot populates game data before entering the table.
      gameData: {} as IGameMetadata,
      resetPlayerStateUponPageLoad: false,
      friendData: undefined,
      showPreFirstDeckDrawPulse: true,
      hoveredCell: null,
      hoveredSqueakStack: null,
      holdingADeckCard: false,
      holdingASqueakCard: false,
      originIndexForHeldSqueakCard: null,
      heldSqueakStackLocation: null,
      proposedCardBoxShadow: null,
      decksAreBeingRotated: false,
      playerIDWhoSqueaked: null,
      showScoreboard: false,
      showShufflingCountdown: false,
      roundCardTransition: undefined,
      connectedToRoom: false,
      otherPlayerIDsDrawingFromDeck: [],
      currentPlayerIsDrawingFromDeck: false,
      // Shared by the deck draw and its fallback without triggering a render.
      fallbackPlayerIsDrawingFromDeckTimerIdRef: { current: undefined },
      showSettingsSheet: false,
      currentVolume: null,
      deckVariant: "Simple",
      cardsBeingMovedProgrammatically: {
        hand: [],
        squeakDeck: [],
        deck: [],
      },
      newInviteNotification: false,
      mirrorPlayerContainer: false,
      // null represents an offline player.
      playerPing: 0,
      scoreboardMetadata: null,
      squeakStackDragAlterations: {},
      currentVotes: [],
      voteType: null,
      votingIsLockedOut: false,
      showVotingDialog: false,
      passiveVoteResolutionTimerId: undefined,
      votingLockoutStartTimestamp: null,
      showVotingOptionButtons: true,
      successfulMoveBuffer: null,
      notAllowedMoveBuffer: null,
      otherPlayerCardMoveBuffer: null,
      squeakButtonPressBuffer: null,
      confettiPopBuffer: null,

      setViewportLabel: setField("viewportLabel"),
      setAudioContext: setField("audioContext"),
      setMasterVolumeGainNode: setField("masterVolumeGainNode"),
      setShowSettingsDialog: setField("showSettingsDialog"),
      setShowUserWasKickedDialog: setField("showUserWasKickedDialog"),
      setRoomConfig: setField("roomConfig"),
      setPlayerMetadata: setField("playerMetadata"),
      setGameData: setField("gameData"),
      setResetPlayerStateUponPageLoad: setField("resetPlayerStateUponPageLoad"),
      setFriendData: setField("friendData"),
      setShowPreFirstDeckDrawPulse: setField("showPreFirstDeckDrawPulse"),
      setHoveredCell: setField("hoveredCell"),
      setHoveredSqueakStack: setField("hoveredSqueakStack"),
      setHoldingADeckCard: setField("holdingADeckCard"),
      setHoldingASqueakCard: setField("holdingASqueakCard"),
      setOriginIndexForHeldSqueakCard: setField("originIndexForHeldSqueakCard"),
      setHeldSqueakStackLocation: setField("heldSqueakStackLocation"),
      setProposedCardBoxShadow: setField("proposedCardBoxShadow"),
      setDecksAreBeingRotated: setField("decksAreBeingRotated"),
      setPlayerIDWhoSqueaked: setField("playerIDWhoSqueaked"),
      setShowScoreboard: setField("showScoreboard"),
      setShowShufflingCountdown: setField("showShufflingCountdown"),
      setRoundCardTransition: setField("roundCardTransition"),
      setConnectedToRoom: setField("connectedToRoom"),
      setOtherPlayerIDsDrawingFromDeck: setField(
        "otherPlayerIDsDrawingFromDeck",
      ),
      setCurrentPlayerIsDrawingFromDeck: setField(
        "currentPlayerIsDrawingFromDeck",
      ),
      setShowSettingsSheet: setField("showSettingsSheet"),
      setCurrentVolume: setField("currentVolume"),
      setDeckVariant: setField("deckVariant"),
      setCardsBeingMovedProgrammatically: setField(
        "cardsBeingMovedProgrammatically",
      ),
      setNewInviteNotification: setField("newInviteNotification"),
      setMirrorPlayerContainer: setField("mirrorPlayerContainer"),
      setPlayerPing: setField("playerPing"),
      setScoreboardMetadata: setField("scoreboardMetadata"),
      setSqueakStackDragAlterations: setField("squeakStackDragAlterations"),
      setCurrentVotes: setField("currentVotes"),
      setVoteType: setField("voteType"),
      setVotingIsLockedOut: setField("votingIsLockedOut"),
      setShowVotingDialog: setField("showVotingDialog"),
      setPassiveVoteResolutionTimerId: setField("passiveVoteResolutionTimerId"),
      setVotingLockoutStartTimestamp: setField("votingLockoutStartTimestamp"),
      setShowVotingOptionButtons: setField("showVotingOptionButtons"),
      setSuccessfulMoveBuffer: setField("successfulMoveBuffer"),
      setNotAllowedMoveBuffer: setField("notAllowedMoveBuffer"),
      setOtherPlayerCardMoveBuffer: setField("otherPlayerCardMoveBuffer"),
      setSqueakButtonPressBuffer: setField("squeakButtonPressBuffer"),
      setConfettiPopBuffer: setField("confettiPopBuffer"),
    };
  });
}
