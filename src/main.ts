import "./styles.css";
import { MeridianApp } from "./app/app";
import { onOfflineState, onUpdateReady, setupServiceWorker } from "./offline/register";

const root = document.getElementById("app");

if (root) {
  const app = new MeridianApp(root);

  // Keep the install prompt until the browser decides it can offer one.
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    const promptEvent = event as Event & { prompt: () => Promise<void> };
    app.setInstallPrompt(async () => {
      try {
        await promptEvent.prompt();
      } finally {
        app.setInstallPrompt(null);
      }
    });
  });
  window.addEventListener("appinstalled", () => app.setInstallPrompt(null));

  onOfflineState((state) => app.setOfflineState(state));
  onUpdateReady((apply) => app.setUpdateReady(apply));

  void app.start();
  setupServiceWorker();
}
