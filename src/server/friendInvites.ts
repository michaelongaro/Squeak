import { Prisma } from "~/generated/client";
import type { PrismaClient } from "~/generated/client";
import { notifyFriends } from "~/server/socket/friendPresence";

export function readRoomInvite(id: string) {
  const [senderId = "", roomCode] = id.split(":", 2);
  return { senderId, roomCode };
}

// Serializing the read and write prevents simultaneous actions from overwriting
// an invite or leaving the two sides of a friendship out of sync.
export async function updateFriendLists<T>(
  db: PrismaClient,
  update: (tx: Prisma.TransactionClient) => Promise<T>,
) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await db.$transaction(update, { isolationLevel: "Serializable" });
    } catch (error) {
      if (
        attempt >= 3 ||
        !(error instanceof Prisma.PrismaClientKnownRequestError) ||
        error.code !== "P2034"
      ) {
        throw error;
      }
    }
  }
}

export async function consumeRoomInvites(
  db: PrismaClient,
  userId: string,
  roomCode: string,
) {
  const changed = await updateFriendLists(db, async (tx) => {
    const user = await tx.user.findUnique({
      where: { userId },
      select: { roomInviteIDs: true },
    });
    if (!user) return false;

    const remaining = user.roomInviteIDs.filter(
      (id) => readRoomInvite(id).roomCode !== roomCode,
    );
    if (remaining.length === user.roomInviteIDs.length) return false;

    await tx.user.update({
      where: { userId },
      data: { roomInviteIDs: remaining },
    });
    return true;
  });
  if (changed) notifyFriends([userId]);
}
