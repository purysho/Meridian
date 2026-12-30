export type OfflineState =
  | { kind: "unsupported" }
  | { kind: "dev" }
  | { kind: "registering" }
  | { kind: "ready"; cached: boolean }
  | { kind: "offline-error"; message: string };

type OfflineListener = (state: OfflineState) => void;
type UpdateListener = (apply: () => void) => void;

let currentState: OfflineState = { kind: "dev" };
const stateListeners = new Set<OfflineListener>();
let applyUpdate: (() => void) | null = null;
let updateAnnounced = false;

export function getOfflineState(): OfflineState {
  return currentState;
}

export function onOfflineState(listener: OfflineListener): () => void {
  stateListeners.add(listener);
  listener(currentState);
  return () => stateListeners.delete(listener);
}

export function onUpdateReady(listener: UpdateListener): () => void {
  updateListeners.add(listener);
  if (applyUpdate) listener(applyUpdate);
  return () => updateListeners.delete(listener);
}

const updateListeners = new Set<UpdateListener>();

function setState(next: OfflineState): void {
  currentState = next;
  for (const listener of stateListeners) listener(next);
}

function announceUpdate(worker: ServiceWorker): void {
  if (updateAnnounced) return;
  updateAnnounced = true;
  applyUpdate = () => {
    try {
      worker.postMessage({ type: "SKIP_WAITING" });
    } catch {
      location.reload();
    }
  };
  for (const listener of updateListeners) listener(applyUpdate);
}

/** Register the production service worker. No-op in development or unsupported browsers. */
export function setupServiceWorker(): void {
  if (!import.meta.env.PROD) {
    setState({ kind: "dev" });
    return;
  }
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
    setState({ kind: "unsupported" });
    return;
  }
  if (location.protocol !== "https:" && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
    setState({ kind: "unsupported" });
    return;
  }

  let reloading = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });

  setState({ kind: "registering" });
  window.addEventListener("load", () => {
    navigator.serviceWorker
      .register("./sw.js", { scope: "./" })
      .then((registration) => {
        const report = () => setState({ kind: "ready", cached: !!registration.active });
        if (registration.active) report();
        if (registration.waiting && navigator.serviceWorker.controller) {
          announceUpdate(registration.waiting);
        }
        if (registration.installing) {
          registration.installing.addEventListener("statechange", () => {
            if (registration.waiting && navigator.serviceWorker.controller) announceUpdate(registration.waiting);
            if (registration.active) report();
          });
        }
        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (installing.state === "installed" && navigator.serviceWorker.controller) {
              announceUpdate(installing);
            }
            if (installing.state === "activated") report();
          });
        });
        navigator.serviceWorker.ready.then(() => {
          if (!registration.waiting) report();
        });
      })
      .catch((error: unknown) => {
        setState({
          kind: "offline-error",
          message: error instanceof Error ? error.message : "Service worker registration failed."
        });
      });
  });
}
