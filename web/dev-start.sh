#!/bin/bash

# Start Vite dev server với hot reload
# Đảm bảo API đang chạy trên port 31880 hoặc set VITE_API_PROXY

cd "$(dirname "$0")"

echo "🚀 Starting Vite dev server..."
echo "📡 API should be running on port 31880"
echo "🌐 Web will be available at http://localhost:5174"
echo ""
echo "Press Ctrl+C to stop"
echo ""

npm run dev

