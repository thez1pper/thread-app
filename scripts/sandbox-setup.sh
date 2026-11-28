#!/usr/bin/env bash
# Restores the sandbox after a reset: dependencies, git identity, Chromium runtime for Playwright.
set -euo pipefail
cd "$(dirname "$0")/.."

npm ci --no-audit --no-fund
git config user.name "Thread"
git config user.email "thread@local"

# Playwright's Chromium (headless shell for the screenshots, full browser for Lighthouse) needs shared libraries and fonts the base image lacks.
if command -v sudo >/dev/null && sudo -n true 2>/dev/null; then
  sudo apt-get update -qq
  sudo apt-get install -y -qq libnspr4 libnss3 libatk1.0-0 libatk-bridge2.0-0 libatspi2.0-0 libxcomposite1 libxdamage1 \
    libxrandr2 libgbm1 libxkbcommon0 libpango-1.0-0 libcairo2 libasound2 libcups2 libdrm2 libxfixes3 libxext6 libx11-xcb1 libdbus-1-3 libexpat1 libxcb1 \
    fonts-dejavu-core fonts-liberation2 fonts-noto-core >/dev/null
fi
npx playwright install chromium >/dev/null
echo "sandbox ready"
