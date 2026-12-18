import { useContext } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { IoSettingsSharp } from "react-icons/io5";
import { SettingsDrawerContext } from "~/components/drawers/SettingsDrawerContext";
import { DrawerTrigger } from "~/components/ui/drawer";
import { useRoomStoreFields } from "~/context/RoomContext";
import { cn } from "~/lib/utils";

export default function MobileSettingsTrigger({
  className,
  disabled,
  showInviteNotification = true,
}: {
  className?: string;
  disabled?: boolean;
  showInviteNotification?: boolean;
}) {
  const drawerHandle = useContext(SettingsDrawerContext);
  const { newInviteNotification } = useRoomStoreFields((state) => ({
    newInviteNotification: state.newInviteNotification,
  }));

  if (!drawerHandle) return null;

  return (
    <DrawerTrigger
      handle={drawerHandle}
      aria-label="Settings"
      className={cn("group", className)}
      disabled={disabled}
    >
      <div className="baseFlex relative">
        <IoSettingsSharp className="size-5 text-lightGreen transition-all duration-200 group-data-popup-open:rotate-[25deg] active:brightness-50" />
        <AnimatePresence mode="wait">
          {showInviteNotification && newInviteNotification && (
            <motion.div
              key="friendsListInviteNotificationMobile"
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.5 }}
              transition={{ duration: 0.25 }}
              className="baseFlex absolute -top-[5px] -right-[5px] size-3"
            >
              <div
                style={{ animationDuration: "2s" }}
                className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-75"
              />
              <div className="relative size-3 rounded-full bg-red-600" />
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </DrawerTrigger>
  );
}
