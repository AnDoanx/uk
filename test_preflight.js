/**
 * test_preflight.js — chạy:  npm run check
 * In ra đúng những gì Railway sẽ thấy: key đến từ đâu, loại gì, Google có nhận không.
 */
import cfg from "./config.js";
import { preflight } from "./preflight.js";

const fromEnv = Boolean(process.env.GEMINI_API_KEY);

console.log("─── MÔI TRƯỜNG ───────────────────────────────");
console.log("TELEGRAM_BOT_TOKEN từ env :", process.env.TELEGRAM_BOT_TOKEN ? "CÓ" : "KHÔNG (đang dùng config.js)");
console.log("GEMINI_API_KEY     từ env :", fromEnv ? "CÓ" : "KHÔNG (đang dùng config.js)");
console.log("──────────────────────────────────────────────");

await preflight({
  rawKey: process.env.GEMINI_API_KEY || cfg.GEMINI_API_KEY,
  rawFromEnv: fromEnv,
  modelsWanted: String(process.env.GEMINI_MODELS || cfg.GEMINI_MODELS || "")
    .split(",").map((s) => s.trim()).filter(Boolean),
});
