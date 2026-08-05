// src/pages/AdminPage.js
import React, { useState, useEffect } from 'react';
import Header from '../components/layout/Header';
import Button from '../components/common/Button';
import LoadingSpinner from '../components/common/LoadingSpinner';
import InlineSpinner from '../components/common/InlineSpinner';
import ConfirmModal from '../components/common/ConfirmModal';
import PasswordToggleIcon from '../components/common/PasswordToggleIcon';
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
  const [showInlinePassword, setShowInlinePassword] = useState(false);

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
    if (event) event.preventDefault();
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
    // showAddForm/editingAccount are mutually exclusive -- only one row
    // (the new-account row or a single existing row) is ever in edit mode.
    setShowAddForm(false);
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
    setShowInlinePassword(false);
  };

  const handleUpdateAccount = async (event) => {
    if (event) event.preventDefault();
    setIsSubmittingForm(true);
    setErrorMessage('');
    try {
      const updates = {
        first_name: formData.firstName,
        last_name: formData.lastName,
        username: formData.username,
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
    setShowInlinePassword(false);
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
                if (showAddForm) {
                  resetForm();
                } else {
                  // showAddForm/editingAccount are mutually exclusive -- only
                  // one row (this new blank one, or a single existing row)
                  // is ever in edit mode.
                  setEditingAccount(null);
                  setFormData(emptyFormData);
                  setShowInlinePassword(false);
                  setErrorMessage('');
                  setShowAddForm(true);
                }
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

          {/* Accounts Grid Data Table Layout rendering context -- editing
              (and adding) both happen inline in the row itself now, rather
              than in a separate form block above the table. */}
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
                      <th style={{ padding: '12px' }}>Password</th>
                      <th style={{ padding: '12px' }}>Status</th>
                      <th style={{ padding: '12px' }}>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {showAddForm && !editingAccount && (
                      <tr className="account-row-editing">
                        <td style={{ padding: '12px' }} data-label="Officer Profile">
                          <div className="inline-edit-stack">
                            <input className="form-input" name="firstName" value={formData.firstName} onChange={handleInputChange} placeholder="First Name" required />
                            <input className="form-input" name="lastName" value={formData.lastName} onChange={handleInputChange} placeholder="Last Name" required />
                            <input className="form-input" name="username" value={formData.username} onChange={handleInputChange} placeholder="Username" required />
                          </div>
                        </td>
                        <td style={{ padding: '12px' }} data-label="Email Address">
                          <input className="form-input" type="email" name="email" value={formData.email} onChange={handleInputChange} placeholder="Email Address" required />
                        </td>
                        <td style={{ padding: '12px' }} data-label="Role">
                          <select className="form-input" name="role" value={formData.role} onChange={handleInputChange}>
                            <option value="user">User</option>
                            <option value="admin">Administrator</option>
                          </select>
                        </td>
                        <td style={{ padding: '12px' }} data-label="Department">
                          <input className="form-input" name="company" value={formData.company} onChange={handleInputChange} placeholder="Department/Office" required />
                        </td>
                        <td style={{ padding: '12px' }} data-label="Password">
                          <div className="password-input-wrapper">
                            <input
                              className="form-input"
                              type={showInlinePassword ? 'text' : 'password'}
                              name="password"
                              value={formData.password}
                              onChange={handleInputChange}
                              placeholder="Min 8 characters"
                              required
                            />
                            <button type="button" onClick={() => setShowInlinePassword(!showInlinePassword)} className="password-toggle-btn" aria-label={showInlinePassword ? 'Hide password' : 'Show password'}>
                              <PasswordToggleIcon visible={showInlinePassword} />
                            </button>
                          </div>
                        </td>
                        <td style={{ padding: '12px' }} data-label="Status">
                          <span style={{ color: '#9ca3af' }}>—</span>
                        </td>
                        <td style={{ padding: '12px' }} data-label="Actions">
                          <div className="action-buttons">
                            <button type="button" className="action-btn action-save" onClick={handleAddAccount} disabled={isSubmittingForm}>
                              <span className="action-btn-icon">💾</span>
                              <span className="action-btn-text">{isSubmittingForm ? 'Saving…' : 'Save'}</span>
                            </button>
                            <button type="button" className="action-btn action-cancel" onClick={resetForm} disabled={isSubmittingForm}>
                              <span className="action-btn-icon">✖️</span>
                              <span className="action-btn-text">Cancel</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    )}

                    {accounts.map(account => {
                      const computedName = account.full_name || account.fullName || `${account.first_name || ''} ${account.last_name || ''}`.trim() || account.username;
                      const roleTag = account.role === 'admin' ? 'Administrator' : 'User';
                      const isBusy = processingAccountId === account.id;
                      const isEditingThisRow = editingAccount === account.id;

                      return (
                        <tr key={account.id} style={{ borderBottom: '1px solid #e5e7eb' }} className={isEditingThisRow ? 'account-row-editing' : ''}>
                          <td style={{ padding: '12px' }} data-label="Officer Profile">
                            {isEditingThisRow ? (
                              <div className="inline-edit-stack">
                                <input className="form-input" name="firstName" value={formData.firstName} onChange={handleInputChange} placeholder="First Name" required />
                                <input className="form-input" name="lastName" value={formData.lastName} onChange={handleInputChange} placeholder="Last Name" required />
                                <input className="form-input" name="username" value={formData.username} onChange={handleInputChange} placeholder="Username" required />
                              </div>
                            ) : (
                              <div className="account-name-cell" style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                <div className="account-avatar" style={{ width: '32px', height: '32px', background: '#e5e7eb', borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold' }}>
                                  {computedName.charAt(0).toUpperCase()}
                                </div>
                                <div style={{ display: 'flex', flexDirection: 'column' }}>
                                  <span style={{ fontWeight: '500' }}>{computedName}</span>
                                  <span style={{ fontSize: '12px', color: '#6b7280', fontFamily: 'monospace' }}>@{account.username}</span>
                                </div>
                              </div>
                            )}
                          </td>
                          <td style={{ padding: '12px' }} data-label="Email Address">
                            {isEditingThisRow ? (
                              <input className="form-input" type="email" name="email" value={formData.email} onChange={handleInputChange} required />
                            ) : account.email}
                          </td>
                          <td style={{ padding: '12px' }} data-label="Role">
                            {isEditingThisRow ? (
                              <select className="form-input" name="role" value={formData.role} onChange={handleInputChange}>
                                <option value="user">User</option>
                                <option value="admin">Administrator</option>
                              </select>
                            ) : (
                              <span className={`role-badge role-${account.role}`} style={{ fontSize: '13px', fontWeight: '500' }}>
                                {roleTag}
                              </span>
                            )}
                          </td>
                          <td style={{ padding: '12px' }} data-label="Department">
                            {isEditingThisRow ? (
                              <input className="form-input" name="company" value={formData.company} onChange={handleInputChange} placeholder="Department/Office" />
                            ) : (account.department || account.company || 'N/A')}
                          </td>
                          <td style={{ padding: '12px' }} data-label="Password">
                            {isEditingThisRow ? (
                              <div className="password-input-wrapper">
                                <input
                                  className="form-input"
                                  type={showInlinePassword ? 'text' : 'password'}
                                  name="password"
                                  value={formData.password}
                                  onChange={handleInputChange}
                                  placeholder="************************"
                                />
                                <button type="button" onClick={() => setShowInlinePassword(!showInlinePassword)} className="password-toggle-btn" aria-label={showInlinePassword ? 'Hide password' : 'Show password'}>
                                  <PasswordToggleIcon visible={showInlinePassword} />
                                </button>
                              </div>
                            ) : (
                              // Nothing real to reveal here (passwords are hashed
                              // server-side) -- this is just a fixed placeholder,
                              // not an actual masked value, so no show/hide toggle.
                              <span style={{ letterSpacing: '2px', color: '#9ca3af' }}>••••••••</span>
                            )}
                          </td>
                          <td style={{ padding: '12px' }} data-label="Status">
                            <span className="status-badge status-active" style={{ color: account.is_active ? '#16a34a' : '#dc2626', fontWeight: 'bold' }}>
                              {account.is_active ? 'ACTIVE' : 'SUSPENDED'}
                            </span>
                          </td>
                          <td style={{ padding: '12px' }} data-label="Actions">
                            <div className="action-buttons">
                              {isEditingThisRow ? (
                                <>
                                  <button type="button" className="action-btn action-save" onClick={handleUpdateAccount} disabled={isSubmittingForm}>
                                    <span className="action-btn-icon">💾</span>
                                    <span className="action-btn-text">{isSubmittingForm ? 'Saving…' : 'Save'}</span>
                                  </button>
                                  <button type="button" className="action-btn action-cancel" onClick={resetForm} disabled={isSubmittingForm}>
                                    <span className="action-btn-icon">✖️</span>
                                    <span className="action-btn-text">Cancel</span>
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="action-btn action-edit"
                                    onClick={() => handleEditAccount(account)}
                                    title="Edit User"
                                    disabled={isBusy}
                                  >
                                    <span className="action-btn-icon">✏️</span>
                                    <span className="action-btn-text">Edit</span>
                                  </button>
                                  {isBusy ? (
                                    <InlineSpinner size={16} />
                                  ) : account.is_active ? (
                                    <button
                                      type="button"
                                      className="action-btn action-suspend"
                                      onClick={() => setSuspendTarget(account)}
                                      style={{ cursor: canSuspend(account) ? 'pointer' : 'not-allowed', opacity: canSuspend(account) ? 1 : 0.35 }}
                                      title={
                                        account.id === currentUser?.id
                                          ? 'You cannot suspend your own account'
                                          : (!canSuspend(account) ? 'Cannot suspend the last remaining administrator' : 'Suspend Account')
                                      }
                                      disabled={!canSuspend(account)}
                                    >
                                      <span className="action-btn-icon">🚫</span>
                                      <span className="action-btn-text">Suspend</span>
                                    </button>
                                  ) : (
                                    <button
                                      type="button"
                                      className="action-btn action-reactivate"
                                      onClick={() => handleReactivate(account)}
                                      title="Reactivate Account"
                                    >
                                      <span className="action-btn-icon">✅</span>
                                      <span className="action-btn-text">Reactivate</span>
                                    </button>
                                  )}
                                </>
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
