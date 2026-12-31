/**
 * cmds/media.js — nhóm lệnh tải media
 *
 *  /dl <link>            tự nhận diện: TikTok → tikwm, còn lại → yt-dlp
 *  /tiktok /tt <link|@user>
 *  /ytb <link|từ khoá>   YouTube
 *  /ig  <link>           Instagram
 *  /fb  <link>           Facebook
 *  /mp3 /sing <link|từ khoá>   tải nhạc (audio)
 *  /getinfo <@user>      thông tin kênh TikTok
 *
 * yt-dlp là chương trình ngoài (không phải thư viện npm). Thiếu nó thì các lệnh
 * YouTube/Instagram/Facebook báo rõ cách cài, TikTok vẫn chạy bình thường.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import {
  sendText,
  typing,
  downloadBuffer,
  uploadFile,
  humanBytes,
  esc,
} from "./kit.js";
import { handleTikTok, detectTikTok } from "../tiktok.js";

const execFileAsync = promisify(execFile);

const MAX_UPLOAD = 45 * 1024 * 1024; // Bot API: file upload tối đa 50 MB
let ytdlpPath = null;
let ytdlpChecked = false;

export async function ytdlpAvailable() {
  if (ytdlpChecked) return Boolean(ytdlpPath);
  ytdlpChecked = true;
  for (const bin of ["yt-dlp", "youtube-dl"]) {
    try {
      const { stdout } = await execFileAsync(bin, ["--version"], { timeout: 15_000 });
      console.log(`[cmds] dùng ${bin} ${String(stdout).trim()}`);
      ytdlpPath = bin;
      return true;
    } catch {
      /* thử binary kế tiếp */
    }
  }
  console.warn("[cmds] không tìm thấy yt-dlp — lệnh YouTube/IG/FB sẽ báo thiếu");
  return false;
}

async function runYtdlp(args, timeoutMs = 240_000, maxBuffer = 64 * 1024 * 1024) {
  if (!(await ytdlpAvailable())) {
    throw new Error(
      "Thiếu yt-dlp trên máy chủ. Thêm vào Railway: nixpacks.toml → [phases.setup] nixPkgs = [\"...\", \"yt-dlp\", \"ffmpeg\"]"
    );
  }
  return execFileAsync(ytdlpPath, args, { timeout: timeoutMs, maxBuffer, encoding: "buffer" });
}

/** Lấy thông tin video (tiêu đề, tác giả, thời lượng, dung lượng). */
export async function ytdlpInfo(url) {
  const { stdout } = await runYtdlp(
    ["--dump-single-json", "--no-playlist", "--no-warnings", "--no-progress", url],
    90_000,
    32 * 1024 * 1024
  );
  return JSON.parse(stdout.toString("utf8"));
}

/** Tải 1 link thành Buffer (qua pipe stdout của yt-dlp). */
export async function ytdlpDownload(url, selector) {
  const args = [
    "--no-playlist",
    "--no-warnings",
    "--no-progress",
    "-f",
    selector || "best[ext=mp4][filesize<44M]/best[filesize<44M]/best",
    "-o",
    "-",
    url,
  ];
  const { stdout } = await runYtdlp(args, 240_000, MAX_UPLOAD + 8 * 1024 * 1024);
  const buf = Buffer.from(stdout);
  if (!buf.length) throw new Error("yt-dlp trả về 0 byte");
  if (buf.length > MAX_UPLOAD) {
    throw new Error(`File ${humanBytes(buf.length)} vượt giới hạn 50 MB của Bot API`);
  }
  return buf;
}

function isUrl(s) {
  return /^https?:\/\//i.test(String(s || "").trim());
}

function tiktokShortLink(text) {
  const m = String(text || "").match(/https?:\/\/(?:www\.|vm\.|vt\.)?tiktok\.com\/[^\s]+/i);
  return m ? m[0] : "";
}

/* ===================== /dl — tự nhận diện ===================== */

export async function cmdDownload(ctx) {
  const { env, chatId } = ctx;
  const url = (ctx.args || "").trim() || tiktokShortLink(ctx.text) || ctx.replyText || "";
  if (!isUrl(url)) {
    return sendText(
      env,
      chatId,
      "Dùng: <code>/dl &lt;link&gt;</code>\n" +
        "• TikTok → tự nhận\n• YouTube / Instagram / Facebook → qua yt-dlp\n" +
        "• Hoặc chỉ cần dán link vào chat, em tự hiểu ạ.",
      { parse_mode: "HTML" }
    );
  }

  if (detectTikTok(url)) {
    return handleTikTok({ env, chatId, text: url, mode: ctx.mode });
  }

  await typing(env, chatId, "upload_video");
  await sendText(env, chatId, ctx.isLao ? "Đợi tí, bố mày tải..." : "⏳ Đang tải video, đợi em chút ạ…");

  try {
    const info = await ytdlpInfo(url);
    const buf = await ytdlpDownload(url);
    const title = (info.title || "video").slice(0, 200);
    const author = info.uploader || info.channel || "";
    await uploadFile(env, chatId, "sendVideo", "video", buf, "video.mp4", "video/mp4", {
      caption: `🎬 <b>${esc(title)}</b>\n👤 ${esc(author)} · ⏱ ${info.duration || "?"}s · 📦 ${humanBytes(buf.length)}`,
      parse_mode: "HTML",
      supports_streaming: true,
    });
  } catch (err) {
    await sendText(env, chatId, `❌ Tải thất bại: ${esc(err.message)}`, { parse_mode: "HTML" });
  }
}

/* ===================== chung cho các lệnh link ===================== */

async function downloadAndSend(ctx, url, { kind = "video" } = {}) {
  const { env, chatId } = ctx;
  await typing(env, chatId, kind === "audio" ? "upload_voice" : "upload_video");
  await sendText(env, chatId, ctx.isLao ? "Đợi tí…" : "⏳ Đang tải, đợi em chút ạ…");
  try {
    const info = await ytdlpInfo(url);
    const title = (info.title || "tệp").slice(0, 200);
    const author = info.uploader || info.channel || "";

    if (kind === "audio") {
      const buf = await ytdlpDownload(url, "bestaudio[filesize<44M]/bestaudio/best");
      await uploadFile(env, chatId, "sendAudio", "audio", buf, "audio.m4a", "audio/mp4", {
        title,
        performer: author,
        caption: `🎵 <b>${esc(title)}</b>\n👤 ${esc(author)} · 📦 ${humanBytes(buf.length)}`,
        parse_mode: "HTML",
      });
      return;
    }

    const buf = await ytdlpDownload(url);
    await uploadFile(env, chatId, "sendVideo", "video", buf, "video.mp4", "video/mp4", {
      caption: `🎬 <b>${esc(title)}</b>\n👤 ${esc(author)} · 📦 ${humanBytes(buf.length)}`,
      parse_mode: "HTML",
      supports_streaming: true,
    });
  } catch (err) {
    await sendText(env, chatId, `❌ ${esc(err.message)}`, { parse_mode: "HTML" });
  }
}

function cleanArg(ctx) {
  return (ctx.args || "").trim() || ctx.replyText || "";
}

/* ===================== /ytb ===================== */

export async function cmdYoutube(ctx) {
  const arg = cleanArg(ctx);
  if (!arg) return sendText(ctx.env, ctx.chatId, "Dùng: <code>/ytb https://youtu.be/...</code> hoặc <code>/ytb tên bài hát</code>", { parse_mode: "HTML" });
  const target = isUrl(arg) ? arg : `ytsearch1:${arg}`;
  await downloadAndSend(ctx, target, { kind: "video" });
}

/* ===================== /ig ===================== */

export async function cmdInstagram(ctx) {
  const arg = cleanArg(ctx);
  if (!isUrl(arg)) return sendText(ctx.env, ctx.chatId, "Dùng: <code>/ig https://instagram.com/p/...</code>", { parse_mode: "HTML" });
  await downloadAndSend(ctx, arg);
}

/* ===================== /fb ===================== */

export async function cmdFacebook(ctx) {
  const arg = cleanArg(ctx);
  if (!isUrl(arg)) return sendText(ctx.env, ctx.chatId, "Dùng: <code>/fb https://facebook.com/...</code>", { parse_mode: "HTML" });
  await downloadAndSend(ctx, arg);
}

/* ===================== /mp3 /sing ===================== */

export async function cmdMp3(ctx) {
  const arg = cleanArg(ctx);
  if (!arg) return sendText(ctx.env, ctx.chatId, "Dùng: <code>/mp3 tên bài hát</code> hoặc <code>/mp3 https://...</code>", { parse_mode: "HTML" });
  const target = isUrl(arg) ? arg : `ytsearch1:${arg}`;
  await downloadAndSend(ctx, target, { kind: "audio" });
}

/* ===================== /tiktok ===================== */

export async function cmdTikTok(ctx) {
  const arg = cleanArg(ctx);
  if (!arg) {
    return sendText(
      ctx.env,
      ctx.chatId,
      "Dán link TikTok hoặc <code>/tt @username</code> để xem thông tin kênh ạ.",
      { parse_mode: "HTML" }
    );
  }
  const text = isUrl(arg) ? arg : /\btiktok\b/i.test(arg) ? arg : `lấy info tik ${arg}`;
  return handleTikTok({ env: ctx.env, chatId: ctx.chatId, text, mode: ctx.mode });
}

export default {
  cmdDownload,
  cmdYoutube,
  cmdInstagram,
  cmdFacebook,
  cmdMp3,
  cmdTikTok,
  ytdlpAvailable,
  ytdlpInfo,
};
