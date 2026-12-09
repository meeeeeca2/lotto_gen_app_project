#!/bin/zsh
# Lotto Keeper — 개발용 임시 실행 파일
# Finder에서 이 파일만 더블클릭하면 됩니다.
cd "$(dirname "$0")" || exit 1

if [ ! -d node_modules ]; then
  echo "📦 의존성이 없어 보입니다. npm install 실행 중..."
  npm install || { echo "❌ npm install 실패"; read -q "?계속하려면 Enter"; exit 1; }
fi

if ! command -v npm >/dev/null 2>&1; then
  echo "❌ npm을 찾을 수 없습니다. Node.js 설치 후 다시 실행해주세요."
  read -q "?계속하려면 Enter"
  exit 1
fi

echo "🎰 Lotto Keeper 실행 중... (앱을 닫아도 이 Terminal 창은 그냥 닫으면 됩니다)"
exec npm start