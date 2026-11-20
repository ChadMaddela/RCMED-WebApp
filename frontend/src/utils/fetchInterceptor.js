// src/utils/fetchInterceptor.js
const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000/api';

// Several requests can hit a 401 at the same moment (e.g. the task-status
// poll and a page reload after the 15-minute access token expires) -- share
// one in-flight refresh between them instead of firing one per request.
let refreshInFlight = null;

/**
 * Exchanges the stored refresh token for a new access token, saves it, and
 * returns it. Returns null (and fires 'force-logout') when the session can't
 * be recovered. Exported for callers that can't go through fetchWithAuth,
 * such as XHR uploads that need progress events.
 */
export const refreshAccessToken = () => {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    const refreshToken = localStorage.getItem('dpwh_rcmed_refresh');
    if (!refreshToken) {
      window.dispatchEvent(new Event('force-logout'));
      return null;
    }
    try {
      const refreshResponse = await fetch(`${API_URL}/auth/refresh/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh: refreshToken }),
      });

      if (!refreshResponse.ok) {
        // Refresh token is expired or invalid, trigger silent global logout
        window.dispatchEvent(new Event('force-logout'));
        return null;
      }

      const refreshData = await refreshResponse.json();
      const token = refreshData.access; // SimpleJWT returns the new token as 'access'
      localStorage.setItem('dpwh_rcmed_token', token);
      return token;
    } catch (error) {
      console.error('Refresh token network error:', error);
      window.dispatchEvent(new Event('force-logout'));
      return null;
    }
  })().finally(() => {
    refreshInFlight = null;
  });

  return refreshInFlight;
};

export const fetchWithAuth = async (endpoint, options = {}) => {
  const token = localStorage.getItem('dpwh_rcmed_token');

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

  // 2. On 401, refresh the access token once and retry the original request
  if (response.status === 401) {
    const newToken = await refreshAccessToken();
    if (newToken) {
      headers['Authorization'] = `Bearer ${newToken}`;
      response = await fetch(`${API_URL}${endpoint}`, { ...config, headers });
    }
  }

  return response;
};
