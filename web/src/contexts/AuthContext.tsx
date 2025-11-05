import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import type { User, AuthState, LoginCredentials, RegisterCredentials } from '../types';
import { login as apiLogin, register as apiRegister, logout as apiLogout, getCurrentUser } from '../utils/api';
import { hasStoredTokens, clearTokens } from '../utils/tokenStorage';

interface AuthContextType extends AuthState {
  login: (credentials: LoginCredentials) => Promise<void>;
  register: (credentials: RegisterCredentials) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AuthState>({
    user: null,
    tokens: null,
    isAuthenticated: false,
    isLoading: true,
  });

  /**
   * Initialize auth state from stored tokens
   */
  useEffect(() => {
    const initAuth = async () => {
      if (!hasStoredTokens()) {
        setState((prev) => ({ ...prev, isLoading: false }));
        return;
      }

      try {
        // Try to get current user with stored token
        const user = await getCurrentUser();
        setState({
          user,
          tokens: null, // We don't store full tokens in state
          isAuthenticated: true,
          isLoading: false,
        });
      } catch (error) {
        // Token invalid or expired, clear it
        console.error('Auth initialization failed:', error);
        clearTokens();
        setState({
          user: null,
          tokens: null,
          isAuthenticated: false,
          isLoading: false,
        });
      }
    };

    initAuth();
  }, []);

  /**
   * Login user
   */
  const login = useCallback(async (credentials: LoginCredentials) => {
    try {
      const response = await apiLogin(credentials);

      setState({
        user: response.user,
        tokens: null, // Tokens are stored in localStorage
        isAuthenticated: true,
        isLoading: false,
      });
    } catch (error) {
      console.error('Login failed:', error);
      throw error;
    }
  }, []);

  /**
   * Register new user
   */
  const register = useCallback(async (credentials: RegisterCredentials) => {
    try {
      await apiRegister(credentials);

      // After registration, login automatically
      await login({
        emailOrUsername: credentials.email,
        password: credentials.password,
      });
    } catch (error) {
      console.error('Registration failed:', error);
      throw error;
    }
  }, [login]);

  /**
   * Logout user
   */
  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      setState({
        user: null,
        tokens: null,
        isAuthenticated: false,
        isLoading: false,
      });
    }
  }, []);

  /**
   * Refresh current user data
   */
  const refreshUser = useCallback(async () => {
    if (!state.isAuthenticated) {
      return;
    }

    try {
      const user = await getCurrentUser();
      setState((prev) => ({
        ...prev,
        user,
      }));
    } catch (error) {
      console.error('Failed to refresh user:', error);
      // If refresh fails, logout user
      await logout();
    }
  }, [state.isAuthenticated, logout]);

  const value: AuthContextType = {
    ...state,
    login,
    register,
    logout,
    refreshUser,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

/**
 * Hook to use auth context
 */
export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return context;
};

/**
 * Hook that requires authentication
 */
export const useRequireAuth = (): AuthContextType => {
  const auth = useAuth();

  useEffect(() => {
    if (!auth.isLoading && !auth.isAuthenticated) {
      console.warn('Authentication required but user is not authenticated');
    }
  }, [auth.isLoading, auth.isAuthenticated]);

  return auth;
};
