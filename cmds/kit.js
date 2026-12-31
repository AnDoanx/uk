/**
 * cmds/kit.js — hạ tầng dùng chung cho toàn bộ hệ lệnh của bot "Khoa An"
 *
 * Gồm: gọi Bot API (có ghép nối đa phần, upload file), lưu trạng thái nhỏ gọn,
 * kiểm tra quyền (chủ nhân / admin), vòng đệm log để lệnh /console đọc được,
 * và vài hàm định dạng dùng lại nhiều chỗ.
 */
import fs from "node:fs";
import path from "node:path";

export const TELEGRAM_API = "https://api.telegram.org";
export const START_TS = Date.now();
export const VERSION = "2.0.0";

const DATA_DIR = process.env.DATA_DIR || "./data";
const STATE_FILE = path.join(DATA_DIR, "state.json");

/* ===================== trạng thái ===================== */

const DEFAULT_STATE = {
  chats: {},                 // chatId -> { title, type, seen }
  admins: [],                // user id được cấp quyền admin
  flags: { baotri: false, captcha: false, react: false, gif: true },
  tts: { lang: "vi", slow: false },
  users: {},                 // userId -> { name, username, seen }
  stats: { cmds: {} },       // đếm số lần dùng từng lệnh
};

export const state = structuredClone(DEFAULT_STATE);

function loadState() {
  try {
    const raw = fs.readFileSync(STATE_FILE, "utf8");
    const parsed = JSON.parse(raw);
    Object.assign(state, structuredClone(DEFAULT_STATE), parsed);
    state.flags = { ...DEFAULT_STATE.flags, ...(parsed.flags || {}) };
    state.tts = { ...DEFAULT_STATE.tts, ...(parsed.tts || {}) };
    state.stats = parsed.stats || { cmds: {} };
  } catch {
    /* lần đầu chạy: giữ mặc định */
  }
}
loadState();

let saveTimer = null;
export function saveState() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
      fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
    } catch (err) {
      console.error("[cmds] không ghi được state:", err?.message || err);
    }
  }, 400);
}
saveState.flush = () => {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
  } catch {
    /* bỏ qua */
  }
};

/* ===================== log ring ===================== */

const LOG_RING = [];
const RING_MAX = 300;

export function installLogBuffer() {
  if (installLogBuffer.done) return;
  installLogBuffer.done = true;
  for (const level of ["log", "warn", "error"]) {
    const orig = console[level].bind(console);
    console[level] = (...args) => {
      const line = args
        .map((a) => (typeof a === "string" ? a : a instanceof Error ? a.message : JSON.stringify(a)))
        .join(" ");
      LOG_RING.push(`${new Date().toISOString().slice(11, 19)} ${level.toUpperCase()} ${line}`);
      if (LOG_RING.length > RING_MAX) LOG_RING.shift();
      orig(...args);
    };
  }
}

export function tailLog(n = 40) {
  return LOG_RING.slice(-n);
}

/* ===================== Bot API ===================== */

export async function tg(env, method, payload = {}, timeoutMs = 25_000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${TELEGRAM_API}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!data.ok) {
      throw new Error(`Telegram ${method} lỗi: ${data.description || `HTTP ${res.status}`}`);
    }
    return data.result;
  } finally {
    clearTimeout(timer);
  }
}

/** Gửi tin nhắn văn bản, tự cắt theo độ dài Telegram cho phép. */
export async function sendText(env, chatId, text, extra = {}) {
  const body = String(text ?? "");
  const limit = extra.parse_mode ? 3800 : 4000;
  const chunks = [];
  let rest = body;
  while (rest.length > limit) {
    let cut = rest.lastIndexOf("\n", limit);
    if (cut < limit * 0.4) cut = limit;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).replace(/^\n+/, "");
  }
  if (rest) chunks.push(rest);

  let last = null;
  for (const chunk of chunks) {
    last = await tg(env, "sendMessage", {
      chat_id: chatId,
      text: chunk,
      disable_web_page_preview: true,
      ...extra,
    });
  }
  return last;
}

export async function editText(env, chatId, messageId, text, extra = {}) {
  try {
    return await tg(env, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text,
      disable_web_page_preview: true,
      ...extra,
    });
  } catch (err) {
    if (String(err.message).includes("message is not modified")) return null;
    throw err;
  }
}

export function typing(env, chatId, action = "typing") {
  return tg(env, "sendChatAction", { chat_id: chatId, action }, 8000).catch(() => {});
}

/** Tải 1 URL thành Buffer (giới hạn dung lượng). */
export async function downloadBuffer(url, maxBytes = 45 * 1024 * 1024, timeoutMs = 90_000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      redirect: "follow",
      headers: {
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status} khi tải file`);
    const len = Number(res.headers.get("content-length") || 0);
    if (len && len > maxBytes) throw new Error(`File quá lớn (${(len / 1048576).toFixed(1)} MB)`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > maxBytes) throw new Error(`File quá lớn (${(buf.length / 1048576).toFixed(1)} MB)`);
    return buf;
  } finally {
    clearTimeout(timer);
  }
}

/** Upload Buffer lên Telegram bằng multipart (Node 20 có sẵn FormData/Blob). */
export async function uploadFile(env, chatId, method, field, buf, filename, mime, extra = {}, timeoutMs = 180_000) {
  const form = new FormData();
  form.append("chat_id", String(chatId));
  form.append(field, new Blob([buf], { type: mime }), filename);
  for (const [k, v] of Object.entries(extra)) {
    if (v === undefined || v === null) continue;
    form.append(k, typeof v === "object" ? JSON.stringify(v) : String(v));
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${TELEGRAM_API}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: "POST",
      body: form,
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!data.ok) throw new Error(`Telegram ${method} lỗi: ${data.description || `HTTP ${res.status}`}`);
    return data.result;
  } finally {
    clearTimeout(timer);
  }
}

/** Gửi media từ URL, có dự phòng: nếu Telegram không tải được thì tải hộ rồi upload. */
export async function sendMediaUrl(env, chatId, method, field, url, extra = {}) {
  try {
    return await tg(env, method, { chat_id: chatId, [field]: url, ...extra }, 120_000);
  } catch (err) {
    const buf = await downloadBuffer(url);
    const mime = field === "photo" ? "image/jpeg" : field === "video" ? "video/mp4" : "application/octet-stream";
    const ext = mime.split("/")[1];
    return await uploadFile(env, chatId, method, field, buf, `file.${ext}`, mime, extra);
  }
}

export async function answerCallback(env, id, text = "", alert = false) {
  return tg(env, "answerCallbackQuery", { callback_query_id: id, text, show_alert: alert }, 8000).catch(() => {});
}

/* ===================== quyền ===================== */

export function ownerId(env) {
  return Number(env.OWNER_ID) || 8297032840;
}

export function isOwner(env, userId) {
  return Number(userId) === ownerId(env);
}

export function isAdmin(env, userId) {
  const id = Number(userId);
  return isOwner(env, id) || state.admins.includes(id);
}

export function addAdmin(userId) {
  const id = Number(userId);
  if (!id) return false;
  if (!state.admins.includes(id)) {
    state.admins.push(id);
    saveState();
  }
  return true;
}

export function delAdmin(userId) {
  const id = Number(userId);
  const i = state.admins.indexOf(id);
  if (i < 0) return false;
  state.admins.splice(i, 1);
  saveState();
  return true;
}

/* ===================== tiện ích ===================== */

export function esc(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function humanBytes(b) {
  const n = Number(b) || 0;
  if (n < 1024) return `${n} B`;
  if (n < 1048576) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1073741824) return `${(n / 1048576).toFixed(1)} MB`;
  return `${(n / 1073741824).toFixed(2)} GB`;
}

export function humanUptime(ms) {
  const s = Math.floor(ms / 1000);
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const parts = [];
  if (d) parts.push(`${d} ngày`);
  if (h) parts.push(`${h} giờ`);
  if (m) parts.push(`${m} phút`);
  if (!parts.length) parts.push(`${s} giây`);
  return parts.join(" ");
}

export function delay(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

export function trackChat(message) {
  const chat = message?.chat;
  if (!chat) return;
  state.chats[chat.id] = {
    title: chat.title || [chat.first_name, chat.last_name].filter(Boolean).join(" ") || String(chat.id),
    type: chat.type,
    seen: Date.now(),
  };
  const from = message.from;
  if (from?.id) {
    state.users[from.id] = {
      name: [from.first_name, from.last_name].filter(Boolean).join(" ") || "?",
      username: from.username || "",
      seen: Date.now(),
    };
  }
  saveState();
}

export function bumpStat(name) {
  state.stats.cmds[name] = (state.stats.cmds[name] || 0) + 1;
  saveState();
}
