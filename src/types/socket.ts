import type { IRoomConfig } from "~/types/room";
import type { ICard, IPlayerCards } from "~/utils/generateDeckAndSqueakCards";
import type { Socket } from "socket.io";

export interface PlayerSocket extends Socket {
  data: { playerID?: string };
}

export interface IFriendsData {
  [userID: string]: IFriendsMetadata;
}

export interface IFriendsMetadata {
  socketID: string;
  friendIDs: string[];
  friendInviteIDs: string[];
  roomInviteIDs: string[];
}

export interface IRoomData {
  [code: string]: IRoomMetadata;
}

interface IRoomMetadata {
  roomConfig: IRoomConfig;
  players: IRoomPlayersMetadata;
}

export interface IMiscRoomData {
  [code: string]: IMiscRoomMetadata;
}

interface IMiscRoomMetadata {
  boardTimestamps: number[][];
  botIntervals?: NodeJS.Timeout[];
  preventOtherPlayersFromSqueaking: boolean;
  scoreboardMetadata: IScoreboardMetadata | null;
  currentVotes: ("agree" | "disagree")[];
  voterIDs?: string[];
  voteType: "rotateDecks" | "endRound" | null;
  roundStarted?: boolean;
  roundActionPending?: boolean;
}

export interface IScoreboardAction {
  roomCode: string;
  round: number;
}

export interface IRoundPauseRequest {
  roomCode: string;
  round: number;
  paused: boolean;
}

export type IRoundPauseChanged = Omit<IRoundPauseRequest, "paused"> & {
  pausedAt: number | null;
};

export interface ILobbyStartAction {
  code: string;
  type: "startRound";
}

export interface ICurrentRoomMetadata {
  roomConfig: IRoomConfig;
  playerMetadata: IRoomPlayersMetadata;
  gameData: IGameMetadata;
  scoreboardMetadata: IScoreboardMetadata | null;
}

export interface IGameData {
  [code: string]: IGameMetadata;
}

export interface IGameMetadata {
  board: (ICard | null)[][];
  players: IPlayerCardsMetadata;
  currentRound: number;
  // Snapshots from older socket handlers omit this field.
  pausedAt?: number | null;
  playerIDsThatLeftMidgame: string[];
}

export interface IPlayerCardsMetadata {
  [userID: string]: IPlayer;
}

export interface IRoomPlayersMetadata {
  [userID: string]: IRoomPlayer;
}

export interface IRoomPlayer {
  username: string;
  avatarPath: string;
  color: string;
  cardBackVariant: string;
  deckHueRotation: number;
  botDifficulty?: "Easy" | "Medium" | "Hard" | "Expert";
}

export interface IModifyFriendData {
  action:
    | "sendFriendInvite"
    | "acceptFriendInvite"
    | "declineFriendInvite"
    | "sendRoomInvite"
    | "acceptRoomInvite"
    | "declineRoomInvite"
    | "createRoom"
    | "joinRoom"
    | "roomMetadataUpdate"
    | "startGame"
    | "leaveRoom"
    | "removeFriend";
  initiatorID: string;
  targetID?: string;
  roomCode?: string;
  currentRoomIsPublic?: boolean;
  currentRoomIsFull?: boolean;
}

export interface ICardDropProposal {
  card: ICard;
  cardsInInitialPile: number;
  cardsInTargetPile: number;
  handStart?: boolean;
  squeakStackStartIndex?: number;
  boardEndLocation?: { row: number; col: number };
  squeakStackEndIndex?: number;
  playerID: string;
  roomCode: string;
}

export interface IGameCardUpdate {
  currentRound: number;
  playerID: string;
  piles: Partial<Pick<IPlayerCards, "hand" | "deck" | "squeakDeck">>;
  squeakStacks?: Record<number, ICard[]>;
}

export interface IDecksRotated {
  currentRound: number;
  decks: Record<string, ICard[]>;
}

export interface ICardDropAccepted extends IGameCardUpdate {
  card: ICard;
  cardsInInitialPile: number;
  cardsInTargetPile: number;
  boardEndLocation?: { row: number; col: number };
  startingCardMetadata: {
    originSqueakStackIdx?: number;
    destinationSqueakStackIdx?: number;
    lengthOfStartStack: number;
    lengthOfTargetStack?: number;
    indexWithinStartStack?: number;
  };
  squeakEndCoords?: { offsetHeight: number };
  endID: string;
}

export interface IDrawFromSqueakDeck extends IGameCardUpdate {
  indexToDrawTo: number;
  cardsInInitialPile: number;
  cardsInTargetPile: number;
  newCard?: ICard;
}

export interface IBoardPileCleared {
  currentRound: number;
  row: number;
  col: number;
}

export interface IDrawFromDeck extends IGameCardUpdate {
  cardBeingAnimated: ICard | null;
  cardsInInitialPile: number;
  cardsInTargetPile: number;
}

export interface IRoundOver {
  roomCode: string;
  roundWinnerID: string;
}

export interface IPlayer extends IPlayerCards {
  totalPoints: number;
  rankInRoom: number;
}

export interface IUpdatePlayerMetadata {
  newPlayerMetadata: IRoomPlayer;
  playerID: string;
  roomCode: string;
}

export interface IReceiveFriendData {
  playerID: string;
  friendData: IFriendsMetadata;
}

export interface IMoveBackToLobby {
  roomConfig: IRoomConfig;
  players: IRoomPlayersMetadata;
  gameData: IGameMetadata;
}

export interface IPlayerHasLeftRoom {
  roomConfig: IRoomConfig;
  players: IRoomPlayersMetadata;
  playerIDsThatLeftMidgame: string[];
  newHostID: string;
  playerWhoLeftID: string;
  playerWasKicked: boolean;
}

export interface IPlayerHasRejoinedRoom {
  roomConfig: IRoomConfig;
  playerIDsThatLeftMidgame: string[];
}

export interface IRejoinData {
  userID: string;
  roomConfig: IRoomConfig;
  players: IRoomPlayersMetadata;
  gameData: IGameMetadata;
  scoreboardMetadata: IScoreboardMetadata | null;
}

export interface IScoreboardMetadata {
  gameWinnerID: string | null;
  roundWinnerID: string;
  playerRoundDetails: IPlayerRoundDetailsMetadata;
}

export interface IPlayerRoundDetailsMetadata {
  [playerID: string]: IPlayerRoundDetails;
}

export interface IPlayerRoundDetails {
  playerID: string;
  cardsPlayed: ICard[];
  squeakModifier: number;
  oldScore: number;
  newScore: number;
  oldRanking: number;
  newRanking: number;
}

export interface IPlayerRankings {
  [playerID: string]: number;
}
