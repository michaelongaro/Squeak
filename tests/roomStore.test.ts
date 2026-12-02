import assert from "node:assert/strict";
import { test } from "node:test";
import { createRoomStore } from "../src/store/roomStore";

void test("room store instances keep their initial snapshots and state isolated", () => {
  const first = createRoomStore("first");
  const second = createRoomStore("second");

  first.getState().setRoomConfig((config) => ({ ...config, code: "ABCD" }));
  first.getState().setHoveredCell([0, 1]);

  assert.equal(first.getState().roomConfig.code, "ABCD");
  assert.equal(first.getInitialState().roomConfig.code, "");
  assert.deepEqual(first.getInitialState().roomConfig.playerIDsInRoom, ["first"]);
  assert.deepEqual(second.getState().roomConfig.playerIDsInRoom, ["second"]);
  assert.equal(second.getState().roomConfig.code, "");
  assert.equal(second.getState().hoveredCell, null);
  assert.notEqual(
    first.getState().fallbackPlayerIsDrawingFromDeckTimerIdRef,
    second.getState().fallbackPlayerIsDrawingFromDeckTimerIdRef,
  );
});

void test("room actions apply functional updates in order and skip no-op writes", () => {
  const store = createRoomStore("host");
  const { setCurrentVotes } = store.getState();
  let notifications = 0;
  const unsubscribe = store.subscribe(() => notifications++);

  setCurrentVotes((votes) => [...votes, "agree"]);
  setCurrentVotes((votes) => [...votes, "disagree"]);
  setCurrentVotes((votes) => votes);

  assert.deepEqual(store.getState().currentVotes, ["agree", "disagree"]);
  assert.equal(store.getState().setCurrentVotes, setCurrentVotes);
  assert.equal(notifications, 2);
  unsubscribe();
});
