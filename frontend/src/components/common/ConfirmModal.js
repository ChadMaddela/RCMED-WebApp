// src/components/common/ConfirmModal.js
// Shared confirmation modal -- replaces window.confirm() everywhere in the
// app so confirmations look and behave consistently.
import React from 'react';
import InlineSpinner from './InlineSpinner';
import './ConfirmModal.css';

const ConfirmModal = ({
  isOpen,
  title = 'Are you sure?',
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  onConfirm,
  onCancel,
  isProcessing = false,
  danger = false,
}) => {
  if (!isOpen) return null;

  return (
    <div className="confirm-modal-overlay" onClick={() => !isProcessing && onCancel()}>
      <div className="confirm-modal-box" onClick={(e) => e.stopPropagation()}>
        <h3 className="confirm-modal-title">{title}</h3>
        {message && <p className="confirm-modal-message">{message}</p>}
        <div className="confirm-modal-actions">
          <button
            type="button"
            className="confirm-modal-cancel-btn"
            onClick={onCancel}
            disabled={isProcessing}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={`confirm-modal-confirm-btn ${danger ? 'is-danger' : ''}`}
            onClick={onConfirm}
            disabled={isProcessing}
          >
            {isProcessing ? <InlineSpinner /> : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ConfirmModal;
