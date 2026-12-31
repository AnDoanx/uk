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

## Bắt buộc: 4 file phải có trong repo

`server.js` import `./preflight.js` — thiếu file này Node chết ngay với `Cannot find module '/app/preflight.js'` và Railway restart vòng lặp. Kiểm tra bằng lệnh:

```bash
node --check server.js && node -e "import('./preflight.js').then(m=>console.log('preflight OK', Object.keys(m)))"
```

Phải thấy đủ 5 export: `sanitizeKey, classifyKey, maskKey, liveCheck, preflight`. Thiếu → commit lại `preflight.js`.

## Xoay vòng (rotate) bí mật — làm 1 lần là sạch

1. **Token bot**: @BotFather → `/mybots` → bot → *API Token* → **Revoke current token**. Token cũ chết ngay lập tức.
2. **Gemini key**: aistudio.google.com/apikey → xoá hết key cũ → tạo key `AIza…` mới (Cloud project mới, bật Generative Language API).
3. Railway → Variables → dán **token mới** + **key mới** → **Redeploy** (Restart không nạp lại Variables).
4. **Xoá bí mật khỏi lịch sử Git** (chỉ xoá file là chưa đủ — commit cũ vẫn còn):
   ```bash
   bash purge-secrets.sh            # quét thử, không sửa gì
   bash purge-secrets.sh --history  # viết lại toàn bộ lịch sử rồi force-push
   ```
5. Bật GitHub → Settings → *Secret scanning* + *Push protection* để lần sau không lỡ commit nữa.

> Bí mật đã public phải coi như **đã lộ vĩnh viễn**: xoay vòng là bắt buộc, xoá lịch sử chỉ để dọn dẹp.

## Kiểm tra key trước khi deploy

```bash
npm run check                          # đọc env hiện tại + gọi thật Google
node test_preflight.js AIza...9f2c     # thử 1 key cụ thể
```

Key hỏng → server **dừng hẳn** (exit 1) và in cách sửa, thay vì chạy mù rồi trả lời "em gặp trục trặc". Muốn bỏ qua: `PREFLIGHT_STRICT=0`.
