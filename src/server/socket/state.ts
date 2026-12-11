import type {
  IGameData,
  IMiscRoomData,
  IRoomData,
} from "~/types/socket";
import { cancelRoundTasks } from "./helpers/scheduleRoundTask";

// Separately bundled API routes and development reloads share the data owned
// by the already-running Socket.IO server.
const globalState = globalThis as typeof globalThis & {
  squeakSocketState?: {
    roomData: IRoomData;
    gameData: IGameData;
    miscRoomData: IMiscRoomData;
  };
};

export const socketState = (globalState.squeakSocketState ??= {
  roomData: {},
  gameData: {},
  miscRoomData: {},
});

export function removeRoomState(code: string) {
  cancelRoundTasks(socketState.gameData[code], socketState.miscRoomData[code]);
  delete socketState.roomData[code];
  delete socketState.gameData[code];
  delete socketState.miscRoomData[code];
}
