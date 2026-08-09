import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { authService } from '../services/authService';
import Button from '../components/common/Button';
import PasswordToggleIcon from '../components/common/PasswordToggleIcon';
import './LoginPage.css';

const LoginPage = () => {
  const navigate = useNavigate();
  const { loginUser } = useAuth();
  
  const [formData, setFormData] = useState({
    email: '',
    password: '',
    rememberMe: false
  });
  
  // State managers for visibility and password recovery drawers
  const [showPassword, setShowPassword] = useState(false);
  const [showForgotPassword, setShowForgotPassword] = useState(false);
  const [forgotPasswordEmail, setForgotPasswordEmail] = useState('');
  
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleInputChange = (event) => {
    const { name, value, type, checked } = event.target;
    setFormData(prev => ({
      ...prev,
      [name]: type === 'checkbox' ? checked : value
    }));
    setErrorMessage('');
  };

  const handleFormSubmit = async (event) => {
    event.preventDefault();
    
    if (!formData.email || !formData.password) {
      setErrorMessage('Please fill in all fields');
      return;
    }

    setIsLoading(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const result = await loginUser(
        formData.email, 
        formData.password,
        formData.rememberMe
      );

      if (result.success) {
        navigate('/dashboard');
      } else {
        setErrorMessage(result.error || 'Login failed. Please try again.');
      }
    } catch (error) {
      setErrorMessage('An error occurred. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPasswordSubmit = async (event) => {
    event.preventDefault();
    if (!forgotPasswordEmail) return;

    setIsLoading(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      // Direct integration with our updated authService endpoint pipeline
      const result = await authService.sendPasswordResetEmail(forgotPasswordEmail);
      
      if (result.success) {
        setSuccessMessage(result.message || 'Password reset link sent successfully.');
        setForgotPasswordEmail('');
      } else {
        setErrorMessage(result.error || 'Failed to send reset link. Please try again.');
      }
    } catch (error) {
      setErrorMessage('Server communication error.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-container">
        {/* Left Side - Branding */}
        <div className="login-branding">
          <div className="branding-content">
            <div className="brand-logo">
              <img src="/assets/RCMED_logo.png" alt="RCMED Logo" />
            </div>
            <p className="brand-subtitle">
              Road Condition Monitoring and Evaluation Dashboard
            </p>
          </div>
        </div>

        {/* Right Side - Login Form Section */}
        <div className="login-form-section">
          <div className="login-form-container">
            <h2 className="form-title">Sign In</h2>

            {errorMessage && (
              <div className="error-message" style={{ padding: '10px', background: '#fee2e2', color: '#b91c1c', borderRadius: '4px', marginBottom: '15px', fontSize: '14px' }}>
                {errorMessage}
              </div>
            )}
            
            {successMessage && (
              <div className="success-message" style={{ padding: '10px', background: '#e6fffa', color: '#006d5b', borderRadius: '4px', marginBottom: '15px', fontSize: '14px', border: '1px solid #b2f5ea' }}>
                {successMessage}
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="login-form">
              <div className="form-group">
                <label htmlFor="email" className="form-label">
                  Email Address
                </label>
                <input
                  type="email"
                  id="email"
                  name="email"
                  className="form-input"
                  placeholder="juan.delacruz@dpwh.gov.ph"
                  value={formData.email}
                  onChange={handleInputChange}
                  disabled={isLoading}
                  required
                />
              </div>

              <div className="form-group">
                <label htmlFor="password" className="form-label">
                  Password
                </label>
                <div className="password-input-wrapper">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="password"
                    name="password"
                    className="form-input password-field"
                    placeholder="Enter your password"
                    value={formData.password}
                    onChange={handleInputChange}
                    disabled={isLoading}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="password-toggle-btn"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                  >
                    <PasswordToggleIcon visible={showPassword} />
                  </button>
                </div>
              </div>

              <div className="form-group-inline" style={{ marginBottom: '15px' }}>
                <label className="checkbox-label">
                  <input
                    type="checkbox"
                    name="rememberMe"
                    checked={formData.rememberMe}
                    onChange={handleInputChange}
                    disabled={isLoading}
                  />
                  <span>Remember me</span>
                </label>

                <button
                  type="button"
                  onClick={() => setShowForgotPassword(!showForgotPassword)}
                  className="forgot-password-trigger"
                >
                  Forgot password?
                </button>
              </div>

              <Button 
                type="submit" 
                variant="primary" 
                size="large" 
                fullWidth
                disabled={isLoading}
              >
                {isLoading ? 'Logging in...' : 'Log in'}
              </Button>
            </form>

            {/* Hidden password reset dropdown drawer component */}
            {showForgotPassword && (
              <div className="forgot-password-drawer">
                <p className="drawer-instruction">
                  Enter your email address to receive a password reset link.
                </p>
                <form onSubmit={handleForgotPasswordSubmit} className="drawer-form">
                  <div className="form-group">
                    <label htmlFor="forgotEmail" className="form-label">Email</label>
                    <input
                      type="email"
                      id="forgotEmail"
                      className="form-input"
                      placeholder="juan.delacruz@dpwh.gov.ph"
                      value={forgotPasswordEmail}
                      onChange={(e) => setForgotPasswordEmail(e.target.value)}
                      disabled={isLoading}
                      required
                    />
                  </div>
                  <Button 
                    type="submit" 
                    variant="secondary" 
                    size="medium" 
                    fullWidth 
                    disabled={isLoading || !forgotPasswordEmail}
                  >
                    Send Reset Link
                  </Button>
                </form>
              </div>
            )}

            <div className="login-footer">
              <p className="footer-text">
                Don't have an account yet?{' '}
                <button
                  className="register-link"
                  onClick={() => navigate('/register')}
                  disabled={isLoading}
                  style={{ background: 'none', border: 'none', color: '#0284c7', fontWeight: 'bold', cursor: 'pointer' }}
                >
                  Create Profile
                </button>
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LoginPage;