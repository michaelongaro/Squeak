// Matches the card transitions in Play.module.css.
export const roundCardTransitionMs = 350;
export const boardCardFlightMs = 375;

const countdownStepMs = 1000;
export const roomCountdownSeconds = 3;
export const roomCountdownMs = roomCountdownSeconds * countdownStepMs;

export function startRoomCountdown(
  onTick: (value: number) => void,
  onComplete?: () => void,
) {
  onTick(roomCountdownSeconds);
  const timers: ReturnType<typeof setTimeout>[] = [];
  for (let value = roomCountdownSeconds - 1; value > 0; value--) {
    timers.push(
      setTimeout(() => onTick(value), roomCountdownMs - value * countdownStepMs),
    );
  }
  if (onComplete) timers.push(setTimeout(onComplete, roomCountdownMs));
  return () => timers.forEach(clearTimeout);
}
