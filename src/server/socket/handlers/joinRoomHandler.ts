import type { PlayerSocket as Socket } from "~/types/socket";
import { type Server } from "socket.io";
import {
  type IRoomPlayersMetadata,
  type IRoomData,
  type IRoomPlayer,
  type JoinRoomError,
  type JoinRoomSnapshot,
} from "~/types/socket";
import { avatarPaths } from "../../../utils/avatarPaths";
import { oklchToDeckHueRotations } from "../../../utils/oklchToDeckHueRotations";
import { prisma } from "~/server/db";
import { MAX_ROOM_PLAYERS } from "~/types/room";
import {
  getFriendPresence,
  notifyFriendPresence,
} from "~/server/socket/friendPresence";
import { consumeRoomInvites, readRoomInvite } from "~/server/friendInvites";
interface IJoinRoomConfig {
  code: string;
  userID: string;
  playerMetadata: IRoomPlayer;
  publicOnly?: boolean;
  includeSnapshot?: boolean;
  roomInviteId?: string;
}

export function joinRoomHandler(
  io: Server,
  socket: Socket,
  roomData: IRoomData,
) {
  socket.on(
    "joinRoom",
    async (
      {
        userID,
        playerMetadata,
        code,
        publicOnly,
        includeSnapshot,
        roomInviteId,
      }: IJoinRoomConfig,
      callback?: (
        response?: JoinRoomError,
        snapshot?: JoinRoomSnapshot,
      ) => void,
    ) => {
      if (roomInviteId) {
        if (
          typeof roomInviteId !== "string" ||
          socket.data.friendUserID !== userID
        ) {
          callback?.("inviteUnavailable");
          return;
        }
        const invite = readRoomInvite(roomInviteId);
        const recipient = await prisma.user
          .findUnique({
            where: { userId: userID },
            select: { roomInviteIDs: true },
          })
          .catch((error: unknown) => {
            console.error("Unable to check room invite", error);
            return null;
          });
        if (
          !socket.connected ||
          socket.data.friendUserID !== userID ||
          invite.roomCode !== code ||
          !recipient?.roomInviteIDs.includes(roomInviteId) ||
          !getFriendPresence(invite.senderId, code).room
        ) {
          callback?.("inviteUnavailable");
          return;
        }
      }

      const room = roomData[code];
      const players = roomData[code]?.players;

      if (!room || !players) {
        callback?.("roomNotFound");
        return;
      }

      if (publicOnly && !room.roomConfig.isPublic) {
        callback?.("roomIsPrivate");
        return;
      }

      if (room.roomConfig.gameStarted) {
        callback?.("gameStarted");
        return;
      }

      function acknowledgeJoin(snapshot: JoinRoomSnapshot) {
        if (includeSnapshot) callback?.(undefined, snapshot);
        else callback?.();
        notifyFriendPresence(snapshot.roomConfig.playerIDsInRoom);
        if (socket.data.friendUserID === userID) {
          void consumeRoomInvites(prisma, userID, code).catch(
            (error: unknown) =>
              console.error("Unable to clear accepted room invites", error),
          );
        }
      }

      // Joining twice (for example after a retry) must not use another slot.
      if (room.roomConfig.playerIDsInRoom.includes(userID)) {
        if (!players[userID]?.botDifficulty && !playerMetadata.botDifficulty)
          socket.data.playerID = userID;
        void socket.join(code);
        socket.emit("playerMetadataUpdated", players);
        socket.emit("roomConfigUpdated", room.roomConfig);
        acknowledgeJoin({ roomConfig: room.roomConfig, players });
        return;
      }

      if (
        room.roomConfig.playersInRoom >=
        Math.min(room.roomConfig.maxPlayers, MAX_ROOM_PLAYERS)
      ) {
        callback?.("roomIsFull");
        return;
      }

      if (!players[userID]?.botDifficulty && !playerMetadata.botDifficulty)
        socket.data.playerID = userID;
      void socket.join(code);

      // checking to see if the playerMetadata is available,
      // if not it will auto select random available settings

      for (const player of Object.values(players)) {
        if (player.avatarPath === playerMetadata.avatarPath) {
          playerMetadata.avatarPath = getAvailableAttribute(
            "avatarPath",
            players,
          );
        }

        if (player.color === playerMetadata.color) {
          playerMetadata.color = getAvailableAttribute("color", players);
        }

        playerMetadata.deckHueRotation =
          oklchToDeckHueRotations[
            playerMetadata.color as keyof typeof oklchToDeckHueRotations
          ];
      }

      if (!playerMetadata.cardBackVariant) {
        playerMetadata.cardBackVariant = "Standard";
      }

      players[userID] = playerMetadata;

      io.in(code).emit("playerMetadataUpdated", players);

      room.roomConfig.playersInRoom++;
      room.roomConfig.playerIDsInRoom.push(userID);

      io.in(code).emit("roomConfigUpdated", room.roomConfig);

      acknowledgeJoin({ roomConfig: room.roomConfig, players });

      await prisma.room.update({
        where: {
          code,
        },
        data: {
          playersInRoom: room.roomConfig.playersInRoom,
          playerIDsInRoom: Object.keys(players),
        },
      });
    },
  );
}

function getAvailableAttribute(
  attribute: "avatarPath" | "color",
  players: IRoomPlayersMetadata,
): string {
  if (attribute === "avatarPath") {
    const usedAttributes = Object.values(players).map(
      (player) => player.avatarPath,
    );

    const availableAttributes = [...usedAttributes, ...avatarPaths].filter(
      (avatarPath) => !usedAttributes.includes(avatarPath),
    );

    return availableAttributes[
      Math.floor(Math.random() * availableAttributes.length)
    ]!;
  }

  const usedAttributes = Object.values(players).map((player) => player.color);

  const availableAttributes = [
    ...usedAttributes,
    ...Object.keys(oklchToDeckHueRotations),
  ].filter((color) => !usedAttributes.includes(color));

  return availableAttributes[
    Math.floor(Math.random() * availableAttributes.length)
  ]!;
}
