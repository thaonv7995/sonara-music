import type { RowDataPacket, ResultSetHeader } from 'mysql2/promise';
import { pool } from '../db/pool.js';
import {
  hashPassword,
  comparePassword,
  generateAccessToken,
  generateRefreshToken,
  generateTokenHash,
  getRefreshTokenExpiration,
  verifyRefreshToken,
  type JwtPayload
} from '../utils/auth.js';
import { Errors } from '../utils/errors.js';

/**
 * User Interfaces
 */
export interface User {
  id: number;
  email: string;
  username: string;
  displayName: string | null;
  avatarKey: string | null;
  role: 'user' | 'admin';
  isActive: boolean;
  emailVerified: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateUserInput {
  email: string;
  password: string;
  username: string;
  displayName?: string;
}

export interface UpdateUserInput {
  displayName?: string;
  avatarKey?: string;
  email?: string;
}

export interface LoginResult {
  user: User;
  accessToken: string;
  refreshToken: string;
}

export interface RefreshTokenResult {
  accessToken: string;
  refreshToken: string;
}

/**
 * Map database row to User object
 */
function mapUserRow(row: RowDataPacket): User {
  return {
    id: row.id as number,
    email: row.email as string,
    username: row.username as string,
    displayName: row.display_name ?? null,
    avatarKey: row.avatar_key ?? null,
    role: row.role as 'user' | 'admin',
    isActive: Boolean(row.is_active),
    emailVerified: Boolean(row.email_verified),
    lastLoginAt: row.last_login_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

/**
 * Create JWT payload from user
 */
function createJwtPayload(user: User): JwtPayload {
  return {
    userId: user.id,
    email: user.email,
    username: user.username,
    role: user.role
  };
}

/**
 * Get user by ID
 */
export async function getUserById(id: number): Promise<User | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM users WHERE id = ? AND is_active = TRUE',
    [id]
  );

  if (rows.length === 0) {
    return null;
  }

  return mapUserRow(rows[0]);
}

/**
 * Get user by email
 */
export async function getUserByEmail(email: string): Promise<User | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM users WHERE email = ? AND is_active = TRUE',
    [email]
  );

  if (rows.length === 0) {
    return null;
  }

  return mapUserRow(rows[0]);
}

/**
 * Get user by username
 */
export async function getUserByUsername(username: string): Promise<User | null> {
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM users WHERE username = ? AND is_active = TRUE',
    [username]
  );

  if (rows.length === 0) {
    return null;
  }

  return mapUserRow(rows[0]);
}

/**
 * Create a new user
 */
export async function createUser(input: CreateUserInput): Promise<User> {
  // Check if email already exists
  const existingEmail = await getUserByEmail(input.email);
  if (existingEmail) {
    throw Errors.conflict('Email already in use');
  }

  // Check if username already exists
  const existingUsername = await getUserByUsername(input.username);
  if (existingUsername) {
    throw Errors.conflict('Username already taken');
  }

  // Hash password
  const passwordHash = await hashPassword(input.password);

  // Insert user
  const [result] = await pool.query<ResultSetHeader>(
    `INSERT INTO users (email, password_hash, username, display_name)
     VALUES (?, ?, ?, ?)`,
    [input.email, passwordHash, input.username, input.displayName || null]
  );

  const userId = result.insertId;

  // Fetch and return the created user
  const user = await getUserById(userId);
  if (!user) {
    throw Errors.internal('Failed to create user');
  }

  return user;
}

/**
 * Update user information
 */
export async function updateUser(userId: number, input: UpdateUserInput): Promise<User> {
  const user = await getUserById(userId);
  if (!user) {
    throw Errors.notFound('User');
  }

  // Check if email is being changed and already exists
  if (input.email && input.email !== user.email) {
    const existingEmail = await getUserByEmail(input.email);
    if (existingEmail) {
      throw Errors.conflict('Email already in use');
    }
  }

  const updates: string[] = [];
  const values: any[] = [];

  if (input.displayName !== undefined) {
    updates.push('display_name = ?');
    values.push(input.displayName);
  }

  if (input.avatarKey !== undefined) {
    updates.push('avatar_key = ?');
    values.push(input.avatarKey);
  }

  if (input.email !== undefined) {
    updates.push('email = ?');
    values.push(input.email);
  }

  if (updates.length === 0) {
    return user;
  }

  values.push(userId);

  await pool.query(
    `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
    values
  );

  const updatedUser = await getUserById(userId);
  if (!updatedUser) {
    throw Errors.internal('Failed to update user');
  }

  return updatedUser;
}

/**
 * Login with email/username and password
 */
export async function login(
  emailOrUsername: string,
  password: string,
  userAgent?: string,
  ipAddress?: string
): Promise<LoginResult> {
  // Find user by email or username
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM users WHERE (email = ? OR username = ?) AND is_active = TRUE',
    [emailOrUsername, emailOrUsername]
  );

  if (rows.length === 0) {
    throw Errors.unauthorized('Invalid credentials');
  }

  const row = rows[0];
  const passwordHash = row.password_hash as string;

  // Verify password
  const isValid = await comparePassword(password, passwordHash);
  if (!isValid) {
    throw Errors.unauthorized('Invalid credentials');
  }

  const user = mapUserRow(row);

  // Update last login timestamp
  await pool.query('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);
  user.lastLoginAt = new Date().toISOString();

  // Generate tokens
  const payload = createJwtPayload(user);
  const accessToken = generateAccessToken(payload);
  const refreshToken = generateRefreshToken(payload);

  // Store refresh token
  await storeRefreshToken(user.id, refreshToken, userAgent, ipAddress);

  return {
    user,
    accessToken,
    refreshToken
  };
}

/**
 * Refresh access token using refresh token
 */
export async function refreshAccessToken(refreshToken: string): Promise<RefreshTokenResult> {
  // Verify refresh token
  let decoded;
  try {
    decoded = verifyRefreshToken(refreshToken);
  } catch (error) {
    throw Errors.unauthorized('Invalid refresh token');
  }

  // Check if token is revoked
  const tokenHash = generateTokenHash(refreshToken);
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM refresh_tokens WHERE token_hash = ? AND revoked = FALSE AND expires_at > NOW()',
    [tokenHash]
  );

  if (rows.length === 0) {
    throw Errors.unauthorized('Refresh token revoked or expired');
  }

  // Get user
  const user = await getUserById(decoded.userId);
  if (!user) {
    throw Errors.unauthorized('User not found');
  }

  // Generate new tokens
  const payload = createJwtPayload(user);
  const newAccessToken = generateAccessToken(payload);
  const newRefreshToken = generateRefreshToken(payload);

  // Revoke old refresh token
  await revokeRefreshToken(tokenHash);

  // Store new refresh token
  await storeRefreshToken(user.id, newRefreshToken);

  return {
    accessToken: newAccessToken,
    refreshToken: newRefreshToken
  };
}

/**
 * Store refresh token in database
 */
async function storeRefreshToken(
  userId: number,
  token: string,
  userAgent?: string,
  ipAddress?: string
): Promise<void> {
  const tokenHash = generateTokenHash(token);
  const expiresAt = getRefreshTokenExpiration();

  await pool.query(
    `INSERT INTO refresh_tokens (user_id, token_hash, expires_at, user_agent, ip_address)
     VALUES (?, ?, ?, ?, ?)`,
    [userId, tokenHash, expiresAt, userAgent || null, ipAddress || null]
  );
}

/**
 * Revoke a refresh token
 */
async function revokeRefreshToken(tokenHash: string): Promise<void> {
  await pool.query(
    'UPDATE refresh_tokens SET revoked = TRUE, revoked_at = NOW() WHERE token_hash = ?',
    [tokenHash]
  );
}

/**
 * Logout (revoke refresh token)
 */
export async function logout(refreshToken: string): Promise<void> {
  const tokenHash = generateTokenHash(refreshToken);
  await revokeRefreshToken(tokenHash);
}

/**
 * Revoke all refresh tokens for a user
 */
export async function revokeAllUserTokens(userId: number): Promise<void> {
  await pool.query(
    'UPDATE refresh_tokens SET revoked = TRUE, revoked_at = NOW() WHERE user_id = ? AND revoked = FALSE',
    [userId]
  );
}

/**
 * Change user password
 */
export async function changePassword(
  userId: number,
  currentPassword: string,
  newPassword: string
): Promise<void> {
  // Get user with password hash
  const [rows] = await pool.query<RowDataPacket[]>(
    'SELECT * FROM users WHERE id = ? AND is_active = TRUE',
    [userId]
  );

  if (rows.length === 0) {
    throw Errors.notFound('User');
  }

  const passwordHash = rows[0].password_hash as string;

  // Verify current password
  const isValid = await comparePassword(currentPassword, passwordHash);
  if (!isValid) {
    throw Errors.unauthorized('Invalid current password');
  }

  // Hash new password
  const newPasswordHash = await hashPassword(newPassword);

  // Update password
  await pool.query('UPDATE users SET password_hash = ? WHERE id = ?', [newPasswordHash, userId]);

  // Revoke all refresh tokens (force re-login on all devices)
  await revokeAllUserTokens(userId);
}

/**
 * Deactivate user account
 */
export async function deactivateUser(userId: number): Promise<void> {
  await pool.query('UPDATE users SET is_active = FALSE WHERE id = ?', [userId]);
  await revokeAllUserTokens(userId);
}
