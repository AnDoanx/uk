/**
 * CẤU HÌNH BOT KHOA AN
 * Sửa trực tiếp ở đây là đủ. Nếu Railway có đặt biến môi trường cùng tên thì biến môi trường được ưu tiên.
 */
const config = {
  // ⚠️ KHÔNG điền bí mật vào đây nữa — file này bị đẩy lên GitHub là lộ.
  // Token bot + Gemini key đặt trong Railway → Variables (xem .env.example).
  // server.js đọc process.env trước, config.js chỉ là dự phòng khi chạy máy local.

  // Token bot lấy từ @BotFather (để trống = bắt buộc dùng biến môi trường)
  TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN || "",

  // Khoá Gemini (Google AI Studio) — dạng AIza… (để trống = dùng biến môi trường)
  GEMINI_API_KEY: process.env.GEMINI_API_KEY || "",

  // Thứ tự model sẽ thử (sai tên thì tự rơi xuống model sau)
  GEMINI_MODELS: "gemini-3.5-flash-lite,gemini-flash-lite-latest,gemini-3.1-flash-lite,gemini-2.5-flash",

  // Chủ nhân bot (Telegram id) — tên hiển thị Khoa An, username @winkxyzzz
  OWNER_ID: "8297032840",

  // Tên bot
  BOT_NAME: "Khoa An",

  // Chế độ chạy: "polling" (Railway) hoặc "webhook" (Cloudflare Workers)
  MODE: "polling",

  // Proxy tuỳ chọn, dạng http://user:pass@host:port — để trống nếu không dùng
  PROXY_URL: "",
};

export default config;
