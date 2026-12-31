/**
 * tiktok.js — tải video TikTok + lấy info kênh + nói chuyện tự nhiên như người thật
 *
 * Bot "uk" dùng module này để:
 *   1. Nhận link TikTok (hoặc câu "lấy info tk @abc") từ tin nhắn Telegram
 *   2. Trả lời ngay một câu kiểu người thật: "đang tải cho đồng chí nè, chờ xíu..."
 *   3. Kéo video/info về, gửi đi, rồi sửa lại tin nhắn chờ thành "xong rồi 👇"
 *
 * Nguồn dữ liệu:
 *   - video/info bài đăng : https://www.tikwm.com/api/
 *   - info kênh           : https://ksjdjdmfmxm.x10.mx/tik1.php (API riêng của repo profile)
 *                           dự phòng: https://www.tikwm.com/api/user/info
 *
 * Chạy được cả Node 20+ (Railway) và worker có fetch/FormData toàn cục.
 */

const TG_BASE = "https://api.telegram.org";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 " +
  "(KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36";

const TIKWM_API = "https://www.tikwm.com/api/";
const TIKWM_USER = "https://www.tikwm.com/api/user/info";
const TIKINFO_API = "https://ksjdjdmfmxm.x10.mx/tik1.php";

const MAX_VIDEO_BYTES = 45 * 1024 * 1024; // bot Telegram gửi file tối đa 50MB
const CAPTION_MAX = 900;

/* =====================================================================
 *  1. NHẬN DIỆN Ý ĐỊNH
 * ===================================================================== */

/** Bỏ dấu tiếng Việt để so khớp từ khoá cho dễ */
function norm(s) {
  return String(s || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase();
}

const LINK_RE = /(?:https?:\/\/)?(?:[\w-]+\.)*(?:tiktok\.com|tiktokv\.com)\/[^\s<>"')\]]+/i;
const PROFILE_URL_RE =
  /(?:https?:\/\/)?(?:[\w-]+\.)*(?:tiktok\.com|tiktokv\.com)\/@([A-Za-z0-9._-]{2,40})\/?(?=$|[\s?#&])/i;
const HANDLE_RE = /@([A-Za-z0-9._-]{2,40})/;

const USER_TRIGGERS = [
  "info",
  "thong tin",
  "thongtin",
  "soi kenh",
  "soi tk",
  "kenh",
  "lay ten",
  "profile",
  "tk tiktok",
  "tiktok cua",
];

/**
 * Đọc tin nhắn, trả về:
 *   { kind: "video", url }        — link video/photo TikTok
 *   { kind: "user",  user }       — cần info kênh
 *   null                          — không phải việc của TikTok
 */
export function detectTikTok(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  const flat = norm(raw);

  // 1) Link video / ảnh (có /video/, /photo/ hoặc link rút gọn vt./vm./t/)
  const link = raw.match(LINK_RE);
  const profile = raw.match(PROFILE_URL_RE);

  if (link) {
    const url = /^https?:\/\//i.test(link[0]) ? link[0] : `https://${link[0]}`;
    const isProfileOnly =
      profile && !/\/(?:video|photo)\//i.test(url) && !/[?&]item_id=/i.test(url);
    if (!isProfileOnly) return { kind: "video", url };
    return { kind: "user", user: profile[1].replace(/^@/, "") };
  }

  // 2) Lệnh rõ ràng: /info user · /getinfo user · /tk user
  const cmd = raw.match(/^\/(?:info|getinfo|getuser|tk|tiktok|tiktokinfo)(?:@\w+)?\s+(.+)$/i);
  if (cmd) {
    const arg = cmd[1].trim();
    const at = arg.match(HANDLE_RE);
    if (at) return { kind: "user", user: at[1] };
    const word = arg.split(/\s+/)[0].replace(/^@/, "");
    if (/^[A-Za-z0-9._-]{2,40}$/.test(word)) return { kind: "user", user: word };
    return null;
  }

  // 3) Câu nói tự nhiên: "lấy info tik @abc", "soi kênh tiktok @abc", "thông tin @abc"
  const at = raw.match(HANDLE_RE);
  if (at && USER_TRIGGERS.some((t) => flat.includes(t))) {
    return { kind: "user", user: at[1] };
  }

  // 4) "lấy info tik abc" — không có @ nhưng có chữ tiktok/tk + từ khoá
  if (/(?:tiktok|tik tok|\btk\b)/.test(flat) && USER_TRIGGERS.some((t) => flat.includes(t))) {
    const m = flat.match(/(?:tiktok|tik tok|tk)\s+@?([a-z0-9._]{2,40})/);
    if (m) return { kind: "user", user: m[1] };
  }

  return null;
}

/* =====================================================================
 *  2. CÂU TRẢ LỜI KIỂU NGƯỜI THẬT
 * ===================================================================== */

const PENDING_VIDEO = {
  ngoan: [
    "đang tải video cho đồng chí nè, chờ em xíu nha...",
    "ok có link rồi, em kéo video về đây...",
    "từ từ em tải cái này, hơi nặng một chút...",
    "đang lấy video, đồng chí đợi em vài giây ạ...",
    "ừ link ngon, em tải rồi gửi lại ngay đây...",
  ],
  lao: [
    "từ từ, đang kéo cái video này về, đừng có giục...",
    "ok để bố mày tải, đợi tí...",
    "đang lấy video, mày ngồi im chờ đi...",
    "chờ xíu, video này cũng được đấy...",
  ],
};

const PENDING_USER = {
  ngoan: [
    "đang soi kênh @{u} cho đồng chí...",
    "chờ em xíu, em lấy thông tin kênh @{u} đây...",
    "ừ để em xem kênh @{u} nha...",
    "đang gom số liệu của @{u}, vài giây thôi ạ...",
  ],
  lao: [
    "đang soi kênh @{u}, đợi tí...",
    "từ từ để bố mày xem kênh @{u} này...",
    "chờ cái đã, đang lấy info @{u}...",
  ],
};

function pick(list) {
  return list[Math.floor(Math.random() * list.length)];
}

/* =====================================================================
 *  3. GỌI API TIKTOK
 * ===================================================================== */

function normalizeMedia(u) {
  if (!u) return "";
  if (/^https?:\/\//i.test(u)) return u;
  return `https://www.tikwm.com${u.startsWith("/") ? "" : "/"}${u}`;
}

async function getJson(url, timeoutMs = 25000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": UA,
        Accept: "application/json, text/plain, */*",
        "Accept-Language": "vi,en;q=0.8",
      },
      signal: ctl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const txt = await res.text();
    try {
      return JSON.parse(txt);
    } catch {
      throw new Error("nguồn trả về không phải JSON (có thể bị chặn)");
    }
  } finally {
    clearTimeout(timer);
  }
}

/** Lấy metadata 1 video/bài đăng TikTok */
export async function fetchTikTokVideo(url) {
  const j = await getJson(`${TIKWM_API}?url=${encodeURIComponent(url)}&hd=1`);
  if (!j || j.code !== 0 || !j.data) throw new Error(j?.msg || "không lấy được video");

  const d = j.data;
  const images = Array.isArray(d.images) ? d.images.map(normalizeMedia).filter(Boolean) : null;

  return {
    id: d.id || "",
    title: String(d.title || "").trim(),
    author: String(d.author?.unique_id || "").replace(/^@/, ""),
    nickname: String(d.author?.nickname || ""),
    avatar: normalizeMedia(d.author?.avatar || ""),
    duration: Number(d.duration) || 0,
    playCount: Number(d.play_count) || 0,
    digg: Number(d.digg_count) || 0,
    comment: Number(d.comment_count) || 0,
    share: Number(d.share_count) || 0,
    size: Number(d.size) || 0,
    video: normalizeMedia(d.hdplay || d.nwm_video_url_HQ || d.play || ""),
    videoSd: normalizeMedia(d.play || ""),
    music: normalizeMedia(d.music || ""),
    images,
  };
}

/** Lấy info kênh TikTok — API riêng trước, tikwm dự phòng */
export async function fetchTikTokUser(user) {
  const uname = String(user || "").replace(/^@/, "").trim();
  if (!uname) throw new Error("thiếu username");

  let lastErr;
  try {
    const j = await getJson(`${TIKINFO_API}?user=${encodeURIComponent(uname)}`);
    const u = j?.user || j?.data?.user;
    const st = j?.stats || j?.data?.stats || {};
    if (u && u.uniqueId) return mapUser(u, st, "x10.mx");
    lastErr = new Error(j?.error || "API riêng không có dữ liệu");
  } catch (e) {
    lastErr = e;
  }

  try {
    const j = await getJson(
      `${TIKWM_USER}?unique_id=${encodeURIComponent(uname)}&count=1`,
      25000
    );
    if (j?.code === 0 && j.data?.user) {
      return mapUser(j.data.user, j.data.stats || j.data.statsV2 || {}, "tikwm");
    }
  } catch (e) {
    lastErr = e;
  }

  throw lastErr || new Error("không tìm thấy kênh");
}

function mapUser(u, st, source) {
  return {
    source,
    id: u.id || "",
    uniqueId: u.uniqueId || "",
    nickname: u.nickname || "",
    signature: String(u.signature || "").trim(),
    verified: Boolean(u.verified),
    private: Boolean(u.privateAccount),
    avatar: u.avatarLarger || u.avatarMedium || u.avatarThumb || "",
    followers: Number(st.followerCount ?? 0),
    following: Number(st.followingCount ?? 0),
    hearts: Number(st.heartCount ?? st.heart ?? 0),
    videos: Number(st.videoCount ?? 0),
    joined: u.createTime_chuan || "",
  };
}

/* =====================================================================
 *  4. ĐỊNH DẠNG CHO NGƯỜI ĐỌC
 * ===================================================================== */

export function humanCount(n) {
  n = Number(n) || 0;
  if (n >= 1e9) return `${(n / 1e9).toFixed(1).replace(/\.0$/, "")}B`;
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1).replace(/\.0$/, "")}K`;
  return String(n);
}

export function humanDuration(sec) {
  sec = Math.round(Number(sec) || 0);
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function humanBytes(b) {
  b = Number(b) || 0;
  if (b >= 1024 * 1024) return `${(b / 1024 / 1024).toFixed(1)} MB`;
  if (b >= 1024) return `${(b / 1024).toFixed(0)} KB`;
  return `${b} B`;
}

function esc(s) {
  return String(s || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Caption đi kèm video */
export function videoCaption(v) {
  const title = v.title.length > 260 ? `${v.title.slice(0, 257)}…` : v.title;
  const lines = [
    `🎬 <b>@${esc(v.author || "tiktok")}</b>${v.nickname ? ` · ${esc(v.nickname)}` : ""}`,
  ];
  if (title) lines.push(`<i>${esc(title)}</i>`);
  lines.push("");
  lines.push(
    `👁 ${humanCount(v.playCount)}   ❤️ ${humanCount(v.digg)}   💬 ${humanCount(v.comment)}   ↗️ ${humanCount(v.share)}`
  );
  const meta = [`⏱ ${humanDuration(v.duration)}`];
  if (v.size) meta.push(`📦 ${humanBytes(v.size)}`);
  lines.push(meta.join("   "));
  const out = lines.join("\n");
  return out.length > CAPTION_MAX ? out.slice(0, CAPTION_MAX - 1) + "…" : out;
}

/** Caption đi kèm ảnh đại diện khi lấy info kênh */
export function userCaption(u) {
  const lines = [
    `${u.verified ? "✅ " : ""}<b>${esc(u.nickname || u.uniqueId)}</b> (@${esc(u.uniqueId)})`,
  ];
  if (u.signature) lines.push(`<i>${esc(u.signature.slice(0, 200))}</i>`);
  lines.push("");
  lines.push(`👥 ${humanCount(u.followers)} follower   ➕ ${humanCount(u.following)} đang theo dõi`);
  lines.push(`❤️ ${humanCount(u.hearts)} tim   🎬 ${humanCount(u.videos)} video`);
  if (u.joined) lines.push(`📅 Tham gia ${esc(String(u.joined).replace(" | ", " · "))}`);
  if (u.private) lines.push("🔒 Kênh riêng tư");
  lines.push(`🆔 ${esc(u.id)}`);
  return lines.join("\n");
}

/* =====================================================================
 *  5. GỬI QUA TELEGRAM (URL trước, tải lên sau nếu Telegram không kéo được)
 * ===================================================================== */

async function tg(env, method, payload, timeoutMs = 40000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(`${TG_BASE}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: ctl.signal,
    });
    const j = await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
    return j;
  } finally {
    clearTimeout(timer);
  }
}

async function tgUpload(env, method, fields, fileField, buf, filename, mime, timeoutMs = 120000) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) {
      if (v !== undefined && v !== null) form.append(k, String(v));
    }
    form.append(fileField, new Blob([buf], { type: mime }), filename);
    const res = await fetch(`${TG_BASE}/bot${env.TELEGRAM_BOT_TOKEN}/${method}`, {
      method: "POST",
      body: form,
      signal: ctl.signal,
    });
    return await res.json().catch(() => ({ ok: false, description: `HTTP ${res.status}` }));
  } finally {
    clearTimeout(timer);
  }
}

async function downloadBytes(url, maxBytes = MAX_VIDEO_BYTES) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 90000);
  try {
    const res = await fetch(url, {
      headers: { "User-Agent": UA, Referer: "https://www.tiktok.com/" },
      signal: ctl.signal,
    });
    if (!res.ok) throw new Error(`tải video HTTP ${res.status}`);
    const len = Number(res.headers.get("content-length") || 0);
    if (len && len > maxBytes) throw new Error(`video quá lớn (${humanBytes(len)})`);
    const ab = await res.arrayBuffer();
    if (ab.byteLength > maxBytes) throw new Error(`video quá lớn (${humanBytes(ab.byteLength)})`);
    return Buffer.from(ab);
  } finally {
    clearTimeout(timer);
  }
}

async function sendText(env, chatId, text) {
  const r = await tg(env, "sendMessage", { chat_id: chatId, text });
  return r.ok ? r.result?.message_id : null;
}

async function editText(env, chatId, messageId, text) {
  if (!messageId) return;
  await tg(env, "editMessageText", { chat_id: chatId, message_id: messageId, text });
}

async function sendVideo(env, chatId, videoUrl, caption) {
  const base = {
    chat_id: chatId,
    caption,
    parse_mode: "HTML",
    supports_streaming: true,
    disable_notification: false,
  };
  let r = await tg(env, "sendVideo", { ...base, video: videoUrl }, 60000);
  if (r.ok) return true;

  // Telegram không kéo được link CDN -> tải về rồi upload
  let buf;
  try {
    buf = await downloadBytes(videoUrl);
  } catch (e) {
    console.error("tiktok: tải video thất bại:", e?.message || e);
    return false;
  }
  r = await tgUpload(env, "sendVideo", base, "video", buf, "tiktok.mp4", "video/mp4");
  if (r.ok) return true;
  console.error("tiktok: sendVideo lỗi:", r.description || "?");
  return false;
}

async function sendPhotos(env, chatId, urls, caption) {
  if (urls.length === 1) {
    const r = await tg(env, "sendPhoto", {
      chat_id: chatId,
      photo: urls[0],
      caption,
      parse_mode: "HTML",
    });
    return r.ok;
  }
  const media = urls.slice(0, 10).map((u, i) => ({
    type: "photo",
    media: u,
    ...(i === 0 ? { caption, parse_mode: "HTML" } : {}),
  }));
  const r = await tg(env, "sendMediaGroup", { chat_id: chatId, media }, 60000);
  if (r.ok) return true;

  // rơi xuống gửi từng ảnh
  let ok = false;
  for (let i = 0; i < media.length; i++) {
    const one = await tg(env, "sendPhoto", {
      chat_id: chatId,
      photo: urls[i],
      ...(i === 0 ? { caption, parse_mode: "HTML" } : {}),
    });
    ok = ok || one.ok;
  }
  return ok;
}

async function sendPhoto(env, chatId, url, caption) {
  if (!url) return false;
  const r = await tg(env, "sendPhoto", {
    chat_id: chatId,
    photo: url,
    caption,
    parse_mode: "HTML",
  });
  if (r.ok) return true;
  try {
    const buf = await downloadBytes(url, 8 * 1024 * 1024);
    const up = await tgUpload(env, "sendPhoto", { chat_id: chatId, caption, parse_mode: "HTML" },
      "photo", buf, "avatar.jpg", "image/jpeg");
    return Boolean(up.ok);
  } catch {
    return false;
  }
}

function typing(env, chatId, action = "upload_video") {
  tg(env, "sendChatAction", { chat_id: chatId, action }).catch(() => {});
}

/* =====================================================================
 *  6. XỬ LÝ CHÍNH
 * ===================================================================== */

/**
 * Nếu tin nhắn có ý định TikTok thì xử lý luôn và trả về true.
 * Ngược lại trả về false để bot đi tiếp đường Gemini như bình thường.
 */
export async function handleTikTok({ env, chatId, text, mode = "ngoan" }) {
  const hit = detectTikTok(text);
  if (!hit) return false;

  const isLao = mode === "lao";
  const voice = isLao ? "lao" : "ngoan";

  if (hit.kind === "video") {
    const pending = await sendText(env, chatId, pick(PENDING_VIDEO[voice]));
    typing(env, chatId, "upload_video");

    try {
      const v = await fetchTikTokVideo(hit.url);
      const caption = videoCaption(v);

      let sent = false;
      if (v.images && v.images.length) {
        sent = await sendPhotos(env, chatId, v.images, caption);
      } else if (v.video) {
        sent = await sendVideo(env, chatId, v.video, caption);
        if (!sent && v.videoSd && v.videoSd !== v.video) {
          sent = await sendVideo(env, chatId, v.videoSd, caption);
        }
      }

      if (sent) {
        await editText(
          env,
          chatId,
          pending,
          isLao ? "xong, video của mày đây 👇" : "xong rồi nè đồng chí 👇"
        );
      } else {
        await editText(
          env,
          chatId,
          pending,
          isLao
            ? "link này bố mày chịu, tải hoài không được. Gửi cái khác đi."
            : "dạ em tải được link nhưng gửi video lên Telegram không thành công, đồng chí thử lại giúp em nhé."
        );
      }
    } catch (err) {
      console.error("tiktok video lỗi:", err?.message || err);
      await editText(
        env,
        chatId,
        pending,
        isLao
          ? "link này chết rồi hoặc video bị xoá, bố mày lấy không nổi."
          : "dạ link này em không lấy được video ạ, có thể video đã bị xoá hoặc là link riêng tư. Đồng chí gửi lại link khác giúp em nhé."
      );
    }
    return true;
  }

  // hit.kind === "user"
  const pending = await sendText(
    env,
    chatId,
    pick(PENDING_USER[voice]).replace("{u}", hit.user)
  );
  typing(env, chatId, "typing");

  try {
    const u = await fetchTikTokUser(hit.user);
    const caption = userCaption(u);
    const sent = await sendPhoto(env, chatId, u.avatar, caption);
    if (!sent) await sendText(env, chatId, caption.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&"));

    await editText(
      env,
      chatId,
      pending,
      isLao ? "kênh của mày đó 👆" : "kênh @{u} của đồng chí đây ạ 👆".replace("{u}", u.uniqueId)
    );
  } catch (err) {
    console.error("tiktok user lỗi:", err?.message || err);
    await editText(
      env,
      chatId,
      pending,
      isLao
        ? "đéo tìm ra kênh @{u} này, coi lại tên đi.".replace("{u}", hit.user)
        : "em không tìm thấy kênh @{u}, đồng chí kiểm tra lại tên giúp em nhé (có thể kênh đã bị xoá hoặc đặt riêng tư).".replace(
            "{u}",
            hit.user
          )
    );
  }
  return true;
}

/** Bảng mô tả năng lực — để bot nói chuyện tự nhiên khi ai đó hỏi "có chức năng gì" */
export const TIKTOK_ABILITY_LINE =
  "Tải video/ảnh TikTok (gửi link tiktok.com, bot sẽ báo đang tải rồi gửi file kèm caption tác giả + lượt xem/tim); " +
  "lấy info kênh TikTok (nói kiểu: lấy info tik @username) ra follower, tim, số video, ngày tham gia, avatar và bio.";

export default { detectTikTok, handleTikTok, fetchTikTokVideo, fetchTikTokUser };
