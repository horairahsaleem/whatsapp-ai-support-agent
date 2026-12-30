import { ConfigError } from "./config.js";
import { log } from "./logger.js";
import { createRuntime } from "./app.js";

try {
  const runtime = createRuntime();
  runtime.app.listen(runtime.config.port, "0.0.0.0", () => {
    log("info", "server.started", {
      port: runtime.config.port,
      channel: runtime.config.whatsappEnabled ? "cloud" : "sandbox",
      agent: runtime.config.openaiApiKey ? "openai" : "offline",
    });
  });
} catch (caught) {
  const message = caught instanceof ConfigError ? caught.message : "Failed to start";
  log("error", "server.start_failed", { error: message });
  process.exit(1);
}
