// src/utils/fetchInterceptor.js
const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000/api';

export const fetchWithAuth = async (endpoint, options = {}) => {
  let token = localStorage.getItem('dpwh_rcmed_token');
  const refreshToken = localStorage.getItem('dpwh_rcmed_refresh');

  const headers = {
    'Content-Type': 'application/json',
    ...options.headers,
  };

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const config = {
    ...options,
    headers,
  };

  // 1. Make the initial request
  let response = await fetch(`${API_URL}${endpoint}`, config);

  // 2. Intercept 401 Unauthorized responses
  if (response.status === 401 && refreshToken) {
    try {
      // Attempt to get a new access token
      const refreshResponse = await fetch(`${API_URL}/auth/refresh/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh: refreshToken }),
      });

      if (refreshResponse.ok) {
        const refreshData = await refreshResponse.json();
        token = refreshData.access; // SimpleJWT returns the new token as 'access'
        
        // Save the new access token
        localStorage.setItem('dpwh_rcmed_token', token);

        // Update headers with the new token and retry the original request
        headers['Authorization'] = `Bearer ${token}`;
        response = await fetch(`${API_URL}${endpoint}`, { ...config, headers });
      } else {
        // Refresh token is expired or invalid, trigger silent global logout
        window.dispatchEvent(new Event('force-logout'));
      }
    } catch (error) {
      console.error('Refresh token network error:', error);
      window.dispatchEvent(new Event('force-logout'));
    }
  } else if (response.status === 401 && !refreshToken) {
    // No refresh token available to recover the session
    window.dispatchEvent(new Event('force-logout'));
  }

  return response;
};