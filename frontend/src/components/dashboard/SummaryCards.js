// src/components/dashboard/SummaryCards.js
import React from 'react';
import Card from '../common/Card';
import './SummaryCards.css';

const SummaryCards = ({ stats }) => {
  // Dynamically populates metrics derived from live Django REST framework filters
  const cardData = [
    {
      id: 1,
      title: 'Total Damages',
      value: stats.total || 0,
      icon: '📊',
      color: 'blue'
    },
    {
      id: 2,
      title: 'Severe',
      value: stats.severe || 0,
      icon: '🔴',
      color: 'red'
    },
    {
      id: 3,
      title: 'Moderate',
      value: stats.moderate || 0,
      icon: '🟡',
      color: 'yellow'
    },
    {
      id: 4,
      title: 'Minor',
      value: stats.minor || 0,
      icon: '🟢',
      color: 'green'
    }
  ];

  return (
    <div className="summary-cards-container">
      {cardData.map(card => (
        <div key={card.id} className={`summary-card summary-card-${card.color}`}>
          <div className="summary-card-icon">{card.icon}</div>
          <div className="summary-card-content">
            <h3 className="summary-card-value">{card.value}</h3>
            <p className="summary-card-title">{card.title}</p>
          </div>
        </div>
      ))}
    </div>
  );
};

export default SummaryCards;