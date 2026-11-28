#!/bin/bash
# Simple Bash Script to Test Login API
# Usage: ./test-api.sh [API_URL]

API_URL="${1:-http://localhost:31880/api/v1}"

echo "=========================================="
echo "Testing Login API"
echo "API URL: $API_URL"
echo "=========================================="

# Test 1: Login with default admin credentials
echo -e "\n[TEST 1] Login with admin credentials..."
echo "Request: POST $API_URL/auth/login"
echo "Body: {\"emailOrUsername\":\"admin\",\"password\":\"admin123\"}"
echo ""

curl -X POST "$API_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"emailOrUsername":"admin","password":"admin123"}' \
  -w "\nHTTP Status: %{http_code}\n" \
  -s | jq '.' 2>/dev/null || curl -X POST "$API_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"emailOrUsername":"admin","password":"admin123"}' \
  -w "\nHTTP Status: %{http_code}\n" \
  -s

echo -e "\n=========================================="

# Test 2: Register new user
echo -e "\n[TEST 2] Register new test user..."
echo "Request: POST $API_URL/auth/register"
echo ""

curl -X POST "$API_URL/auth/register" \
  -H "Content-Type: application/json" \
  -d '{
    "email":"test@example.com",
    "username":"testuser",
    "password":"Test123456",
    "displayName":"Test User"
  }' \
  -w "\nHTTP Status: %{http_code}\n" \
  -s | jq '.' 2>/dev/null || curl -X POST "$API_URL/auth/register" \
  -H "Content-Type: application/json" \
  -d '{"email":"test@example.com","username":"testuser","password":"Test123456","displayName":"Test User"}' \
  -w "\nHTTP Status: %{http_code}\n" \
  -s

echo -e "\n=========================================="

# Test 3: Login with test user
echo -e "\n[TEST 3] Login with test user..."
echo "Request: POST $API_URL/auth/login"
echo ""

curl -X POST "$API_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"emailOrUsername":"testuser","password":"Test123456"}' \
  -w "\nHTTP Status: %{http_code}\n" \
  -s | jq '.' 2>/dev/null || curl -X POST "$API_URL/auth/login" \
  -H "Content-Type: application/json" \
  -d '{"emailOrUsername":"testuser","password":"Test123456"}' \
  -w "\nHTTP Status: %{http_code}\n" \
  -s

echo -e "\n=========================================="
echo "Tests completed!"
echo "=========================================="
