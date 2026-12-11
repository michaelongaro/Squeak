import { z } from "zod";
import { createTRPCRouter, publicProcedure, protectedProcedure } from "../trpc";
import { clerkClient } from "@clerk/nextjs/server";
import { TRPCError } from "@trpc/server";
import { notifyFriendPresence } from "~/server/socket/friendPresence";

interface IFormattedStats {
  [category: string]: IFormattedStat[];
}

interface IFormattedStat {
  id: string;
  username: string;
  color: string;
  avatarPath: string;
  value: number;
}

export const usersRouter = createTRPCRouter({
  isUserRegistered: publicProcedure
    .input(z.string())
    .query(async ({ ctx, input: userId }) => {
      const user = await ctx.prisma.user.findFirst({
        where: {
          userId,
        },
        select: {
          userId: true, // prisma throws runtime error if select is empty
        },
      });

      return Boolean(user);
    }),

  getUserByID: publicProcedure
    .input(z.string())
    .query(async ({ ctx, input }) => {
      if (input === "") return null;

      try {
        const user = await ctx.prisma.user.findUnique({
          where: {
            userId: input,
          },
          omit: {
            friendIDs: true,
            friendInviteIDs: true,
            roomInviteIDs: true,
            online: true,
            status: true,
            roomCode: true,
            currentRoomIsPublic: true,
            currentRoomIsFull: true,
          },
        });
        return user;
      } catch (error) {
        console.log(error);
      }

      return null;
    }),

  getUsersFromIDList: publicProcedure
    .input(z.array(z.string()))
    .query(async ({ ctx, input }) => {
      if (input.length === 0) return [];

      return ctx.prisma.user.findMany({
        where: { userId: { in: input } },
        select: { userId: true },
      });
    }),

  create: protectedProcedure
    .input(z.string())
    .mutation(async ({ input: userId, ctx }) => {
      if (userId !== ctx.auth.userId)
        throw new TRPCError({ code: "FORBIDDEN" });
      await ctx.prisma.user.upsert({
        where: { userId },
        create: { userId, stats: { create: {} } },
        update: {},
      });

      return true;
    }),

  updateUser: protectedProcedure
    .input(
      z.object({
        userId: z.string(),
        username: z.string(),
        avatarPath: z.string(),
        color: z.string(),
        cardBackVariant: z.string(),
        deckHueRotation: z.number(),
        deckVariant: z.string(),
        squeakPileOnLeft: z.boolean(),
        desktopNotifications: z.boolean(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      try {
        if (input.userId !== ctx.auth.userId) {
          throw new Error("Unauthorized");
        }

        await ctx.prisma.user.update({
          where: {
            userId: input.userId, // TODO: gotta update all of these occurances...
          },
          data: {
            username: input.username,
            avatarPath: input.avatarPath,
            color: input.color,
            cardBackVariant: input.cardBackVariant,
            deckHueRotation: input.deckHueRotation,
            deckVariant: input.deckVariant,
            squeakPileOnLeft: input.squeakPileOnLeft,
            desktopNotifications: input.desktopNotifications,
          },
        });
        notifyFriendPresence([input.userId]);
      } catch (error) {
        console.log(error);
      }
    }),

  delete: protectedProcedure
    .input(z.string())
    .mutation(async ({ ctx, input: userId }) => {
      if (userId !== ctx.auth.userId) {
        throw new Error("Unauthorized");
      }

      // Delete user's stats
      await ctx.prisma.stats.deleteMany({
        where: {
          userID: userId, // TODO: fix inconsistencies with userId vs userID later
        },
      });

      const clerk = await clerkClient();
      await clerk.users.deleteUser(userId);

      // deleteMany instead of delete because prisma throws an error if the row doesn't exist
      return ctx.prisma.user.deleteMany({
        where: {
          userId,
        },
      });
    }),

  // TODO: you should probably just update the main leaderboard ranking arrays
  // for each category instead of recalculating them every time
  getLeaderboardStats: publicProcedure.query(async ({ ctx }) => {
    try {
      const allUsers = await ctx.prisma.user.findMany({
        select: {
          id: true,
          username: true,
          color: true,
          avatarPath: true,
          stats: {
            select: {
              squeaks: true,
              averageFinishingPlace: true,
              averageLeftInSqueak: true,
              highestScore: true,
              totalGamesPlayed: true,
              totalRoundsPlayed: true,
            },
          },
        },
      });

      const leaderboardStats: IFormattedStats = {
        "Total Squeaks": [],
        "Average rank per round": [],
        "Average left in Squeak": [],
        "Highest score per round": [],
        "Total games played": [],
      };

      // plugging in all the stats from each user into the leaderboardStats object
      allUsers.forEach((user) => {
        const baseUserMetadata = {
          id: user.id,
          username: user.username,
          color: user.color,
          avatarPath: user.avatarPath,
        };

        leaderboardStats["Total Squeaks"]?.push({
          ...baseUserMetadata,
          value: user?.stats?.squeaks || 0,
        });
        leaderboardStats["Average rank per round"]?.push({
          ...baseUserMetadata,
          value: user?.stats?.averageFinishingPlace || 0,
        });
        if (user.stats && user.stats.totalRoundsPlayed > 0) {
          leaderboardStats["Average left in Squeak"]?.push({
            ...baseUserMetadata,
            value: user.stats.averageLeftInSqueak,
          });
        }
        leaderboardStats["Highest score per round"]?.push({
          ...baseUserMetadata,
          value: user?.stats?.highestScore || 0,
        });
        leaderboardStats["Total games played"]?.push({
          ...baseUserMetadata,
          value: user?.stats?.totalGamesPlayed || 0,
        });
      });

      // sorting each stat category by value appropriately
      Object.keys(leaderboardStats).forEach((category) => {
        // not sure if best way to verify that that key exists
        // in the object
        let currentCategory = leaderboardStats[category];

        if (currentCategory === undefined) return;

        if (category === "Total Squeaks") {
          currentCategory = currentCategory
            .sort((a, b) => b.value - a.value)
            .slice(0, 10);
        } else if (category === "Average rank per round") {
          // removing all "0" values from the array
          currentCategory = currentCategory.filter((stat) => stat.value !== 0);

          currentCategory = currentCategory
            .sort((a, b) => a.value - b.value)
            .slice(0, 10);
        } else if (category === "Average left in Squeak") {
          currentCategory = currentCategory
            .sort((a, b) => a.value - b.value)
            .slice(0, 10);
        } else if (category === "Highest score per round") {
          currentCategory = currentCategory
            .sort((a, b) => b.value - a.value)
            .slice(0, 10);
        } else if (category === "Total games played") {
          currentCategory = currentCategory
            .sort((a, b) => b.value - a.value)
            .slice(0, 10);
        }

        leaderboardStats[category] = currentCategory;
      });

      return leaderboardStats;
    } catch (error) {
      console.log(error);
    }
  }),
});
