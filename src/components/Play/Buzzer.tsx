import { useState } from "react";
import { socket } from "~/lib/socket";
import { motion } from "framer-motion";
import { useRoomStoreFields } from "../../context/RoomContext";
import baseplate from "../../../public/buzzer/baseplate.png";
import squeakBuzzer from "../../../public/buzzer/buzzerButton.png";
interface IBuzzer {
  playerID: string;
  roomCode: string;
  interactive: boolean;
}

function Buzzer({ playerID, roomCode, interactive }: IBuzzer) {
  const {
    audioContext,
    masterVolumeGainNode,
    squeakButtonPressBuffer,
    playerIDWhoSqueaked,
    showScoreboard,
  } = useRoomStoreFields((state) => ({
    audioContext: state.audioContext,
    masterVolumeGainNode: state.masterVolumeGainNode,
    squeakButtonPressBuffer: state.squeakButtonPressBuffer,
    playerIDWhoSqueaked: state.playerIDWhoSqueaked,
    showScoreboard: state.showScoreboard,
  }));

  const [hoveringOnButton, setHoveringOnButton] = useState<boolean>(false);
  const [pointerDownOnButton, setPointerDownOnButton] =
    useState<boolean>(false);

  const remotePress =
    !interactive && playerIDWhoSqueaked === playerID && !showScoreboard;

  return (
    <motion.div
      id={`${playerID}Buzzer`}
      initial={{ opacity: 0, scale: 0 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{
        opacity: { duration: 0.25, ease: "linear" },
        scale: {
          type: "spring",
          bounce: 0.65,
        },
      }}
      style={{
        filter: hoveringOnButton
          ? "drop-shadow(0px 0px 5px rgba(184,184,184,1))"
          : "none",
        cursor: interactive ? "pointer" : "default",
        transition: "filter 150ms ease-in-out",
        animation:
          hoveringOnButton || !interactive ? "none" : "pulse 3s infinite",
        zIndex: 100,
      }}
      className="relative h-[30px] w-[50px] rounded-[50%] tablet:h-[35px] tablet:w-[57px] desktop:h-[40px] desktop:w-[65px]"
      onPointerEnter={() => {
        if (interactive) setHoveringOnButton(true);
      }}
      onPointerLeave={() => {
        if (interactive) {
          setHoveringOnButton(false);
          setPointerDownOnButton(false);
        }
      }}
      onPointerDown={() => {
        if (interactive) setPointerDownOnButton(true);
      }}
      onPointerUp={() => {
        if (interactive) setPointerDownOnButton(false);
      }}
      onClick={() => {
        if (interactive && !playerIDWhoSqueaked && !showScoreboard) {
          socket.emit("roundOver", {
            playerWhoSqueakedID: playerID,
            roomCode,
          });

          if (audioContext && masterVolumeGainNode) {
            const squeakButtonPressSoundSource =
              audioContext.createBufferSource();
            squeakButtonPressSoundSource.buffer = squeakButtonPressBuffer;

            squeakButtonPressSoundSource.connect(masterVolumeGainNode);
            squeakButtonPressSoundSource.start();
          }
        }
      }}
    >
      {/* grey baseplate for button */}
      <div className="absolute top-0 left-0 z-[140]">
        <img
          draggable={false}
          src={baseplate.src}
          alt="baseplate for buzzer"
          className="h-[32px] w-[50px] tablet:h-[35px] tablet:w-[57px] desktop:h-[40px] desktop:w-[75px]"
        />
      </div>

      {/* actual button container */}
      <div className="absolute top-[-3px] left-[5px] z-[140] h-[28px] w-[40px] tablet:top-[-3px] tablet:left-[9px] tablet:h-[30px] tablet:w-[40px] desktop:top-[-5px] desktop:left-[7.5px] desktop:h-[35px] desktop:w-[50px]">
        <motion.img
          initial={false}
          animate={
            remotePress
              ? { y: [0, 6, 0], rotateX: [0, 50, 0] }
              : {
                  y: pointerDownOnButton ? 6 : 0,
                  rotateX: pointerDownOnButton ? 50 : 0,
                }
          }
          transition={{ duration: remotePress ? 0.3 : 0.15, ease: "easeInOut" }}
          draggable={false}
          src={squeakBuzzer.src}
          alt="buzzer"
          className="absolute h-[28px] w-[40px] tablet:h-[30px] tablet:w-[40px] desktop:h-[35px] desktop:w-[50px]"
        />
      </div>
    </motion.div>
  );
}

export default Buzzer;
