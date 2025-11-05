# API Testing Guide - Personal Music Application

## Issue Summary

The login API error at `http://localhost:31881/api/v1/auth/login` was caused by **services not running**. The application requires both the backend API and database to be running before you can test the endpoints.

## Architecture Overview

- **Port 31880**: Backend API server (services/api)
- **Port 31881**: Frontend web application (web)
- **Port 3307**: MariaDB database (exposed from Docker)

The frontend at port 31881 proxies API requests to the backend at port 31880.

## Fixed Issues

1. **Incorrect bcrypt hash in migration**: The default admin user's password hash was incomplete/incorrect and has been fixed.
   - Email: `admin@example.com`
   - Username: `admin`
   - Password: `admin123` (⚠️ CHANGE IN PRODUCTION!)

## How to Start the Services

### Option 1: Using Docker Compose (Recommended)

```bash
# Make sure you have a .env file
cp .env.example .env

# Start all services
docker-compose up -d

# Check if services are running
docker-compose ps

# View logs
docker-compose logs -f api
```

### Option 2: Running Locally (Development)

```bash
# Terminal 1: Start MariaDB (via Docker)
docker-compose up -d mariadb

# Terminal 2: Start API server
cd services/api
npm install
npm run dev

# Terminal 3: Start Web frontend
cd web
npm install
npm run dev
```

## Testing the Login API

### Method 1: Using the Node.js Test Script

```bash
# Test with default API URL (http://localhost:31880/api/v1)
node test-api.js

# Test with custom API URL
node test-api.js http://localhost:31880/api/v1
```

This script will:
1. Try to login with default admin credentials
2. If admin login fails, register a new test user
3. Test login with the new user
4. Test getting user profile
5. Test refreshing access token

### Method 2: Using the Bash Script

```bash
# Run the bash test script
./test-api.sh

# Or with custom API URL
./test-api.sh http://localhost:31880/api/v1
```

### Method 3: Using curl Directly

#### 1. Register a New User

```bash
curl -X POST http://localhost:31880/api/v1/auth/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "username": "testuser",
    "password": "Test123456",
    "displayName": "Test User"
  }'
```

#### 2. Login

```bash
curl -X POST http://localhost:31880/api/v1/auth/login \
  -H "Content-Type: application/json" \
  -d '{
    "emailOrUsername": "admin",
    "password": "admin123"
  }'
```

Expected Response:
```json
{
  "success": true,
  "data": {
    "user": {
      "id": 1,
      "email": "admin@example.com",
      "username": "admin",
      "displayName": "Administrator",
      "role": "admin",
      "isActive": true,
      "emailVerified": true,
      "lastLoginAt": "2025-11-05T...",
      "createdAt": "2025-11-05T...",
      "updatedAt": "2025-11-05T..."
    },
    "accessToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
    "refreshToken": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
  }
}
```

#### 3. Get Current User Profile

```bash
# Save the access token from login response
ACCESS_TOKEN="your_access_token_here"

curl http://localhost:31880/api/v1/auth/me \
  -H "Authorization: Bearer $ACCESS_TOKEN"
```

#### 4. Refresh Access Token

```bash
# Save the refresh token from login response
REFRESH_TOKEN="your_refresh_token_here"

curl -X POST http://localhost:31880/api/v1/auth/refresh \
  -H "Content-Type: application/json" \
  -d "{\"refreshToken\": \"$REFRESH_TOKEN\"}"
```

## API Endpoints Reference

### Authentication Endpoints

| Method | Endpoint | Description | Auth Required |
|--------|----------|-------------|---------------|
| POST | `/api/v1/auth/register` | Register new user | No |
| POST | `/api/v1/auth/login` | Login with email/username and password | No |
| POST | `/api/v1/auth/refresh` | Refresh access token | No |
| POST | `/api/v1/auth/logout` | Logout (revoke refresh token) | No |
| GET | `/api/v1/auth/me` | Get current user profile | Yes |
| PATCH | `/api/v1/auth/me` | Update current user profile | Yes |
| POST | `/api/v1/auth/change-password` | Change user password | Yes |
| POST | `/api/v1/auth/revoke-all-tokens` | Revoke all refresh tokens | Yes |
| DELETE | `/api/v1/auth/me` | Deactivate user account | Yes |

### Request/Response Examples

#### Register Request Body
```json
{
  "email": "user@example.com",
  "username": "username",
  "password": "SecurePassword123",
  "displayName": "Display Name (Optional)"
}
```

#### Login Request Body
```json
{
  "emailOrUsername": "admin",
  "password": "admin123"
}
```

#### Login Response
```json
{
  "success": true,
  "data": {
    "user": { /* User object */ },
    "accessToken": "JWT access token (expires in 15 minutes)",
    "refreshToken": "JWT refresh token (expires in 7 days)"
  }
}
```

## Common Issues and Solutions

### Issue 1: Connection Refused (ECONNREFUSED)
**Cause**: API server is not running
**Solution**: Start the API server using docker-compose or npm

### Issue 2: Database Connection Error
**Cause**: MariaDB is not running or wrong credentials
**Solution**:
- Check if MariaDB is running: `docker-compose ps mariadb`
- Check .env file for correct DB credentials
- Restart database: `docker-compose restart mariadb`

### Issue 3: Invalid Credentials (401)
**Cause**: Wrong username/password or user doesn't exist
**Solution**:
- Use default admin credentials: `admin` / `admin123`
- Or register a new user first
- Check if migrations ran successfully

### Issue 4: CORS Error
**Cause**: Frontend and backend on different origins
**Solution**: The backend CORS configuration should allow your frontend origin. Check the `ALLOWED_ORIGINS` env variable.

## Password Requirements

When registering a new user, passwords must meet these requirements:
- Minimum 8 characters
- Maximum 128 characters
- Include at least one uppercase letter
- Include at least one lowercase letter
- Include at least one number

## Default Credentials

⚠️ **IMPORTANT**: Change these in production!

- **Email**: admin@example.com
- **Username**: admin
- **Password**: admin123
- **Role**: admin

## Troubleshooting

### Check if API is responding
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

### Check Docker containers
```bash
docker-compose ps
docker-compose logs api
docker-compose logs mariadb
```

### Check database connection
```bash
docker-compose exec mariadb mysql -u app -papp music -e "SELECT COUNT(*) FROM users;"
```

## Next Steps

1. Start the services (see "How to Start the Services")
2. Run the test scripts to verify everything works
3. Use the API endpoints in your frontend application
4. Change default admin password in production!

## Support

If you encounter any issues:
1. Check the logs: `docker-compose logs -f`
2. Verify all services are running: `docker-compose ps`
3. Ensure .env file is properly configured
4. Check database migrations ran successfully
