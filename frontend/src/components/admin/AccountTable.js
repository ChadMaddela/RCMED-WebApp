// src/components/admin/AccountTable.js
import React from 'react';
import './AccountTable.css';

const AccountTable = ({ accounts = [], onEdit, onDelete }) => {
  return (
    <div className="table-container">
      <table className="account-table">
        <thead>
          <tr>
            <th>Full Name</th>
            <th>Username</th>
            <th>Email Address</th>
            <th>Access Role</th>
            <th>Actions</th>
          </tr>
        </thead>
        <tbody>
          {accounts.length === 0 ? (
            <tr>
              <td colSpan="5" style={{ textAlign: 'center', padding: '20px', color: '#6b7280' }}>
                No database account profiles returned from server.
              </td>
            </tr>
          ) : (
            accounts.map((account) => {
              // Maps human-readable access descriptions dynamically based on database roles
              const displayRole = account.role === 'admin' ? '🔴 Administrator' : '🟢 Regular User';
              
              // Resolves standard read-only full_name method mapping from our views.py views 
              const displayName = account.full_name || `${account.first_name || ''} ${account.last_name || ''}`.strip() || 'User Profile';

              return (
                <tr key={account.id}>
                  <td style={{ fontWeight: '500' }}>{displayName}</td>
                  <td style={{ fontFamily: 'monospace', color: '#374151' }}>{account.username}</td>
                  <td>{account.email}</td>
                  <td>
                    <span className={`role-badge role-${account.role}`}>
                      {displayRole}
                    </span>
                  </td>
                  <td>
                    <button 
                      onClick={() => onEdit && onEdit(account)} 
                      className="btn-edit"
                      style={{ marginRight: '8px', padding: '4px 8px', cursor: 'pointer' }}
                    >
                      Edit
                    </button>
                    <button 
                      onClick={() => onDelete && onDelete(account.id)} 
                      className="btn-delete"
                      style={{ padding: '4px 8px', color: '#dc2626', cursor: 'pointer' }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
};

export default AccountTable;