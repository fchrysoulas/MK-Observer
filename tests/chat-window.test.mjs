import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { ObserverChatWindow } from "../scripts/chat-window.js";
import { fixture } from "./helpers/foundry.mjs";

class ChatElement {
  constructor() {
    const classes = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => classes.add(name)),
      contains: (name) => classes.has(name),
      toggle(name, enabled) { if (enabled) classes.add(name); else classes.delete(name); }
    };
    this.style = { setProperty() {}, removeProperty() {} };
  }

  querySelectorAll() { return []; }
}

function chatFixture({ generation = 14, mode = "popout", readOnly = true } = {}) {
  const env = fixture({ generation, settings: {
    chatMode: mode, chatWidth: 380, chatHeight: 360, chatLeft: 20, chatTop: 80,
    chatReadOnly: readOnly
  } });
  globalThis.Element = globalThis.HTMLElement = ChatElement;
  globalThis.MutationObserver = class { observe() {} };
  globalThis.document = { body: new ChatElement(), getElementById: () => null };
  const popout = {
    isPopout: true,
    element: new ChatElement(),
    // ApplicationV2 freezes the top-level options, leaving nested values mutable.
    options: Object.freeze({ position: { width: "auto", height: "auto" } }),
    position: { width: "auto", height: "auto", left: 0, top: 0 },
    naturalHeight: 1600,
    setPosition: mock.fn(function (position) {
      Object.assign(this.position, position);
      if (this.position.height === "auto") this.position.height = this.naturalHeight;
      return this.position;
    }),
    // Core calls _refit after adding, updating or deleting messages. Its choice
    // to measure content is based on options.position, not the current frame.
    refit() {
      const update = {};
      if (this.options.position.width === "auto") update.width = "auto";
      if (this.options.position.height === "auto") update.height = "auto";
      if (Object.keys(update).length) this.setPosition(update);
    },
    detachWindow: mock.fn(async function () { return this; }),
    close: mock.fn(async () => {})
  };
  globalThis.ui = { chat: { popout, scrollBottom: mock.fn(async () => {}) } };
  const controller = new ObserverChatWindow();
  controller.setup();
  return { ...env, controller, popout };
}

for (const generation of [13, 14]) {
  for (const readOnly of [false, true]) {
    test(`v${generation}: Floating Chat Window retains its size as D&D cards change (read-only ${readOnly})`, async () => {
      const env = chatFixture({ generation, readOnly });
      assert.equal(await env.controller.open(), env.popout);
      assert.equal(env.popout.position.height, 360);
      assert.equal(env.popout.element.classList.contains("mk-observer-chat-read-only"), readOnly);
      for (const naturalHeight of [2200, 3400, 900]) {
        env.popout.naturalHeight = naturalHeight;
        env.popout.refit();
        assert.equal(env.popout.position.height, 360);
        assert.equal(env.popout.position.width, 380);
      }
      assert.equal(env.popout.detachWindow.mock.callCount(), 0);
      assert.equal(await env.controller.close(), true);
      assert.equal(env.popout.close.mock.callCount(), 1);
    });
  }
}

test("render finalization cannot replace the configured height with an already-queued auto height", () => {
  const env = chatFixture();
  const options = { position: { width: "auto", height: "auto" } };
  env.hooks.callAll("renderChatLog", env.popout, env.popout.element, {}, options);
  // ApplicationV2 applies the render position after dispatching render hooks.
  env.popout.setPosition(options.position);
  assert.equal(env.popout.position.height, 360);
  assert.equal(env.popout.position.width, 380);
  env.popout.refit();
  assert.equal(env.popout.position.height, 360);
});

test("rerendered chat frames are marked and keep their configured dimensions", async () => {
  const env = chatFixture();
  await env.controller.open();
  env.popout.element = new ChatElement();
  env.hooks.callAll("renderChatLog", env.popout, env.popout.element, {}, {});
  assert.equal(env.popout.element.classList.contains("mk-observer-chat-window"), true);
  env.popout.naturalHeight = 3000;
  env.popout.refit();
  assert.equal(env.popout.position.height, 360);
});

test("v13 Detached Browser Window fallback keeps the floating height", async () => {
  const env = chatFixture({ generation: 13, mode: "detached" });
  const original = console.info;
  console.info = () => {};
  try {
    await env.controller.open();
  } finally {
    console.info = original;
  }
  env.popout.refit();
  assert.equal(env.popout.position.height, 360);
  assert.equal(env.popout.detachWindow.mock.callCount(), 0);
});

test("v14 detachment still opens using the configured initial height", async () => {
  const env = chatFixture({ generation: 14, mode: "detached" });
  await env.controller.open();
  assert.equal(env.popout.position.height, 360);
  assert.equal(env.popout.detachWindow.mock.callCount(), 1);
  assert.equal(env.controller.chatApp, env.popout);
});

for (const mode of ["disabled", "notifications"]) {
  test(`${mode} mode leaves manually opened popouts' sizes untouched`, () => {
    const env = chatFixture({ mode });
    const options = { position: { height: "auto" } };
    env.hooks.callAll("renderChatLog", env.popout, env.popout.element, {}, options);
    assert.equal(env.popout.options.position.height, "auto");
    assert.equal(options.position.height, "auto");
    assert.equal(env.popout.setPosition.mock.callCount(), 0);
    assert.equal(env.popout.element.classList.contains("mk-observer-chat-window"), false);
  });
}

test("GMs and other players keep their chat sizing", async () => {
  for (const id of ["gm", "player"]) {
    const env = chatFixture();
    env.game.user = env.game.users.get(id);
    assert.equal(await env.controller.open(), null);
    env.hooks.callAll("renderChatLog", env.popout, env.popout.element, {}, { position: { height: "auto" } });
    assert.equal(env.popout.options.position.height, "auto");
    assert.equal(env.popout.setPosition.mock.callCount(), 0);
  }
});
