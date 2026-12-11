import { usersRouter } from "./routers/users";
import { createTRPCRouter } from "./trpc";
import { roomsRouter } from "./routers/rooms";
import { statsRouter } from "./routers/stats";
import { friendsRouter } from "./routers/friends";

export const appRouter = createTRPCRouter({
  rooms: roomsRouter,
  users: usersRouter,
  stats: statsRouter,
  friends: friendsRouter,
});

// export type definition of API
export type AppRouter = typeof appRouter;
