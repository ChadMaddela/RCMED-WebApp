// src/components/layout/Sidebar.js
// Optional sidebar component - currently not used in main layout
// Can be implemented later for additional navigation

import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import './Sidebar.css';

const Sidebar = ({ isOpen, onClose }) => {
  const navigate = useNavigate();
  const { checkIfUserIsAdmin } = useAuth();

  const menuItems = [
    {
      id: 1,
      label: 'Dashboard',
      icon: '📊',
      path: '/dashboard',
      show: true,
    },
    {
      id: 2,
      label: 'Map View',
      icon: '🗺️',
      path: '/map',
      show: true,
    },
    {
      id: 3,
      label: 'Reports',
      icon: '📄',
      path: '/reports',
      show: true,
    },
    {
      id: 4,
      label: 'Settings',
      icon: '⚙️',
      path: '/admin',
      show: checkIfUserIsAdmin(),
    },
  ];

  const handleNavigation = (path) => {
    navigate(path);
    if (onClose) onClose();
  };

  return (
    <>
      {/* Overlay for mobile */}
      {isOpen && <div className="sidebar-overlay" onClick={onClose}></div>}

      {/* Sidebar */}
      <aside className={`sidebar ${isOpen ? 'sidebar-open' : ''}`}>
        <div className="sidebar-header">
          <h2>RCMED</h2>
          {onClose && (
            <button className="sidebar-close" onClick={onClose}>
              ✕
            </button>
          )}
        </div>

        <nav className="sidebar-nav">
          {menuItems.map(item => 
            item.show && (
              <button
                key={item.id}
                className="sidebar-menu-item"
                onClick={() => handleNavigation(item.path)}
              >
                <span className="menu-icon">{item.icon}</span>
                <span className="menu-label">{item.label}</span>
              </button>
            )
          )}
        </nav>
      </aside>
    </>
  );
};

export default Sidebar;