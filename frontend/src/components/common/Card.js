// src/components/common/Card.js
import React from 'react';
import './Card.css';

const Card = ({ 
  children, 
  title, 
  subtitle,
  className = '',
  onClick,
  hoverable = false
}) => {
  const cardClasses = `
    card 
    ${hoverable ? 'card-hoverable' : ''} 
    ${onClick ? 'card-clickable' : ''} 
    ${className}
  `.trim();

  return (
    <div className={cardClasses} onClick={onClick}>
      {(title || subtitle) && (
        <div className="card-header">
          {title && <h3 className="card-title">{title}</h3>}
          {subtitle && <p className="card-subtitle">{subtitle}</p>}
        </div>
      )}
      <div className="card-body">
        {children}
      </div>
    </div>
  );
};

export default Card;