// src/context/AuthContext.js
import React, { createContext, useContext, useState, useEffect } from 'react';
import { authService } from '../services/authService';

const AuthContext = createContext();

export const useAuth = () => {
    const context = useContext(AuthContext);
    if (!context) {
        throw new Error('useAuth must be used inside AuthProvider');
    }
    return context;
};

export const AuthProvider = ({ children }) => {
    const [currentUser, setCurrentUser] = useState(null);
    const [isUserLoggedIn, setIsUserLoggedIn] = useState(false);
    const [isLoading, setIsLoading] = useState(true);

    useEffect(() => {
        checkIfUserIsLoggedIn();

        // Listen for the custom event emitted by fetchInterceptor when token refresh fails
        const handleForceLogout = () => {
            console.warn("Session expired or refresh token invalid. Forcing logout.");
            logoutUser();
        };

        window.addEventListener('force-logout', handleForceLogout);
        
        return () => {
            window.removeEventListener('force-logout', handleForceLogout);
        };
    }, []);

    const checkIfUserIsLoggedIn = async () => {
        try {
            const savedUser = localStorage.getItem('dpwh_rcmed_user');
            const savedToken = localStorage.getItem('dpwh_rcmed_token');
            
            if (savedUser && savedToken) {
                const parsedUser = JSON.parse(savedUser);
                setCurrentUser(parsedUser);
                setIsUserLoggedIn(true);

                // Optional asynchronous profile verification catch background sync
                try {
                    // authService.getCurrentUser now utilizes fetchWithAuth internally
                    const profileData = await authService.getCurrentUser();
                    if (profileData && profileData.user) {
                        // Backend exposes data via UserSerializer camelCase maps firstName safely
                        const normalizedUser = {
                            id: profileData.user.id,
                            firstName: profileData.user.firstName || profileData.user.first_name,
                            lastName: profileData.user.lastName || profileData.user.last_name,
                            email: profileData.user.email,
                            role: profileData.user.role
                        };
                        setCurrentUser(normalizedUser);
                        localStorage.setItem('dpwh_rcmed_user', JSON.stringify(normalizedUser));
                    }
                } catch (apiError) {
                    console.warn("Background authentication checking failed, reverting to session storage caches.");
                }
            }
        } catch (error) {
            console.error('Error checking login status:', error);
            logoutUser();
        } finally {
            setIsLoading(false);
        }
    };

    const loginUser = async (email, password) => {
        try {
            const result = await authService.login(email, password);
            
            if (result.success) {
                const { user, token, refresh } = result;

                // Ensure data fields match expectations exactly before persisting structural state definitions
                const structuredUser = {
                    id: user.id,
                    firstName: user.firstName, 
                    lastName: user.lastName,
                    name: user.name,
                    email: user.email,
                    role: user.role,
                    department: user.department
                };

                setCurrentUser(structuredUser);
                setIsUserLoggedIn(true);

                localStorage.setItem('dpwh_rcmed_user', JSON.stringify(structuredUser));
                localStorage.setItem('dpwh_rcmed_token', token);
                if (refresh) {
                    localStorage.setItem('dpwh_rcmed_refresh', refresh);
                }

                return { success: true, user: structuredUser };
            } else {
                return { success: false, error: result.error };
            }
        } catch (error) {
            console.error('Login context error:', error);
            return { success: false, error: 'Connection to server failed' };
        }
    };

    const logoutUser = async () => {
        const savedRefresh = localStorage.getItem('dpwh_rcmed_refresh');
        
        if (savedRefresh) {
            // authService.logout handles sending the refresh token via fetchWithAuth
            await authService.logout(savedRefresh);
        }

        setCurrentUser(null);
        setIsUserLoggedIn(false);
        localStorage.removeItem('dpwh_rcmed_user');
        localStorage.removeItem('dpwh_rcmed_token');
        localStorage.removeItem('dpwh_rcmed_refresh');
    };

    const checkIfUserIsAdmin = () => {
        return currentUser?.role === 'admin';
    };

    const updateUserProfile = (updatedData) => {
        const updatedUser = { ...currentUser, ...updatedData };
        setCurrentUser(updatedUser);
        
        if (localStorage.getItem('dpwh_rcmed_user')) {
            localStorage.setItem('dpwh_rcmed_user', JSON.stringify(updatedUser));
        }
    };

    const authValue = {
        currentUser,
        isUserLoggedIn,
        isLoading,
        loginUser,
        logoutUser,
        checkIfUserIsAdmin,
        updateUserProfile
    };

    return (
        <AuthContext.Provider value={authValue}>
            {children}
        </AuthContext.Provider>
    );
};