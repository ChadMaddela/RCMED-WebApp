// src/pages/AdminPage.js
import React, { useState, useEffect } from 'react';
import Header from '../components/layout/Header';
import Button from '../components/common/Button';
import LoadingSpinner from '../components/common/LoadingSpinner';
import InlineSpinner from '../components/common/InlineSpinner';
import ConfirmModal from '../components/common/ConfirmModal';
import { authService } from '../services/authService';
import { useAuth } from '../context/AuthContext';
import './AdminPage.css';

const emptyFormData = {
  firstName: '',
  lastName: '',
  username: '',
  email: '',
  role: 'user',
  company: 'DPWH',
  password: ''
};

const AdminPage = () => {
  const { currentUser } = useAuth();
  const [accounts, setAccounts] = useState([]);
  const [isLoadingAccounts, setIsLoadingAccounts] = useState(true);
  const [isSubmittingForm, setIsSubmittingForm] = useState(false);
  const [processingAccountId, setProcessingAccountId] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [suspendTarget, setSuspendTarget] = useState(null);

  const [formData, setFormData] = useState(emptyFormData);

  useEffect(() => {
    fetchLiveAccounts();
  }, []);

  const fetchLiveAccounts = async () => {
    try {
      setIsLoadingAccounts(true);
      setErrorMessage('');
      const response = await authService.getAllAccounts();
      if (response.success) {
        setAccounts(response.accounts || []);
      } else {
        setErrorMessage(response.error || 'Failed to populate account registry.');
      }
    } catch (error) {
      console.error('Admin account loading error:', error);
      setErrorMessage('Server connectivity fault. Check back later.');
    } finally {
      setIsLoadingAccounts(false);
    }
  };

  const handleInputChange = (event) => {
    const { name, value } = event.target;
    setFormData(prev => ({ ...prev, [name]: value }));
  };

  const handleAddAccount = async (event) => {
    event.preventDefault();
    setIsSubmittingForm(true);
    setErrorMessage('');
    try {
      const response = await authService.createAccount({ ...formData, confirm_password: formData.password });
      if (response.success) {
        setAccounts(prev => [response.account, ...prev]);
        resetForm();
      } else {
        setErrorMessage(response.error || 'Account provisioning rejected.');
      }
    } catch (error) {
      console.error('Account creation error:', error);
      setErrorMessage('Server connectivity fault while creating account.');
    } finally {
      setIsSubmittingForm(false);
    }
  };

  const handleEditAccount = (account) => {
    setEditingAccount(account.id);
    setFormData({
      firstName: account.first_name || '',
      lastName: account.last_name || '',
      username: account.username || '',
      email: account.email || '',
      role: account.role || 'user',
      company: account.company || 'DPWH',
      password: ''
    });
    setErrorMessage('');
    setShowAddForm(true);
  };

  const handleUpdateAccount = async (event) => {
    event.preventDefault();
    setIsSubmittingForm(true);
    setErrorMessage('');
    try {
      const updates = {
        first_name: formData.firstName,
        last_name: formData.lastName,
        email: formData.email,
        role: formData.role,
        company: formData.company,
      };
      if (formData.password) updates.password = formData.password;

      const response = await authService.updateAccount(editingAccount, updates);
      if (response.success) {
        setAccounts(prev => prev.map(a => a.id === response.account.id ? response.account : a));
        resetForm();
      } else {
        setErrorMessage(response.error || 'Failed to save changes.');
      }
    } catch (error) {
      console.error('Account update error:', error);
      setErrorMessage('Server connectivity fault while saving changes.');
    } finally {
      setIsSubmittingForm(false);
    }
  };

  const activeAdminCount = accounts.filter(a => a.role === 'admin' && a.is_active).length;

  const canSuspend = (account) => {
    if (account.id === currentUser?.id) return false;
    if (account.role === 'admin' && account.is_active && activeAdminCount <= 1) return false;
    return true;
  };

  const handleConfirmSuspend = async () => {
    if (!suspendTarget) return;
    setProcessingAccountId(suspendTarget.id);
    try {
      const response = await authService.updateAccount(suspendTarget.id, { is_active: false });
      if (response.success) {
        setAccounts(prev => prev.map(a => a.id === response.account.id ? response.account : a));
        setSuspendTarget(null);
      } else {
        setErrorMessage(response.error || 'Failed to suspend account.');
      }
    } finally {
      setProcessingAccountId(null);
    }
  };

  const handleReactivate = async (account) => {
    setProcessingAccountId(account.id);
    setErrorMessage('');
    try {
      const response = await authService.updateAccount(account.id, { is_active: true });
      if (response.success) {
        setAccounts(prev => prev.map(a => a.id === response.account.id ? response.account : a));
      } else {
        setErrorMessage(response.error || 'Failed to reactivate account.');
      }
    } finally {
      setProcessingAccountId(null);
    }
  };

  const resetForm = () => {
    setFormData(emptyFormData);
    setShowAddForm(false);
    setEditingAccount(null);
  };

  return (
    <div className="page-layout">
      <Header />

      <div className="page-content">
        <div className="page-container">
          {/* Page Header */}
          <div className="admin-header">
            <div>
              <h1 className="page-title">Account Management Portal</h1>
              <p className="page-subtitle">System Admin Dashboard</p>
            </div>
            <Button
              variant="primary"
              size="medium"
              onClick={() => {
                if (showAddForm) resetForm();
                else setShowAddForm(true);
              }}
            >
              {showAddForm ? 'Cancel' : '+ Add Account'}
            </Button>
          </div>

          {errorMessage && (
            <div className="admin-error-banner" style={{ padding: '12px', background: '#fee2e2', color: '#991b1b', borderRadius: '4px', marginBottom: '15px' }}>
              ⚠️ {errorMessage}
            </div>
          )}

          {/* Add/Edit Account Form UI block */}
          {showAddForm && (
            <div className="account-form-container">
              <h2 className="form-section-title">
                {editingAccount ? 'Edit User' : 'Register New User'}
              </h2>

              <form
                onSubmit={editingAccount ? handleUpdateAccount : handleAddAccount}
                className="account-form"
              >
                <div className="form-row" style={{ display: 'flex', gap: '15px', marginBottom: '15px' }}>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label htmlFor="firstName" className="form-label">First Name *</label>
                    <input
                      type="text"
                      id="firstName"
                      name="firstName"
                      className="form-input"
                      value={formData.firstName}
                      onChange={handleInputChange}
                      required
                    />
                  </div>

                  <div className="form-group" style={{ flex: 1 }}>
                    <label htmlFor="lastName" className="form-label">Last Name *</label>
                    <input
                      type="text"
                      id="lastName"
                      name="lastName"
                      className="form-input"
                      value={formData.lastName}
                      onChange={handleInputChange}
                      required
                    />
                  </div>
                </div>

                <div className="form-row" style={{ display: 'flex', gap: '15px', marginBottom: '15px' }}>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label htmlFor="email" className="form-label">Email Address *</label>
                    <input
                      type="email"
                      id="email"
                      name="email"
                      className="form-input"
                      value={formData.email}
                      onChange={handleInputChange}
                      required
                    />
                  </div>

                  <div className="form-group" style={{ flex: 1 }}>
                    <label htmlFor="username" className="form-label">Username Identifier *</label>
                    <input
                      type="text"
                      id="username"
                      name="username"
                      className="form-input"
                      value={formData.username}
                      onChange={handleInputChange}
                      disabled={!!editingAccount}
                      required
                    />
                  </div>
                </div>

                <div className="form-row" style={{ display: 'flex', gap: '15px', marginBottom: '15px' }}>
                  <div className="form-group" style={{ flex: 1 }}>
                    <label htmlFor="role" className="form-label">Role *</label>
                    <select
                      id="role"
                      name="role"
                      className="form-input"
                      value={formData.role}
                      onChange={handleInputChange}
                      required
                    >
                      <option value="user">User</option>
                      <option value="admin">Administrator</option>
                    </select>
                  </div>

                  <div className="form-group" style={{ flex: 1 }}>
                    <label htmlFor="company" className="form-label">Organization/Office *</label>
                    <input
                      type="text"
                      id="company"
                      name="company"
                      className="form-input"
                      value={formData.company}
                      onChange={handleInputChange}
                      required
                    />
                  </div>
                </div>

                <div className="form-group" style={{ marginBottom: '20px' }}>
                  <label htmlFor="password" className="form-label">
                    Account Security Password {editingAccount ? '(Leave entirely empty to preserve active hash)' : '*'}
                  </label>
                  <input
                    type="password"
                    id="password"
                    name="password"
                    className="form-input"
                    value={formData.password}
                    onChange={handleInputChange}
                    required={!editingAccount}
                    placeholder={editingAccount ? '••••••••••••' : 'Min 8 characters, alphanumeric required'}
                  />
                </div>

                <div className="form-actions" style={{ display: 'flex', gap: '10px' }}>
                  <Button type="submit" variant="primary" size="medium" disabled={isSubmittingForm}>
                    {isSubmittingForm ? (
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        <InlineSpinner /> {editingAccount ? 'Saving…' : 'Registering…'}
                      </span>
                    ) : (
                      editingAccount ? 'Save Changes' : 'Register'
                    )}
                  </Button>
                  <Button type="button" variant="secondary" size="medium" onClick={resetForm} disabled={isSubmittingForm}>
                    Cancel
                  </Button>
                </div>
              </form>
            </div>
          )}

          {/* Accounts Grid Data Table Layout rendering context */}
          <div className="accounts-table-container" style={{ marginTop: '30px' }}>
            <h2 className="section-title">Database Profiles ({accounts.length})</h2>

            {isLoadingAccounts ? (
              <div style={{ padding: '40px 0', textAlign: 'center' }}>
                <LoadingSpinner size="medium" message="Interrogating user database records..." />
              </div>
            ) : (
              <div className="table-wrapper">
                <table className="accounts-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
                  <thead>
                    <tr style={{ textAlign: 'left', background: '#f3f4f6' }}>
                      <th style={{ padding: '12px' }}>Officer Profile</th>
                      <th style={{ padding: '12px' }}>Email Address</th>
                      <th style={{ padding: '12px' }}>Role</th>
                      <th style={{ padding: '12px' }}>Department</th>
                      <th style={{ padding: '12px' }}>Status</th>
                      <th style={{ padding: '12px' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {accounts.map(account => {
                      const computedName = account.full_name || account.fullName || `${account.first_name || ''} ${account.last_name || ''}`.trim() || account.username;
                      const roleTag = account.role === 'admin' ? 'Administrator' : 'User';
                      const isBusy = processingAccountId === account.id;

                      return (
                        <tr key={account.id} style={{ borderBottom: '1px solid #e5e7eb' }}>
                          <td style={{ padding: '12px' }} data-label="Officer Profile">
                            <div className="account-name-cell" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                              <div className="account-avatar" style={{ width: '32px', height: '32px', background: '#e5e7eb', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold' }}>
                                {computedName.charAt(0).toUpperCase()}
                              </div>
                              <div style={{ display: 'flex', flexDirection: 'column' }}>
                                <span style={{ fontWeight: '500' }}>{computedName}</span>
                                <span style={{ fontSize: '12px', color: '#6b7280', fontFamily: 'monospace' }}>@{account.username}</span>
                              </div>
                            </div>
                          </td>
                          <td style={{ padding: '12px' }} data-label="Email Address">{account.email}</td>
                          <td style={{ padding: '12px' }} data-label="Role">
                            <span className={`role-badge role-${account.role}`} style={{ fontSize: '13px', fontWeight: '500' }}>
                              {roleTag}
                            </span>
                          </td>
                          <td style={{ padding: '12px' }} data-label="Department">{account.department || account.company || 'N/A'}</td>
                          <td style={{ padding: '12px' }} data-label="Status">
                            <span className="status-badge status-active" style={{ color: account.is_active ? '#16a34a' : '#dc2626', fontWeight: 'bold' }}>
                              {account.is_active ? 'ACTIVE' : 'SUSPENDED'}
                            </span>
                          </td>
                          <td style={{ padding: '12px' }} data-label="Actions">
                            <div className="action-buttons" style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                              <button
                                className="action-btn action-edit"
                                onClick={() => handleEditAccount(account)}
                                style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '16px' }}
                                title="Edit User"
                                disabled={isBusy}
                              >
                                ✏️
                              </button>
                              {isBusy ? (
                                <InlineSpinner size={16} />
                              ) : account.is_active ? (
                                <button
                                  className="action-btn action-suspend"
                                  onClick={() => setSuspendTarget(account)}
                                  style={{ border: 'none', background: 'none', cursor: canSuspend(account) ? 'pointer' : 'not-allowed', fontSize: '16px', opacity: canSuspend(account) ? 1 : 0.35 }}
                                  title={
                                    account.id === currentUser?.id
                                      ? 'You cannot suspend your own account'
                                      : (!canSuspend(account) ? 'Cannot suspend the last remaining administrator' : 'Suspend Account')
                                  }
                                  disabled={!canSuspend(account)}
                                >
                                  🚫
                                </button>
                              ) : (
                                <button
                                  className="action-btn action-reactivate"
                                  onClick={() => handleReactivate(account)}
                                  style={{ border: 'none', background: 'none', cursor: 'pointer', fontSize: '16px' }}
                                  title="Reactivate Account"
                                >
                                  ✅
                                </button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>

      <ConfirmModal
        isOpen={!!suspendTarget}
        title="Suspend Account"
        message={suspendTarget ? `Suspend ${suspendTarget.full_name || suspendTarget.fullName || suspendTarget.username}'s account? They won't be able to log in until reactivated.` : ''}
        confirmLabel="Suspend"
        onConfirm={handleConfirmSuspend}
        onCancel={() => setSuspendTarget(null)}
        isProcessing={processingAccountId === suspendTarget?.id}
        danger
      />
    </div>
  );
};

export default AdminPage;
