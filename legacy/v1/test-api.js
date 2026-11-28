#!/usr/bin/env node
/**
 * API Test Script - Personal Music Application
 *
 * This script tests the authentication endpoints of the API.
 * Usage: node test-api.js [API_URL]
 * Default API_URL: http://localhost:31880/api/v1
 */

const API_URL = process.argv[2] || 'http://localhost:31880/api/v1';

console.log('='.repeat(60));
console.log('Personal Music API Test');
console.log('='.repeat(60));
console.log(`Testing API at: ${API_URL}\n`);

/**
 * Make API request
 */
async function apiRequest(endpoint, options = {}) {
  const url = `${API_URL}${endpoint}`;
  console.log(`\n📡 ${options.method || 'GET'} ${url}`);

  if (options.body) {
    console.log('📤 Request Body:', JSON.stringify(JSON.parse(options.body), null, 2));
  }

  try {
    const response = await fetch(url, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
    });

    const data = await response.json();

    console.log(`📥 Status: ${response.status} ${response.statusText}`);
    console.log('📥 Response:', JSON.stringify(data, null, 2));

    return { response, data };
  } catch (error) {
    console.error('❌ Error:', error.message);
    if (error.cause) {
      console.error('   Cause:', error.cause.message);
    }
    throw error;
  }
}

/**
 * Test 1: Register a new user
 */
async function testRegister() {
  console.log('\n' + '='.repeat(60));
  console.log('TEST 1: Register New User');
  console.log('='.repeat(60));

  try {
    const { response, data } = await apiRequest('/auth/register', {
      method: 'POST',
      body: JSON.stringify({
        email: 'test@example.com',
        username: 'testuser',
        password: 'Test123456',
        displayName: 'Test User',
      }),
    });

    if (response.ok) {
      console.log('✅ Registration successful!');
      return data;
    } else {
      console.log('⚠️  Registration failed (user might already exist)');
      return null;
    }
  } catch (error) {
    console.log('❌ Registration test failed');
    return null;
  }
}

/**
 * Test 2: Login with credentials
 */
async function testLogin(emailOrUsername, password) {
  console.log('\n' + '='.repeat(60));
  console.log('TEST 2: Login');
  console.log('='.repeat(60));

  try {
    const { response, data } = await apiRequest('/auth/login', {
      method: 'POST',
      body: JSON.stringify({
        emailOrUsername,
        password,
      }),
    });

    if (response.ok) {
      console.log('✅ Login successful!');
      console.log('   User ID:', data.data?.user?.id);
      console.log('   Username:', data.data?.user?.username);
      console.log('   Email:', data.data?.user?.email);
      console.log('   Access Token:', data.data?.accessToken ? '✓ Present' : '✗ Missing');
      console.log('   Refresh Token:', data.data?.refreshToken ? '✓ Present' : '✗ Missing');
      return data.data;
    } else {
      console.log('❌ Login failed');
      return null;
    }
  } catch (error) {
    console.log('❌ Login test failed');
    return null;
  }
}

/**
 * Test 3: Get current user profile
 */
async function testGetProfile(accessToken) {
  console.log('\n' + '='.repeat(60));
  console.log('TEST 3: Get Current User Profile');
  console.log('='.repeat(60));

  try {
    const { response, data } = await apiRequest('/auth/me', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (response.ok) {
      console.log('✅ Profile retrieved successfully!');
      return data;
    } else {
      console.log('❌ Failed to get profile');
      return null;
    }
  } catch (error) {
    console.log('❌ Profile test failed');
    return null;
  }
}

/**
 * Test 4: Refresh access token
 */
async function testRefreshToken(refreshToken) {
  console.log('\n' + '='.repeat(60));
  console.log('TEST 4: Refresh Access Token');
  console.log('='.repeat(60));

  try {
    const { response, data } = await apiRequest('/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({
        refreshToken,
      }),
    });

    if (response.ok) {
      console.log('✅ Token refreshed successfully!');
      console.log('   New Access Token:', data.data?.accessToken ? '✓ Present' : '✗ Missing');
      console.log('   New Refresh Token:', data.data?.refreshToken ? '✓ Present' : '✗ Missing');
      return data.data;
    } else {
      console.log('❌ Token refresh failed');
      return null;
    }
  } catch (error) {
    console.log('❌ Refresh test failed');
    return null;
  }
}

/**
 * Main test runner
 */
async function runTests() {
  try {
    // Test with default admin credentials
    console.log('\n🔍 Testing with default admin credentials...');
    let loginResult = await testLogin('admin', 'admin123');

    // If admin login fails, try to register and login with new user
    if (!loginResult) {
      console.log('\n🔍 Admin login failed, trying to register new user...');
      await testRegister();
      loginResult = await testLogin('testuser', 'Test123456');
    }

    // Continue with other tests if login successful
    if (loginResult && loginResult.accessToken) {
      await testGetProfile(loginResult.accessToken);

      if (loginResult.refreshToken) {
        await testRefreshToken(loginResult.refreshToken);
      }
    }

    console.log('\n' + '='.repeat(60));
    console.log('✅ Tests completed!');
    console.log('='.repeat(60) + '\n');
  } catch (error) {
    console.error('\n❌ Test suite failed:', error.message);
    process.exit(1);
  }
}

// Run tests
runTests();
