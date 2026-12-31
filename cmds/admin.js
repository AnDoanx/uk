/**
 * cmds/admin.js — nhóm lệnh quản trị + giao diện
 *
 *  /menu /help /start     bảng lệnh
 *  /panel                 bảng điều khiển nút bấm
 *  /addadmin /deladmin /admins
 *  /baotri                bật/tắt chế độ bảo trì (chỉ chủ nhân)
 *  /war /spam /stop       gửi lặp tin nhắn (chỉ chủ nhân)
 *  /qc                    phát sóng tới mọi chat bot từng thấy
 *  /vip                   thông tin ủng hộ / điểm
 */
import {
  state,
  tg,
  sendText,
  editText,
  typing,
  esc,
  delay,
  isOwner,
  isAdmin,
  addAdmin,
  delAdmin,
  ownerId,
  saveState,
} from "./kit.js";

export const stopFlags = new Set();

/* ===================== /menu /help ===================== */

export const HELP_SECTIONS = [
  {
    title: "🤖 Trò chuyện (AI)",
    lines: [
      "Nhắn bình thường → AI trả lời (Gemini)",
      "/ngoan · /láo — đổi tính cách bot",
      "Trong nhóm: tag @bot hoặc reply tin của bot",
    ],
  },
  {
    title: "🎬 Tải media",
    lines: [
      "/dl &lt;link&gt; — tự nhận diện mọi loại link",
      "/tiktok · /tt &lt;link|@user&gt; — video hoặc thông tin kênh TikTok",
      "/ytb &lt;link|từ khoá&gt; — YouTube",
      "/ig &lt;link&gt; — Instagram",
      "/fb &lt;link&gt; — Facebook",
      "/mp3 · /sing &lt;từ khoá|link&gt; — tải nhạc",
      "/getinfo &lt;@user&gt; — số liệu kênh TikTok",
      "Dán link TikTok vào chat là em tự tải, không cần lệnh",
    ],
  },
  {
    title: "🛠 Tiện ích",
    lines: [
      "/status — sức khoẻ bot",
      "/ping — độ trễ",
      "/weather &lt;tỉnh/thành&gt; — thời tiết 3 ngày",
      "/dich &lt;en|vi|ja|ko|zh|th&gt; &lt;nội dung&gt; — dịch",
      "/tts &lt;nội dung&gt; — đọc thành tiếng",
      "/voice — chọn giọng đọc",
      "/short &lt;link&gt; — rút gọn link",
      "/capwed &lt;link&gt; — chụp ảnh website",
      "/banner &lt;chữ&gt; · /cover &lt;chữ&gt; — tạo ảnh chữ",
      "/sticker — reply ảnh để biến thành sticker",
      "/getid — lấy ID người dùng / chat",
      "/vdgai &lt;từ khoá&gt; — clip 18+",
      "/donate — ủng hộ bot",
    ],
  },
  {
    title: "🛡 Quản trị",
    lines: [
      "/panel — bảng điều khiển (nút bấm)",
      "/addadmin &lt;id&gt; · /deladmin &lt;id&gt; · /admins",
      "/baotri — bật/tắt bảo trì",
      "/war &lt;n&gt; &lt;chữ&gt; · /stop — gửi lặp tin nhắn",
      "/qc &lt;nội dung&gt; — phát sóng",
      "/console [số dòng] — nhật ký bot (chủ nhân)",
      "/js &lt;biểu thức&gt; — chạy nhanh (chủ nhân)",
      "/cleanup — dọn tệp tạm (chủ nhân)",
    ],
  },
];

export function helpText() {
  const out = ["<b>📖 DANH SÁCH LỆNH</b>"];
  for (const s of HELP_SECTIONS) {
    out.push("", `<b>${s.title}</b>`);
    for (const l of s.lines) out.push(`• ${l}`);
  }
  out.push("", "Gõ /menu để mở bảng nút bấm.");
  return out.join("\n");
}

export async function cmdHelp(ctx) {
  await sendText(ctx.env, ctx.chatId, helpText(), { parse_mode: "HTML" });
}

export async function cmdStart(ctx) {
  const name = ctx.userName || "đồng chí";
  await sendText(
    ctx.env,
    ctx.chatId,
    [
      `👋 Chào <b>${esc(name)}</b>!`,
      "",
      "Em là <b>Khoa An</b> — bot AI kiêm đa năng.",
      "Nhắn gì em cũng trả lời, dán link TikTok vào là em tải về luôn.",
      "",
      "👉 /menu để xem toàn bộ lệnh",
      "👉 /help để xem danh sách đầy đủ",
    ].join("\n"),
    { parse_mode: "HTML" }
  );
}

export async function cmdVip(ctx) {
  await sendText(
    ctx.env,
    ctx.chatId,
    [
      "<b>💎 GÓI VIP</b>",
      "• Không giới hạn lượt gọi AI",
      "• Tải media nặng, ưu tiên xử lý",
      "• Dùng được mọi lệnh quản trị của bot",
      "",
      "Liên hệ chủ nhân bot để nạp: @winkxyzzz",
    ].join("\n"),
    { parse_mode: "HTML" }
  );
}

/* ===================== /panel ===================== */

function panelKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: "📊 Trạng thái", callback_data: "panel:status" },
        { text: "📖 Lệnh", callback_data: "panel:help" },
      ],
      [
        { text: `🚧 Bảo trì: ${state.flags.baotri ? "BẬT" : "tắt"}`, callback_data: "panel:toggle:baotri" },
        { text: `🛡 Captcha: ${state.flags.captcha ? "BẬT" : "tắt"}`, callback_data: "panel:toggle:captcha" },
      ],
      [
        { text: `🎬 Gif: ${state.flags.gif ? "BẬT" : "tắt"}`, callback_data: "panel:toggle:gif" },
        { text: "🎙 Giọng đọc", callback_data: "panel:voice" },
      ],
      [{ text: "👥 Danh sách admin", callback_data: "panel:admins" }],
    ],
  };
}

export async function cmdPanel(ctx) {
  await tg(ctx.env, "sendMessage", {
    chat_id: ctx.chatId,
    text: "<b>🎛 BẢNG ĐIỀU KHIỂN</b>\nBấm nút bên dưới để xem / bật tắt.",
    parse_mode: "HTML",
    reply_markup: panelKeyboard(),
  });
}

/** Xử lý callback của panel (gọi từ index.js). */
export async function handlePanelCallback(ctx, parts) {
  const { env, chatId, messageId, queryId, userId } = ctx;
  const action = parts[1] || "";

  if (action === "status") {
    const uptime = Math.floor((Date.now() - (state.__start || Date.now())) / 1000);
    return tg(env, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text:
        `<b>📊 Trạng thái</b>\n` +
        `💬 Chat: <b>${Object.keys(state.chats).length}</b>\n` +
        `👥 Người: <b>${Object.keys(state.users).length}</b>\n` +
        `🛡 Admin: <b>${state.admins.length}</b>\n` +
        `🚧 Bảo trì: <b>${state.flags.baotri ? "BẬT" : "tắt"}</b>\n` +
        `⏱ ${uptime}s`,
      parse_mode: "HTML",
      reply_markup: panelKeyboard(),
    });
  }

  if (action === "help") {
    return tg(env, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: helpText().slice(0, 4000),
      parse_mode: "HTML",
      reply_markup: panelKeyboard(),
    });
  }

  if (action === "admins") {
    const list = [ownerId(env), ...state.admins];
    const lines = list.map((id) => {
      const u = state.users[id];
      const tag = id === ownerId(env) ? "👑 chủ nhân" : "🛡 admin";
      return `• <code>${id}</code> ${u?.name ? esc(u.name) : ""} — ${tag}`;
    });
    return tg(env, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: `<b>👥 Quyền quản trị</b>\n${lines.join("\n")}`,
      parse_mode: "HTML",
      reply_markup: panelKeyboard(),
    });
  }

  if (action === "voice") {
    const rows = [
      { text: "🇻🇳 Tiếng Việt", callback_data: "tts:lang:vi" },
      { text: "🇬🇧 English", callback_data: "tts:lang:en" },
      { text: "🇯🇵 日本語", callback_data: "tts:lang:ja" },
      { text: "🇰🇷 한국어", callback_data: "tts:lang:ko" },
    ].map((b) => [b]);
    return tg(env, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: `🎙 <b>Giọng đọc</b>\nĐang dùng: <b>${esc(state.tts.lang || "vi")}</b>`,
      parse_mode: "HTML",
      reply_markup: { inline_keyboard: [...rows, [{ text: "🔙 Về bảng điều khiển", callback_data: "panel:home" }]] },
    });
  }

  if (action === "home") {
    return tg(env, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: "<b>🎛 BẢNG ĐIỀU KHIỂN</b>\nBấm nút bên dưới để xem / bật tắt.",
      parse_mode: "HTML",
      reply_markup: panelKeyboard(),
    });
  }

  if (action === "toggle") {
    const flag = parts[2];
    if (!Object.hasOwn(state.flags, flag)) {
      return tg(env, "answerCallbackQuery", { callback_query_id: queryId, text: "Không rõ mục" }, 8000).catch(() => {});
    }
    if (!isAdmin(env, userId)) {
      return tg(env, "answerCallbackQuery", {
        callback_query_id: queryId,
        text: "⛔ Bạn không có quyền đổi mục này",
        show_alert: true,
      }, 8000).catch(() => {});
    }
    state.flags[flag] = !state.flags[flag];
    saveState();
    await tg(env, "answerCallbackQuery", {
      callback_query_id: queryId,
      text: `${flag}: ${state.flags[flag] ? "BẬT" : "tắt"}`,
    }, 8000).catch(() => {});
    return tg(env, "editMessageText", {
      chat_id: chatId,
      message_id: messageId,
      text: "<b>🎛 BẢNG ĐIỀU KHIỂN</b>\nBấm nút bên dưới để xem / bật tắt.",
      parse_mode: "HTML",
      reply_markup: panelKeyboard(),
    });
  }

  return tg(env, "answerCallbackQuery", { callback_query_id: queryId, text: "" }, 8000).catch(() => {});
}

/* ===================== admin list ===================== */

export async function cmdAddAdmin(ctx) {
  if (!isOwner(ctx.env, ctx.userId)) return sendText(ctx.env, ctx.chatId, "⛔ Chỉ chủ nhân thêm admin.");
  const id = Number((ctx.args || "").match(/-?\d+/)?.[0] || ctx.message.reply_to_message?.from?.id);
  if (!id) return sendText(ctx.env, ctx.chatId, "Dùng: <code>/addadmin 123456789</code> hoặc reply người đó.", { parse_mode: "HTML" });
  addAdmin(id);
  await sendText(ctx.env, ctx.chatId, `✅ Đã cấp quyền admin cho <code>${id}</code>.`, { parse_mode: "HTML" });
}

export async function cmdDelAdmin(ctx) {
  if (!isOwner(ctx.env, ctx.userId)) return sendText(ctx.env, ctx.chatId, "⛔ Chỉ chủ nhân.");
  const id = Number((ctx.args || "").match(/-?\d+/)?.[0] || ctx.message.reply_to_message?.from?.id);
  if (!id) return sendText(ctx.env, ctx.chatId, "Dùng: <code>/deladmin 123456789</code>", { parse_mode: "HTML" });
  const ok = delAdmin(id);
  await sendText(ctx.env, ctx.chatId, ok ? `🗑 Đã bỏ quyền admin của <code>${id}</code>.` : "Người này không nằm trong danh sách admin.", {
    parse_mode: "HTML",
  });
}

export async function cmdAdmins(ctx) {
  const list = [ownerId(ctx.env), ...state.admins];
  const lines = list.map((id) => {
    const u = state.users[id];
    return `• <code>${id}</code>${u?.name ? " — " + esc(u.name) : ""}${id === ownerId(ctx.env) ? " 👑" : ""}`;
  });
  await sendText(ctx.env, ctx.chatId, `<b>👥 Danh sách quản trị</b>\n${lines.join("\n")}`, { parse_mode: "HTML" });
}

/* ===================== /baotri ===================== */

export async function cmdBaotri(ctx) {
  if (!isAdmin(ctx.env, ctx.userId)) return sendText(ctx.env, ctx.chatId, "⛔ Chỉ quản trị.");
  const arg = (ctx.args || "").trim().toLowerCase();
  if (arg === "on" || arg === "1") state.flags.baotri = true;
  else if (arg === "off" || arg === "0") state.flags.baotri = false;
  else state.flags.baotri = !state.flags.baotri;
  saveState();
  await sendText(
    ctx.env,
    ctx.chatId,
    state.flags.baotri
      ? "🚧 <b>Đã bật bảo trì.</b> Bot chỉ trả lời quản trị, các lệnh khác tạm nghỉ."
      : "✅ <b>Đã tắt bảo trì.</b> Bot hoạt động bình thường trở lại.",
    { parse_mode: "HTML" }
  );
}

/* ===================== /war /spam /stop ===================== */

export async function cmdWar(ctx) {
  if (!isOwner(ctx.env, ctx.userId)) return sendText(ctx.env, ctx.chatId, "⛔ Chỉ chủ nhân.");
  const arg = (ctx.args || "").trim();
  const m = arg.match(/^(\d{1,3})\s+([\s\S]+)$/);
  const count = Math.min(Number(m?.[1] || 5), 30);
  const content = m?.[2] || (ctx.message.reply_to_message?.text ? "" : "");
  const body = content || ctx.message.reply_to_message?.text || "";
  if (!body) {
    return sendText(ctx.env, ctx.chatId, "Dùng: <code>/war 5 nội dung</code> (tối đa 30 lần) hoặc reply tin nhắn rồi gõ <code>/war 5</code>.", {
      parse_mode: "HTML",
    });
  }
  const key = `${ctx.chatId}`;
  stopFlags.delete(key);
  await sendText(ctx.env, ctx.chatId, `🚀 Gửi ${count} lần. Gõ /stop để dừng.`);
  for (let i = 1; i <= count; i++) {
    if (stopFlags.has(key)) break;
    try {
      await tg(ctx.env, "sendMessage", { chat_id: ctx.chatId, text: body });
    } catch (err) {
      await sendText(ctx.env, ctx.chatId, `❌ Dừng ở lần ${i}: ${esc(err.message)}`, { parse_mode: "HTML" });
      break;
    }
    await delay(700);
  }
  stopFlags.delete(key);
}

export async function cmdStop(ctx) {
  stopFlags.add(`${ctx.chatId}`);
  await sendText(ctx.env, ctx.chatId, "🛑 Đã yêu cầu dừng.");
}

/* ===================== /qc (phát sóng) ===================== */

export async function cmdBroadcast(ctx) {
  if (!isOwner(ctx.env, ctx.userId)) return sendText(ctx.env, ctx.chatId, "⛔ Chỉ chủ nhân phát sóng.");
  const body = (ctx.args || "").trim() || ctx.message.reply_to_message?.text || "";
  if (!body) return sendText(ctx.env, ctx.chatId, "Dùng: <code>/qc nội dung</code> hoặc reply tin rồi gõ <code>/qc</code>.", { parse_mode: "HTML" });

  const ids = Object.keys(state.chats).map(Number);
  if (!ids.length) return sendText(ctx.env, ctx.chatId, "Chưa có chat nào trong danh sách.");

  const status = await sendText(ctx.env, ctx.chatId, `📢 Bắt đầu phát sóng tới ${ids.length} chat…`);
  let ok = 0;
  let fail = 0;
  for (const [i, id] of ids.entries()) {
    try {
      await tg(ctx.env, "sendMessage", { chat_id: id, text: body });
      ok++;
    } catch {
      fail++;
    }
    if ((i + 1) % 10 === 0) {
      await editText(ctx.env, ctx.chatId, status?.message_id, `📢 Đang phát sóng… ${i + 1}/${ids.length} (✔${ok} ✖${fail})`).catch(() => {});
    }
    await delay(120);
  }
  await editText(ctx.env, ctx.chatId, status?.message_id, `📢 Xong: ✔ ${ok} chat, ✖ ${fail} lỗi.`).catch(() => {});
}

export default {
  cmdHelp,
  cmdStart,
  cmdVip,
  cmdPanel,
  handlePanelCallback,
  cmdAddAdmin,
  cmdDelAdmin,
  cmdAdmins,
  cmdBaotri,
  cmdWar,
  cmdStop,
  cmdBroadcast,
  helpText,
  HELP_SECTIONS,
};
