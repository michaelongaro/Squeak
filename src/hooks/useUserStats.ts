import { api } from "~/utils/api";

export default function useUserStats(userID: string) {
  return api.stats.getStatsByID.useQuery(userID, {
    enabled: userID !== "",
    staleTime: 30_000,
  });
}
