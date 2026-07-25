// src/services/authService.js
// This file handles all authentication-related API calls for Project RCMED

import { fetchWithAuth } from '../utils/fetchInterceptor';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000/api';

export const authService = {
  // Register new user (Standard Non-Admin Account)
  register: async (userData) => {
    try {
      const response = await fetch(`${API_URL}/auth/register/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          username: userData.username,
          email: userData.email,
          password: userData.password,
          firstName: userData.firstName, 
          lastName: userData.lastName,
          company: userData.company,
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        const errorMsg = data.errors ? Object.values(data.errors)[0][0] : 'Registration failed';
        return { success: false, error: errorMsg };
      }

      return { success: true, data };
    } catch (error) {
      console.error('Registration API Error:', error);
      return { success: false, error: 'Cannot connect to server.' };
    }
  },

  // Login user
  login: async (email, password) => {
    try {
      const response = await fetch(`${API_URL}/auth/login/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email, password }),
      });

      const data = await response.json();

      if (!response.ok) {
        return { success: false, error: data.non_field_errors?.[0] || data.detail || 'Login failed' };
      }

      return {
        success: true,
        user: data.user,
        token: data.token,
        refresh: data.refresh, // Capture the SimpleJWT refresh token for rotation
      };
    } catch (error) {
      console.error('Login error:', error);
      return { success: false, error: 'Server connection failed.' };
    }
  },

  // Logout user
  logout: async (refreshToken) => {
    try {
      // Uses fetchWithAuth to safely attach the current Authorization token and handle token rotation if needed
      const response = await fetchWithAuth('/auth/logout/', {
        method: 'POST',
        body: JSON.stringify({ refresh: refreshToken }), // Pass refresh token to blacklist it
      });

      return response.ok;
    } catch (error) {
      console.error('Logout error:', error);
      return false;
    }
  },

  // Silent token refresh utility for SimpleJWT rotation routines
  refreshToken: async (refreshToken) => {
    try {
      const response = await fetch(`${API_URL}/auth/refresh/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ refresh: refreshToken }),
      });

      const data = await response.json();
      if (!response.ok) return { success: false };

      return { success: true, token: data.access };
    } catch (error) {
      console.error('Token refresh error:', error);
      return { success: false };
    }
  },

  // Get current user profile
  getCurrentUser: async () => {
    try {
      // Uses fetchWithAuth so that token expiration triggers automatic refresh instead of immediate failure
      const response = await fetchWithAuth('/auth/me/', {
        method: 'GET',
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.detail || 'Failed to get user profile');

      return data; // Returns { success: true, user: {...} } as structured in views.py
    } catch (error) {
      console.error('Get user error:', error);
      return { success: false, error: error.message };
    }
  },

  // Dispatch password recovery link email configuration parameters
  sendPasswordResetEmail: async (email) => {
    try {
      const response = await fetch(`${API_URL}/auth/password-reset/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email }),
      });
      const data = await response.json();
      if (!response.ok) {
        return { success: false, error: data.error || 'Failed to send reset link.' };
      }
      return { success: true, message: data.message };
    } catch (error) {
      console.error('Password reset request error:', error);
      return { success: false, error: 'Server communication error.' };
    }
  },

  // Save updated user parameters using encoded security tokens
  confirmPasswordReset: async (uidb64, token, password) => {
    try {
      const response = await fetch(`${API_URL}/auth/password-reset-confirm/${uidb64}/${token}/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ password }),
      });
      const data = await response.json();
      if (!response.ok) {
        return { success: false, error: data.error || 'Reset signature is invalid or expired.' };
      }
      return { success: true, message: data.message };
    } catch (error) {
      console.error('Password confirm reset error:', error);
      return { success: false, error: 'Server communication error.' };
    }
  },

  /** * ADMIN ONLY METHODS
   */
  getAllAccounts: async () => {
    try {
      const response = await fetchWithAuth('/admin/accounts/', {
        method: 'GET',
      });

      const data = await response.json();
      if (!response.ok) throw new Error('Failed to get accounts');

      return data; // Returns { success: true, accounts: [...] } from views.py
    } catch (error) {
      console.error('Get accounts error:', error);
      return { success: false, error: error.message };
    }
  },

  createAccount: async (accountData) => {
    try {
      const response = await fetchWithAuth('/admin/accounts/', {
        method: 'POST',
        body: JSON.stringify(accountData),
      });

      const data = await response.json();
      if (!response.ok) {
        const errorMsg = data.error || (data.errors && Object.values(data.errors)[0][0]) || 'Failed to create account';
        return { success: false, error: errorMsg };
      }

      return data; // Returns { success: true, account: {...} } from views.py
    } catch (error) {
      console.error('Create account error:', error);
      return { success: false, error: error.message };
    }
  },

  // Partial update of a single account -- also used to suspend/reactivate
  // via { is_active: false/true } rather than a real delete.
  updateAccount: async (accountId, updates) => {
    try {
      const response = await fetchWithAuth(`/admin/accounts/${accountId}/`, {
        method: 'PATCH',
        body: JSON.stringify(updates),
      });

      const data = await response.json();
      if (!response.ok) {
        const errorMsg = data.error || (data.errors && Object.values(data.errors)[0][0]) || 'Failed to update account';
        return { success: false, error: errorMsg };
      }

      return data; // { success: true, account: {...} }
    } catch (error) {
      console.error('Update account error:', error);
      return { success: false, error: error.message };
    }
  },
};