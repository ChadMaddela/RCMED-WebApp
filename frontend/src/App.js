import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { DamageDataProvider } from './context/DamageDataContext';
import LoginPage from './pages/LoginPage';
import RegisterPage from './pages/RegisterPage';
import ResetPasswordPage from './pages/ResetPasswordPage'; // Integrated Reset Interface
import DashboardPage from './pages/DashboardPage';
import MapPage from './pages/MapPage';
import ReportsPage from './pages/ReportsPage';
import AboutPage from './pages/AboutPage';

// ✅ RESTORED PROTOYPE VIEWS: Importing the full multi-project management lifecycle pages
import ProjectsPage from './pages/ProjectsPage';
import ProjectDetailsPage from './pages/ProjectDetailsPage';

import AdminPage from './pages/AdminPage';
import LoadingSpinner from './components/common/LoadingSpinner';
import './App.css';

// Protected Route Component - only logged in users can access
const ProtectedRoute = ({ children }) => {
  const { isUserLoggedIn, isLoading } = useAuth();

  if (isLoading) {
    return <LoadingSpinner size="large" message="Verifying authentication session parameters..." />;
  }

  if (!isUserLoggedIn) {
    return <Navigate to="/login" replace />;
  }

  return children;
};

// Admin Route Component - only admin users can access
const AdminRoute = ({ children }) => {
  const { checkIfUserIsAdmin, isLoading } = useAuth();

  if (isLoading) {
    return <LoadingSpinner size="large" message="Checking administrative security clearance..." />;
  }

  if (!checkIfUserIsAdmin()) {
    return <Navigate to="/dashboard" replace />;
  }

  return children;
};

// Main App Routing Structure
function AppRoutes() {
  const { isUserLoggedIn } = useAuth();

  return (
    <Routes>
      {/* Public Authentication Gateways */}
      <Route 
        path="/login" 
        element={isUserLoggedIn ? <Navigate to="/dashboard" replace /> : <LoginPage />} 
      />
      <Route 
        path="/register" 
        element={isUserLoggedIn ? <Navigate to="/dashboard" replace /> : <RegisterPage />} 
      />
      
      {/* Secure Cryptographic Password Reset Landing Pathway */}
      <Route 
        path="/reset-password/:uidb64/:token" 
        element={isUserLoggedIn ? <Navigate to="/dashboard" replace /> : <ResetPasswordPage />} 
      />

      {/* ==========================================================================
          🎯 SECURE PIPELINE ROUTES (RESOLVES ACCIDENTAL REDIRECTION STUCK)
          ========================================================================== */}
      <Route
        path="/dashboard"
        element={
          <ProtectedRoute>
            <DashboardPage />
          </ProtectedRoute>
        }
      />

      {/* ✅ REGISTERED PATHS: Connected directly to top header layout triggers */}
      <Route
        path="/projects"
        element={
          <ProtectedRoute>
            <ProjectsPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/projects/:id"
        element={
          <ProtectedRoute>
            <ProjectDetailsPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/map"
        element={
          <ProtectedRoute>
            <MapPage />
          </ProtectedRoute>
        }
      />

      <Route
        path="/reports"
        element={
          <ProtectedRoute>
            <ReportsPage />
          </ProtectedRoute>
        }
      />

      <Route 
        path="/about" 
        element={
          <ProtectedRoute>
            <AboutPage />
          </ProtectedRoute>
        } 
      />

      {/* System Settings Control Panel (Admin Guard Only) */}
      <Route
        path="/admin"
        element={
          <ProtectedRoute>
            <AdminRoute>
              <AdminPage />
            </AdminRoute>
          </ProtectedRoute>
        }
      />

      {/* Catch-All Fallback Redirection Logic */}
      <Route 
        path="*" 
        element={<Navigate to={isUserLoggedIn ? "/dashboard" : "/login"} replace />} 
      />
    </Routes>
  );
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <DamageDataProvider>
          <div className="app">
            <AppRoutes />
          </div>
        </DamageDataProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;