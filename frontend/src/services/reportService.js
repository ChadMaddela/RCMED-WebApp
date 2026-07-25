// src/services/reportService.js
// This file handles all report generation API calls for Project RCMED

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000/api';

export const reportService = {
  // Executes unified report compilation against bulk Django endpoints
  generateReport: async (token, reportPayload) => {
    try {
      const response = await fetch(`${API_URL}/reports/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`, // Unified SimpleJWT Bearer mapping
        },
        body: JSON.stringify(reportPayload),
      });

      if (!response.ok) {
        throw new Error('Server rejected report metadata compilation parameters.');
      }

      const data = await response.json();
      return {
        success: true,
        report: data,
        message: 'Report compilation order successfully initiated.',
      };
    } catch (error) {
      console.error('Generate report API error:', error);
      return {
        success: false,
        error: error.message,
      };
    }
  },

  // Pulls true historical spreadsheet and PDF build logs from the database table
  getReportHistory: async (token) => {
    try {
      const response = await fetch(`${API_URL}/reports/`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error('Failed to retrieve historical record dumps.');
      }

      const data = await response.json();
      return {
        success: true,
        reports: data, // Returns the full historical serializer array cleanly
      };
    } catch (error) {
      console.error('Get report history API error:', error);
      return {
        success: false,
        error: error.message,
        reports: [],
      };
    }
  },

  // Single report record target lookup
  getReportById: async (token, reportId) => {
    try {
      const response = await fetch(`${API_URL}/reports/${reportId}/`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error('Failed to capture targeted report instance details.');
      }

      const data = await response.json();
      return {
        success: true,
        report: data,
      };
    } catch (error) {
      console.error('Get report detail error:', error);
      return {
        success: false,
        error: error.message,
      };
    }
  },

  // Deactivates/removes report files from historical query views
  deleteReport: async (token, reportId) => {
    try {
      const response = await fetch(`${API_URL}/reports/${reportId}/`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
      });

      if (!response.ok) {
        throw new Error('Server rejected report entry destruction routine.');
      }

      return {
        success: true,
        message: 'Report entry successfully purged.',
      };
    } catch (error) {
      console.error('Delete report API execution error:', error);
      return {
        success: false,
        error: error.message,
      };
    }
  }
};