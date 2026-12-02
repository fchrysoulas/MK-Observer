export function fixture({ gm = false, generation = 14, settings: overrides = {} } = {}) {
  let now = 100;
  let nextId = 0;
  const timers = new Map();
  let frames = [];
  const listeners = new Map();
  const resizeListeners = [];
  const messages = [];
  const receivers = [];
  const settings = new Map(Object.entries({
    observerUserId: "observer", cameraMode: "automatic", limitToScene: false,
    sceneMarginTop: 0, sceneMarginBottom: 0, sceneMarginLeft: 0, sceneMarginRight: 0,
    ignoreHidden: true, trackCombat: true, includeTargets: true, cameraPadding: 120,
    minimumScale: 0.25, maximumScale: 1, reactionDelay: 180,
    panSmoothTime: 650, zoomSmoothTime: 900, panDeadZone: 24, zoomDeadZone: 1,
    maximumPanSpeed: 1400, maximumZoomSpeed: 0.8, directedSampleInterval: 50,
    ...overrides
  }));
  const users = [
    { id: "observer", isGM: false, active: true },
    { id: "gm", isGM: true, active: true },
    { id: "player", isGM: false, active: true }
  ];
  users.get = (id) => users.find((user) => user.id === id);
  users.contents = users;
  const hooks = {
    on(name, callback) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push({ callback, once: false });
    },
    once(name, callback) {
      this.on(name, callback);
      listeners.get(name).at(-1).once = true;
    },
    callAll(name, ...args) {
      const current = [...(listeners.get(name) ?? [])];
      listeners.set(name, current.filter((entry) => !entry.once));
      for (const { callback } of current) callback(...args);
    }
  };
  const browser = {
    innerWidth: 1000, innerHeight: 800,
    addEventListener(name, callback) { if (name === "resize") resizeListeners.push(callback); },
    setTimeout(callback, delay = 0) {
      const id = ++nextId;
      timers.set(id, { callback, due: now + delay });
      return id;
    },
    clearTimeout(id) { timers.delete(id); },
    requestAnimationFrame(callback) { frames.push(callback); return ++nextId; }
  };
  class Canvas {
    constructor() {
      this.ready = true;
      this.scene = { id: "scene", getFlag: () => undefined };
      this.stage = { pivot: { x: 500, y: 400 }, position: { x: 500, y: 400 }, scale: { x: 1 } };
      this.dimensions = {
        sceneX: 0, sceneY: 0, sceneWidth: 2000, sceneHeight: 1600,
        rect: { x: 0, y: 0, width: 2000, height: 1600 }
      };
      this.app = { renderer: { screen: { width: 1000, height: 800 } } };
      this.grid = { size: 100 };
      this.tokens = { placeables: [], get(id) { return this.placeables.find((token) => token.id === id); } };
      this.pans = [];
    }

    _constrainView(view) {
      const complete = { x: this.stage.pivot.x, y: this.stage.pivot.y, scale: this.stage.scale.x, ...view };
      return this.viewConstraint ? this.viewConstraint(complete) : complete;
    }

    pan(view) {
      const constrained = this._constrainView(view);
      this.pans.push(constrained);
      Object.assign(this.stage.pivot, { x: constrained.x, y: constrained.y });
      this.stage.scale.x = constrained.scale;
      hooks.callAll("canvasPan", this, constrained);
    }
  }
  const canvas = new Canvas();
  const game = {
    user: users.get(gm ? "gm" : "observer"), users, release: { generation },
    modules: new Map([["mk-observer", { active: true }]]),
    settings: { get: (_namespace, key) => settings.get(key), settings: new Map() },
    socket: { emit: (_channel, message) => messages.push(message), on: (_channel, callback) => receivers.push(callback) }
  };
  const environment = {
    game, canvas, settings, messages, hooks, browser, Canvas,
    activate() {
      Object.assign(globalThis, { game, canvas, Hooks: hooks, window: browser });
      Object.defineProperty(globalThis, "performance", { configurable: true, value: { now: () => now } });
    },
    receive(message) { for (const callback of receivers) callback(message); },
    advance(milliseconds) {
      const end = now + milliseconds;
      while (true) {
        const next = [...timers].filter(([, timer]) => timer.due <= end).sort((a, b) => a[1].due - b[1].due)[0];
        if (!next) break;
        timers.delete(next[0]);
        now = next[1].due;
        next[1].callback();
      }
      now = end;
    },
    frame(count = 1) {
      for (let index = 0; index < count; index++) {
        now += 1000 / 60;
        const pending = frames;
        frames = [];
        for (const callback of pending) callback(now);
      }
    },
    resize() { for (const callback of resizeListeners) callback(); },
    currentView: () => ({ x: canvas.stage.pivot.x, y: canvas.stage.pivot.y, scale: canvas.stage.scale.x })
  };
  environment.activate();
  return environment;
}

export function token({ id = "hero", x = 750, y = 550, tracked = false, hidden = false, owned = true } = {}) {
  return {
    id, name: id, x, y, w: 100, h: 100, isVisible: !hidden,
    document: { hidden, getFlag: () => tracked },
    actor: { testUserPermission: (user) => owned && !user.isGM }
  };
}
