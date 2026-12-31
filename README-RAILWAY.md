# BOT KHOA AN — chạy trên Railway (long polling)

Không cần webhook, không cần domain. Up repo → Railway tự chạy `node server.js`.

## Có gì trong gói

| File | Vai trò |
|---|---|
| `server.js` | Điểm khởi chạy: gọi `getUpdates` (long polling) → đưa cho `handleUpdate` của bot |
| `bot.js` | Toàn bộ logic bot (đã sửa cho Node): Gemini, chế độ ngoan/láo, nhận ảnh, nhận diện người được nhắc (Vy / Bác Gấu / Hà / Dấu) |
| `config.js` | Token, API key, model, OWNER_ID, tên bot — **sửa ở đây** |
| `package.json` | `"type": "module"`, `start: node server.js`, dep duy nhất `undici` |
| `.env.example` | Mẫu biến môi trường (Railway → Variables). Không bắt buộc vì config.js đã có sẵn |

## Cấu hình đã điền sẵn

- `BOT_NAME` = **Khoa An**
- `OWNER_ID` = `8297032840`, `OWNER_TAG` = `@winkxyzzz`
- `GEMINI_API_KEY` = khoá đồng chí đưa (đã test sống)
- `GEMINI_MODELS` = `gemini-3.5-flash-lite → gemini-flash-lite-latest → gemini-3.1-flash-lite → gemini-2.5-flash` (model chết tự rơi xuống model sau)

## Đưa lên Railway (4 bước)

1. Tạo repo GitHub mới, up **toàn bộ file trong gói này** lên (đừng up thư mục con lồng).
2. Railway → **New Project → Deploy from GitHub repo** → chọn repo.
3. Railway tự nhận Node (`nixpacks`), chạy `npm install` rồi `npm start`. Không cần set gì thêm.
4. Xem tab **Deploy Logs** — thấy `✅ Bot Khoa An (@...) đã online` là xong.

Nếu muốn đổi token/key mà không sửa code: Railway → **Variables** → thêm `TELEGRAM_BOT_TOKEN`, `GEMINI_API_KEY`, `OWNER_ID` (biến môi trường đè config.js).

## Lưu ý quan trọng

- **Không đặt `WEBHOOK_SECRET`** trên Railway. Bot chạy polling; nếu secret cũ còn sót thì quyền chủ nhân vẫn hoạt động nhưng log sẽ báo webhook — cứ để trống cho sạch.
- Bot hiện có username `@Gayclone_bot`. Tên hiển thị đã là **Khoa An** (server tự gọi `setMyName` khi khởi động). Muốn đổi luôn username thì vào @BotFather → `/setusername`.
- Server tự `deleteWebhook` khi khởi động — nếu trước đó đồng chí từng set webhook Cloudflare thì nó tự gỡ, không xung đột.
- Giữ tiến trình sống: Railway free tier ngủ khi không có traffic; bot polling liên tục nên vẫn thức. Nếu bị ngủ, bật **Settings → Restart policy: Always**.
- Gói này **không cần** `wrangler.toml` / `set-webhook.mjs` (đó là bản Cloudflare cũ) — đừng copy sang.
