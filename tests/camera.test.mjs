import assert from "node:assert/strict";
import test from "node:test";
import { ObserverCamera } from "../scripts/camera.js";
import { fixture, token } from "./helpers/foundry.mjs";

function cameraFixture(options) {
  const env = fixture(options);
  const camera = new ObserverCamera();
  camera.setup();
  env.hooks.callAll("ready");
  return { ...env, camera };
}

test("removing the final eligible token stops motion and clears its target", () => {
  const env = cameraFixture();
  env.canvas.tokens.placeables = [token()];
  env.camera.focus();
  env.frame(10);
  assert.ok(env.canvas.pans.length);
  env.canvas.tokens.placeables = [];
  env.hooks.callAll("deleteToken");
  env.advance(180);
  const lastView = env.currentView();
  env.frame(120);
  assert.equal(env.camera.targetView, null);
  assert.deepEqual(env.currentView(), lastView);
  env.canvas.tokens.placeables = [token()];
  env.hooks.callAll("createToken");
  env.advance(180);
  assert.ok(env.camera.targetView);
});

test("hidden or no longer player-owned tokens also clear stale framing", () => {
  for (const replacement of [token({ hidden: true }), token({ owned: false })]) {
    const env = cameraFixture();
    env.canvas.tokens.placeables = [token()];
    env.camera.focus();
    env.canvas.tokens.placeables = [replacement];
    env.camera.focus();
    assert.equal(env.camera.targetView, null);
  }
});

test("effective canvas limits eliminate unreachable zoom targets and redundant pans", () => {
  const env = cameraFixture();
  env.canvas.stage.scale.x = 2;
  env.canvas.stage.pivot = { x: 800, y: 600 };
  env.canvas.viewConstraint = (view) => ({ ...view, scale: Math.max(view.scale, 2) });
  env.canvas.tokens.placeables = [token()];
  env.camera.focus();
  env.frame(240);
  assert.equal(env.camera.targetView.scale, 2);
  assert.equal(env.canvas.pans.length, 0);
});

test("changed external bounds are applied to an existing Directed target", () => {
  const env = cameraFixture({ settings: { cameraMode: "directed" } });
  env.camera.applyDirectedPan({ x: 500, y: 400, scale: 1 });
  env.canvas.stage.scale.x = 2;
  env.canvas.viewConstraint = (view) => ({ ...view, scale: Math.max(view.scale, 2) });
  env.frame(240);
  assert.equal(env.canvas.pans.length, 0);
});

test("Gallery snapshots hold the camera and resume toward the latest Directed view", () => {
  const env = cameraFixture({ settings: { cameraMode: "directed" } });
  env.camera.applyDirectedPan({ x: 1400, y: 1000, scale: 1.5 });
  env.frame(20);
  const held = env.currentView();
  env.hooks.callAll("mk-scene-gallery.transitionStarted", "travel");
  env.camera.applyDirectedPan({ x: 900, y: 800, scale: 1 });
  env.frame(90);
  assert.deepEqual(env.currentView(), held);
  env.hooks.callAll("mk-scene-gallery.transitionEnded", "travel");
  env.frame(60);
  assert.notDeepEqual(env.currentView(), held);
  assert.ok(Math.abs(env.currentView().x - 900) < Math.abs(held.x - 900));
});

test("automatic framing resumes after transition completion or cancellation", () => {
  const env = cameraFixture();
  env.canvas.tokens.placeables = [token()];
  env.camera.focus();
  env.hooks.callAll("mk-scene-gallery.transitionStarted", "travel");
  env.hooks.callAll("canvasTearDown");
  env.canvas.tokens.placeables = [token({ x: 1200, y: 1000 })];
  env.hooks.callAll("canvasReady");
  env.frame(120);
  assert.equal(env.canvas.pans.length, 0);
  env.hooks.callAll("mk-scene-gallery.transitionEnded", "travel");
  env.frame(60);
  assert.ok(env.canvas.pans.length);
  assert.equal(env.camera.targetView.x, 1250);
});

test("ending an overlapping transition does not release another active snapshot", () => {
  const env = cameraFixture();
  env.canvas.tokens.placeables = [token()];
  env.camera.focus();
  env.hooks.callAll("mk-scene-gallery.transitionStarted", "first");
  env.hooks.callAll("mk-scene-gallery.transitionStarted", "second");
  env.hooks.callAll("mk-scene-gallery.transitionEnded", "first");
  env.frame(60);
  assert.equal(env.canvas.pans.length, 0);
  env.hooks.callAll("mk-scene-gallery.transitionEnded", "second");
  env.frame(60);
  assert.ok(env.canvas.pans.length);
});

test("Disabled mode stays manual after Gallery transitions and focus requests", () => {
  const env = cameraFixture({ settings: { cameraMode: "disabled" } });
  env.canvas.tokens.placeables = [token()];
  env.hooks.callAll("mk-scene-gallery.transitionStarted", "travel");
  env.hooks.callAll("mk-scene-gallery.transitionEnded", "travel");
  env.camera.scheduleFocus({ immediate: true, force: true });
  env.camera.applyDirectedPan({ x: 1400, y: 1000, scale: 2 });
  env.frame(120);
  assert.equal(env.camera.targetView, null);
  assert.equal(env.canvas.pans.length, 0);
});

for (const generation of [13, 14]) {
  for (const mode of ["automatic", "directed", "disabled"]) {
    test(`v${generation}: ${mode} respects viewport padding at every Scene edge`, () => {
      for (const margin of [-100, 100]) {
        for (const edge of ["Top", "Bottom", "Left", "Right"]) {
          const env = cameraFixture({ generation, settings: {
            cameraMode: mode, limitToScene: true, [`sceneMargin${edge}`]: margin
          } });
          const x = edge === "Left" ? -10000 : edge === "Right" ? 10000 : 1000;
          const y = edge === "Top" ? -10000 : edge === "Bottom" ? 10000 : 800;
          if (mode === "automatic") {
            env.canvas.tokens.placeables = [token({ x: x - 50, y: y - 50 })];
            env.camera.focus();
          } else if (mode === "directed") env.camera.applyDirectedPan({ x, y, scale: 1 });
          else env.canvas.pan({ x, y, scale: 1 });
          const view = mode === "disabled" ? env.currentView() : env.camera.targetView;
          const actual = edge === "Left" ? view.x * view.scale - 500
            : edge === "Right" ? (2000 - view.x) * view.scale - 500
              : edge === "Top" ? view.y * view.scale - 400 : (1600 - view.y) * view.scale - 400;
          assert.ok(Math.abs(actual - margin) < 0.001, `${mode} ${edge}: ${actual} != ${margin}`);
        }
      }
    });
  }
}

test("bounds use the actual stage origin when the canvas is offset", () => {
  const env = cameraFixture({ settings: { limitToScene: true, sceneMarginLeft: 100 } });
  env.canvas.stage.position.x = 350;
  const view = env.camera.constrainSceneView({ x: -10000, y: 800, scale: 1 });
  assert.equal(view.x, 450);
});

test("extreme negative margins still produce a valid viewport", () => {
  const env = cameraFixture({ settings: {
    limitToScene: true, sceneMarginLeft: -500, sceneMarginRight: -500,
    sceneMarginTop: -500, sceneMarginBottom: -500
  } });
  const view = env.camera.constrainSceneView({ x: 500, y: 400, scale: 0.001 });
  assert.ok([view.x, view.y, view.scale].every(Number.isFinite));
  assert.ok(view.scale > 0);
});

test("GMs and ordinary players keep their own camera and bounds", () => {
  for (const id of ["gm", "player"]) {
    const env = fixture({ settings: { limitToScene: true } });
    env.game.user = env.game.users.get(id);
    const camera = new ObserverCamera();
    camera.setup();
    assert.equal(camera.constrainSceneView({ x: -1000, y: -1000, scale: 0.1 }), null);
    camera.scheduleFocus({ immediate: true });
    env.canvas.pan({ x: -1000, y: -1000, scale: 0.1 });
    assert.equal(env.canvas.pans.length, 1);
    assert.equal(env.canvas.stage.pivot.x, -1000);
    assert.equal(camera.targetView, null);
  }
});

test("resizing recomputes automatic group framing", () => {
  const env = cameraFixture();
  env.canvas.tokens.placeables = [token({ x: 0 }), token({ id: "other", x: 1800 })];
  env.camera.focus();
  const previous = env.camera.targetView.scale;
  env.browser.innerWidth = 600;
  env.resize();
  assert.ok(env.camera.targetView.scale < previous);
});

test("canvas teardown cancels an outstanding token-focus timer", () => {
  const env = cameraFixture();
  env.canvas.tokens.placeables = [token()];
  env.camera.scheduleFocus();
  env.hooks.callAll("canvasTearDown");
  env.advance(180);
  assert.equal(env.camera.targetView, null);
});

test("native constraints cannot cause recursive scene-bound enforcement", () => {
  const env = cameraFixture({ settings: { limitToScene: true } });
  env.canvas.viewConstraint = (view) => ({ ...view, x: -1000 });
  env.canvas.pan({ x: -1000, y: 400, scale: 1 });
  assert.ok(env.canvas.pans.length <= 2);
});

test("the bounds API is available during setup before the first canvas draw", async () => {
  const env = fixture({ settings: { limitToScene: true } });
  globalThis.foundry = { applications: { api: {
    ApplicationV2: class {}, HandlebarsApplicationMixin: (Base) => Base
  } } };
  await import("../scripts/main.js");
  env.hooks.callAll("setup");
  const api = env.game.modules.get("mk-observer").api;
  assert.equal(typeof api.focus, "function");
  assert.deepEqual(api.constrainSceneView({ x: -1000, y: 800, scale: 1 }), { x: 500, y: 800, scale: 1 });
});
