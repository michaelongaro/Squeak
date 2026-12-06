import type { ReactNode } from "react";
import { TutorialButton } from "~/components/dialogs/TutorialDialog";

export default function RoomHeader({ children }: { children: ReactNode }) {
  return (
    <header className="baseFlex sticky top-0 left-0 z-[105] w-screen !justify-start gap-4 border-b-2 border-white bg-gradient-to-br from-green-800 to-green-850 p-2 shadow-lg tablet:relative tablet:w-full tablet:bg-none tablet:shadow-none">
      {children}
      <TutorialButton className="ml-auto hidden shrink-0 md:size-9 tablet:inline-flex" />
    </header>
  );
}
