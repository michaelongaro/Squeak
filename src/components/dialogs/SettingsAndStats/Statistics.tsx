import { Fragment } from "react";
import { motion } from "framer-motion";
import { useUserIDContext } from "~/context/UserIDContext";
import useUserStats from "~/hooks/useUserStats";
import { cn } from "~/lib/utils";

const statisticRows = [
  { label: "Total Squeaks", field: "squeaks" },
  { label: "Average cards left in Squeak pile", field: "averageLeftInSqueak" },
  { label: "Average rank per round", field: "averageFinishingPlace" },
  { label: "Highest score per round", field: "highestScore" },
  { label: "Total games played", field: "totalGamesPlayed" },
] as const;

export function StatisticsRows({ inSheet = false }: { inSheet?: boolean }) {
  const userID = useUserIDContext();
  const { data: userStats, isLoading } = useUserStats(userID);

  return (
    <div
      className={cn(
        "baseVertFlex rounded-md border-2 border-current p-4",
        inSheet
          ? "m-4 mt-8 gap-3 font-semibold text-darkGreen"
          : "gap-6 text-lightGreen",
      )}
    >
      {statisticRows.map(({ label, field }) => (
        <Fragment key={field}>
          <div
            className={cn(
              "baseFlex w-full !justify-between",
              inSheet ? "gap-8" : "gap-12",
            )}
          >
            <div>{label}</div>
            <div className="w-16 text-right">
              {isLoading ? (
                <div
                  className="inline-block size-4 animate-spin rounded-full border-2 border-current border-t-transparent"
                  role="status"
                  aria-label="Loading"
                />
              ) : (
                (userStats?.[field] ?? "—")
              )}
            </div>
          </div>
          {inSheet && (
            <div className="h-px w-full bg-darkGreen/70 last:hidden" />
          )}
        </Fragment>
      ))}
    </div>
  );
}

export default function Statistics() {
  return (
    <motion.div
      key="statistics"
      initial={{ opacity: 0, x: "25%" }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: "25%" }}
      transition={{ duration: 0.5, ease: "easeInOut" }}
      className="baseVertFlex text-lightGreen"
    >
      <StatisticsRows />
    </motion.div>
  );
}
