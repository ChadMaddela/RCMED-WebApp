// src/components/dashboard/SeverityBars.js
import React from 'react';
import { formatPercentage } from '../../utils/formatters';
import './SeverityBars.css';

const SeverityBars = ({ stats }) => {
  const { total, severe, moderate, minor } = stats;

  const severityData = [
    {
      label: 'Severe',
      value: severe,
      percentage: total > 0 ? (severe / total) * 100 : 0,
      color: 'severe',
    },
    {
      label: 'Moderate',
      value: moderate,
      percentage: total > 0 ? (moderate / total) * 100 : 0,
      color: 'moderate',
    },
    {
      label: 'Minor',
      value: minor,
      percentage: total > 0 ? (minor / total) * 100 : 0,
      color: 'minor',
    },
  ];

  return (
    <div className="severity-bars-container">
      <h3 className="severity-bars-title">Damage by Severity</h3>
      
      {severityData.map((item, index) => (
        <div key={index} className="severity-bar-row">
          <div className="bar-label-row">
            <span className="bar-label-text">{item.label}</span>
            <span className="bar-value-text">{item.value}</span>
          </div>
          <div className="progress-bar-container">
            <div 
              className={`progress-bar-fill progress-${item.color}`}
              style={{ width: `${item.percentage}%` }}
            >
              {item.percentage > 10 && (
                <span className="progress-percentage">
                  {formatPercentage(item.value, total, 0)}
                </span>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
};

export default SeverityBars;