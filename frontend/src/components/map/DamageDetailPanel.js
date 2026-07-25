// src/components/map/DamageDetailPanel.js
import React from 'react';
import { formatDate, formatDamageType, formatKmPost, formatCoordinates } from '../../utils/formatters';
import Button from '../common/Button';
import './DamageDetailPanel.css';

const DamageDetailPanel = ({ damage, onClose }) => {
  if (!damage) {
    return (
      <div className="damage-detail-panel">
        <div className="detail-panel-empty">
          <p>Select a damage marker on the map to view details</p>
        </div>
      </div>
    );
  }

  return (
    <div className="damage-detail-panel">
      <div className="detail-panel-header">
        <h3>Damage Details</h3>
        {onClose && (
          <button className="close-button" onClick={onClose}>✕</button>
        )}
      </div>

      <div className="detail-panel-content">
        {/* Image */}
        <div className="detail-image-container">
          <img 
            src={damage.imageUrl} 
            alt={formatDamageType(damage.type)}
            className="detail-image"
          />
        </div>

        {/* Details */}
        <div className="detail-info-section">
          <div className="info-row">
            <span className="info-label">Type:</span>
            <span className="info-value">{formatDamageType(damage.type)}</span>
          </div>

          <div className="info-row">
            <span className="info-label">Severity:</span>
            <span className={`severity-badge severity-${damage.severity}`}>
              {damage.severity}
            </span>
          </div>

          <div className="info-row">
            <span className="info-label">Road:</span>
            <span className="info-value">{damage.roadName}</span>
          </div>

          <div className="info-row">
            <span className="info-label">KM Post:</span>
            <span className="info-value">{formatKmPost(damage.location.kmPost)}</span>
          </div>

          <div className="info-row">
            <span className="info-label">Coordinates:</span>
            <span className="info-value">
              {formatCoordinates(damage.location.lat, damage.location.lng)}
            </span>
          </div>

          <div className="info-row">
            <span className="info-label">Reported:</span>
            <span className="info-value">{formatDate(damage.reportedDate, 'time')}</span>
          </div>

          {damage.description && (
            <div className="info-row-full">
              <span className="info-label">Description:</span>
              <p className="info-description">{damage.description}</p>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="detail-actions">
          <Button variant="primary" size="small" fullWidth>
            View Full Report
          </Button>
        </div>
      </div>
    </div>
  );
};

export default DamageDetailPanel;