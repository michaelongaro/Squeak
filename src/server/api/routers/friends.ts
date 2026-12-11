import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
  consumeRoomInvites,
  readRoomInvite,
  updateFriendLists,
} from "~/server/friendInvites";
import {
  connectFriendPresence,
  getFriendPresence,
  notifyFriends,
} from "~/server/socket/friendPresence";
import { createTRPCRouter, protectedProcedure } from "../trpc";

const profileFields = {
  userId: true,
  username: true,
  avatarPath: true,
  color: true,
} as const;
const friendLists = {
  friendIDs: true,
  friendInviteIDs: true,
  roomInviteIDs: true,
} as const;

const change = z.discriminatedUnion("action", [
  z.object({
    action: z.enum([
      "sendFriendInvite",
      "acceptFriendInvite",
      "declineFriendInvite",
      "removeFriend",
    ]),
    targetId: z.string().min(1).max(128),
  }),
  z.object({
    action: z.literal("sendRoomInvite"),
    targetId: z.string().min(1).max(128),
    roomCode: z.string().min(1).max(128),
  }),
  z.object({
    action: z.literal("declineRoomInvite"),
    inviteId: z.string().min(1).max(257),
  }),
]);

export const friendsRouter = createTRPCRouter({
  connect: protectedProcedure
    .input(z.uuid())
    .mutation(async ({ ctx, input }) => {
      const userId = ctx.auth.userId;
      if (!connectFriendPresence(userId, input)) return false;
      const { room } = getFriendPresence(userId);
      if (room) await consumeRoomInvites(ctx.prisma, userId, room.code);
      return true;
    }),

  list: protectedProcedure.input(z.string()).query(async ({ ctx, input }) => {
    const userId = ctx.auth.userId;
    if (input !== userId) throw new TRPCError({ code: "FORBIDDEN" });

    const viewer = await ctx.prisma.user.findUnique({
      where: { userId },
      select: { ...friendLists, desktopNotifications: true },
    });
    if (!viewer) {
      return {
        friends: [],
        friendInvites: [],
        roomInvites: [],
        outgoingIds: [],
        desktopNotifications: false,
      };
    }

    const roomInvites = [...new Set(viewer.roomInviteIDs)].map((id) => ({
      id,
      ...readRoomInvite(id),
    }));
    const users = await ctx.prisma.user.findMany({
      where: {
        userId: { not: userId },
        OR: [
          {
            userId: {
              in: [
                ...new Set([
                  ...viewer.friendIDs,
                  ...viewer.friendInviteIDs,
                  ...roomInvites.map(({ senderId }) => senderId),
                ]),
              ],
            },
          },
          { friendInviteIDs: { has: userId } },
        ],
      },
      select: { ...profileFields, friendInviteIDs: true },
    });

    const profilesById = new Map(
      users.map(({ friendInviteIDs: _requests, ...profile }) => [
        profile.userId,
        profile,
      ]),
    );
    const profiles = [...profilesById.values()];
    const friends = profiles
      .filter(({ userId }) => viewer.friendIDs.includes(userId))
      .map((profile) => {
        const { online, room } = getFriendPresence(profile.userId);
        return {
          ...profile,
          online,
          status: !online
            ? "Offline"
            : room?.gameStarted
              ? "in a game"
              : room
                ? "in a room"
                : "on main menu",
          roomCode: room?.isPublic ? room.code : null,
          currentRoomIsFull: Boolean(
            room && room.playersInRoom >= room.maxPlayers,
          ),
        };
      })
      .sort(
        (a, b) =>
          Number(b.online) - Number(a.online) ||
          a.username.localeCompare(b.username),
      );

    return {
      friends,
      friendInvites: profiles.filter(
        (user) =>
          viewer.friendInviteIDs.includes(user.userId) &&
          !viewer.friendIDs.includes(user.userId),
      ),
      roomInvites: roomInvites.flatMap(({ id, senderId, roomCode }) => {
        const sender = profilesById.get(senderId);
        if (!sender || !viewer.friendIDs.includes(senderId)) return [];

        // Previous invites held only a sender ID, so their original room is unknown.
        const { room } = roomCode ? getFriendPresence(senderId, roomCode) : {};
        if (room?.playerIDsInRoom.includes(userId)) return [];
        const unavailable = !room
          ? "Room no longer available"
          : room.gameStarted
            ? "Game already started"
            : room.playersInRoom >= room.maxPlayers
              ? "Room is full"
              : null;
        return [
          {
            id,
            sender,
            roomCode: unavailable ? null : (room?.code ?? null),
            unavailable,
          },
        ];
      }),
      outgoingIds: users
        .filter((user) => user.friendInviteIDs.includes(userId))
        .map((user) => user.userId),
      desktopNotifications: viewer.desktopNotifications,
    };
  }),

  change: protectedProcedure.input(change).mutation(async ({ ctx, input }) => {
    const userId = ctx.auth.userId;
    const updated = await updateFriendLists(ctx.prisma, async (tx) => {
      const viewer = await tx.user.findUnique({
        where: { userId },
        select: friendLists,
      });
      if (!viewer)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Your account is still being set up.",
        });

      if (input.action === "declineRoomInvite") {
        if (!viewer.roomInviteIDs.includes(input.inviteId)) return [];
        await tx.user.update({
          where: { userId },
          data: {
            roomInviteIDs: viewer.roomInviteIDs.filter(
              (id) => id !== input.inviteId,
            ),
          },
        });
        return [userId];
      }

      const { action, targetId } = input;
      if (targetId === userId)
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "Choose another player.",
        });
      const target = await tx.user.findUnique({
        where: { userId: targetId },
        select: friendLists,
      });
      const incoming = viewer.friendInviteIDs.includes(targetId);
      const friends =
        viewer.friendIDs.includes(targetId) &&
        target?.friendIDs.includes(userId);
      const withoutTarget = (id: string) => id !== targetId;
      const withoutViewer = (id: string) => id !== userId;

      if (action === "declineFriendInvite" || action === "removeFriend") {
        await tx.user.update({
          where: { userId },
          data: {
            friendInviteIDs: viewer.friendInviteIDs.filter(withoutTarget),
            ...(action === "removeFriend" && {
              friendIDs: viewer.friendIDs.filter(withoutTarget),
              roomInviteIDs: viewer.roomInviteIDs.filter(
                (id) => readRoomInvite(id).senderId !== targetId,
              ),
            }),
          },
        });
        if (action === "removeFriend" && target) {
          await tx.user.update({
            where: { userId: targetId },
            data: {
              friendIDs: target.friendIDs.filter(withoutViewer),
              friendInviteIDs: target.friendInviteIDs.filter(withoutViewer),
              roomInviteIDs: target.roomInviteIDs.filter(
                (id) => readRoomInvite(id).senderId !== userId,
              ),
            },
          });
        }
        return [userId, targetId];
      }

      if (!target)
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "This player is no longer available.",
        });

      if (input.action === "sendRoomInvite") {
        const { room } = getFriendPresence(userId, input.roomCode);
        const { online, room: targetRoom } = getFriendPresence(targetId);
        if (
          !friends ||
          !room ||
          room.gameStarted ||
          room.playersInRoom >= room.maxPlayers ||
          !online ||
          targetRoom?.gameStarted ||
          room.playerIDsInRoom.includes(targetId)
        ) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "This player can’t join your room right now.",
          });
        }
        const inviteId = `${userId}:${room.code}`;
        if (!target.roomInviteIDs.includes(inviteId)) {
          await tx.user.update({
            where: { userId: targetId },
            data: {
              roomInviteIDs: [
                ...target.roomInviteIDs.filter(
                  (id) => readRoomInvite(id).senderId !== userId,
                ),
                inviteId,
              ],
            },
          });
        }
        return [targetId];
      }

      if (friends) return [];

      if (action === "sendFriendInvite" && !incoming) {
        if (!target.friendInviteIDs.includes(userId)) {
          await tx.user.update({
            where: { userId: targetId },
            data: { friendInviteIDs: [...target.friendInviteIDs, userId] },
          });
        }
      } else {
        if (!incoming)
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "This friend invite is no longer pending.",
          });
        await tx.user.update({
          where: { userId },
          data: {
            friendIDs: [...new Set([...viewer.friendIDs, targetId])],
            friendInviteIDs: viewer.friendInviteIDs.filter(withoutTarget),
          },
        });
        await tx.user.update({
          where: { userId: targetId },
          data: {
            friendIDs: [...new Set([...target.friendIDs, userId])],
            friendInviteIDs: target.friendInviteIDs.filter(withoutViewer),
          },
        });
      }

      return [userId, targetId];
    });

    notifyFriends(updated);
  }),
});
