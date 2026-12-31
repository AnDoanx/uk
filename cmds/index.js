/**
 * cmds/index.js — sổ đăng ký lệnh + bộ định tuyến
 *
 * bot.js chỉ cần gọi 2 hàm:
 *   const handled = await routeCommand({ env, message, chatId, text, mode, isLao });
 *   await routeCallback({ env, update });
 * Trả về true = đã xử lý xong, không đưa cho Gemini nữa.
 */
import {
  state,
  installLogBuffer,
  sendText,
  esc,
  trackChat,
  bumpStat,
  isAdmin,
  answerCallback,
  tg,
} from "./kit.js";
import * as tools from "./tools.js";
import * as media from "./media.js";
import * as admin from "./admin.js";
import { handleTikTok, detectTikTok } from "../tiktok.js";

installLogBuffer();
state.__start = state.__start || Date.now();

/* ===================== bảng lệnh ===================== */

// [tên chính, các bí danh, hàm xử lý, mức quyền]
// quyền: "all" = ai cũng dùng, "admin" = admin trở lên, "owner" = chỉ chủ nhân
export const COMMANDS = [
  ["/start", ["/batdau"], admin.cmdStart, "all"],
  ["/help", ["/trogiup", "/lenh"], admin.cmdHelp, "all"],
  ["/menu", ["/bang"], admin.cmdPanel, "all"],
  ["/panel", ["/dieukhien"], admin.cmdPanel, "all"],
  ["/status", ["/suckhoe", "/health", "/stat"], tools.cmdStatus, "all"],
  ["/ping", [], tools.cmdPing, "all"],
  ["/console", ["/log"], tools.cmdConsole, "owner"],
  ["/cleanup", ["/don"], tools.cmdCleanup, "owner"],
  ["/donate", ["/tip", "/ungho"], tools.cmdDonate, "all"],
  ["/getid", ["/id"], tools.cmdGetId, "all"],
  ["/short", ["/rutgon"], tools.cmdShort, "all"],
  ["/weather", ["/thoitiet"], tools.cmdWeather, "all"],
  ["/dich", ["/dich.", "/translate", "/trans"], tools.cmdTranslate, "all"],
  ["/tts", ["/doc"], tools.cmdTts, "all"],
  ["/voice", ["/giong"], tools.cmdVoice, "all"],
  ["/capwed", ["/chupweb", "/screenshot", "/shot"], tools.cmdScreenshot, "all"],
  ["/banner", [], tools.cmdBanner, "all"],
  ["/cover", [], tools.cmdCover, "all"],
  ["/js", ["/eval"], tools.cmdJs, "owner"],
  ["/sticker", ["/stk"], tools.cmdSticker, "all"],
  ["/vdgai", ["/gai", "/18+"], tools.cmdVdGai, "all"],

  ["/dl", ["/tai", "/download"], media.cmdDownload, "all"],
  ["/tiktok", ["/tt", "/tik"], media.cmdTikTok, "all"],
  ["/getinfo", ["/info", "/thongtin"], media.cmdTikTok, "all"],
  ["/ytb", ["/youtube", "/yt"], media.cmdYoutube, "all"],
  ["/ig", ["/instagram"], media.cmdInstagram, "all"],
  ["/fb", ["/facebook"], media.cmdFacebook, "all"],
  ["/mp3", ["/sing", "/nhac", "/music"], media.cmdMp3, "all"],

  ["/addadmin", ["/themadmin"], admin.cmdAddAdmin, "owner"],
  ["/deladmin", ["/xoaadmin", "/xoaaadmin"], admin.cmdDelAdmin, "owner"],
  ["/admins", ["/dsadmin"], admin.cmdAdmins, "all"],
  ["/baotri", ["/maintenance"], admin.cmdBaotri, "admin"],
  ["/war", ["/spam"], admin.cmdWar, "owner"],
  ["/stop", ["/dung"], admin.cmdStop, "all"],
  ["/qc", ["/broadcast", "/phatsong"], admin.cmdBroadcast, "owner"],
];

const LOOKUP = new Map();
for (const [name, aliases, fn, level] of COMMANDS) {
  LOOKUP.set(name, { fn, level, name });
  for (const a of aliases) {
    if (a.includes(" ")) continue;
    LOOKUP.set(a.toLowerCase(), { fn, level, name });
  }
}

export const ALIAS_COUNT = LOOKUP.size;
export const COMMAND_NAMES = COMMANDS.map(([n]) => n);

/* ===================== tách lệnh ===================== */

function parseCommand(text) {
  const t = String(text || "").trim();
  if (!t.startsWith("/")) return null;
  const m = t.match(/^(\/[^\s@]+)(?:@([^\s]+))?\s*([\s\S]*)$/);
  if (!m) return null;
  return { cmd: m[1].toLowerCase(), mention: m[2] || "", args: (m[3] || "").trim() };
}

function allowed(level, env, userId) {
  if (level === "all") return true;
  if (level === "admin") return isAdmin(env, userId);
  return isAdmin(env, userId) && (level === "owner" ? toolsIdCheck(env, userId) : true);
}

function toolsIdCheck(env, userId) {
  return Number(userId) === (Number(env.OWNER_ID) || 8297032840);
}

/* ===================== định tuyến lệnh ===================== */

export async function routeCommand({ env, message, chatId, text, mode = "ngoan" }) {
  const parsed = parseCommand(text);
  if (!parsed) return false;

  const entry = LOOKUP.get(parsed.cmd);
  if (!entry) return false;

  // Trong nhóm: lệnh có @botname thì chỉ nhận khi đúng tên bot
  if (message.chat?.type !== "private" && parsed.mention) {
    const me = await tg(env, "getMe", {}, 8000).catch(() => null);
    if (me?.username && parsed.mention.toLowerCase() !== me.username.toLowerCase()) return false;
  }

  const userId = message.from?.id;
  if (!allowed(entry.level, env, userId)) {
    const need = entry.level === "owner" ? "chủ nhân bot" : "quản trị viên";
    await sendText(env, chatId, `⛔ Lệnh này chỉ dành cho ${need}.`);
    return true;
  }

  // Bảo trì: chỉ admin đi qua
  if (state.flags.baotri && !isAdmin(env, userId)) {
    await sendText(env, chatId, "🚧 Bot đang bảo trì, vui lòng quay lại sau ạ.");
    return true;
  }

  trackChat(message);
  bumpStat(entry.name);

  const ctx = {
    env,
    message,
    chatId,
    userId,
    text,
    args: parsed.args,
    cmd: parsed.cmd,
    mode,
    isLao: mode === "lao",
    userName: [message.from?.first_name, message.from?.last_name].filter(Boolean).join(" ") || "",
    replyText: message.reply_to_message?.text || message.reply_to_message?.caption || "",
    replyFrom: message.reply_to_message?.from || null,
  };

  try {
    await entry.fn(ctx);
  } catch (err) {
    console.error(`[cmds] lỗi khi chạy ${entry.name}:`, err?.stack || err);
    await sendText(env, chatId, `❌ Lệnh <code>${esc(entry.name)}</code> lỗi: ${esc(err?.message || String(err))}`, {
      parse_mode: "HTML",
    });
  }
  return true;
}

/* ===================== callback (nút bấm) ===================== */

export async function routeCallback({ env, update }) {
  const q = update.callback_query;
  if (!q) return false;
  const data = String(q.data || "");
  const chatId = q.message?.chat?.id;
  const messageId = q.message?.message_id;
  if (!chatId) return false;

  trackChat(q.message);
  const ctx = {
    env,
    chatId,
    messageId,
    queryId: q.id,
    userId: q.from?.id,
    data,
    user: q.from,
  };

  const parts = data.split(":");

  if (parts[0] === "tts" && parts[1] === "lang") {
    state.tts.lang = parts[2] || "vi";
    await tg(env, "answerCallbackQuery", { callback_query_id: q.id, text: `✅ Giọng đọc: ${state.tts.lang}` }, 8000).catch(() => {});
    await tg(env, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: `🎙 <b>Giọng đọc</b>\nĐang dùng: <b>${esc(state.tts.lang)}</b>`,
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: [[{ text: "🔙 Về bảng điều khiển", callback_data: "panel:home" }]] },
    }).catch(() => {});
    return true;
  }

  if (parts[0] === "panel") {
    await admin.handlePanelCallback({ ...ctx, messageId, queryId: q.id }, parts);
    return true;
  }

  await answerCallback(env, q.id, "");
  return true;
}

export default { routeCommand, routeCallback, COMMANDS, LOOKUP, COMMAND_NAMES, ALIAS_COUNT };
