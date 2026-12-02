import assert from "node:assert/strict";
import test from "node:test";
import { ObserverCamera } from "../scripts/camera.js";
import { ObserverSocket } from "../scripts/socket.js";
import { fixture } from "./helpers/foundry.mjs";

function client(gm) {
  const env = fixture({ gm, settings: { cameraMode: "directed" } });
  const camera = new ObserverCamera();
  camera.setup();
  const socket = new ObserverSocket(camera);
  socket.setup();
  return { ...env, camera, socket };
}

const direct = (env, x) => env.canvas.pan({ x, y: 400, scale: 1 });

for (const generation of [13, 14]) {
  test(`v${generation}: observer loading after the GM recovers the missed Directed view`, () => {
    const gm = client(true);
    gm.game.release.generation = generation;
    direct(gm, 1200);
    const initial = gm.messages.at(-1);
    const observer = client(false);
    observer.game.release.generation = generation;
    observer.canvas.ready = false;
    observer.receive(initial);
    assert.equal(observer.camera.targetView, null);
    observer.canvas.ready = true;
    observer.hooks.callAll("canvasReady");
    const request = observer.messages.at(-1);
    assert.equal(request.type, "requestDirectedView");
    gm.activate();
    gm.receive(request);
    const reply = gm.messages.at(-1);
    observer.activate();
    observer.receive(reply);
    assert.deepEqual(observer.camera.targetView, { x: 1200, y: 400, scale: 1 });
  });
}

test("GM loading last broadcasts the view after an earlier observer request", () => {
  const observer = client(false);
  observer.hooks.callAll("canvasReady");
  const request = observer.messages.at(-1);
  const gm = client(true);
  gm.canvas.ready = false;
  gm.receive(request);
  assert.equal(gm.messages.length, 0);
  gm.canvas.ready = true;
  gm.canvas.stage.pivot.x = 1300;
  gm.hooks.callAll("canvasReady");
  gm.advance(100);
  const reply = gm.messages.at(-1);
  observer.activate();
  observer.receive(reply);
  assert.equal(observer.camera.targetView.x, 1300);
});

test("the final GM pan is sent once at the end of the sampling interval", () => {
  const gm = client(true);
  direct(gm, 100);
  gm.advance(20);
  direct(gm, 300);
  gm.advance(10);
  direct(gm, 700);
  assert.equal(gm.messages.length, 1);
  gm.advance(19);
  assert.equal(gm.messages.length, 1);
  gm.advance(1);
  assert.equal(gm.messages.length, 2);
  assert.equal(gm.messages.at(-1).position.x, 700);
  gm.advance(1000);
  assert.equal(gm.messages.length, 2);
});

test("continuous input keeps the configured interval and the final destination", () => {
  const gm = client(true);
  const sentAt = [];
  gm.game.socket.emit = (_channel, message) => sentAt.push({ time: performance.now(), message });
  for (let index = 0; index < 31; index++) {
    direct(gm, index * 100);
    gm.advance(10);
  }
  gm.advance(100);
  assert.equal(sentAt.at(-1).message.position.x, 3000);
  for (let index = 1; index < sentAt.length; index++) {
    assert.ok(sentAt[index].time - sentAt[index - 1].time >= 50);
  }
});

test("queued and initial pans cannot escape a canvas teardown", () => {
  const gm = client(true);
  direct(gm, 100);
  gm.advance(10);
  direct(gm, 900);
  gm.hooks.callAll("canvasReady");
  gm.hooks.callAll("canvasTearDown");
  gm.canvas.scene.id = "another-scene";
  gm.advance(1000);
  assert.equal(gm.messages.length, 1);
  direct(gm, 500);
  assert.equal(gm.messages.at(-1).sceneId, "another-scene");
  assert.equal(gm.messages.at(-1).position.x, 500);
});

test("changing the Scene without teardown still discards an old queued pan", () => {
  const gm = client(true);
  direct(gm, 100);
  gm.advance(10);
  direct(gm, 900);
  gm.canvas.scene.id = "another-scene";
  gm.advance(1000);
  assert.equal(gm.messages.length, 1);
});

test("changing modes cancels queued pans and entering Directed resynchronizes", () => {
  const gm = client(true);
  direct(gm, 100);
  gm.advance(10);
  direct(gm, 900);
  gm.settings.set("cameraMode", "disabled");
  gm.hooks.callAll("mk-observer.cameraModeChanged");
  gm.advance(1000);
  assert.equal(gm.messages.length, 1);
  const observer = client(false);
  observer.settings.set("cameraMode", "automatic");
  observer.hooks.callAll("mk-observer.cameraModeChanged");
  assert.equal(observer.messages.length, 0);
  observer.settings.set("cameraMode", "directed");
  observer.hooks.callAll("mk-observer.cameraModeChanged");
  assert.equal(observer.messages.at(-1).type, "requestDirectedView");
});

test("only the active Observer User can request a Directed view of the same Scene", () => {
  const gm = client(true);
  for (const senderId of ["player", "gm", "missing"]) {
    gm.receive({ type: "requestDirectedView", senderId, sceneId: "scene" });
  }
  gm.receive({ type: "requestDirectedView", senderId: "observer", sceneId: "elsewhere" });
  gm.game.users.get("observer").active = false;
  gm.receive({ type: "requestDirectedView", senderId: "observer", sceneId: "scene" });
  assert.equal(gm.messages.length, 0);
});

test("inactive GMs, other players and other Scenes cannot move the observer", () => {
  const observer = client(false);
  for (const senderId of ["player", "missing"]) {
    observer.receive({ type: "directedPan", senderId, sceneId: "scene", position: { x: 700, y: 400, scale: 1 } });
  }
  observer.game.users.get("gm").active = false;
  observer.receive({ type: "directedPan", senderId: "gm", sceneId: "scene", position: { x: 700, y: 400, scale: 1 } });
  observer.game.users.get("gm").active = true;
  observer.receive({ type: "directedPan", senderId: "gm", sceneId: "elsewhere", position: { x: 700, y: 400, scale: 1 } });
  assert.equal(observer.camera.targetView, null);
});

test("invalid zoom values are never sent or applied", () => {
  const gm = client(true);
  for (const scale of [0, -1, Infinity, NaN]) {
    gm.hooks.callAll("canvasPan", gm.canvas, { x: 500, y: 400, scale });
  }
  assert.equal(gm.messages.length, 0);
  const observer = client(false);
  for (const scale of [0, -1, Infinity, NaN]) observer.camera.applyDirectedPan({ x: 500, y: 400, scale });
  assert.equal(observer.camera.targetView, null);
});
