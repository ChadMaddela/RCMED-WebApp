// src/utils/formatters.js
// Utility functions for formatting data for display

/**
 * Format date to readable string
 * @param {string|Date} date - Date to format
 * @param {string} format - Format type: 'short', 'long', 'time'
 * @returns {string} Formatted date string
 */
export const formatDate = (date, format = 'short') => {
  if (!date) return 'N/A';

  const dateObj = typeof date === 'string' ? new Date(date) : date;

  if (isNaN(dateObj.getTime())) {
    return 'Invalid Date';
  }

  const options = {
    short: { year: 'numeric', month: 'short', day: 'numeric' },
    long: { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' },
    time: { 
      year: 'numeric', 
      month: 'short', 
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    },
  };

  return dateObj.toLocaleDateString('en-US', options[format] || options.short);
};

/**
 * Format damage type to readable text
 * @param {string} type - Damage type code
 * @returns {string} Readable damage type
 */
export const formatDamageType = (type) => {
  if (!type) return 'Unknown';

  const typeMap = {
    'pothole': 'Pothole',
    'crack': 'Crack',
    'alligator-crack': 'Alligator Crack',
    'pumping': 'Pumping',
    'depression': 'Depression',
  };

  return typeMap[type] || type.replace('-', ' ').replace(/\b\w/g, l => l.toUpperCase());
};

/**
 * Format severity level to readable text with proper capitalization
 * @param {string} severity - Severity level
 * @returns {string} Formatted severity
 */
export const formatSeverity = (severity) => {
  if (!severity) return 'Unknown';
  return severity.charAt(0).toUpperCase() + severity.slice(1).toLowerCase();
};

/**
 * Get color code for severity level
 * @param {string} severity - Severity level
 * @returns {string} Color code
 */
export const getSeverityColor = (severity) => {
  const colorMap = {
    'minor': '#28A745',
    'moderate': '#FFC107',
    'severe': '#DC3545',
  };

  return colorMap[severity.toLowerCase()] || '#999999';
};

/**
 * Format KM post to display format
 * @param {number} kmPost - KM post value
 * @returns {string} Formatted KM post
 */
export const formatKmPost = (kmPost) => {
  if (kmPost === null || kmPost === undefined) return 'N/A';
  return `KM ${kmPost.toFixed(2)}`;
};

/**
 * Format coordinates to display format
 * @param {number} lat - Latitude
 * @param {number} lng - Longitude
 * @returns {string} Formatted coordinates
 */
export const formatCoordinates = (lat, lng) => {
  if (!lat || !lng) return 'N/A';
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
};

/**
 * Format road name for display
 * @param {string} roadName - Road name
 * @returns {string} Formatted road name
 */
export const formatRoadName = (roadName) => {
  if (!roadName) return 'Unknown Road';
  return roadName.trim();
};

/**
 * Format file size to human readable format
 * @param {number} bytes - File size in bytes
 * @returns {string} Formatted file size
 */
export const formatFileSize = (bytes) => {
  if (bytes === 0) return '0 Bytes';

  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));

  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
};

/**
 * Format number with commas
 * @param {number} num - Number to format
 * @returns {string} Formatted number
 */
export const formatNumber = (num) => {
  if (num === null || num === undefined) return '0';
  return num.toLocaleString('en-US');
};

/**
 * Format percentage
 * @param {number} value - Value
 * @param {number} total - Total
 * @param {number} decimals - Decimal places
 * @returns {string} Formatted percentage
 */
export const formatPercentage = (value, total, decimals = 1) => {
  if (!total || total === 0) return '0%';
  const percentage = (value / total) * 100;
  return `${percentage.toFixed(decimals)}%`;
};

/**
 * Truncate text to specified length
 * @param {string} text - Text to truncate
 * @param {number} maxLength - Maximum length
 * @returns {string} Truncated text
 */
export const truncateText = (text, maxLength = 50) => {
  if (!text) return '';
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength) + '...';
};

/**
 * Get relative time (e.g., "2 hours ago")
 * @param {string|Date} date - Date to compare
 * @returns {string} Relative time string
 */
export const getRelativeTime = (date) => {
  if (!date) return 'N/A';

  const dateObj = typeof date === 'string' ? new Date(date) : date;
  const now = new Date();
  const diffMs = now - dateObj;
  const diffSecs = Math.floor(diffMs / 1000);
  const diffMins = Math.floor(diffSecs / 60);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSecs < 60) return 'Just now';
  if (diffMins < 60) return `${diffMins} minute${diffMins !== 1 ? 's' : ''} ago`;
  if (diffHours < 24) return `${diffHours} hour${diffHours !== 1 ? 's' : ''} ago`;
  if (diffDays < 7) return `${diffDays} day${diffDays !== 1 ? 's' : ''} ago`;
  
  return formatDate(dateObj, 'short');
};

/**
 * Generate filename for export
 * @param {string} prefix - File prefix
 * @param {string} extension - File extension
 * @returns {string} Generated filename
 */
export const generateExportFilename = (prefix, extension) => {
  const date = new Date();
  const dateStr = date.toISOString().split('T')[0]; // YYYY-MM-DD
  return `${prefix}_${dateStr}.${extension}`;
};