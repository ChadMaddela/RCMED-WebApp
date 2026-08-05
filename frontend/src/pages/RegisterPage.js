// src/pages/RegisterPage.js
import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { authService } from '../services/authService';
import { validateEmail, validatePassword } from '../utils/validators';
import Button from '../components/common/Button';
import PasswordToggleIcon from '../components/common/PasswordToggleIcon';
import './RegisterPage.css';

const RegisterPage = () => {
  const navigate = useNavigate();

  const [formData, setFormData] = useState({
    firstName: '',
    lastName: '',
    username: '',
    email: '',
    password: '',
    confirmPassword: '',
    company: '',
  });

  const [errors, setErrors] = useState({});
  const [isLoading, setIsLoading] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [serverError, setServerError] = useState('');
  const [passwordStrength, setPasswordStrength] = useState(null);

  // Visibility toggle helpers for password fields
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const handleInputChange = (event) => {
    const { name, value } = event.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    if (errors[name]) {
      setErrors(prev => ({ ...prev, [name]: '' }));
    }
    if (serverError) {
      setServerError('');
    }
    if (name === 'password') {
      const strength = validatePassword(value);
      setPasswordStrength(strength);
    }
  };

  const validateField = (fieldName, value) => {
    switch (fieldName) {
      case 'firstName':
        if (!value.trim()) return 'First name is required';
        if (value.trim().length < 2) return 'First name must be at least 2 characters';
        break;
      case 'lastName':
        if (!value.trim()) return 'Last name is required';
        if (value.trim().length < 2) return 'Last name must be at least 2 characters';
        break;
      case 'username':
        if (!value.trim()) return 'Username is required';
        if (value.trim().length < 4) return 'Username must be at least 4 characters';
        if (!/^[a-zA-Z0-9_]+$/.test(value)) return 'Username can only contain letters, numbers, and underscores';
        break;
      case 'email':
        if (!value.trim()) return 'Email is required';
        if (!validateEmail(value)) return 'Please enter a valid email address';
        break;
      case 'password':
        if (!value) return 'Password is required';
        const passwordCheck = validatePassword(value);
        if (!passwordCheck.isValid) return passwordCheck.message;
        break;
      case 'confirmPassword':
        if (!value) return 'Please confirm your password';
        if (value !== formData.password) return 'Passwords do not match';
        break;
      default:
        return '';
    }
    return '';
  };

  const validateAllFields = () => {
    const newErrors = {};
    Object.keys(formData).forEach(fieldName => {
      if (fieldName !== 'company') { 
        const error = validateField(fieldName, formData[fieldName]);
        if (error) {
          newErrors[fieldName] = error;
        }
      }
    });
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setServerError('');
    setSuccessMessage('');

    if (!validateAllFields()) {
      return;
    }
    setIsLoading(true);
    try {
      const result = await authService.register({
        firstName: formData.firstName.trim(),
        lastName: formData.lastName.trim(),
        username: formData.username.trim(),
        email: formData.email.trim(),
        password: formData.password,
        company: formData.company.trim() || null,
      });

      if (result.success) {
        setSuccessMessage('Account profile generated successfully! Redirecting to sign-in terminal...');
        setFormData({
          firstName: '',
          lastName: '',
          username: '',
          email: '',
          password: '',
          confirmPassword: '',
          company: '',
        });
        setTimeout(() => {
          navigate('/login');
        }, 2000);
      } else {
        setServerError(result.error || 'Registration rejected by validation handler engine.');
      }
    } catch (error) {
      console.error('Registration processing exception error:', error);
      setServerError('Server validation drop encountered. Re-verify inputs or check logs.');
    } finally {
      setIsLoading(false);
    }
  };

  const getPasswordStrengthClass = () => {
    if (!passwordStrength) return '';
    if (!passwordStrength.isValid) return 'strength-weak';
    const password = formData.password;
    if (password.length >= 12 && /[A-Z]/.test(password) && /[a-z]/.test(password) && /[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password)) {
      return 'strength-strong';
    }
    return 'strength-medium';
  };

  const getPasswordStrengthText = () => {
    if (!formData.password) return '';
    if (!passwordStrength || !passwordStrength.isValid) return 'Weak';
    const strengthClass = getPasswordStrengthClass();
    if (strengthClass === 'strength-strong') return 'Strong';
    return 'Medium';
  };

  return (
    <div className="register-page">
      <div className="register-container">
        {/* Left Side - Branding Content Summary Layout */}
        <div className="register-branding">
          <div className="branding-content">
            <div className="brand-logo">
              <img src="/assets/RCMED_logo.jpg" alt="RCMED Logo" />
            </div>
            <p className="brand-subtitle">
              Road Condition Monitoring and Evaluation Dashboard
            </p>
          </div>
        </div>

        {/* Right Side - Registration Form Section */}
        <div className="register-form-section">
          <div className="register-form-container">
            <h2 className="form-title">Create Account</h2>

            {/* Success Message */}
            {successMessage && (
              <div className="success-message" style={{ padding: '10px', background: '#d1fae5', color: '#065f46', borderRadius: '4px', marginBottom: '15px', fontSize: '14px' }}>
                <span className="success-icon" style={{ marginRight: '6px', fontWeight: 'bold' }}>✓</span>
                {successMessage}
              </div>
            )}

            {/* Server Error Message */}
            {serverError && (
              <div className="error-message" style={{ padding: '10px', background: '#fee2e2', color: '#b91c1c', borderRadius: '4px', marginBottom: '15px', fontSize: '14px' }}>
                <span className="error-icon" style={{ marginRight: '6px', fontWeight: 'bold' }}>⚠</span>
                {serverError}
              </div>
            )}

            <form onSubmit={handleSubmit} className="register-form">
              {/* Split row for names */}
              <div className="form-row-split" style={{ display: 'flex', gap: '15px', marginBottom: '12px' }}>
                <div className="form-group" style={{ flex: 1 }}>
                  <label htmlFor="firstName" className="form-label">First Name *</label>
                  <input
                    type="text"
                    id="firstName"
                    name="firstName"
                    className={`form-input ${errors.firstName ? 'input-error' : ''}`}
                    placeholder="Juan"
                    value={formData.firstName}
                    onChange={handleInputChange}
                    disabled={isLoading}
                    autoComplete="given-name"
                  />
                  {errors.firstName && <span className="field-error" style={{ color: '#dc2626', fontSize: '12px' }}>{errors.firstName}</span>}
                </div>
                <div className="form-group" style={{ flex: 1 }}>
                  <label htmlFor="lastName" className="form-label">Last Name *</label>
                  <input
                    type="text"
                    id="lastName"
                    name="lastName"
                    className={`form-input ${errors.lastName ? 'input-error' : ''}`}
                    placeholder="Dela Cruz"
                    value={formData.lastName}
                    onChange={handleInputChange}
                    disabled={isLoading}
                    autoComplete="family-name"
                  />
                  {errors.lastName && <span className="field-error" style={{ color: '#dc2626', fontSize: '12px' }}>{errors.lastName}</span>}
                </div>
              </div>

              {/* Username Input identifier */}
              <div className="form-group" style={{ marginBottom: '12px' }}>
                <label htmlFor="username" className="form-label">Username</label>
                <input
                  type="text"
                  id="username"
                  name="username"
                  className={`form-input ${errors.username ? 'input-error' : ''}`}
                  placeholder="juan_delacruz"
                  value={formData.username}
                  onChange={handleInputChange}
                  disabled={isLoading}
                  autoComplete="username"
                />
                {errors.username && <span className="field-error" style={{ color: '#dc2626', fontSize: '12px' }}>{errors.username}</span>}
              </div>

              {/* Email Address input */}
              <div className="form-group" style={{ marginBottom: '12px' }}>
                <label htmlFor="email" className="form-label">Email</label>
                <input
                  type="email"
                  id="email"
                  name="email"
                  className={`form-input ${errors.email ? 'input-error' : ''}`}
                  placeholder="juan.delacruz@dpwh.gov.ph"
                  value={formData.email}
                  onChange={handleInputChange}
                  disabled={isLoading}
                  autoComplete="email"
                />
                {errors.email && <span className="field-error" style={{ color: '#dc2626', fontSize: '12px' }}>{errors.email}</span>}
              </div>

              {/* Security Password input group */}
              <div className="form-group" style={{ marginBottom: '12px' }}>
                <label htmlFor="password" className="form-label">Password</label>
                <div className="password-input-wrapper" style={{ position: 'relative' }}>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="password"
                    name="password"
                    className={`form-input password-field ${errors.password ? 'input-error' : ''}`}
                    placeholder="Enter password"
                    value={formData.password}
                    onChange={handleInputChange}
                    disabled={isLoading}
                    autoComplete="new-password"
                    style={{ width: '100%', paddingRight: '40px' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="password-toggle-btn"
                    style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer' }}
                  >
                    <PasswordToggleIcon visible={showPassword} />
                  </button>
                </div>
                {errors.password && <span className="field-error" style={{ color: '#dc2626', fontSize: '12px' }}>{errors.password}</span>}
                
                {/* Rule hint positioned cleanly under input box */}
                <p className="form-hint" style={{ fontSize: '11px', color: '#6b7280', margin: '4px 0 0 0' }}>
                  Minimum 8 characters comprising numericals and mixed cases.
                </p>

                {/* Password Strength Indicator Wrapper */}
                {formData.password && (
                  <div className="password-strength-container">
                    <div className="strength-bar-track">
                      <div className={`strength-bar-fill ${getPasswordStrengthClass()}`}></div>
                    </div>
                    <span className={`strength-label-text ${getPasswordStrengthClass()}`}>
                      {getPasswordStrengthText()}
                    </span>
                  </div>
                )}
              </div>

              {/* Confirm Password Verification input */}
              <div className="form-group" style={{ marginBottom: '12px' }}>
                <label htmlFor="confirmPassword" className="form-label">Re-enter Password*</label>
                <div className="password-input-wrapper" style={{ position: 'relative' }}>
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    id="confirmPassword"
                    name="confirmPassword"
                    className={`form-input password-field ${errors.confirmPassword ? 'input-error' : ''}`}
                    placeholder="Re-enter password"
                    value={formData.confirmPassword}
                    onChange={handleInputChange}
                    disabled={isLoading}
                    autoComplete="new-password"
                    style={{ width: '100%', paddingRight: '40px' }}
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="password-toggle-btn"
                    style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', cursor: 'pointer' }}
                  >
                    <PasswordToggleIcon visible={showConfirmPassword} />
                  </button>
                </div>
                {errors.confirmPassword && <span className="field-error" style={{ color: '#dc2626', fontSize: '12px' }}>{errors.confirmPassword}</span>}
              </div>

              {/* Company Context parameter input */}
              <div className="form-group" style={{ marginBottom: '18px' }}>
                <label htmlFor="company" className="form-label">
                  Affiliated Office/Company <span className="optional-label" style={{ color: '#9ca3af', fontSize: '12px' }}>(Optional)</span>
                </label>
                <input
                  type="text"
                  id="company"
                  name="company"
                  className="form-input"
                  placeholder="Ex: DPWH NCR Regional Office"
                  value={formData.company}
                  onChange={handleInputChange}
                  disabled={isLoading}
                  autoComplete="organization"
                />
              </div>

              {/* Unified Submission Button Container */}
              <div className="form-submit-container" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                <Button 
                  type="submit" 
                  variant="primary" 
                  size="large" 
                  fullWidth 
                  disabled={isLoading}
                >
                  {isLoading ? 'Creating Profile...' : 'Create Profile'}
                </Button>

                {/* Login link consolidated closely beneath action trigger node button */}
                <p className="footer-text-inline" style={{ textAlign: 'center', fontSize: '14px', margin: 0, color: '#4b5563' }}>
                  Already registered?{' '}
                  <button 
                    type="button"
                    className="login-link-inline" 
                    onClick={() => navigate('/login')} 
                    disabled={isLoading}
                    style={{ background: 'none', border: 'none', color: '#0284c7', fontWeight: 'bold', cursor: 'pointer', padding: 0 }}
                  >
                    Sign In
                  </button>
                </p>
              </div>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};

export default RegisterPage;