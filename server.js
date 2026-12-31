/**
 * BOT KHOA AN — điểm khởi chạy cho Railway
 * Long polling getUpdates: không cần webhook, không cần domain, bật là chạy.
 */

import { handleUpdate, getBotInfo, handleCallback } from "./bot.js";
import { installLogBuffer } from "./cmds/kit.js";
import cfg from "./config.js";
import { preflight, sanitizeKey, maskKey } from "./preflight.js";

const API = "https://api.telegram.org";

/* ---------------------------------------------------------------
 * NHỚ NGUỒN: biến môi trường Railway PHẢI thắng config.js.
 * Nếu dòng log ghi "config.js" nghĩa là Variable chưa được nạp
 * (sai tên biến / sai service / chưa redeploy).
 * ------------------------------------------------------------- */
const FROM_ENV = {
  GEMINI_API_KEY: Boolean(process.env.GEMINI_API_KEY),
  TELEGRAM_BOT_TOKEN: Boolean(process.env.TELEGRAM_BOT_TOKEN),
};

const env = {
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN || cfg.TELEGRAM_BOT_TOKEN,
  // LUÔN lọc sạch: Railway hay bị dính nháy/khoảng trắng/xuống dòng khi dán
  GEMINI_API_KEY: sanitizeKey(process.env.GEMINI_API_KEY || cfg.GEMINI_API_KEY),
  GEMINI_MODELS: process.env.GEMINI_MODELS || cfg.GEMINI_MODELS,
  OWNER_ID: process.env.OWNER_ID || cfg.OWNER_ID,
  CLAUDE_API_KEY: process.env.CLAUDE_API_KEY || "",
  CLAUDE_MODEL: process.env.CLAUDE_MODEL || "",
  CLAUDE_BASE_URL: process.env.CLAUDE_BASE_URL || "",
  // Đặt cờ này để bot tin update thật -> mở quyền chủ nhân cho OWNER_ID
  POLLING_MODE: "1",
};

const BOT_NAME = process.env.BOT_NAME || cfg.BOT_NAME || "Khoa An";
const PROXY_URL = process.env.PROXY_URL || cfg.PROXY_URL || "";

if (!env.TELEGRAM_BOT_TOKEN) {
  console.error("[KHOA AN] Thiếu TELEGRAM_BOT_TOKEN — điền trong config.js hoặc biến môi trường.");
  process.exit(1);
}
if (!env.GEMINI_API_KEY) {
  console.error("[KHOA AN] Thiếu GEMINI_API_KEY — điền trong config.js hoặc biến môi trường.");
  process.exit(1);
}

/* CẢNH BÁO TO KHI BIẾN MÔI TRƯỜNG CHƯA NẠP */
if (!FROM_ENV.GEMINI_API_KEY && env.GEMINI_API_KEY) {
  console.warn("[KHOA AN] ⚠️ GEMINI_API_KEY đang lấy từ config.js, KHÔNG phải Railway Variables.");
  console.warn("[KHOA AN] ⚠️ Kiểm tra: đúng tên biến? đúng service? đã Redeploy chưa? (Railway không tự restart khi sửa Variables)");
}
if (!FROM_ENV.TELEGRAM_BOT_TOKEN && env.TELEGRAM_BOT_TOKEN) {
  console.warn("[KHOA AN] ⚠️ TELEGRAM_BOT_TOKEN đang lấy từ config.js, KHÔNG phải Railway Variables.");
}

/* ---------------------------------------------------------------
 * KIỂM TRA KEY NGAY KHI KHỞI ĐỘNG (không chờ tới lúc có người nhắn)
 * In ra: key đến từ đâu, loại gì, Google có chấp nhận không.
 * ------------------------------------------------------------- */
if (String(process.env.SKIP_KEY_CHECK || "") !== "1") {
  const pf = await preflight({
    rawKey: env.GEMINI_API_KEY,
    rawFromEnv: FROM_ENV.GEMINI_API_KEY,
    modelsWanted: String(env.GEMINI_MODELS || "").split(",").map((m) => m.trim()).filter(Boolean),
  });

  // Key bị Google từ chối = chết chắc. Chạy tiếp chỉ tổ trả lời "em gặp trục trặc".
  // Mạng lỗi thì KHÔNG thoát (Railway chập chờn, giữ bot sống còn hơn).
  const fatal = !pf.ok && pf.live && pf.live.reason !== "NETWORK";
  const strict = String(process.env.PREFLIGHT_STRICT || "1") !== "0";
  if (fatal && strict) {
    console.error("[KHOA AN] ✖ Key Gemini không dùng được — dừng để khỏi chạy mù.");
    console.error("[KHOA AN]   Sửa: Railway → Variables → GEMINI_API_KEY=AIza… (39 ký tự) → Redeploy.");
    console.error("[KHOA AN]   Muốn chạy tiếp bất chấp: đặt PREFLIGHT_STRICT=0.");
    process.exit(1);
  }
  if (fatal) console.warn("[KHOA AN] ⚠ Key Gemini hỏng nhưng PREFLIGHT_STRICT=0 — vẫn chạy, tính năng AI sẽ lỗi.");
}
console.log(`[KHOA AN] Token bot: ${FROM_ENV.TELEGRAM_BOT_TOKEN ? "env" : "config.js"} · Gemini key: ${FROM_ENV.GEMINI_API_KEY ? "env" : "config.js"} · ${maskKey(env.GEMINI_API_KEY)}`);

// Nếu Railway đặt PROXY_URL thì dẫn toàn bộ fetch đi qua proxy (Node 18+ chưa có proxy cho fetch)
if (PROXY_URL) {
  try {
    const { ProxyAgent, setGlobalDispatcher } = await import("undici");
    setGlobalDispatcher(new ProxyAgent(PROXY_URL));
    console.log("[KHOA AN] Đã bật proxy cho fetch.");
  } catch (err) {
    console.error("[KHOA AN] Không bật được proxy (bỏ qua):", err?.message || err);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function api(method, payload) {
  const res = await fetch(`${API}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!data.ok) {
    const desc = data.description || `HTTP ${res.status}`;
    const err = new Error(`${method}: ${desc}`);
    err.code = data.error_code;
    throw err;
  }
  return data.result;
}

async function bootstrap() {
  installLogBuffer();
  // Bỏ webhook cũ (nếu có) để polling không bị 409 Conflict
  try {
    await api("deleteWebhook", { drop_pending_updates: false });
    console.log("[KHOA AN] Đã gỡ webhook cũ.");
  } catch (err) {
    console.warn("[KHOA AN] deleteWebhook lỗi (bỏ qua):", err?.message || err);
  }

  // Đặt tên + mô tả + menu lệnh
  try {
    await api("setMyName", { name: BOT_NAME });
    await api("setMyDescription", {
      description: `${BOT_NAME} — trợ lý AI. Nhắn bất kỳ điều gì để trò chuyện, gõ /help để xem lệnh.`,
    });
    await api("setMyShortDescription", { short_description: `${BOT_NAME} — trợ lý AI` });
    await api("setMyCommands", {
      commands: [
        { command: "start", description: "Bắt đầu" },
        { command: "help", description: "Danh sách lệnh" },
        { command: "id", description: "Xem id Telegram của bạn" },
        { command: "ngoan", description: "Chế độ lễ phép" },
        { command: "lao", description: "Chế độ cà khịa" },
        { command: "reset", description: "Xoá hội thoại đang nhớ" },
      ],
    });
    const me = await getBotInfo(env);
    console.log(`[KHOA AN] Đăng nhập: @${me.username} (id ${me.id}) — ${BOT_NAME} sẵn sàng.`);
  } catch (err) {
    console.error("[KHOA AN] Thiết lập ban đầu lỗi:", err?.message || err);
  }
}

let running = true;
let offset = 0;

async function pollLoop() {
  let backoff = 1000;

  while (running) {
    try {
      const updates = await api("getUpdates", {
        offset,
        timeout: 25,
        allowed_updates: ["message", "edited_message", "callback_query"],
      });

      backoff = 1000;
      for (const update of updates) {
        offset = update.update_id + 1;
        // Không await: xử lý song song, update nặng không chặn vòng sau
        if (update.callback_query) {
          handleCallback(update, env).catch((err) =>
            console.error("[KHOA AN] handleCallback lỗi:", err?.stack || err)
          );
          continue;
        }
        handleUpdate(update, env).catch((err) =>
          console.error("[KHOA AN] handleUpdate lỗi:", err?.stack || err)
        );
      }
    } catch (err) {
      if (!running) break;
      const msg = String(err?.message || err);
      if (msg.includes("409")) {
        console.error("[KHOA AN] 409 Conflict: bot đang chạy ở nơi khác hoặc webhook chưa gỡ. Thử lại sau 5s.");
        await sleep(5000);
        continue;
      }
      console.error("[KHOA AN] getUpdates lỗi:", msg, `— thử lại sau ${backoff / 1000}s`);
      await sleep(backoff);
      backoff = Math.min(backoff * 2, 30000);
    }
  }
}

process.on("SIGTERM", () => {
  console.log("[KHOA AN] Nhận SIGTERM, đang dừng...");
  running = false;
  setTimeout(() => process.exit(0), 1500);
});
process.on("SIGINT", () => {
  console.log("[KHOA AN] Nhận SIGINT, đang dừng...");
  running = false;
  setTimeout(() => process.exit(0), 1500);
});
process.on("unhandledRejection", (err) => console.error("[KHOA AN] unhandledRejection:", err));

// Chống ngủ / chống Railway restart oan: giữ tiến trình sống
setInterval(() => {}, 1 << 30);

await bootstrap();
await pollLoop();
