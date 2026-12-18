import { useState } from "react";
import { IoClose } from "react-icons/io5";
import { AiOutlineInfoCircle } from "react-icons/ai";
import { MdQuestionMark } from "react-icons/md";
import TutorialContent from "~/components/tutorial/TutorialContent";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

export function TutorialButton({
  className,
  label = "How to play",
  tooltipSide = "left",
}: {
  className?: string;
  label?: string;
  tooltipSide?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);

  return (
    <TooltipProvider>
      <Tooltip>
        <Dialog open={open} onOpenChange={setOpen}>
          <TooltipTrigger
            aria-label={label}
            render={
              <DialogTrigger
                render={
                  <Button
                    variant="text"
                    className={cn("size-10 !p-0 md:size-11", className)}
                  >
                    <MdQuestionMark size="1.5rem" />
                  </Button>
                }
              />
            }
          />
          <TooltipContent
            side={tooltipSide}
            sideOffset={8}
            className="baseFlex gap-2 rounded-md border-2 bg-gradient-to-br from-green-800 to-green-850 px-4 py-1 text-lightGreen"
          >
            <p>{label}</p>
          </TooltipContent>
          <TutorialDialog setShowDialog={setOpen} />
        </Dialog>
      </Tooltip>
    </TooltipProvider>
  );
}

interface ITutorialDialog {
  setShowDialog: React.Dispatch<React.SetStateAction<boolean>>;
}

function TutorialDialog({ setShowDialog }: ITutorialDialog) {
  return (
    <DialogContent className="baseVertFlex h-[95%] w-[95%] !justify-start overflow-hidden rounded-md rounded-t-md border-2 border-white bg-gradient-to-br from-green-800 to-green-850 shadow-lg tablet:max-h-[90dvh] tablet:max-w-4xl">
      <div className="sr-only">
        <DialogTitle>How to play</DialogTitle>
        <DialogDescription>Learn how to play Squeak</DialogDescription>
      </div>

      <div className="baseFlex relative z-10 w-full shrink-0 rounded-t-md bg-gradient-to-br from-green-800 to-green-850 py-3 shadow-lg sm:py-4">
        {/* FYI: had a regular bottom border implementation, however a Safari 18.2 caused the border to be
        discolored/invisible... so this is the workaround */}
        <div className="absolute bottom-0 left-0 h-[1px] w-full bg-white"></div>

        <div className="baseFlex gap-2 text-lg font-medium text-lightGreen selectable-content lg:text-xl">
          <AiOutlineInfoCircle size={"1.5rem"} />
          How to play
        </div>

        <Button
          variant={"text"}
          size={"icon"}
          className="!absolute top-1 right-1 size-8"
          onClick={() => setShowDialog(false)}
        >
          <IoClose size={"1.5rem"} />
        </Button>
      </div>

      <div className="min-h-0 w-full flex-1 overflow-y-auto overscroll-contain">
        <div className="baseVertFlex mx-auto w-full !justify-start gap-16 px-6 py-8 selectable-content md:px-10 tablet:max-w-3xl">
          <TutorialContent heading="h3" />
        </div>
      </div>
    </DialogContent>
  );
}

export default TutorialDialog;
