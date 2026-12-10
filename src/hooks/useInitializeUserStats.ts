import { useEffect } from "react";
import { useAuth } from "@clerk/nextjs";
import { api } from "~/utils/api";
import useUserStats from "./useUserStats";

function useInitializeUserStats() {
  const { userId } = useAuth();
  const { data: currentUserStats } = useUserStats(userId ?? "");
  const utils = api.useUtils();
  const { mutate: initializeUser, variables: initializedUserId } =
    api.stats.initializeUser.useMutation({
      onSuccess(stats, userId) {
        if (stats) utils.stats.getStatsByID.setData(userId, stats);
      },
    });

  useEffect(() => {
    if (userId && currentUserStats === null && initializedUserId !== userId) {
      initializeUser(userId);
    }
  }, [userId, currentUserStats, initializedUserId, initializeUser]);
}

export default useInitializeUserStats;
