import { useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { TbDoorEnter } from "react-icons/tb";
import { AiOutlinePlusCircle, AiOutlineInfoCircle } from "react-icons/ai";
import { IoStatsChart } from "react-icons/io5";
import LeaderboardDialog from "~/components/dialogs/LeaderboardDialog";
import { HiOutlineExternalLink } from "react-icons/hi";
import Image from "next/image";
import logo from "public/logo/squeakHomepageLogo.svg";
import {
  Button,
  buttonVariants,
  CardSuitAccents,
} from "~/components/ui/button";
import { useRoomStore } from "~/context/RoomContext";
import Link from "next/link";
import { Dialog, DialogTrigger } from "~/components/ui/dialog";
import { cn } from "~/lib/utils";

import D8Standard from "public/cards/Standard/8D.webp";
import KCStandard from "public/cards/Standard/KC.webp";
import AHStandard from "public/cards/Standard/AH.webp";

function MainOptions() {
  const viewportLabel = useRoomStore((state) => state.viewportLabel);

  const [hoveringOnAboutMe, setHoveringOnAboutMe] = useState(false);
  const [showLeaderboardDialog, setShowLeaderboardDialog] = useState(false);

  return (
    <motion.div
      key={"mainOptions"}
      initial={false}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
      className="baseVertFlex relative min-h-[100dvh] w-full gap-3 px-4 py-6"
    >
      <div className="baseVertFlex w-full max-w-[17.5rem] rounded-md border-2 border-white bg-gradient-to-br from-green-800 to-green-850 px-2 py-6 shadow-lg sm:p-6 lg:max-w-[22.25rem]">
        <div className="baseFlex pointer-events-none relative h-48 w-48 tablet:h-[300px] tablet:w-[300px]">
          <div className="baseFlex absolute top-0 h-[80px] w-48 overflow-hidden tablet:h-[120px] tablet:w-[300px]">
            <motion.div
              initial={{ translateY: 55 }}
              animate={{ translateY: 0 }}
              transition={{
                type: "spring",
                delay: 0.25,
              }}
              className="absolute top-[35px] left-[22px] w-[61px] tablet:top-[56px] tablet:left-[38px] tablet:w-[92px]"
            >
              <img
                src={D8Standard.src}
                alt="8 of Diamonds"
                fetchPriority="high"
                className="size-full rotate-[-22deg] rounded-[0.2rem]"
              />
            </motion.div>

            <motion.div
              initial={{ translateY: 65 }}
              animate={{ translateY: 0 }}
              transition={{
                type: "spring",
                delay: 0.15,
              }}
              className="absolute top-[20px] w-[61px] tablet:top-[35px] tablet:left-[106px] tablet:w-[92px]"
            >
              <img
                src={KCStandard.src}
                alt="King of Clubs"
                fetchPriority="high"
                className="size-full rounded-[0.2rem]"
              />
            </motion.div>

            <motion.div
              initial={{ translateY: 55 }}
              animate={{ translateY: 0 }}
              transition={{
                type: "spring",
                delay: 0.35,
              }}
              className="absolute top-[34px] left-[110px] w-[61px] tablet:top-[56px] tablet:left-[174px] tablet:w-[92px]"
            >
              <img
                src={AHStandard.src}
                alt="Ace of Hearts"
                fetchPriority="high"
                className="size-full rotate-[22deg] rounded-[0.2rem]"
              />
            </motion.div>
          </div>

          <h1 className="z-10">
            <Image
              src={logo}
              alt="Squeak"
              priority={true}
              className="size-48 tablet:size-[288px]"
            />
          </h1>
        </div>

        <p className="mt-2 text-center text-sm text-lightGreen">
          Squeak is free multiplayer solitaire for 2–8 players. Create a room
          for friends or practice against bots.
        </p>

        <nav aria-label="Play Squeak" className="baseVertFlex mt-8 gap-4">
          <HomeMenuLink href="/create" className="gap-[1.3rem]">
            <AiOutlinePlusCircle aria-hidden size="1.5rem" />
            Create room
          </HomeMenuLink>
          <HomeMenuLink href="/join" className="gap-[1.35rem]">
            <TbDoorEnter aria-hidden size="1.5rem" />
            Join room
          </HomeMenuLink>
          <HomeMenuLink href="/how-to-play">
            <AiOutlineInfoCircle aria-hidden size="1.5rem" />
            How to play
          </HomeMenuLink>

          <Dialog
            open={showLeaderboardDialog}
            onOpenChange={(isOpen) => setShowLeaderboardDialog(isOpen)}
          >
            <DialogTrigger
              render={
                <Button
                  variant={"secondary"}
                  showCardSuitAccents
                  onClick={() => setShowLeaderboardDialog(true)}
                  className="baseFlex h-16 w-full !justify-start gap-5"
                >
                  <IoStatsChart size={"1.5rem"} />
                  Leaderboard
                </Button>
              }
            />

            <LeaderboardDialog setShowDialog={setShowLeaderboardDialog} />
          </Dialog>
        </nav>
      </div>

      {!viewportLabel.includes("mobile") && (
        <div
          style={{
            transition: "all 0.3s ease-in-out",
          }}
          // leading-normal md:leading-6
          className={`baseFlex fixed border-lightGreen bg-darkGreen text-lightGreen ${hoveringOnAboutMe ? "shadow-md" : "shadow-none"} ${hoveringOnAboutMe ? "w-[18rem]" : "w-8"} right-2 bottom-2 !justify-end overflow-hidden rounded-full border-2 px-[0.75rem] py-[0.15rem] md:px-[0.7rem] md:py-0 lg:right-4 lg:bottom-4`}
          onPointerEnter={() => setHoveringOnAboutMe(true)}
          onPointerLeave={() => setHoveringOnAboutMe(false)}
        >
          <AnimatePresence>
            {hoveringOnAboutMe && (
              <motion.div
                key={"aboutMe"}
                initial={{
                  opacity: 0,
                  scale: 0,
                  translateX: -450, // used to avoid jumping of text when animating in
                }}
                animate={{ opacity: 1, scale: 1, translateX: 0 }}
                exit={{ opacity: 0, scale: 0 }}
                transition={{
                  opacity: { duration: 0.15 },
                  scale: { duration: 0.15 },
                  translateX: { duration: 0.55 },
                  ease: "easeOut",
                }}
                className="baseFlex absolute left-[2rem] gap-1.5 overflow-hidden text-sm"
              >
                Made by
                <a
                  href="https://www.michaelongaro.com"
                  target="_blank"
                  rel="noreferrer"
                  className="baseFlex gap-1 underline underline-offset-4"
                >
                  Michael Ongaro
                  <HiOutlineExternalLink
                    size={"0.95rem"}
                    className="mt-[2px]"
                  />
                </a>
              </motion.div>
            )}
          </AnimatePresence>
          <div className="text-base select-none md:text-xl">i</div>
        </div>
      )}

      <Link
        href="/privacy"
        className={buttonVariants({
          variant: "link",
          className: "text-sm !font-medium",
        })}
      >
        Privacy Policy
      </Link>
    </motion.div>
  );
}

export default MainOptions;

function HomeMenuLink({
  href,
  className,
  children,
}: {
  href: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      className={cn(
        buttonVariants({ variant: "secondary" }),
        "group relative h-16 w-full justify-start gap-5 border-lightGreen bg-darkGreen px-6 text-lightGreen hover:border-darkGreen hover:bg-lightGreen hover:text-darkGreen focus-visible:border-darkGreen focus-visible:bg-lightGreen focus-visible:text-darkGreen active:brightness-75",
        className,
      )}
    >
      {children}
      <CardSuitAccents className="opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100" />
    </Link>
  );
}
