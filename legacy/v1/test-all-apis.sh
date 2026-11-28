#!/bin/bash
# Comprehensive API Testing Script
# This script tests all API endpoints after starting the services

set -e  # Exit on error

API_URL="${1:-http://localhost:31880/api/v1}"
COLORS=true

# Color codes
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Function to print colored output
print_status() {
    local status=$1
    local message=$2

    if [ "$status" = "SUCCESS" ]; then
        echo -e "${GREEN}✅ ${message}${NC}"
    elif [ "$status" = "ERROR" ]; then
        echo -e "${RED}❌ ${message}${NC}"
    elif [ "$status" = "INFO" ]; then
        echo -e "${BLUE}ℹ️  ${message}${NC}"
    elif [ "$status" = "WARN" ]; then
        echo -e "${YELLOW}⚠️  ${message}${NC}"
    else
        echo "$message"
    fi
}

# Function to test endpoint
test_endpoint() {
    local method=$1
    local endpoint=$2
    local data=$3
    local description=$4
    local expected_status=$5

    echo ""
    print_status "INFO" "Testing: $description"
    echo "  Endpoint: $method $API_URL$endpoint"

    if [ -n "$data" ]; then
        response=$(curl -s -w "\n%{http_code}" -X "$method" "$API_URL$endpoint" \
            -H "Content-Type: application/json" \
            -d "$data" 2>&1)
    else
        response=$(curl -s -w "\n%{http_code}" -X "$method" "$API_URL$endpoint" 2>&1)
    fi

    http_code=$(echo "$response" | tail -n 1)
    body=$(echo "$response" | sed '$d')

    echo "  HTTP Status: $http_code"

    if [ "$http_code" = "$expected_status" ]; then
        print_status "SUCCESS" "Test passed!"
        if command -v jq &> /dev/null; then
            echo "$body" | jq '.' 2>/dev/null || echo "$body"
        else
            echo "$body"
        fi
        return 0
    else
        print_status "ERROR" "Test failed! Expected $expected_status, got $http_code"
        echo "$body"
        return 1
    fi
}

# Function to test with auth token
test_with_auth() {
    local method=$1
    local endpoint=$2
    local token=$3
    local description=$4
    local expected_status=$5
    local data=$6

    echo ""
    print_status "INFO" "Testing: $description"
    echo "  Endpoint: $method $API_URL$endpoint"

    if [ -n "$data" ]; then
        response=$(curl -s -w "\n%{http_code}" -X "$method" "$API_URL$endpoint" \
            -H "Content-Type: application/json" \
            -H "Authorization: Bearer $token" \
            -d "$data" 2>&1)
    else
        response=$(curl -s -w "\n%{http_code}" -X "$method" "$API_URL$endpoint" \
            -H "Authorization: Bearer $token" 2>&1)
    fi

    http_code=$(echo "$response" | tail -n 1)
    body=$(echo "$response" | sed '$d')

    echo "  HTTP Status: $http_code"

    if [ "$http_code" = "$expected_status" ]; then
        print_status "SUCCESS" "Test passed!"
        if command -v jq &> /dev/null; then
            echo "$body" | jq '.' 2>/dev/null || echo "$body"
        else
            echo "$body"
        fi
        return 0
    else
        print_status "ERROR" "Test failed! Expected $expected_status, got $http_code"
        echo "$body"
        return 1
    fi
}

echo "=========================================="
echo "Personal Music API Test Suite"
echo "=========================================="
echo "API URL: $API_URL"
echo ""

# Check if services are running
print_status "INFO" "Checking if services are running..."
health_check=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:31880/health 2>&1 || echo "000")

if [ "$health_check" != "200" ]; then
    print_status "ERROR" "Services are not running!"
    echo ""
    echo "Please start the services first:"
    echo "  cd /home/user/personal-music"
    echo "  docker-compose up -d"
    echo ""
    exit 1
fi

print_status "SUCCESS" "Services are running!"

# Initialize counters
total_tests=0
passed_tests=0
failed_tests=0

# Helper function to count tests
run_test() {
    total_tests=$((total_tests + 1))
    if "$@"; then
        passed_tests=$((passed_tests + 1))
    else
        failed_tests=$((failed_tests + 1))
    fi
}

echo ""
echo "=========================================="
echo "1. HEALTH CHECK"
echo "=========================================="

run_test test_endpoint "GET" "/../../health" "" "Health check" "200"

echo ""
echo "=========================================="
echo "2. AUTHENTICATION TESTS"
echo "=========================================="

# Test 2.1: Register new user
run_test test_endpoint "POST" "/auth/register" \
    '{"email":"testuser@example.com","username":"testuser","password":"Test123456","displayName":"Test User"}' \
    "Register new user" "201"

# Test 2.2: Login with wrong credentials
run_test test_endpoint "POST" "/auth/login" \
    '{"emailOrUsername":"wronguser","password":"wrongpass"}' \
    "Login with wrong credentials (should fail)" "401"

# Test 2.3: Login with admin
echo ""
print_status "INFO" "Attempting login with admin credentials..."
login_response=$(curl -s -X POST "$API_URL/auth/login" \
    -H "Content-Type: application/json" \
    -d '{"emailOrUsername":"admin","password":"admin123"}')

login_status=$?
if [ $login_status -eq 0 ] && echo "$login_response" | grep -q "accessToken"; then
    total_tests=$((total_tests + 1))
    passed_tests=$((passed_tests + 1))
    print_status "SUCCESS" "Admin login successful!"

    # Extract access token
    if command -v jq &> /dev/null; then
        ACCESS_TOKEN=$(echo "$login_response" | jq -r '.data.accessToken')
        REFRESH_TOKEN=$(echo "$login_response" | jq -r '.data.refreshToken')
    else
        ACCESS_TOKEN=$(echo "$login_response" | grep -o '"accessToken":"[^"]*"' | cut -d'"' -f4)
        REFRESH_TOKEN=$(echo "$login_response" | grep -o '"refreshToken":"[^"]*"' | cut -d'"' -f4)
    fi

    echo "  Access Token: ${ACCESS_TOKEN:0:20}..."
    echo "  Refresh Token: ${REFRESH_TOKEN:0:20}..."
else
    total_tests=$((total_tests + 1))
    failed_tests=$((failed_tests + 1))
    print_status "ERROR" "Admin login failed!"
    echo "$login_response"
fi

# Test 2.4: Get current user profile (requires auth)
if [ -n "$ACCESS_TOKEN" ]; then
    run_test test_with_auth "GET" "/auth/me" "$ACCESS_TOKEN" "Get current user profile" "200"
fi

# Test 2.5: Refresh token
if [ -n "$REFRESH_TOKEN" ]; then
    run_test test_endpoint "POST" "/auth/refresh" \
        "{\"refreshToken\":\"$REFRESH_TOKEN\"}" \
        "Refresh access token" "200"
fi

echo ""
echo "=========================================="
echo "3. TRACKS API TESTS"
echo "=========================================="

# Test 3.1: Get all tracks
run_test test_endpoint "GET" "/tracks?limit=10" "" "Get all tracks (limit 10)" "200"

# Test 3.2: Get tracks with sorting
run_test test_endpoint "GET" "/tracks?limit=5&sortBy=createdAt&sortOrder=desc" "" \
    "Get tracks sorted by created date" "200"

# Test 3.3: Search tracks (if query param is supported)
run_test test_endpoint "GET" "/tracks?query=test" "" "Search tracks" "200"

# Test 3.4: Get specific track (ID 1 - may not exist)
run_test test_endpoint "GET" "/tracks/1" "" "Get track by ID" "200"

# Test 3.5: Get track by source (optional, may return 404)
# run_test test_endpoint "GET" "/tracks/source?sourceType=upload&sourceRef=test" "" \
#     "Get track by source" "200"

echo ""
echo "=========================================="
echo "4. INGESTION/UPLOAD TESTS"
echo "=========================================="

# Test 4.1: Get ingestion jobs
run_test test_endpoint "GET" "/ingest/jobs?limit=20" "" "Get ingestion jobs" "200"

# Note: Upload and link ingestion require auth and file/data
if [ -n "$ACCESS_TOKEN" ]; then
    print_status "INFO" "Skipping upload tests (require file upload and auth)"
    echo "  To test uploads manually:"
    echo "    curl -X POST $API_URL/ingest/upload \\"
    echo "      -H 'Authorization: Bearer $ACCESS_TOKEN' \\"
    echo "      -F 'file=@/path/to/audio.mp3'"
fi

echo ""
echo "=========================================="
echo "5. PLAYLISTS API TESTS"
echo "=========================================="

# Test 5.1: Get all playlists (may require auth)
run_test test_endpoint "GET" "/playlists?limit=10" "" "Get all playlists" "200"

if [ -n "$ACCESS_TOKEN" ]; then
    # Test 5.2: Create playlist (requires auth)
    create_playlist_response=$(curl -s -w "\n%{http_code}" -X POST "$API_URL/playlists" \
        -H "Content-Type: application/json" \
        -H "Authorization: Bearer $ACCESS_TOKEN" \
        -d '{"title":"Test Playlist","description":"Created by test script","isPublic":false}')

    create_status=$(echo "$create_playlist_response" | tail -n 1)
    create_body=$(echo "$create_playlist_response" | sed '$d')

    total_tests=$((total_tests + 1))
    if [ "$create_status" = "201" ] || [ "$create_status" = "200" ]; then
        passed_tests=$((passed_tests + 1))
        print_status "SUCCESS" "Create playlist test passed!"

        # Extract playlist ID if available
        if command -v jq &> /dev/null; then
            PLAYLIST_ID=$(echo "$create_body" | jq -r '.data.id // .id // empty')
        fi
    else
        failed_tests=$((failed_tests + 1))
        print_status "ERROR" "Create playlist test failed! Status: $create_status"
    fi
fi

echo ""
echo "=========================================="
echo "6. ANALYTICS API TESTS"
echo "=========================================="

if [ -n "$ACCESS_TOKEN" ]; then
    # Test 6.1: Get favorites
    run_test test_with_auth "GET" "/analytics/favorites?limit=10" "$ACCESS_TOKEN" \
        "Get favorite tracks" "200"

    # Test 6.2: Get listening stats
    run_test test_with_auth "GET" "/analytics/stats" "$ACCESS_TOKEN" \
        "Get listening statistics" "200"

    # Test 6.3: Get popular tracks
    run_test test_with_auth "GET" "/analytics/popular?limit=10" "$ACCESS_TOKEN" \
        "Get popular tracks" "200"

    # Test 6.4: Get recent plays
    run_test test_with_auth "GET" "/analytics/recent?limit=10" "$ACCESS_TOKEN" \
        "Get recently played tracks" "200"
fi

echo ""
echo "=========================================="
echo "7. MIXES API TESTS"
echo "=========================================="

# Test 7.1: Get all mixes
run_test test_endpoint "GET" "/mixes?limit=10" "" "Get all mixes" "200"

echo ""
echo "=========================================="
echo "TEST SUMMARY"
echo "=========================================="
echo "Total Tests: $total_tests"
print_status "SUCCESS" "Passed: $passed_tests"
print_status "ERROR" "Failed: $failed_tests"
echo ""

if [ $failed_tests -eq 0 ]; then
    print_status "SUCCESS" "All tests passed! 🎉"
    exit 0
else
    print_status "WARN" "Some tests failed. Please check the output above."
    exit 1
fi
