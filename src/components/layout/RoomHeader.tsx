import type { ReactNode } from "react";
import { TutorialButton } from "~/components/dialogs/TutorialDialog";
import MobileSettingsTrigger from "~/components/TopRightControls/MobileSettingsTrigger";

export default function RoomHeader({ children }: { children: ReactNode }) {
  return (
    <header className="baseFlex sticky top-0 left-0 z-[105] w-screen !justify-start gap-4 border-b-2 border-white bg-gradient-to-br from-green-800 to-green-850 p-2 shadow-lg tablet:relative tablet:w-full tablet:bg-none tablet:shadow-none">
      {children}
      <div className="baseFlex absolute top-2 right-2 gap-1 tablet:static tablet:ml-auto">
        <TutorialButton className="size-9 shrink-0 md:size-9 [&_svg]:size-5 tablet:[&_svg]:size-6" />
        <MobileSettingsTrigger className="flex size-9 items-center justify-center tablet:hidden" />
      </div>
    </header>
  );
}
