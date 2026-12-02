import { CAMERA_MODES, SOCKET_NAME, SETTINGS } from "./constants.js";
import { debug, getSetting, isActiveGM, isObserverClient } from "./utils.js";

export class ObserverSocket {
  constructor(camera) {
    this.camera = camera;
    this.lastDirectedSent = -Infinity;
    this.directedTimer = null;
    this.currentViewTimer = null;
    this.pendingDirectedView = null;
  }

  setup() {
    game.socket.on(SOCKET_NAME, (message) => this.#receive(message));
    Hooks.on("canvasTearDown", () => this.#clearDirectedTimers());
    Hooks.on("mk-observer.cameraModeChanged", () => {
      this.#clearDirectedTimers();
      if (game.user.isGM) this.#sendCurrentViewSoon();
      else this.#requestDirectedView();
    });

    if (game.user.isGM) {
      Hooks.on("canvasPan", (_canvas, position) => this.#sendDirectedPan(position));
      Hooks.on("canvasReady", () => this.#sendCurrentViewSoon());
    } else {
      Hooks.on("canvasReady", () => this.#requestDirectedView());
    }
  }

  emit(type, payload = {}) {
    game.socket.emit(SOCKET_NAME, {
      type,
      senderId: game.user.id,
      sceneId: canvas?.scene?.id ?? null,
      ...payload
    });
  }

  requestFocus() {
    this.emit("focusNow");
  }

  #sendCurrentViewSoon() {
    window.clearTimeout(this.currentViewTimer);
    const sceneId = canvas?.scene?.id;
    this.currentViewTimer = window.setTimeout(() => {
      this.currentViewTimer = null;
      if (canvas?.scene?.id === sceneId) this.#sendCurrentView();
    }, 100);
  }

  #sendCurrentView() {
    if (!canvas?.ready || !canvas.stage) return;
    this.#sendDirectedPan({
      x: canvas.stage.pivot.x,
      y: canvas.stage.pivot.y,
      scale: canvas.stage.scale.x
    }, { force: true });
  }

  #requestDirectedView() {
    if (!isObserverClient() || !canvas?.ready) return;
    if (getSetting(SETTINGS.CAMERA_MODE) !== CAMERA_MODES.DIRECTED) return;
    this.emit("requestDirectedView");
  }

  #clearDirectedTimers() {
    window.clearTimeout(this.directedTimer);
    window.clearTimeout(this.currentViewTimer);
    this.directedTimer = null;
    this.currentViewTimer = null;
    this.pendingDirectedView = null;
    this.lastDirectedSent = -Infinity;
  }

  #sendDirectedPan(position, { force = false } = {}) {
    if (getSetting(SETTINGS.CAMERA_MODE) !== CAMERA_MODES.DIRECTED) return;
    if (!canvas?.ready || !position) return;

    const view = {
      x: Number(position.x ?? canvas.stage?.pivot?.x),
      y: Number(position.y ?? canvas.stage?.pivot?.y),
      scale: Number(position.scale ?? canvas.stage?.scale?.x)
    };
    if (![view.x, view.y, view.scale].every(Number.isFinite) || view.scale <= 0) return;

    const now = performance.now();
    const interval = Math.max(16, Number(getSetting(SETTINGS.DIRECTED_SAMPLE_INTERVAL)) || 50);
    const remaining = interval - (now - this.lastDirectedSent);
    if (!force && remaining > 0) {
      this.pendingDirectedView = { sceneId: canvas.scene?.id, position: view };
      if (this.directedTimer === null) {
        this.directedTimer = window.setTimeout(() => {
          const pending = this.pendingDirectedView;
          this.directedTimer = null;
          this.pendingDirectedView = null;
          if (pending && pending.sceneId === canvas?.scene?.id) {
            this.#sendDirectedPan(pending.position, { force: true });
          }
        }, remaining);
      }
      return;
    }
    window.clearTimeout(this.directedTimer);
    this.directedTimer = null;
    this.pendingDirectedView = null;
    this.lastDirectedSent = now;

    this.emit("directedPan", { position: view });
  }

  #receive(message) {
    // Whichever client finishes loading last initiates a fresh synchronization.
    if (message?.type === "requestDirectedView") {
      const sender = game.users?.get(message.senderId);
      if (game.user.isGM && sender?.active && !sender.isGM
        && sender.id === getSetting(SETTINGS.OBSERVER_USER_ID)
        && message.sceneId === canvas?.scene?.id) this.#sendCurrentView();
      return;
    }
    if (!message || !isObserverClient()) return;
    if (!isActiveGM(message.senderId)) return;
    if (message.sceneId && message.sceneId !== canvas?.scene?.id) return;

    debug("Socket message received", message);

    switch (message.type) {
      case "directedPan":
        this.camera.applyDirectedPan(message.position);
        break;
      case "focusNow":
        this.camera.scheduleFocus({ immediate: true, force: true });
        break;
    }
  }
}
