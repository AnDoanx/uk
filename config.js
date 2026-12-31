/**
 * CẤU HÌNH BOT KHOA AN
 * Sửa trực tiếp ở đây là đủ. Nếu Railway có đặt biến môi trường cùng tên thì biến môi trường được ưu tiên.
 */
const config = {
  // Token bot lấy từ @BotFather
  TELEGRAM_BOT_TOKEN: "8815735231:AAHOaDMpSQe8c7vp-yk-gM5CTsD8q-qsL4Y",

  // Khoá Gemini (Google AI Studio)
  GEMINI_API_KEY: "AQ.Ab8RN6IewCOPgBxfiBWWGs8TRxufRe8h5B52NBSgT2Sk_k2L8g",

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
