// src/components/dashboard/RecentDamages.js
import React from 'react';
import { formatDate } from '../../utils/formatters';
import './RecentDamages.css';

const RecentDamages = ({ damages = [], onDamageClick }) => {
  if (damages.length === 0) {
    return (
      <div className="recent-damages-empty">
        <p>No recent damages to display</p>
      </div>
    );
  }

  return (
    <div className="recent-damages-list">
      {damages.map(damage => {
        // Fallback checks to handle human-readable display aliases out of Django REST framework
        const displayType = damage.damage_type_display || damage.damage_type || 'Unknown Damage';

        return (
          /* Attached onClick to the card to trigger the fly-to map action */
          <div 
            key={damage.id} 
            className="recent-damage-card"
            onClick={() => onDamageClick && onDamageClick(damage)}
            style={{ cursor: 'pointer' }}
          >
            <img 
              src={damage.image_url} 
              alt={displayType}
              className="damage-thumbnail"
            />
            <div className="damage-details">
              <h4 className="damage-type-title">
                {displayType}
              </h4>
              <p className="damage-location-text">
                {damage.road_name}
              </p>
              <div className="damage-meta">
                <span className={`severity-badge severity-${damage.severity?.toLowerCase()}`}>
                  {damage.severity_display || damage.severity}
                </span>
                <span className="damage-date-text">
                  {formatDate(damage.reported_date)}
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default RecentDamages;