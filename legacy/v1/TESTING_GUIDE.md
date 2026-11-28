# Testing Guide - Personal Music Application

## Environment Status

✅ **Preparation Complete:**
- `.env` file created from `.env.example`
- All API URL issues fixed (removed duplicate `/v1`)
- Admin password hash fixed in migration
- Test scripts created and ready to use

⚠️ **Docker Not Available:**
Docker is not available in the current environment, so services need to be started on your local machine or server where Docker is installed.

## Quick Start

### Step 1: Start Services

On your machine with Docker installed:

```bash
cd /home/user/personal-music

# Start all services
docker-compose up -d

# Check status
docker-compose ps
```

Expected output:
```
NAME                       STATUS              PORTS
personal-music-api         Up                  0.0.0.0:31880->8080/tcp
personal-music-db          Up (healthy)        0.0.0.0:3307->3306/tcp
personal-music-web         Up                  0.0.0.0:31881->80/tcp
personal-music-worker      Up
```

### Step 2: Wait for Services to Initialize

```bash
# Watch API logs to ensure it starts successfully
docker-compose logs -f api

# Wait for this message:
# "API listening" {"port":8080}

# Press Ctrl+C to stop watching logs
```

### Step 3: Run Comprehensive Tests

```bash
# Run all API tests
./test-all-apis.sh

# Or specify custom API URL
./test-all-apis.sh http://your-server:31880/api/v1
```

## Available Test Scripts

### 1. `test-all-apis.sh` - Comprehensive Test Suite

Tests all API endpoints with detailed output:

```bash
./test-all-apis.sh
```

**Tests included:**
- ✅ Health check
- ✅ User registration
- ✅ Login (admin and test user)
- ✅ Authentication token refresh
- ✅ Get current user profile
- ✅ List tracks (with pagination and sorting)
- ✅ Search tracks
- ✅ Get track by ID
- ✅ Ingestion jobs
- ✅ Playlists CRUD
- ✅ Analytics (favorites, stats, popular, recent)
- ✅ Mixes

**Features:**
- Color-coded output (✅ success, ❌ error, ℹ️ info)
- JSON pretty-printing (if jq is installed)
- Detailed error messages
- Test summary at the end

### 2. `test-api.sh` - Quick Basic Tests

Simple bash script for quick testing:

```bash
./test-api.sh
```

Tests:
- Admin login
- Register new user
- Login with new user

### 3. `test-api.js` - Node.js Test Script

Comprehensive Node.js testing:

```bash
node test-api.js

# Or with custom URL
node test-api.js http://your-server:31880/api/v1
```

Tests:
- Registration
- Login
- Profile retrieval
- Token refresh

## Manual Testing

### Test Health Endpoint

```bash
curl http://localhost:31880/health
```

Expected response:
```json
{
  "status": "ok",
  "timestamp": "2025-11-05T..."
}
```

### Test Login

```bash
curl -X POST http://localhost:31880/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{"emailOrUsername":"admin","password":"admin123"}'
```

Expected response:
```json
{
  "success": true,
  "data": {
    "user": {
      "id": 1,
      "username": "admin",
      "email": "admin@example.com",
      ...
    },
    "accessToken": "eyJhbGc...",
    "refreshToken": "eyJhbGc..."
  }
}
```

### Test Get Tracks

```bash
curl "http://localhost:31880/api/v1/tracks?limit=10"
```

### Test With Authentication

```bash
# First, get access token from login
ACCESS_TOKEN="your_token_here"

# Get current user profile
curl http://localhost:31880/api/v1/auth/me \
  -H "Authorization: Bearer $ACCESS_TOKEN"

# Get favorites
curl "http://localhost:31880/api/v1/analytics/favorites?limit=10" \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

## Service URLs

| Service | URL | Description |
|---------|-----|-------------|
| Backend API | http://localhost:31880 | REST API endpoints |
| Frontend Web | http://localhost:31881 | Web application |
| Database | localhost:3307 | MariaDB (external port) |
| Health Check | http://localhost:31880/health | API health status |

## Default Credentials

```
Username: admin
Password: admin123
Email: admin@example.com
Role: admin
```

⚠️ **IMPORTANT**: Change the admin password in production!

## Troubleshooting

### Services Not Starting

```bash
# Check logs
docker-compose logs api
docker-compose logs mariadb
docker-compose logs worker

# Restart services
docker-compose restart

# Full rebuild
docker-compose down
docker-compose up -d --build
```

### Database Connection Errors

```bash
# Check if database is healthy
docker-compose ps mariadb

# Should show: Up (healthy)

# Wait for database to be fully initialized
docker-compose logs mariadb | grep "ready for connections"

# Restart API after database is ready
docker-compose restart api
```

### Migration Errors

```bash
# Check API logs for migration errors
docker-compose logs api | grep -i migration

# If migrations failed, try restarting
docker-compose restart api
```

### Port Already in Use

```bash
# Check what's using the port
sudo lsof -i :31880
sudo lsof -i :31881
sudo lsof -i :3307

# Kill the process or change port in .env file
# Then restart
docker-compose down
docker-compose up -d
```

### API Returns 404 Errors

**Check URL format:**
- ✅ Correct: `/api/v1/tracks`
- ❌ Wrong: `/api/v1/v1/tracks`

If you see duplicate `/v1`, make sure you've pulled the latest changes:

```bash
git pull origin claude/fix-login-api-error-011CUpVontCV2atguMoFPhtR
```

### Login Returns 401 Unauthorized

**Possible causes:**

1. **Wrong password** - Try: `admin123`
2. **Database not initialized** - Check migration logs
3. **Admin user not created** - Check migration 005

**Fix:**

```bash
# Connect to database
docker-compose exec mariadb mysql -u app -papp music

# Check if admin user exists
SELECT id, username, email, role FROM users WHERE username='admin';

# Exit
exit
```

## Testing Checklist

After starting services, verify:

- [ ] Health endpoint returns 200 OK
- [ ] Can login with admin/admin123
- [ ] Receive access token and refresh token
- [ ] Can get current user profile with access token
- [ ] Can list tracks
- [ ] Can get specific track by ID
- [ ] Can create playlist (with auth)
- [ ] Can get favorites (with auth)
- [ ] Can refresh access token
- [ ] Frontend loads at http://localhost:31881
- [ ] Frontend can communicate with backend API

## Performance Testing

### Load Test with curl

```bash
# Test 100 requests
for i in {1..100}; do
  curl -s -o /dev/null -w "%{http_code}\n" \
    "http://localhost:31880/api/v1/tracks?limit=10"
done
```

### Load Test with ab (Apache Bench)

```bash
# Install ab if needed
sudo apt-get install apache2-utils

# Test with 100 requests, 10 concurrent
ab -n 100 -c 10 http://localhost:31880/api/v1/tracks?limit=10
```

## Database Testing

### Connect to Database

```bash
# Using docker exec
docker-compose exec mariadb mysql -u app -papp music

# From host (if port 3307 is exposed)
mysql -h 127.0.0.1 -P 3307 -u app -papp music
```

### Verify Tables

```sql
-- Show all tables
SHOW TABLES;

-- Check users table
SELECT COUNT(*) FROM users;
SELECT id, username, email, role, is_active FROM users;

-- Check tracks table
SELECT COUNT(*) FROM tracks;
SELECT id, title, status FROM tracks LIMIT 5;

-- Check migrations
SHOW TABLES LIKE 'schema_migrations';
SELECT * FROM schema_migrations;
```

## Continuous Monitoring

### Monitor Logs in Real-time

```bash
# All services
docker-compose logs -f

# Specific service
docker-compose logs -f api
docker-compose logs -f worker

# With timestamps
docker-compose logs -f -t api
```

### Monitor Resources

```bash
# Check container stats
docker stats

# Specific containers
docker stats personal-music-api personal-music-db
```

## Automated Testing with CI/CD

Example GitHub Actions workflow:

```yaml
name: API Tests

on: [push, pull_request]

jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v2

      - name: Create .env file
        run: cp .env.example .env

      - name: Start services
        run: docker-compose up -d

      - name: Wait for services
        run: |
          timeout 60 bash -c 'until curl -f http://localhost:31880/health; do sleep 2; done'

      - name: Run tests
        run: ./test-all-apis.sh

      - name: Show logs on failure
        if: failure()
        run: docker-compose logs
```

## Next Steps

1. ✅ Start services with `docker-compose up -d`
2. ✅ Run `./test-all-apis.sh` to verify everything works
3. ✅ Access frontend at http://localhost:31881
4. ✅ Login with admin/admin123
5. ✅ Test all features in the UI
6. ✅ Check logs for any errors
7. ⚠️ Change admin password for production

## Support

If you encounter issues:

1. Check the logs: `docker-compose logs`
2. Verify .env configuration
3. Ensure ports are not in use
4. Review API_TESTING.md for detailed API documentation
5. Review API_URL_FIX.md for URL format issues
