import { Router } from 'express';
import { z } from 'zod';
import {
  createUser,
  login,
  refreshAccessToken,
  logout,
  getUserById,
  updateUser,
  changePassword,
  revokeAllUserTokens,
  deactivateUser
} from '../services/userService.js';
import {
  validateEmail,
  validatePassword,
  validateUsername
} from '../utils/auth.js';
import { Errors, formatSuccessResponse } from '../utils/errors.js';
import { requireAuth, requireSelfOrAdmin } from '../middleware/auth.js';
import { validateBody } from '../utils/validation.js';

export const authRouter = Router();

/**
 * Validation Schemas
 */
const registerSchema = z.object({
  email: z.string().email().max(255),
  password: z.string().min(8).max(128),
  username: z.string().min(3).max(100),
  displayName: z.string().max(255).optional()
});

const loginSchema = z.object({
  emailOrUsername: z.string().min(1),
  password: z.string().min(1)
});

const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1)
});

const logoutSchema = z.object({
  refreshToken: z.string().min(1)
});

const updateProfileSchema = z.object({
  displayName: z.string().max(255).optional(),
  email: z.string().email().max(255).optional()
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8).max(128)
});

/**
 * POST /auth/register
 * Register a new user account
 */
authRouter.post('/auth/register', validateBody(registerSchema), async (req, res, next) => {
  try {
    const { email, password, username, displayName } = req.body;

    // Validate email format
    if (!validateEmail(email)) {
      throw Errors.badRequest('Invalid email format');
    }

    // Validate username format
    const usernameValidation = validateUsername(username);
    if (!usernameValidation.valid) {
      throw Errors.badRequest('Invalid username', { errors: usernameValidation.errors });
    }

    // Validate password strength
    const passwordValidation = validatePassword(password);
    if (!passwordValidation.valid) {
      throw Errors.badRequest('Weak password', { errors: passwordValidation.errors });
    }

    // Create user
    const user = await createUser({
      email,
      password,
      username,
      displayName
    });

    // Remove sensitive fields from response
    const { ...userResponse } = user;

    res.status(201).json(formatSuccessResponse({
      user: userResponse,
      message: 'User registered successfully'
    }));
  } catch (error) {
    next(error);
  }
});

/**
 * POST /auth/login
 * Login with email/username and password
 */
authRouter.post('/auth/login', validateBody(loginSchema), async (req, res, next) => {
  try {
    const { emailOrUsername, password } = req.body;

    // Get user agent and IP for tracking
    const userAgent = req.headers['user-agent'];
    const ipAddress = req.ip || req.socket.remoteAddress;

    // Attempt login
    const result = await login(emailOrUsername, password, userAgent, ipAddress);

    res.json(formatSuccessResponse({
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: 900 // 15 minutes in seconds
    }));
  } catch (error) {
    next(error);
  }
});

/**
 * POST /auth/refresh
 * Refresh access token using refresh token
 */
authRouter.post('/auth/refresh', validateBody(refreshTokenSchema), async (req, res, next) => {
  try {
    const { refreshToken } = req.body;

    const result = await refreshAccessToken(refreshToken);

    res.json(formatSuccessResponse({
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
      expiresIn: 900 // 15 minutes in seconds
    }));
  } catch (error) {
    next(error);
  }
});

/**
 * POST /auth/logout
 * Logout (revoke refresh token)
 */
authRouter.post('/auth/logout', validateBody(logoutSchema), async (req, res, next) => {
  try {
    const { refreshToken } = req.body;

    await logout(refreshToken);

    res.json(formatSuccessResponse({
      message: 'Logged out successfully'
    }));
  } catch (error) {
    next(error);
  }
});

/**
 * GET /auth/me
 * Get current user profile
 */
authRouter.get('/auth/me', requireAuth, async (req, res, next) => {
  try {
    if (!req.user) {
      throw Errors.unauthorized('Authentication required');
    }

    const user = await getUserById(req.user.userId);

    if (!user) {
      throw Errors.notFound('User');
    }

    res.json(formatSuccessResponse({ user }));
  } catch (error) {
    next(error);
  }
});

/**
 * PATCH /auth/me
 * Update current user profile
 */
authRouter.patch('/auth/me', requireAuth, validateBody(updateProfileSchema), async (req, res, next) => {
  try {
    if (!req.user) {
      throw Errors.unauthorized('Authentication required');
    }

    const { displayName, email } = req.body;

    // Validate email if provided
    if (email && !validateEmail(email)) {
      throw Errors.badRequest('Invalid email format');
    }

    const updatedUser = await updateUser(req.user.userId, {
      displayName,
      email
    });

    res.json(formatSuccessResponse({
      user: updatedUser,
      message: 'Profile updated successfully'
    }));
  } catch (error) {
    next(error);
  }
});

/**
 * POST /auth/change-password
 * Change user password
 */
authRouter.post('/auth/change-password', requireAuth, validateBody(changePasswordSchema), async (req, res, next) => {
  try {
    if (!req.user) {
      throw Errors.unauthorized('Authentication required');
    }

    const { currentPassword, newPassword } = req.body;

    // Validate new password strength
    const passwordValidation = validatePassword(newPassword);
    if (!passwordValidation.valid) {
      throw Errors.badRequest('Weak password', { errors: passwordValidation.errors });
    }

    await changePassword(req.user.userId, currentPassword, newPassword);

    res.json(formatSuccessResponse({
      message: 'Password changed successfully. Please login again.'
    }));
  } catch (error) {
    next(error);
  }
});

/**
 * POST /auth/revoke-all-tokens
 * Revoke all refresh tokens (logout from all devices)
 */
authRouter.post('/auth/revoke-all-tokens', requireAuth, async (req, res, next) => {
  try {
    if (!req.user) {
      throw Errors.unauthorized('Authentication required');
    }

    await revokeAllUserTokens(req.user.userId);

    res.json(formatSuccessResponse({
      message: 'All tokens revoked successfully. Please login again on all devices.'
    }));
  } catch (error) {
    next(error);
  }
});

/**
 * DELETE /auth/me
 * Deactivate user account
 */
authRouter.delete('/auth/me', requireAuth, async (req, res, next) => {
  try {
    if (!req.user) {
      throw Errors.unauthorized('Authentication required');
    }

    await deactivateUser(req.user.userId);

    res.status(204).send();
  } catch (error) {
    next(error);
  }
});

/**
 * GET /users/:userId
 * Get user by ID (admin or self)
 */
authRouter.get('/users/:userId', requireAuth, requireSelfOrAdmin('userId'), async (req, res, next) => {
  try {
    const userId = parseInt(req.params.userId, 10);

    const user = await getUserById(userId);

    if (!user) {
      throw Errors.notFound('User');
    }

    res.json(formatSuccessResponse({ user }));
  } catch (error) {
    next(error);
  }
});
