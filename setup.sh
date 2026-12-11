#!/usr/bin/env bash
set -e
echo "=== Coura Deliveries - Single-Port Network Setup (macOS / Linux) ==="

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js 22+ is required. Install from https://nodejs.org/"
  exit 1
fi

echo "1. Installing all packages..."
npm run install:all

echo "2. Building Coura Deliveries (API + Web/PWA + Coura HQ Portal)..."
npm run build

echo "3. Starting Unified Coura Deliveries Server on ONE port (accessible on ALL network IPs)..."
npm start
