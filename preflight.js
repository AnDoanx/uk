// Gemini key helpers used by server.js and test_preflight.js.

export function sanitizeKey(raw) {
  // Drop whitespace, zero-width characters and quotes picked up when pasting.
  return String(raw || "").replace(/[\s\u200B-\u200D\uFEFF"'`]/g, "");
}

export function maskKey(key) {
  const k = String(key || "");
  if (!k) return "(empty)";
  if (k.length <= 8) return "****";
  return `${k.slice(0, 4)}…${k.slice(-4)} (${k.length} chars)`;
}

// Logs whether Google accepts the key. Never throws: a failed check must not stop the bot.
export async function preflight({ rawKey, rawFromEnv, modelsWanted = [] }) {
  const key = sanitizeKey(rawKey);
  console.log(`[preflight] Gemini key from ${rawFromEnv ? "env" : "config.js"}: ${maskKey(key)}`);
  try {
    const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", {
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.warn(`[preflight] Google rejected the key check: HTTP ${res.status} ${data.error?.message || ""}`);
      return false;
    }
    const names = new Set((data.models || []).map((m) => m.name.replace("models/", "")));
    const found = modelsWanted.filter((m) => names.has(m));
    console.log(`[preflight] Key accepted. Available models: ${found.join(", ") || "none of the configured ones"}`);
    return true;
  } catch (err) {
    console.warn("[preflight] Key check failed:", err?.message || err);
    return false;
  }
}
