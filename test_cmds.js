/**
 * test_cmds.js — chạy: node test_cmds.js
 *
 * Giả lập Bot API (chặn mạng, không tốn gì) rồi bắn thử từng lệnh qua router
 * để xem lệnh nào có phản hồi, phản hồi rỗng, hay ném lỗi.
 */
import { COMMAND_NAMES, ALIAS_COUNT, routeCommand, routeCallback } from "./cmds/index.js";

const calls = [];
globalThis.fetch = async (url, opts = {}) => {
  const body = opts.body && typeof opts.body === "string" ? opts.body : "";
  let payload = {};
  try { payload = JSON.parse(body); } catch { /* multipart */ }
  const method = String(url).split("/").pop();
  calls.push({ method, payload, url: String(url) });
  return new Response(JSON.stringify({ ok: true, result: { message_id: 1, username: "khoaan_bot" } }), {
    status: 200,
    headers: { "content-type": "application/json" },
  });
};

const env = { TELEGRAM_BOT_TOKEN: "TEST", OWNER_ID: "1" };
const chatId = 1;
const msg = (text) => ({
  message_id: 1,
  chat: { id: chatId, type: "private" },
  from: { id: 1, first_name: "Test", username: "tester" },
  text,
});

let ok = 0, empty = 0, bad = 0;
const rows = [];

for (const name of COMMAND_NAMES) {
  calls.length = 0;
  let err = null;
  try {
    const handled = await routeCommand({ env, message: msg(name), chatId, text: name, mode: "ngoan" });
    if (!handled) err = "router trả false (không nhận lệnh)";
  } catch (e) { err = e.message || String(e); }
  const answered = calls.filter((c) => c.method !== "getMe").length;
  if (err) { bad++; rows.push([name, "✖ " + err]); }
  else if (!answered) { empty++; rows.push([name, "△ không phản hồi"]); }
  else { ok++; rows.push([name, "✔ " + answered + " lời gọi"]); }
}

// thử vài alias
const aliases = ["/start", "/help", "/menu", "/stat", "/id", "/ping"];
for (const a of aliases) {
  calls.length = 0;
  await routeCommand({ env, message: msg(a), chatId, text: a, mode: "ngoan" });
  rows.push([a, calls.some((c) => c.method !== "getMe") ? "✔ alias" : "△ alias câm"]);
}

// callback nút bấm
calls.length = 0;
await routeCallback({ env, update: { callback_query: { id: "cb1", data: "help:tools", message: { chat: { id: chatId }, message_id: 1 } } } });
rows.push(["callback help:tools", calls.length ? "✔" : "△"]);

for (const [k, v] of rows) console.log(String(k).padEnd(16), v);
console.log(`\nTổng: ${COMMAND_NAMES.length} lệnh · ${ALIAS_COUNT} tên gọi · ✔${ok} △${empty} ✖${bad}`);
process.exit(bad ? 1 : 0);
