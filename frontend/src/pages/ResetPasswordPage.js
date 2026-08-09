import React, { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { authService } from '../services/authService';
import Button from '../components/common/Button';
import PasswordToggleIcon from '../components/common/PasswordToggleIcon';
import './ResetPasswordPage.css'; // Binds to your custom presentation stylesheet

const ResetPasswordPage = () => {
  const { uidb64, token } = useParams();
  const navigate = useNavigate();

  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  
  // Independent visibility mask toggles
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const handleFormSubmit = async (event) => {
    event.preventDefault();

    if (password !== confirmPassword) {
      setErrorMessage("Passwords do not match.");
      return;
    }

    if (password.length < 8) {
      setErrorMessage("Password must be at least 8 characters long.");
      return;
    }

    setIsLoading(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const result = await authService.confirmPasswordReset(uidb64, token, password);
      if (result.success) {
        setSuccessMessage("Password modified successfully. Redirecting to sign-in panel...");
        setTimeout(() => {
          navigate('/login');
        }, 3000);
      } else {
        setErrorMessage(result.error || "Failed to reset password. The link may be expired.");
      }
    } catch (error) {
      setErrorMessage("An unexpected error occurred. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-container">
        
        {/* Left Side - Branding Component Panel */}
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

        {/* Right Side - Setup Credentials Input Section */}
        <div className="login-form-section">
          <div className="login-form-container">
            <h2 className="form-title">Reset Password</h2>

            {errorMessage && <div className="error-message">{errorMessage}</div>}
            
            {successMessage && (
              <div style={{ padding: '10px', background: '#e6fffa', color: '#006d5b', borderRadius: '4px', marginBottom: '15px', fontSize: '14px', border: '1px solid #b2f5ea' }}>
                {successMessage}
              </div>
            )}

            <form onSubmit={handleFormSubmit} className="login-form">
              {/* New Password input wrapper equipped with visibility toggle */}
              <div className="form-group">
                <label htmlFor="password" className="form-label">New Password</label>
                <div className="password-input-wrapper">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="password"
                    className="form-input password-field"
                    placeholder="Enter new password"
                    value={password}
                    onChange={(e) => { setPassword(e.target.value); setErrorMessage(''); }}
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

              {/* Confirm New Password input wrapper equipped with visibility toggle */}
              <div className="form-group" style={{ marginBottom: '20px' }}>
                <label htmlFor="confirmPassword" className="form-label">Confirm New Password</label>
                <div className="password-input-wrapper">
                  <input
                    type={showConfirmPassword ? 'text' : 'password'}
                    id="confirmPassword"
                    className="form-input password-field"
                    placeholder="Re-enter password"
                    value={confirmPassword}
                    onChange={(e) => { setConfirmPassword(e.target.value); setErrorMessage(''); }}
                    disabled={isLoading}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword(!showConfirmPassword)}
                    className="password-toggle-btn"
                    aria-label={showConfirmPassword ? "Hide password" : "Show password"}
                  >
                    <PasswordToggleIcon visible={showConfirmPassword} />
                  </button>
                </div>
              </div>

              <Button type="submit" variant="primary" size="large" fullWidth disabled={isLoading}>
                {isLoading ? 'Saving Credentials...' : 'Save New Password'}
              </Button>
            </form>
          </div>
        </div>

      </div>
    </div>
  );
};

export default ResetPasswordPage;