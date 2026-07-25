// src/services/damageService.js
// This file handles all road damage data API calls for Project RCMED

import { fetchWithAuth } from '../utils/fetchInterceptor';

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000/api';

export const damageService = {
  // Get all road damages from the base registry
  // Note: 'token' parameter kept for backward compatibility with older components but overridden by interceptor
  getAllDamages: async (token) => {
    try {
      const response = await fetchWithAuth('/damages/', {
        method: 'GET',
      });

      if (!response.ok) {
        throw new Error('Failed to fetch national damage logs.');
      }

      const data = await response.json();
      return {
        success: true,
        damages: data,
      };
    } catch (error) {
      console.error('Get damages base network error:', error);
      return {
        success: false,
        error: error.message,
        damages: [],
      };
    }
  },

  // Get single damage entry tracking record by database ID
  getDamageById: async (token, damageId) => {
    try {
      const response = await fetchWithAuth(`/damages/${damageId}/`, {
        method: 'GET',
      });

      if (!response.ok) {
        throw new Error('Target record lookup rejected by server.');
      }

      const data = await response.json();
      return {
        success: true,
        damage: data,
      };
    } catch (error) {
      console.error('Get single damage parameter error:', error);
      return {
        success: false,
        error: error.message,
      };
    }
  },

  // Get damages with query string parameters matching backend get_queryset filters
  getDamagesWithFilters: async (token, filters) => {
    try {
      const queryParams = new URLSearchParams();
      
      if (filters.dateFrom) queryParams.append('date_from', filters.dateFrom);
      if (filters.dateTo) queryParams.append('date_to', filters.dateTo);
      
      // Separate array bounds parsing seamlessly
      if (filters.damageTypes && filters.damageTypes.length > 0) {
        queryParams.append('types', filters.damageTypes.join(','));
      }
      if (filters.severityLevels && filters.severityLevels.length > 0) {
        queryParams.append('severity', filters.severityLevels.join(','));
      }
      if (filters.roadNames && filters.roadNames.length > 0) {
        queryParams.append('roads', filters.roadNames.join(','));
      }

      const response = await fetchWithAuth(`/damages/?${queryParams.toString()}`, {
        method: 'GET',
      });

      if (!response.ok) {
        throw new Error('Filtered damage log lookup request rejected.');
      }

      const data = await response.json();
      return {
        success: true,
        damages: data,
      };
    } catch (error) {
      console.error('Get filtered damages API error:', error);
      return {
        success: false,
        error: error.message,
        damages: [],
      };
    }
  },

  // Targets the custom DRF ViewSet analytical summary action block securely 
  getSummaryStats: async (token, filters = {}) => {
    try {
      const queryParams = new URLSearchParams();
      if (filters.dateFrom) queryParams.append('date_from', filters.dateFrom);
      if (filters.dateTo) queryParams.append('date_to', filters.dateTo);

      // Trailing slash explicitly enforced to satisfy core Django routing logic rules 
      const response = await fetchWithAuth(`/damages/summary/?${queryParams.toString()}`, {
        method: 'GET',
      });

      if (!response.ok) {
        throw new Error('Summary data interrogation rejected by server analytics controller.');
      }

      const data = await response.json();
      return {
        success: true,
        stats: data, // Packs total, severe, moderate, minor, and byType directly
      };
    } catch (error) {
      console.error('Get summary statistics API network error:', error);
      return {
        success: false,
        error: error.message,
        stats: {
          total: 0,
          severe: 0,
          moderate: 0,
          minor: 0,
          byType: {},
        },
      };
    }
  }
};