import { Range, getTrackBackground } from "react-range";
import { useRoomStoreFields } from "../../context/RoomContext";
import {
  BsFillVolumeMuteFill,
  BsFillVolumeUpFill,
  BsFillVolumeDownFill,
} from "react-icons/bs";
import { motion, AnimatePresence } from "framer-motion";

const volumeIcons = {
  mute: BsFillVolumeMuteFill,
  low: BsFillVolumeDownFill,
  high: BsFillVolumeUpFill,
};

function AudioLevelSlider() {
  const { currentVolume, setCurrentVolume } = useRoomStoreFields((state) => ({
    currentVolume: state.currentVolume,
    setCurrentVolume: state.setCurrentVolume,
  }));

  const volume = currentVolume ?? 25;
  const icon = volume === 0 ? "mute" : volume < 50 ? "low" : "high";
  const VolumeIcon = volumeIcons[icon];

  return (
    <div className="group relative size-11 shrink-0">
      <div className="absolute inset-y-0 right-0 flex w-11 items-center justify-end overflow-clip rounded-md border-2 border-lightGreen bg-darkGreen text-lightGreen transition-[width] duration-200 ease-out group-hover:w-61 group-has-[:focus-visible]:w-61 motion-reduce:transition-none">
        {/* Keep the track and icon in place while the panel reveals them. */}
        <div className="flex w-60 shrink-0 items-center gap-2 pl-2">
          <span aria-hidden className="w-8 shrink-0 text-center tabular-nums">
            {volume}
          </span>
          <Range
            label="Volume slider"
            step={1}
            min={0}
            max={100}
            values={[volume]}
            onChange={([value]) => {
              if (value !== undefined) setCurrentVolume(value);
            }}
            renderTrack={({ props, children }) => (
              <div {...props} className="flex h-6 w-36 shrink-0 items-center">
                <div
                  className="pointer-events-none h-[7px] w-full rounded-sm"
                  style={{
                    background: getTrackBackground({
                      values: [volume],
                      colors: ["hsl(120deg 100% 86%)", "#d4d4d8"],
                      min: 0,
                      max: 100,
                    }),
                  }}
                />
                {children}
              </div>
            )}
            renderThumb={({ props: { key, ...props } }) => (
              <div
                key={key}
                {...props}
                className="top-0 left-0 size-4 rounded-[0.175rem] bg-lightGreen focus-visible:outline-2 focus-visible:outline-offset-2"
              />
            )}
          />

          <div aria-hidden className="grid size-10 shrink-0 place-items-center">
            <AnimatePresence initial={false}>
              <motion.div
                key={icon}
                initial={{ opacity: 0, scale: 0.5 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.5 }}
                className="col-start-1 row-start-1"
              >
                <VolumeIcon size="1.5rem" />
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}

export default AudioLevelSlider;
