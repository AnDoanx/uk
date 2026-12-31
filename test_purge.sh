#!/usr/bin/env bash
# Test thật: dựng repo giả có bí mật trong lịch sử, chạy purge-secrets.sh
# Kiểm chứng: token Telegram + key AIza + key AQ. + .env đều phải bị xoá/thay.
set -uo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
WORK="$(mktemp -d)"
cd "$WORK" || exit 1

git init -q .
git config user.email t@t.t
git config user.name Tester

TOK='8815735231:AAHO9zQx7LmNoPqRsTuVwXyZ012345678'
GKEY='AIzaSyD9x8Kq7LmNoPqRsTuVwXyZ0123'      # 34 ký tự sau AIza — cố tình KHÔNG đủ 35
AKEY='AQ.Ab8RN6Jx7LmNoPqRsTuVwXyZ0123456789'

cat > config.js <<EOF
export default { TELEGRAM_BOT_TOKEN: "$TOK", GEMINI_API_KEY: "$GKEY" };
EOF
printf 'TELEGRAM_BOT_TOKEN=%s\nGEMINI_API_KEY=%s\n' "$TOK" "$AKEY" > .env
printf -- '-----BEGIN RSA PRIVATE KEY-----\nMIIEow\n-----END RSA PRIVATE KEY-----\n' > server.key
git add -A && git commit -qm "add config"

# Commit 2: xoá sạch ở working tree — bí mật VẪN nằm trong lịch sử
cat > config.js <<'EOF'
export default { TELEGRAM_BOT_TOKEN: process.env.TELEGRAM_BOT_TOKEN || "", GEMINI_API_KEY: process.env.GEMINI_API_KEY || "" };
EOF
git rm -q --cached .env server.key && rm -f .env server.key
git add -A && git commit -qm "remove secrets"

echo "=== TRƯỚC: số dòng khớp bí mật trong git log -p ==="
git log --all -p | grep -cE "$TOK|$GKEY|AQ\.Ab8RN6Jx" || echo "(không thấy)"

echo
echo "=== CHẠY: purge-secrets.sh (chế độ quét, không sửa) ==="
cp "$HERE/purge-secrets.sh" .
bash purge-secrets.sh 2>&1 | sed -n '1,26p'
echo "--- kiểm tra chế độ quét KHÔNG sửa gì ---"
[ "$(git rev-list --all --count)" = "2" ] && echo "✔ vẫn 2 commit" || echo "✖ đã bị sửa!"

echo
echo "=== CHẠY: purge-secrets.sh --history ==="
printf 'REWRITE\n' | bash purge-secrets.sh --history 2>&1 | tail -n 22
RC=$?
echo "exit code: $RC"

echo
echo "=== SAU: còn bí mật trong lịch sử? ==="
if git log --all -p | grep -qE "$TOK|$GKEY|AQ\.Ab8RN6Jx|BEGIN RSA PRIVATE KEY"; then
  echo "❌ VẪN CÒN"; git log --all -p | grep -oE "$TOK|$GKEY|AQ\.Ab8[A-Za-z0-9_.-]*" | head -3
else
  echo "✅ SẠCH"
fi
echo "Số commit còn: $(git rev-list --all --count)"
echo "config.js hiện tại:"; cat config.js
echo "File nhạy cảm còn trong lịch sử: $(git log --all --name-only --pretty=format: | sort -u | grep -cE '(^|/)(\.env|.*\.key)$' || true)"
echo "Lịch sử còn chữ REDACTED (đã thay chứ không xoá trắng): $(git log --all -p | grep -c REDACTED_BY_PURGE || true)"
echo "WORK=$WORK"
