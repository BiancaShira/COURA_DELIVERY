# Coura Deliveries - One-Click Windows Laptop Setup & Single-Port Network Launcher
Write-Host "=== Coura Deliveries - Single-Port Network Setup ===" -ForegroundColor Magenta

if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
  Write-Host "Node.js 22+ is required. Download from https://nodejs.org/" -ForegroundColor Red
  exit 1
}

Write-Host "1. Installing all packages..." -ForegroundColor Yellow
npm run install:all

Write-Host "2. Building Coura Deliveries (API + Web/PWA + Coura HQ Portal)..." -ForegroundColor Yellow
npm run build

Write-Host "3. Starting Unified Coura Deliveries Server on ONE port (accessible on ALL network IPs)..." -ForegroundColor Green
npm start
