// src/utils/validators.js
// Utility functions for validating user input

/**
 * Validate email format
 * @param {string} email - Email to validate
 * @returns {boolean} True if valid
 */
export const validateEmail = (email) => {
  if (!email) return false;
  
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

/**
 * Validate DPWH email (must end with @dpwh.gov.ph)
 * @param {string} email - Email to validate
 * @returns {boolean} True if valid DPWH email
 */
export const validateDpwhEmail = (email) => {
  if (!validateEmail(email)) return false;
  return email.toLowerCase().endsWith('@dpwh.gov.ph');
};

/**
 * Validate password strength
 * @param {string} password - Password to validate
 * @returns {object} Validation result with isValid and message
 */
export const validatePassword = (password) => {
  if (!password) {
    return { isValid: false, message: 'Password is required' };
  }

  if (password.length < 8) {
    return { isValid: false, message: 'Password must be at least 8 characters' };
  }

  if (!/[A-Z]/.test(password)) {
    return { isValid: false, message: 'Password must contain at least one uppercase letter' };
  }

  if (!/[a-z]/.test(password)) {
    return { isValid: false, message: 'Password must contain at least one lowercase letter' };
  }

  if (!/[0-9]/.test(password)) {
    return { isValid: false, message: 'Password must contain at least one number' };
  }

  return { isValid: true, message: 'Password is strong' };
};

/**
 * Validate required field
 * @param {any} value - Value to check
 * @param {string} fieldName - Name of field for error message
 * @returns {object} Validation result
 */
export const validateRequired = (value, fieldName = 'This field') => {
  if (!value || (typeof value === 'string' && value.trim() === '')) {
    return { isValid: false, message: `${fieldName} is required` };
  }
  return { isValid: true, message: '' };
};

/**
 * Validate text length
 * @param {string} text - Text to validate
 * @param {number} minLength - Minimum length
 * @param {number} maxLength - Maximum length
 * @returns {object} Validation result
 */
export const validateTextLength = (text, minLength = 0, maxLength = 255) => {
  if (!text) {
    return { isValid: false, message: 'Text is required' };
  }

  if (text.length < minLength) {
    return { 
      isValid: false, 
      message: `Text must be at least ${minLength} characters` 
    };
  }

  if (text.length > maxLength) {
    return { 
      isValid: false, 
      message: `Text must not exceed ${maxLength} characters` 
    };
  }

  return { isValid: true, message: '' };
};

/**
 * Validate number range
 * @param {number} value - Number to validate
 * @param {number} min - Minimum value
 * @param {number} max - Maximum value
 * @returns {object} Validation result
 */
export const validateNumberRange = (value, min = 0, max = Infinity) => {
  if (value === null || value === undefined || isNaN(value)) {
    return { isValid: false, message: 'Please enter a valid number' };
  }

  if (value < min) {
    return { 
      isValid: false, 
      message: `Value must be at least ${min}` 
    };
  }

  if (value > max) {
    return { 
      isValid: false, 
      message: `Value must not exceed ${max}` 
    };
  }

  return { isValid: true, message: '' };
};

/**
 * Validate date range
 * @param {Date|string} startDate - Start date
 * @param {Date|string} endDate - End date
 * @returns {object} Validation result
 */
export const validateDateRange = (startDate, endDate) => {
  if (!startDate || !endDate) {
    return { isValid: false, message: 'Both start and end dates are required' };
  }

  const start = new Date(startDate);
  const end = new Date(endDate);

  if (isNaN(start.getTime()) || isNaN(end.getTime())) {
    return { isValid: false, message: 'Invalid date format' };
  }

  if (start > end) {
    return { isValid: false, message: 'Start date must be before end date' };
  }

  return { isValid: true, message: '' };
};

/**
 * Validate phone number (Philippine format)
 * @param {string} phone - Phone number to validate
 * @returns {object} Validation result
 */
export const validatePhoneNumber = (phone) => {
  if (!phone) {
    return { isValid: false, message: 'Phone number is required' };
  }

  // Remove spaces and dashes
  const cleanPhone = phone.replace(/[\s-]/g, '');

  // Philippine mobile: 09xxxxxxxxx or +639xxxxxxxxx
  // Landline: 02xxxxxxxx or area code + number
  const phoneRegex = /^(09|\+639)\d{9}$|^(02)\d{7,8}$/;

  if (!phoneRegex.test(cleanPhone)) {
    return { 
      isValid: false, 
      message: 'Please enter a valid Philippine phone number' 
    };
  }

  return { isValid: true, message: '' };
};

/**
 * Validate coordinates (latitude and longitude)
 * @param {number} lat - Latitude
 * @param {number} lng - Longitude
 * @returns {object} Validation result
 */
export const validateCoordinates = (lat, lng) => {
  if (lat === null || lat === undefined || lng === null || lng === undefined) {
    return { isValid: false, message: 'Coordinates are required' };
  }

  if (isNaN(lat) || isNaN(lng)) {
    return { isValid: false, message: 'Invalid coordinate format' };
  }

  if (lat < -90 || lat > 90) {
    return { 
      isValid: false, 
      message: 'Latitude must be between -90 and 90' 
    };
  }

  if (lng < -180 || lng > 180) {
    return { 
      isValid: false, 
      message: 'Longitude must be between -180 and 180' 
    };
  }

  return { isValid: true, message: '' };
};

/**
 * Validate KM post value
 * @param {number} kmPost - KM post value
 * @returns {object} Validation result
 */
export const validateKmPost = (kmPost) => {
  if (kmPost === null || kmPost === undefined) {
    return { isValid: false, message: 'KM post is required' };
  }

  if (isNaN(kmPost) || kmPost < 0) {
    return { 
      isValid: false, 
      message: 'KM post must be a positive number' 
    };
  }

  return { isValid: true, message: '' };
};

/**
 * Validate file upload
 * @param {File} file - File to validate
 * @param {Array} allowedTypes - Allowed file types (e.g., ['image/jpeg', 'image/png'])
 * @param {number} maxSizeMB - Maximum file size in MB
 * @returns {object} Validation result
 */
export const validateFileUpload = (file, allowedTypes = [], maxSizeMB = 5) => {
  if (!file) {
    return { isValid: false, message: 'Please select a file' };
  }

  // Check file type
  if (allowedTypes.length > 0 && !allowedTypes.includes(file.type)) {
    return { 
      isValid: false, 
      message: `File type not allowed. Allowed types: ${allowedTypes.join(', ')}` 
    };
  }

  // Check file size
  const maxSizeBytes = maxSizeMB * 1024 * 1024;
  if (file.size > maxSizeBytes) {
    return { 
      isValid: false, 
      message: `File size must not exceed ${maxSizeMB}MB` 
    };
  }

  return { isValid: true, message: '' };
};

/**
 * Validate form data object
 * @param {object} formData - Form data to validate
 * @param {object} rules - Validation rules
 * @returns {object} Validation result with errors object
 */
export const validateForm = (formData, rules) => {
  const errors = {};
  let isValid = true;

  Object.keys(rules).forEach(fieldName => {
    const rule = rules[fieldName];
    const value = formData[fieldName];

    if (rule.required) {
      const result = validateRequired(value, fieldName);
      if (!result.isValid) {
        errors[fieldName] = result.message;
        isValid = false;
        return;
      }
    }

    if (rule.email && value) {
      if (!validateEmail(value)) {
        errors[fieldName] = 'Please enter a valid email';
        isValid = false;
        return;
      }
    }

    if (rule.minLength && value) {
      const result = validateTextLength(value, rule.minLength, Infinity);
      if (!result.isValid) {
        errors[fieldName] = result.message;
        isValid = false;
        return;
      }
    }

    if (rule.maxLength && value) {
      const result = validateTextLength(value, 0, rule.maxLength);
      if (!result.isValid) {
        errors[fieldName] = result.message;
        isValid = false;
        return;
      }
    }

    if (rule.custom && typeof rule.custom === 'function') {
      const result = rule.custom(value);
      if (!result.isValid) {
        errors[fieldName] = result.message;
        isValid = false;
      }
    }
  });

  return { isValid, errors };
};