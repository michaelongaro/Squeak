import { useEffect } from "react";
import { useRoomStoreApi } from "~/context/RoomContext";

const recoveryDelayMs = 350;

function resumeAudioContext(context: AudioContext) {
  if (context.state === "running") return;

  // Autoplay restrictions can reject or leave this pending until another gesture.
  void context.resume().catch(() => undefined);
}

function audioClockIsRunning(context: AudioContext, since: number) {
  return context.state === "running" && context.currentTime > since;
}

export function useInitializeAudioContext() {
  const store = useRoomStoreApi();

  useEffect(() => {
    let recoveryTimer: number | undefined;
    let stalledPlayback: { context: AudioContext; time: number } | undefined;

    function cancelRecoveryCheck() {
      window.clearTimeout(recoveryTimer);
      recoveryTimer = undefined;
    }

    function replaceAudioContext() {
      const { audioContext, masterVolumeGainNode } = store.getState();
      let replacement: AudioContext | undefined;
      try {
        replacement = new AudioContext();
        const gain = replacement.createGain();
        gain.gain.value = masterVolumeGainNode?.gain.value ?? 1;
        gain.connect(replacement.destination);
        store.setState({ audioContext: replacement, masterVolumeGainNode: gain });
      } catch {
        void replacement?.close().catch(() => undefined);
        return;
      }

      stalledPlayback = undefined;
      if (audioContext && audioContext.state !== "closed") {
        void audioContext.close().catch(() => undefined);
      }
      return replacement;
    }

    function checkPlayback(context: AudioContext, mayReplace: boolean) {
      cancelRecoveryCheck();
      const time = context.currentTime;
      // Safari can report "running" while the audio clock is stalled.
      recoveryTimer = window.setTimeout(() => {
        recoveryTimer = undefined;
        if (document.hidden || store.getState().audioContext !== context) return;
        if (audioClockIsRunning(context, time)) {
          stalledPlayback = undefined;
          return;
        }

        stalledPlayback = { context, time };
        if (mayReplace) {
          const replacement = replaceAudioContext();
          if (replacement) {
            resumeAudioContext(replacement);
            checkPlayback(replacement, false);
          }
        }
      }, recoveryDelayMs);
    }

    function recoverAudio(fromGesture: boolean) {
      if (document.hidden) {
        cancelRecoveryCheck();
        return;
      }

      const { audioContext } = store.getState();
      if (!fromGesture && (!audioContext || recoveryTimer !== undefined)) return;

      const stalled =
        audioContext === stalledPlayback?.context &&
        audioContext.currentTime <= stalledPlayback.time;
      if (
        !audioContext ||
        audioContext.state === "closed" ||
        (fromGesture && stalled)
      ) {
        const replacement = replaceAudioContext();
        if (replacement) {
          resumeAudioContext(replacement);
          checkPlayback(replacement, false);
        }
        return;
      }

      // Retry within the gesture even if a foreground resume is still pending.
      resumeAudioContext(audioContext);
      if (
        recoveryTimer === undefined &&
        (!fromGesture || audioContext.state !== "running")
      ) {
        checkPlayback(audioContext, true);
      }
    }

    const handleForeground = () => recoverAudio(false);
    const handleUserInteraction = () => recoverAudio(true);
    const gestureEvents = ["pointerup", "touchend", "click", "keydown"];
    for (const event of gestureEvents) {
      window.addEventListener(event, handleUserInteraction, {
        capture: true,
        passive: true,
      });
    }
    document.addEventListener("visibilitychange", handleForeground);
    window.addEventListener("focus", handleForeground);
    window.addEventListener("pageshow", handleForeground);

    return () => {
      cancelRecoveryCheck();
      for (const event of gestureEvents) {
        window.removeEventListener(event, handleUserInteraction, true);
      }
      document.removeEventListener("visibilitychange", handleForeground);
      window.removeEventListener("focus", handleForeground);
      window.removeEventListener("pageshow", handleForeground);
    };
  }, [store]);
}
