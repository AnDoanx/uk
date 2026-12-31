/**
 * preflight.js — Soi key TRƯỚC khi bot chạy.
 *
 * Trả lời dứt điểm 3 câu hỏi mà log 401 không trả lời được:
 *   1. Key đang dùng đến từ ĐÂU — biến môi trường Railway, hay config.js?
 *   2. Key thuộc LOẠI nào (AIza… vs AQ.… vs OAuth/JSON/ClientID)?
 *   3. Google có CHẤP NHẬN key này không (gọi thật ListModels)?
 *
 * Không đoán. Không tốn token. Chỉ 1 request.
 */

const HOST = "https://generativelanguage.googleapis.com";

/* ---------- 1. Làm sạch key (copy-paste hay dính nháy, Bearer, newline) ---------- */
export function sanitizeKey(raw) {
  if (raw == null) return "";
  let k = String(raw);
  // Bỏ BOM, xuống dòng, khoảng trắng thừa
  k = k.replace(/^\uFEFF/, "").trim();
  // Ai đó dán cả dòng "GEMINI_API_KEY=AIza..." vào ô Value
  k = k.replace(/^[A-Z0-9_]+\s*=\s*/i, "");
  // Dính nháy đơn/kép
  k = k.replace(/^["'`]+|["'`]+$/g, "");
  // Dính tiền tố Bearer
  k = k.replace(/^Bearer\s+/i, "");
  return k.trim();
}

/* ---------- 2. Nhận dạng loại credential ---------- */
export function classifyKey(k) {
  if (!k) return { ok: false, type: "EMPTY", hint: "Chưa set biến nào cả." };

  if (/^AIza[0-9A-Za-z_-]{35}$/.test(k))
    return { ok: true, type: "AIZA_API_KEY", hint: "Đúng loại API key của Gemini API." };

  if (k.startsWith("AIza"))
    return {
      ok: true,
      type: "AIZA_API_KEY",
      hint: `Đúng tiền tố AIza nhưng dài ${k.length} ký tự (chuẩn 39) — có thể bị cắt khi copy.`,
    };

  if (/^AQ\./.test(k))
    return {
      ok: true,
      type: "AQ_KEY",
      hint: "Key kiểu 'AQ.' — loại mới của AI Studio. Đôi khi bị Google trả ACCESS_TOKEN_TYPE_UNSUPPORTED dù còn hạn; nếu 401 thì tạo key AIza… ở Cloud Console.",
    };

  if (/^ya29\./.test(k))
    return { ok: false, type: "OAUTH_ACCESS_TOKEN", hint: "Đây là OAuth access token (hết hạn ~1 giờ), KHÔNG dùng làm API key." };

  if (/^\{/.test(k))
    return { ok: false, type: "SERVICE_ACCOUNT_JSON", hint: "Đây là file JSON service account — chỉ cần chuỗi API key, đừng dán JSON." };

  if (/\.apps\.googleusercontent\.com$/.test(k))
    return { ok: false, type: "OAUTH_CLIENT_ID", hint: "Đây là OAuth Client ID, không phải API key." };

  if (/^GOCSPX-/.test(k))
    return { ok: false, type: "OAUTH_CLIENT_SECRET", hint: "Đây là Client Secret, không phải API key." };

  if (k.split(".").length === 3)
    return { ok: false, type: "JWT", hint: "Đây là JWT/id_token, không phải API key." };

  return { ok: false, type: "UNKNOWN", hint: `Không nhận ra loại key (dài ${k.length} ký tự).` };
}

/* ---------- 3. Che key khi in log ---------- */
export function maskKey(k) {
  if (!k) return "(rỗng)";
  if (k.length <= 12) return k.slice(0, 2) + "…";
  return `${k.slice(0, 6)}…${k.slice(-4)} (${k.length} ký tự)`;
}

/* ---------- 4. Cảnh báo khi 2 biến cùng trỏ 2 key khác nhau ---------- */
export function checkConflicts() {
  const warns = [];
  const pairs = [
    ["GEMINI_API_KEY", "GOOGLE_API_KEY"],
    ["GEMINI_API_KEY", "GEMINI_KEY"],
    ["GEMINI_API_KEY", "API_KEY"],
  ];
  for (const [a, b] of pairs) {
    if (process.env[a] && process.env[b] && process.env[a] !== process.env[b])
      warns.push(`Có cả ${a} và ${b} với giá trị KHÁC nhau — dễ lấy nhầm cái này. Nên xoá ${b}.`);
  }
  return warns;
}

/* ---------- 5. Gọi thật lên Google ---------- */
export async function liveCheck(key, timeoutMs = 12000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${HOST}/v1beta/models?pageSize=200`, {
      headers: { "x-goog-api-key": key },
      signal: ctrl.signal,
    });
    const text = await res.text();
    let json = {};
    try { json = JSON.parse(text); } catch { /* body không phải JSON */ }

    if (res.ok) {
      const models = (json.models || [])
        .filter((m) => (m.supportedGenerationMethods || []).includes("generateContent"))
        .map((m) => String(m.name || "").replace(/^models\//, ""));
      return { ok: true, status: res.status, models, reason: null, message: null };
    }
    return {
      ok: false,
      status: res.status,
      models: [],
      reason: json?.error?.details?.[0]?.reason || json?.error?.status || `HTTP ${res.status}`,
      message: json?.error?.message || text.slice(0, 200),
    };
  } catch (err) {
    return { ok: false, status: 0, models: [], reason: "NETWORK", message: err?.message || String(err) };
  } finally {
    clearTimeout(t);
  }
}

/* ---------- 6. Tổng hợp: chạy 1 lần lúc khởi động ---------- */
export async function preflight({ rawKey, rawFromEnv, modelsWanted = [] } = {}) {
  const key = sanitizeKey(rawKey);
  const cls = classifyKey(key);
  const source = rawFromEnv ? "BIẾN MÔI TRƯỜNG (Railway Variables)" : "config.js (KHÔNG phải env)";

  console.log("\n╭─[ KIỂM TRA KEY TRƯỚC KHI CHẠY ]────────────────────────");
  console.log(`│ Nguồn key : ${source}`);
  console.log(`│ Giá trị   : ${maskKey(key)}`);
  console.log(`│ Loại      : ${cls.type}`);
  console.log(`│ Nhận xét  : ${cls.hint}`);
  if (keepRawNote(rawKey, key)) console.log("│ Ghi chú   : key gốc có nháy/newline/Bearer — đã tự lọc sạch");

  for (const w of checkConflicts()) console.log(`│ ⚠ ${w}`);

  if (!key) {
    console.log("│ ✖ KHÔNG có key nào để thử.");
    console.log("╰────────────────────────────────────────────────────────\n");
    return { ok: false, key, cls, source };
  }

  const live = await liveCheck(key);

  if (live.ok) {
    console.log(`│ ✔ GOOGLE CHẤP NHẬN KEY — thấy ${live.models.length} model dùng được`);
    const wanted = modelsWanted.filter(Boolean);
    if (wanted.length) {
      const missing = wanted.filter((m) => !live.models.includes(m));
      if (missing.length === wanted.length) {
        console.log(`│ ⚠ Không model nào trong GEMINI_MODELS tồn tại: ${wanted.join(", ")}`);
        console.log(`│   Dùng model thật, ví dụ: ${live.models.slice(0, 4).join(", ")}`);
      } else if (missing.length) {
        console.log(`│ ⚠ Model không tồn tại (sẽ tự rơi xuống model sau): ${missing.join(", ")}`);
      }
    }
    console.log("╰────────────────────────────────────────────────────────\n");
    return { ok: true, key, cls, source, models: live.models };
  }

  // Key bị từ chối
  console.log(`│ ✖ GOOGLE TỪ CHỐI KEY — ${live.reason}`);
  console.log(`│   ${String(live.message).slice(0, 160)}`);
  if (live.reason === "ACCESS_TOKEN_TYPE_UNSUPPORTED") {
    console.log("│   → Google nhận ra key nhưng không phải API key của Gemini API.");
    console.log("│   → Tạo key mới dạng AIza… : console.cloud.google.com → APIs & Services →");
    console.log("│     Credentials → Create credentials → API key  (bật Generative Language API)");
  } else if (live.reason === "API_KEY_SERVICE_BLOCKED" || live.status === 403) {
    console.log("│   → Key tồn tại nhưng project chưa bật Generative Language API, hoặc key bị hạn chế.");
  } else if (live.reason === "NETWORK") {
    console.log("│   → Không gọi được Google (mạng/proxy). Không kết luận được về key.");
  }
  if (!rawFromEnv) {
    console.log("│   → LƯU Ý: key này lấy từ config.js, tức là biến môi trường CHƯA được nạp.");
  }
  console.log("╰────────────────────────────────────────────────────────\n");
  return { ok: false, key, cls, source, live };
}

function keepRawNote(raw, clean) {
  return raw != null && String(raw) !== clean;
}
