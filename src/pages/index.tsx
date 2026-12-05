import { useState } from "react";
import { api } from "~/utils/api";
import { SignInButton, SignUpButton, useAuth } from "@clerk/nextjs";
import { AnimatePresence, motion } from "framer-motion";
import { useUserIDContext } from "~/context/UserIDContext";
import TutorialDialog from "~/components/dialogs/TutorialDialog";
import { TbDoorEnter } from "react-icons/tb";
import { AiOutlinePlusCircle, AiOutlineInfoCircle } from "react-icons/ai";
import { IoStatsChart } from "react-icons/io5";
import PlayerIcon from "~/components/playerIcons/PlayerIcon";
import LeaderboardDialog from "~/components/dialogs/LeaderboardDialog";
import { HiOutlineExternalLink } from "react-icons/hi";
import Image from "next/image";
import logo from "public/logo/squeakHomepageLogo.svg";
import { Button, buttonVariants } from "~/components/ui/button";
import { useRouter } from "next/router";
import { useRoomStore } from "~/context/RoomContext";
import Link from "next/link";
import { Dialog, DialogTrigger } from "~/components/ui/dialog";

import D8Standard from "public/cards/Standard/8D.webp";
import KCStandard from "public/cards/Standard/KC.webp";
import AHStandard from "public/cards/Standard/AH.webp";

function MainOptions() {
  const { isSignedIn } = useAuth();
  const userID = useUserIDContext();
  const { push } = useRouter();

  // probably want to remove the default "refetch on page focus" behavior
  const { data: user } = api.users.getUserByID.useQuery(userID, {
    enabled: userID !== "",
  });

  const viewportLabel = useRoomStore((state) => state.viewportLabel);

  const [hoveringOnAboutMe, setHoveringOnAboutMe] = useState(false);
  const [showTutorialDialog, setShowTutorialDialog] = useState(false);
  const [showLeaderboardDialog, setShowLeaderboardDialog] = useState(false);

  return (
    <motion.div
      key={"mainOptions"}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.5 }}
      className="baseFlex relative min-h-[100dvh] w-full py-4"
    >
      {isSignedIn !== undefined && (
        <div className="baseVertFlex w-[17.5rem] rounded-md border-2 border-white bg-gradient-to-br from-green-800 to-green-850 p-6 shadow-lg lg:w-[22.25rem] desktop:p-8">
          <div className="baseFlex pointer-events-none relative h-48 w-48 tablet:h-[300px] tablet:w-[300px]">
            <div className="baseFlex absolute top-0 h-[80px] w-48 overflow-hidden tablet:h-[120px] tablet:w-[300px]">
              <motion.div
                initial={{ translateY: 55 }}
                animate={{ translateY: 0 }}
                transition={{
                  type: "spring",
                  delay: 0.25,
                }}
                className="absolute left-[22px] top-[35px] w-[61px] tablet:left-[38px] tablet:top-[56px] tablet:w-[92px]"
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
                className="absolute top-[20px] w-[61px] tablet:left-[106px] tablet:top-[35px] tablet:w-[92px]"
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
                className="absolute left-[110px] top-[34px] w-[61px] tablet:left-[174px] tablet:top-[56px] tablet:w-[92px]"
              >
                <img
                  src={AHStandard.src}
                  alt="Ace of Hearts"
                  fetchPriority="high"
                  className="size-full rotate-[22deg] rounded-[0.2rem]"
                />
              </motion.div>
            </div>

            <Image
              src={logo}
              alt="Squeak logo"
              priority={true}
              className="z-10 size-48 tablet:size-[288px]"
            />
          </div>

          {isSignedIn ? (
            <AnimatePresence mode={"popLayout"}>
              {user?.username ? (
                <motion.div
                  key={"loadedUser"}
                  initial={{ opacity: 0, scale: 0.5 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.5 }}
                  transition={{ duration: 0.25 }}
                  className="baseFlex gap-4"
                >
                  <>
                    <PlayerIcon
                      avatarPath={user?.avatarPath}
                      borderColor={user?.color}
                      size={"2.75rem"}
                    />
                    <div className="text-lightGreen">{user?.username}</div>
                  </>
                </motion.div>
              ) : (
                <motion.div
                  key={"loadingUser"}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0, scale: 0.5 }}
                  transition={{ duration: 0.15 }}
                  className="baseFlex gap-4"
                >
                  <div className="size-11 animate-pulse rounded-[50%] bg-muted/50"></div>
                  <div className="h-6 w-28 animate-pulse rounded-md bg-muted/50"></div>
                </motion.div>
              )}
            </AnimatePresence>
          ) : (
            <div className="baseFlex gap-4">
              <SignUpButton mode="modal">
                <Button className="w-28 text-sm font-medium">Sign up</Button>
              </SignUpButton>
              <SignInButton mode="modal">
                <Button
                  variant={"secondary"}
                  className="!px-4 text-sm font-medium"
                >
                  Sign in
                </Button>
              </SignInButton>
            </div>
          )}

          <div className="baseVertFlex mt-8 gap-4">
            <Dialog
              open={showTutorialDialog}
              onOpenChange={(isOpen) => setShowTutorialDialog(isOpen)}
            >
              <DialogTrigger
                render={
                  <Button
                    variant={"secondary"}
                    showCardSuitAccents
                    onClick={() => setShowTutorialDialog(true)}
                    className="baseFlex h-16 w-full !justify-start gap-5"
                  >
                    <AiOutlineInfoCircle size={"1.5rem"} />
                    How to play
                  </Button>
                }
              />

              <TutorialDialog setShowDialog={setShowTutorialDialog} />
            </Dialog>

            <Button
              variant={"secondary"}
              showCardSuitAccents
              onClick={() => push("/create")}
              className="baseFlex h-16 w-full !justify-start gap-[1.3rem]"
            >
              <AiOutlinePlusCircle size={"1.5rem"} />
              Create room
            </Button>

            <Button
              variant={"secondary"}
              showCardSuitAccents
              onClick={() => push("/join")}
              className="baseFlex h-16 w-full !justify-start gap-[1.35rem]"
            >
              <TbDoorEnter size={"1.5rem"} />
              Join room
            </Button>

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
          </div>
        </div>
      )}

      {!viewportLabel.includes("mobile") && (
        <div
          style={{
            transition: "all 0.3s ease-in-out",
          }}
          // leading-normal md:leading-6
          className={`baseFlex fixed border-lightGreen bg-darkGreen text-lightGreen ${hoveringOnAboutMe ? "shadow-md" : "shadow-none"} ${hoveringOnAboutMe ? "w-[18rem]" : "w-8"} bottom-2 right-2 !justify-end overflow-hidden rounded-full border-2 px-[0.75rem] py-[0.15rem] md:px-[0.7rem] md:py-0 lg:bottom-4 lg:right-4`}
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
          <div className="select-none text-base md:text-xl">i</div>
        </div>
      )}

      <Link
        href="/privacy"
        className={buttonVariants({
          variant: "link",
          className: "absolute bottom-[-2rem] text-sm !font-medium desktop:bottom-3",
        })}
      >
        Privacy Policy
      </Link>
    </motion.div>
  );
}

export default MainOptions;
