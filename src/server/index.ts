import { createRuntime } from "./app.js";

const runtime = createRuntime();

runtime.app.listen(runtime.config.port, "0.0.0.0", () => {
  const mode = runtime.config.openaiApiKey ? "OpenAI" : "offline demo";
  console.log(`Cedar & Clay inbox listening on http://127.0.0.1:${runtime.config.port} (${mode} mode)`);
  console.log("No real WhatsApp messages are sent.");
});
