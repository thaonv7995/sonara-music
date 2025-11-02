#!/bin/bash
# Test script for Mix API endpoints

API_BASE="${API_BASE:-http://localhost:31880/api/v1}"

echo "=== Testing Mix API Endpoints ==="
echo ""

# Test 1: List mixes (should return empty or existing mixes)
echo "1. GET /mixes - List mixes"
curl -s "$API_BASE/mixes" | jq '.' || echo "Failed or no jq installed"
echo ""

# Test 2: Create a mix (need valid track IDs)
echo "2. POST /mixes - Create mix (example - will fail if track IDs don't exist)"
curl -s -X POST "$API_BASE/mixes" \
  -H "Content-Type: application/json" \
  -d '{
    "title": "Test Mix",
    "trackIds": [1, 2],
    "mixType": "manual"
  }' | jq '.' || echo "Failed - check track IDs exist"
echo ""

echo "=== Tests Complete ==="

