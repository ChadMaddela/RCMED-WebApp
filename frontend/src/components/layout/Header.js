// src/components/layout/Header.js
import React, { useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import './Header.css';

const Header = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { currentUser, logoutUser, checkIfUserIsAdmin } = useAuth();
  
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [showMobileMenu, setShowMobileMenu] = useState(false);

  const handleLogout = async () => {
    try {
      await logoutUser();
    } catch (error) {
      console.error('Error during secure session destruction:', error);
    } finally {
      navigate('/login');
    }
  };

  const navTo = (path) => {
    navigate(path);
    setShowMobileMenu(false);
  };

  // Resilient name parameter fallbacks extract profile entries dynamically under any browser cache condition
  const resolvedFirstName = 
    currentUser?.firstName || 
    currentUser?.first_name || 
    currentUser?.name?.split(' ')[0] || 
    currentUser?.username || 
    'Officer';

  const isActive = (path) => location.pathname === path ? 'active-link' : '';

  return (
    <header className="main-header">
      <div className="header-content">
        
        {/* Left Branding Area */}
        <div className="header-logo" onClick={() => navTo('/dashboard')}>
          <div className="logo-icon">
            <img src='/assets/RCMED_logo.jpg' alt="RCMED Logo" />
          </div>
          <div className="logo-text">
            <h1 className="logo-title">RCMED</h1>
            <p className="logo-subtitle">Road Condition Monitoring<br />and Evaluation Dashboard</p>
          </div>
        </div>

        {/* Desktop Navigation Links Menu */}
        <nav className="header-nav desktop-only-nav">
          <button className={`nav-link ${isActive('/dashboard')}`} onClick={() => navTo('/dashboard')}>Dashboard</button>
          <button className={`nav-link ${isActive('/projects')}`} onClick={() => navTo('/projects')}>Projects</button>
          <button className={`nav-link ${isActive('/map')}`} onClick={() => navTo('/map')}>Map</button>
          <button className={`nav-link ${isActive('/reports')}`} onClick={() => navTo('/reports')}>Reports</button>
          <button className={`nav-link ${isActive('/about')}`} onClick={() => navTo('/about')}>About</button>
          {checkIfUserIsAdmin() && (
            <button className={`nav-link ${isActive('/admin')}`} onClick={() => navTo('/admin')}>Settings</button>
          )}
        </nav>

        {/* Right User Configuration Menu Widget */}
        <div className="header-right-actions">
          <div className="header-user">
            <div className="user-info" onClick={() => { setShowUserMenu(!showUserMenu); setShowMobileMenu(false); }}>
              <div className="user-avatar">{resolvedFirstName.charAt(0).toUpperCase()}</div>
              <div className="user-details desktop-only-user">
                <p className="user-name">{resolvedFirstName}</p>
                <p className="user-role">{checkIfUserIsAdmin() ? 'Admin' : 'User'}</p>
              </div>
              <span className="dropdown-arrow">▼</span>
            </div>

            {showUserMenu && (
              <div className="user-dropdown">
                <div className="dropdown-profile-header">
                  <span className="dropdown-session-title">Active Profile</span>
                  <strong className="dropdown-session-email">{currentUser?.email || 'officer@dpwh.gov.ph'}</strong>
                </div>
                <div className="dropdown-divider"></div>
                <button className="dropdown-item logout-action-btn" onClick={handleLogout}>
                  <span className="logout-icon-symbol">🚪</span>
                  <span>Logout</span>
                </button>
              </div>
            )}
          </div>

          {/* Hamburger Mobile Menu Open Button Anchor */}
          <button 
            className="mobile-hamburger-btn"
            onClick={() => { setShowMobileMenu(!showMobileMenu); setShowUserMenu(false); }}
            aria-label="Toggle navigation menu"
          >
            {showMobileMenu ? '✕' : '☰'}
          </button>
        </div>

        {/* Mobile Dropdown Slide-Out Navigation Drawer */}
        {showMobileMenu && (
          <div className="mobile-dropdown-tray">
            <button className={`mobile-nav-link ${isActive('/dashboard')}`} onClick={() => navTo('/dashboard')}>📊 Dashboard Overview</button>
            <button className={`mobile-nav-link ${isActive('/projects')}`} onClick={() => navTo('/projects')}>📂 Project Directory</button>
            <button className={`mobile-nav-link ${isActive('/map')}`} onClick={() => navTo('/map')}>🗺️ Interactive Map</button>
            <button className={`mobile-nav-link ${isActive('/reports')}`} onClick={() => navTo('/reports')}>📄 Audit Reports</button>
            <button className={`mobile-nav-link ${isActive('/about')}`} onClick={() => navTo('/about')}>ℹ️ About Project</button>
            {checkIfUserIsAdmin() && (
              <button className={`mobile-nav-link ${isActive('/admin')}`} onClick={() => navTo('/admin')}>⚙️ System Settings</button>
            )}
          </div>
        )}

      </div>
    </header>
  );
};

export default Header;