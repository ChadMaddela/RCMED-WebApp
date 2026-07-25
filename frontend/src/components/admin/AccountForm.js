// src/components/admin/AccountForm.js
import React from 'react';

export const AccountForm = ({ formData, onChange, onSubmit, isEditing }) => {
  return (
    <form className="account-form" onSubmit={onSubmit}>
      <h3>{isEditing ? 'Update Account Settings' : 'Provision New System Account'}</h3>
      
      {/* 1. Split Full Name into distinct pieces to satisfy Django CustomUser requirements */}
      <div className="form-row-split" style={{ display: 'flex', gap: '10px', marginBottom: '10px' }}>
        <input 
          name="firstName"
          value={formData.firstName || ''} 
          onChange={onChange} 
          placeholder="First Name" 
          required 
          style={{ flex: 1 }}
        />
        <input 
          name="lastName"
          value={formData.lastName || ''} 
          onChange={onChange} 
          placeholder="Last Name" 
          required 
          style={{ flex: 1 }}
        />
      </div>

      {/* 2. Standard Aligned Email Component */}
      <input 
        name="email"
        type="email"
        value={formData.email || ''} 
        onChange={onChange} 
        placeholder="Email Address (e.g., engineer@dpwh.gov.ph)" 
        required 
        style={{ width: '100%', marginBottom: '10px', display: 'block' }}
      />

      {/* 3. Unique System Username Identifier Field */}
      <input 
        name="username"
        value={formData.username || ''} 
        onChange={onChange} 
        placeholder="System Username (alphanumeric, e.g., juan_dpwh)" 
        required 
        disabled={isEditing} // Usernames are typically read-only key values after initialization
        style={{ width: '100%', marginBottom: '10px', display: 'block' }}
      />

      {/* 4. Password Security Input Group - Enforced exclusively during fresh registrations */}
      {!isEditing && (
        <input 
          name="password"
          type="password"
          value={formData.password || ''} 
          onChange={onChange} 
          placeholder="Temporary Secure Password (min 8 chars)" 
          required 
          style={{ width: '100%', marginBottom: '10px', display: 'block' }}
        />
      )}

      {/* 5. Role Assignment Control Node Dropdown Selector */}
      <div className="form-group" style={{ marginBottom: '15px' }}>
        <label htmlFor="role" style={{ display: 'block', marginBottom: '5px', fontSize: '14px', fontWeight: 'bold' }}>
          Access Permissions Level Role:
        </label>
        <select
          id="role"
          name="role"
          value={formData.role || 'user'}
          onChange={onChange}
          style={{ width: '100%', padding: '8px', borderRadius: '4px', border: '1px solid #ccc' }}
        >
          <option value="user">Regular User (DPWH Inspector)</option>
          <option value="admin">Administrator (System Manager)</option>
        </select>
      </div>

      <button type="submit" className="btn-submit" style={{ width: '100%', padding: '10px' }}>
        {isEditing ? 'Save Profile Changes' : 'Register Account'}
      </button>
    </form>
  );
};