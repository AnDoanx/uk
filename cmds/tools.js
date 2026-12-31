/**
 * cmds/tools.js — nhóm lệnh tiện ích (không cần tải file nặng)
 *
 *  /status /ping /console /cleanup /donate /getid /short /weather /dich
 *  /tts /voice /capwed /banner /cover /js /sticker /vdgai
 */
import vm from "node:vm";
import os from "node:os";
import fs from "node:fs";
import zlib from "node:zlib";
import {
  START_TS,
  VERSION,
  state,
  tg,
  sendText,
  editText,
  typing,
  downloadBuffer,
  uploadFile,
  sendMediaUrl,
  tailLog,
  esc,
  humanBytes,
  humanUptime,
  isOwner,
  saveState,
} from "./kit.js";

/* ===================== /status ===================== */

export async function cmdStatus(ctx) {
  const { env, chatId } = ctx;
  const mem = process.memoryUsage();
  const cmds = Object.entries(state.stats.cmds)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([k, v]) => `${k}×${v}`)
    .join(" · ");
  await sendText(
    env,
    chatId,
    [
      "📊 <b>TRẠNG THÁI BOT</b>",
      `⏱ Chạy được: ${humanUptime(Date.now() - START_TS)}`,
      `🧠 RAM: ${humanBytes(mem.rss)} (heap ${humanBytes(mem.heapUsed)})`,
      `🖧 Node: ${process.version} · ${process.platform}/${process.arch}`,
      `🖥 Máy: ${os.cpus().length} nhân · tải ${os.loadavg()[0].toFixed(2)}`,
      `💬 Chat đã thấy: ${Object.keys(state.chats).length} · Người: ${Object.keys(state.users).length}`,
      `🛡 Admin phụ: ${state.admins.length}`,
      `🚧 Bảo trì: ${state.flags.baotri ? "BẬT" : "tắt"} · Captcha: ${state.flags.captcha ? "BẬT" : "tắt"}`,
      `📈 Lệnh nhiều nhất: ${cmds || "chưa có"}`,
      `🏷 Phiên bản: ${VERSION}`,
    ].join("\n"),
    { parse_mode: "HTML" }
  );
}

/* ===================== /ping ===================== */

export async function cmdPing(ctx) {
  const t0 = Date.now();
  await tg(ctx.env, "getMe", {}, 8000);
  const tgMs = Date.now() - t0;
  await sendText(ctx.env, ctx.chatId, `🏓 Pong!\nTelegram: ${tgMs} ms\nĐã chạy: ${humanUptime(Date.now() - START_TS)}`);
}

/* ===================== /console ===================== */

export async function cmdConsole(ctx) {
  if (!isOwner(ctx.env, ctx.userId)) return sendText(ctx.env, ctx.chatId, "⛔ Chỉ chủ nhân xem được nhật ký.");
  const n = Math.min(Math.max(Number(ctx.args) || 40, 5), 200);
  const lines = tailLog(n);
  if (!lines.length) return sendText(ctx.env, ctx.chatId, "Nhật ký trống.");
  const body = esc(lines.join("\n")).slice(-3900);
  await sendText(ctx.env, ctx.chatId, `<pre>${body}</pre>`, { parse_mode: "HTML" });
}

/* ===================== /cleanup ===================== */

export async function cmdCleanup(ctx) {
  if (!isOwner(ctx.env, ctx.userId)) return sendText(ctx.env, ctx.chatId, "⛔ Chỉ chủ nhân.");
  const dirs = ["./.tmp", process.env.TMP_DIR || "./.tmp", "./tmp"].filter(Boolean);
  let removed = 0;
  let freed = 0;
  for (const dir of new Set(dirs)) {
    let entries = [];
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const e of entries) {
      try {
        const p = `${dir}/${e.name}`;
        if (e.isFile()) {
          freed += fs.statSync(p).size;
          fs.unlinkSync(p);
          removed++;
        } else if (e.isDirectory()) {
          fs.rmSync(p, { recursive: true, force: true });
          removed++;
        }
      } catch {
        /* bỏ qua file đang dùng */
      }
    }
  }
  await sendText(ctx.env, ctx.chatId, `🧹 Dọn xong: xoá ${removed} mục, giải phóng ~${humanBytes(freed)}.`);
}

/* ===================== /donate ===================== */

export async function cmdDonate(ctx) {
  const { env, chatId } = ctx;
  const bank = env.DONATE_BANK || "Techcombank";
  const acct = env.DONATE_ACCOUNT || "1908… (đặt biến DONATE_ACCOUNT)";
  const name = env.DONATE_NAME || "KHOA AN";
  await sendText(
    env,
    chatId,
    [
      "☕ <b>ỦNG HỘ BOT</b>",
      `🏦 Ngân hàng: <b>${esc(bank)}</b>`,
      `💳 Số TK: <b>${esc(acct)}</b>`,
      `👤 Chủ TK: <b>${esc(name)}</b>`,
      "📝 Nội dung: <code>ung ho</code>",
      "",
      "Cảm ơn đồng chí đã nuôi cơm Giáo sư 🙏",
    ].join("\n"),
    { parse_mode: "HTML" }
  );
}

/* ===================== /getid ===================== */

export async function cmdGetId(ctx) {
  const { env, chatId, message, args } = ctx;
  const u = message.from || {};

  // /getid @username hoặc /getid -1001234567890 → tra cứu chat cụ thể
  const target = (args || "").trim();
  if (target) {
    try {
      const chat = await tg(env, "getChat", {
        chat_id: /^-?\d+$/.test(target) ? Number(target) : target.startsWith("@") ? target : `@${target}`,
      });
      const info = [
        `🔎 Đã tìm thấy:`,
        `🆔 ID: <code>${chat.id}</code>`,
        `📌 Loại: ${chat.type}`,
        `🏷 Tên: ${esc(chat.title || chat.username || "?")}`,
        chat.username ? `🔗 @${chat.username}` : "",
      ].filter(Boolean);
      return sendText(env, chatId, info.join("\n"), { parse_mode: "HTML" });
    } catch (err) {
      return sendText(env, chatId, `❌ Không tìm được chat <code>${esc(target)}</code>.\n${esc(err.message)}`, {
        parse_mode: "HTML",
      });
    }
  }

  const reply = message.reply_to_message?.from;
  if (reply) {
    return sendText(
      env,
      chatId,
      [
        "🪪 <b>Người được reply</b>",
        `🆔 ID: <code>${reply.id}</code>`,
        `👤 Tên: ${esc([reply.first_name, reply.last_name].filter(Boolean).join(" ") || "?")}`,
        reply.username ? `🔗 @${reply.username}` : "",
        "",
        `💬 Chat này: <code>${chatId}</code>`,
      ]
        .filter(Boolean)
        .join("\n"),
      { parse_mode: "HTML" }
    );
  }

  return sendText(
    env,
    chatId,
    [
      `🆔 User ID: <code>${u.id ?? "?"}</code>`,
      `💬 Chat ID: <code>${chatId}</code>`,
      `👤 Tên: ${esc([u.first_name, u.last_name].filter(Boolean).join(" ") || "?")}`,
      u.username ? `🔗 @${u.username}` : "",
      "",
      "Mẹo: <code>/getid @username</code> để tra ID của người khác.",
    ]
      .filter(Boolean)
      .join("\n"),
    { parse_mode: "HTML" }
  );
}

/* ===================== /short ===================== */

export async function cmdShort(ctx) {
  const url = (ctx.args || "").trim() || extractUrl(ctx.text);
  if (!/^https?:\/\//i.test(url || "")) {
    return sendText(ctx.env, ctx.chatId, "Dùng: <code>/short https://link-dài...</code>", { parse_mode: "HTML" });
  }
  await typing(ctx.env, ctx.chatId);
  try {
    const res = await fetch(
      `https://is.gd/create.php?format=json&url=${encodeURIComponent(url)}`,
      { signal: AbortSignal.timeout(15_000) }
    );
    const data = await res.json();
    if (data.shorturl) {
      return sendText(ctx.env, ctx.chatId, `🔗 Link ngắn: ${data.shorturl}\nGốc: ${esc(url)}`, { parse_mode: "HTML" });
    }
    return sendText(ctx.env, ctx.chatId, `❌ is.gd từ chối: ${esc(data.errormessage || "không rõ lý do")}`, {
      parse_mode: "HTML",
    });
  } catch (err) {
    return sendText(ctx.env, ctx.chatId, `❌ Lỗi rút gọn link: ${esc(err.message)}`, { parse_mode: "HTML" });
  }
}

/* ===================== /weather ===================== */

const WMO = {
  0: "☀️ Trời quang",
  1: "🌤 Ít mây",
  2: "⛅ Có mây",
  3: "☁️ U ám",
  45: "🌫 Sương mù",
  48: "🌫 Sương giá",
  51: "🌦 Mưa nhỏ",
  53: "🌦 Mưa vừa",
  55: "🌧 Mưa to",
  61: "🌧 Mưa nhẹ",
  63: "🌧 Mưa vừa",
  65: "🌧 Mưa lớn",
  71: "🌨 Tuyết nhẹ",
  73: "🌨 Tuyết vừa",
  75: "❄️ Tuyết dày",
  80: "🌦 Mưa rào nhẹ",
  81: "🌧 Mưa rào",
  82: "⛈ Mưa rào rất to",
  95: "⛈ Giông",
  96: "⛈ Giông kèm mưa đá",
  99: "⛈ Giông mạnh",
};

export async function cmdWeather(ctx) {
  const place = (ctx.args || "").trim();
  if (!place) return sendText(ctx.env, ctx.chatId, "Dùng: <code>/weather Hà Nội</code>", { parse_mode: "HTML" });
  await typing(ctx.env, ctx.chatId);
  try {
    const geo = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(place)}&count=1&language=vi&format=json`,
      { signal: AbortSignal.timeout(15_000) }
    ).then((r) => r.json());
    const g = geo.results?.[0];
    if (!g) return sendText(ctx.env, ctx.chatId, `❌ Không tìm thấy địa điểm “${esc(place)}”.`, { parse_mode: "HTML" });

    const url =
      `https://api.open-meteo.com/v1/forecast?latitude=${g.latitude}&longitude=${g.longitude}` +
      `&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m` +
      `&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code` +
      `&timezone=auto&forecast_days=3`;
    const w = await fetch(url, { signal: AbortSignal.timeout(15_000) }).then((r) => r.json());
    const c = w.current;
    const d = w.daily;
    const lines = [
      `🌏 <b>${esc(g.name)}${g.admin1 ? ", " + esc(g.admin1) : ""}${g.country_code ? " · " + g.country_code : ""}</b>`,
      `${WMO[c.weather_code] || "🌡"} ${c.temperature_2m}°C (cảm giác ${c.apparent_temperature}°C)`,
      `💧 Ẩm ${c.relative_humidity_2m}% · 🌬 Gió ${c.wind_speed_10m} km/h · ☔ ${c.precipitation} mm`,
      "",
      "<b>3 ngày tới</b>",
    ];
    for (let i = 0; i < d.time.length; i++) {
      lines.push(
        `📅 ${d.time[i]} — ${WMO[d.weather_code[i]] || ""} ${d.temperature_2m_min[i]}→${d.temperature_2m_max[i]}°C · mưa ${d.precipitation_probability_max[i]}%`
      );
    }
    return sendText(ctx.env, ctx.chatId, lines.join("\n"), { parse_mode: "HTML" });
  } catch (err) {
    return sendText(ctx.env, ctx.chatId, `❌ Lỗi lấy thời tiết: ${esc(err.message)}`, { parse_mode: "HTML" });
  }
}

/* ===================== /dich (translate) ===================== */

const LANG_ALIAS = {
  vi: "vi", vn: "vi", viet: "vi",
  en: "en", english: "en", anh: "en",
  ja: "ja", jp: "ja", nhat: "ja",
  ko: "ko", kr: "ko", han: "ko",
  zh: "zh-CN", cn: "zh-CN", trung: "zh-CN",
  th: "th", thai: "th",
  fr: "fr", phap: "fr",
  de: "de", duc: "de",
  ru: "ru", nga: "ru",
  es: "es", tbn: "es",
};

export async function translateText(text, to = "vi", from = "auto") {
  const url =
    `https://translate.googleapis.com/translate_a/single?client=gtx&dt=t&sl=${from}` +
    `&tl=${to}&q=${encodeURIComponent(text)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const data = await res.json();
  const out = (data?.[0] || []).map((seg) => seg?.[0] || "").join("");
  return { text: out, detected: data?.[2] || from };
}

export async function cmdTranslate(ctx) {
  let raw = (ctx.args || "").trim();
  const m = raw.match(/^([a-zA-Z-]{2,7})\s+(.+)$/s);
  let to = "vi";
  if (m && LANG_ALIAS[m[1].toLowerCase()]) {
    to = LANG_ALIAS[m[1].toLowerCase()];
    raw = m[2];
  }
  const src = ctx.message.reply_to_message?.text || raw;
  if (!src) {
    return sendText(ctx.env, ctx.chatId, "Dùng: <code>/dich en Nội dung</code> hoặc reply tin nhắn cần dịch.", {
      parse_mode: "HTML",
    });
  }
  await typing(ctx.env, ctx.chatId);
  try {
    const r = await translateText(src.slice(0, 4000), to);
    return sendText(
      ctx.env,
      ctx.chatId,
      `🌐 <b>${esc((r.detected || "?").toUpperCase())} → ${esc(to.toUpperCase())}</b>\n\n${esc(r.text)}`,
      { parse_mode: "HTML" }
    );
  } catch (err) {
    return sendText(ctx.env, ctx.chatId, `❌ Dịch lỗi: ${esc(err.message)}`, { parse_mode: "HTML" });
  }
}

/* ===================== /tts ===================== */

const TTS_LANGS = [
  ["vi", "🇻🇳 Tiếng Việt"],
  ["en", "🇬🇧 English"],
  ["ja", "🇯🇵 日本語"],
  ["ko", "🇰🇷 한국어"],
  ["th", "🇹🇭 ไทย"],
  ["zh-CN", "🇨🇳 中文"],
];

export async function cmdTts(ctx) {
  const text = (ctx.args || ctx.message.reply_to_message?.text || "").trim();
  if (!text) return sendText(ctx.env, ctx.chatId, "Dùng: <code>/tts xin chào các bạn</code>", { parse_mode: "HTML" });
  const lang = state.tts.lang || "vi";
  await typing(ctx.env, ctx.chatId, "record_voice");
  try {
    const mp3 = await googleTts(text.slice(0, 200), lang);
    await uploadFile(ctx.env, ctx.chatId, "sendVoice", "voice", mp3, "voice.mp3", "audio/mpeg", {
      caption: `🗣 ${text.slice(0, 120)}`,
    });
  } catch (err) {
    await sendText(ctx.env, ctx.chatId, `❌ TTS lỗi: ${esc(err.message)}`, { parse_mode: "HTML" });
  }
}

async function googleTts(text, lang = "vi") {
  const chunks = [];
  let rest = text;
  while (rest.length > 180) {
    let cut = rest.lastIndexOf(" ", 180);
    if (cut < 60) cut = 180;
    chunks.push(rest.slice(0, cut));
    rest = rest.slice(cut).trim();
  }
  if (rest) chunks.push(rest);

  const parts = [];
  for (const [i, part] of chunks.entries()) {
    const url =
      "https://translate.google.com/translate_tts?ie=UTF-8&client=gtx" +
      `&tl=${encodeURIComponent(lang)}&q=${encodeURIComponent(part)}` +
      `&total=${chunks.length}&idx=${i}&textlen=${part.length}`;
    const res = await fetch(url, {
      signal: AbortSignal.timeout(20_000),
      headers: {
        "user-agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36",
        referer: "https://translate.google.com/",
      },
    });
    if (!res.ok) throw new Error(`Google TTS HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 500) throw new Error("Google TTS trả về rỗng (có thể bị chặn)");
    parts.push(buf);
  }
  return Buffer.concat(parts);
}

export async function cmdVoice(ctx) {
  const current = state.tts.lang || "vi";
  const rows = [];
  for (let i = 0; i < TTS_LANGS.length; i += 2) {
    rows.push(
      TTS_LANGS.slice(i, i + 2).map(([code, label]) => ({
        text: `${code === current ? "✅ " : ""}${label}`,
        callback_data: `tts:lang:${code}`,
      }))
    );
  }
  await tg(ctx.env, "sendMessage", {
    chat_id: ctx.chatId,
    text: `🎙 <b>Giọng đọc cho /tts</b>\nĐang dùng: <b>${esc(current)}</b>`,
    parse_mode: "HTML",
    reply_markup: { inline_keyboard: rows },
  });
}

/* ===================== /capwed (screenshot) ===================== */

export async function cmdScreenshot(ctx) {
  const url = (ctx.args || "").trim() || extractUrl(ctx.text);
  if (!/^https?:\/\//i.test(url || "")) {
    return sendText(ctx.env, ctx.chatId, "Dùng: <code>/capwed https://web-cần-chụp</code>", { parse_mode: "HTML" });
  }
  await typing(ctx.env, ctx.chatId, "upload_photo");
  try {
    const shot = `https://image.thum.io/get/width/1280/crop/1024/noanimate/${encodeURIComponent(url)}`;
    await sendMediaUrl(ctx.env, ctx.chatId, "sendPhoto", "photo", shot, {
      caption: `📸 ${url}`,
      parse_mode: "HTML",
    });
  } catch (err) {
    await sendText(ctx.env, ctx.chatId, `❌ Chụp web lỗi: ${esc(err.message)}`, { parse_mode: "HTML" });
  }
}

/* ===================== PNG mini-renderer (cho /banner /cover) ===================== */

const FONT = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  0: ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  1: ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  2: ["01110", "10001", "00001", "00010", "00100", "01000", "11111"],
  3: ["11111", "00010", "00100", "00010", "00001", "10001", "01110"],
  4: ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  5: ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  6: ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  7: ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  8: ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  9: ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  "-": ["00000", "00000", "00000", "11111", "00000", "00000", "00000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00010", "00100", "00000", "00100"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  "@": ["01110", "10001", "10111", "10101", "10111", "10000", "01110"],
};

function deaccent(s) {
  return String(s || "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase();
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/** Vẽ ảnh PNG: nền gradient chéo + chữ bitmap giữa ảnh. */
export function renderBannerPng(text, opts = {}) {
  const W = opts.width || 1200;
  const H = opts.height || 630;
  const c1 = opts.c1 || [24, 28, 72];
  const c2 = opts.c2 || [122, 32, 140];
  const fg = opts.fg || [255, 255, 255];

  const px = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const t = (x / W + y / H) / 2;
      const i = (y * W + x) * 3;
      px[i] = Math.round(c1[0] + (c2[0] - c1[0]) * t);
      px[i + 1] = Math.round(c1[1] + (c2[1] - c1[1]) * t);
      px[i + 2] = Math.round(c1[2] + (c2[2] - c1[2]) * t);
    }
  }

  const line = deaccent(text).slice(0, 42) || "KHOA AN";
  // Chọn cỡ chữ vừa khung
  let scale = Math.floor(Math.min((W * 0.9) / Math.max(line.length * 6, 1), H * 0.3 / 7));
  scale = Math.max(4, Math.min(scale, 28));
  const textW = line.length * 6 * scale;
  const textH = 7 * scale;
  const ox = Math.round((W - textW) / 2);
  const oy = Math.round((H - textH) / 2);

  const put = (x, y) => {
    if (x < 0 || y < 0 || x >= W || y >= H) return;
    const i = (y * W + x) * 3;
    px[i] = fg[0];
    px[i + 1] = fg[1];
    px[i + 2] = fg[2];
  };

  for (let ci = 0; ci < line.length; ci++) {
    const glyph = FONT[line[ci]] || FONT["?"];
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (glyph[row][col] !== "1") continue;
        for (let dy = 0; dy < scale; dy++) {
          for (let dx = 0; dx < scale; dx++) {
            put(ox + ci * 6 * scale + col * scale + dx, oy + row * scale + dy);
          }
        }
      }
    }
  }

  // Đóng khung mảnh cho có dáng poster
  const border = Math.max(3, Math.round(W / 300));
  for (let x = 0; x < W; x++) {
    for (let b = 0; b < border; b++) {
      const y1 = 18 + b;
      const y2 = H - 19 - b;
      for (const y of [y1, y2]) {
        const i = (y * W + x) * 3;
        px[i] = fg[0];
        px[i + 1] = fg[1];
        px[i + 2] = fg[2];
      }
    }
  }

  // Đóng gói PNG (scanline filter 0)
  const raw = Buffer.alloc(H * (W * 3 + 1));
  for (let y = 0; y < H; y++) {
    raw[y * (W * 3 + 1)] = 0;
    px.copy(raw, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8;   // bit depth
  ihdr[9] = 2;   // truecolor
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

export async function cmdBanner(ctx) {
  const text = (ctx.args || "").trim() || ctx.userName || "KHOA AN";
  await typing(ctx.env, ctx.chatId, "upload_photo");
  const png = renderBannerPng(text, { width: 1200, height: 630 });
  await uploadFile(ctx.env, ctx.chatId, "sendPhoto", "photo", png, "banner.png", "image/png", {
    caption: `🖼 Banner: ${text}`,
  });
}

export async function cmdCover(ctx) {
  const text = (ctx.args || "").trim() || ctx.userName || "KHOA AN";
  await typing(ctx.env, ctx.chatId, "upload_photo");
  const png = renderBannerPng(text, {
    width: 900,
    height: 900,
    c1: [18, 18, 32],
    c2: [200, 60, 90],
    fg: [255, 240, 240],
  });
  await uploadFile(ctx.env, ctx.chatId, "sendPhoto", "photo", png, "cover.png", "image/png", {
    caption: `💿 Cover: ${text}`,
  });
}

/* ===================== /js (chủ nhân) ===================== */

export async function cmdJs(ctx) {
  if (!isOwner(ctx.env, ctx.userId)) return sendText(ctx.env, ctx.chatId, "⛔ Chỉ chủ nhân chạy được.");
  const code = (ctx.args || "").trim();
  if (!code) return sendText(ctx.env, ctx.chatId, "Dùng: <code>/js 1+1</code>", { parse_mode: "HTML" });
  try {
    const sandbox = {
      env: { ...ctx.env },
      ctx: { chatId: ctx.chatId, userId: ctx.userId },
      state,
      Math,
      Date,
      JSON,
      console,
    };
    const result = vm.runInNewContext(code, vm.createContext(sandbox), { timeout: 3000 });
    const out = typeof result === "object" ? JSON.stringify(result, null, 2) : String(result);
    await sendText(ctx.env, ctx.chatId, `<pre>${esc(out).slice(0, 3800)}</pre>`, { parse_mode: "HTML" });
  } catch (err) {
    await sendText(ctx.env, ctx.chatId, `❌ <code>${esc(err.message)}</code>`, { parse_mode: "HTML" });
  }
}

/* ===================== /sticker ===================== */

export async function cmdSticker(ctx) {
  const { env, chatId, message } = ctx;
  const photo = message.reply_to_message?.photo || message.photo;
  if (!photo?.length) {
    return sendText(env, chatId, "Gửi ảnh kèm /sticker hoặc reply một ảnh rồi gõ /sticker nhé.");
  }
  await typing(env, chatId, "upload_photo");
  try {
    const fileId = photo[photo.length - 1].file_id;
    const file = await tg(env, "getFile", { file_id: fileId });
    const buf = await downloadBuffer(
      `https://api.telegram.org/file/bot${env.TELEGRAM_BOT_TOKEN}/${file.file_path}`,
      15 * 1024 * 1024
    );
    let sharp;
    try {
      sharp = (await import("sharp")).default;
    } catch {
      return sendText(
        env,
        chatId,
        "⚠️ Chưa có thư viện chuyển ảnh sang webp (sharp). Thêm <code>sharp</code> vào dependencies rồi redeploy.",
        { parse_mode: "HTML" }
      );
    }
    const webp = await sharp(buf).resize(512, 512, { fit: "inside", withoutEnlargement: true }).webp({ quality: 88 }).toBuffer();
    await uploadFile(env, chatId, "sendSticker", "sticker", webp, "sticker.webp", "image/webp");
  } catch (err) {
    await sendText(env, chatId, `❌ Tạo sticker lỗi: ${esc(err.message)}`, { parse_mode: "HTML" });
  }
}

/* ===================== /vdgai ===================== */

export async function cmdVdGai(ctx) {
  const query = (ctx.args || "").trim() || "vietnamese";
  await typing(ctx.env, ctx.chatId, "upload_video");
  try {
    const auth = await fetch("https://api.redgifs.com/v2/auth/temporary", {
      signal: AbortSignal.timeout(20_000),
      headers: { "user-agent": "Mozilla/5.0" },
    }).then((r) => r.json());
    const token = auth?.token;
    if (!token) throw new Error("Không lấy được token redgifs");

    const res = await fetch(
      `https://api.redgifs.com/v2/gifs/search?search_text=${encodeURIComponent(query)}&count=30&order=trending`,
      {
        signal: AbortSignal.timeout(25_000),
        headers: {
          authorization: `Bearer ${token}`,
          "user-agent": "Mozilla/5.0",
          referer: "https://www.redgifs.com/",
        },
      }
    );
    const data = await res.json();
    const gifs = (data.gifs || []).filter((g) => g?.urls?.hd || g?.urls?.sd);
    if (!gifs.length) return sendText(ctx.env, ctx.chatId, `Không tìm thấy clip nào cho “${esc(query)}”.`, { parse_mode: "HTML" });
    const pick = gifs[Math.floor(Math.random() * Math.min(gifs.length, 20))];
    const url = pick.urls.hd || pick.urls.sd;
    await sendMediaUrl(ctx.env, ctx.chatId, "sendVideo", "video", url, {
      caption: `🔞 ${esc(pick.tags?.join(", ")?.slice(0, 180) || query)}`,
      parse_mode: "HTML",
    });
  } catch (err) {
    await sendText(ctx.env, ctx.chatId, `❌ Lỗi lấy clip: ${esc(err.message)}`, { parse_mode: "HTML" });
  }
}

/* ===================== tiện ích ===================== */

export function extractUrl(text) {
  const m = String(text || "").match(/https?:\/\/[^\s<>"']+/i);
  return m ? m[0] : "";
}

export default {
  cmdStatus,
  cmdPing,
  cmdConsole,
  cmdCleanup,
  cmdDonate,
  cmdGetId,
  cmdShort,
  cmdWeather,
  cmdTranslate,
  cmdTts,
  cmdVoice,
  cmdScreenshot,
  cmdBanner,
  cmdCover,
  cmdJs,
  cmdSticker,
  cmdVdGai,
  translateText,
  renderBannerPng,
  extractUrl,
};
