// src/components/common/InlineSpinner.js
// Small inline spinner for busy buttons -- distinct from LoadingSpinner,
// which is meant for full-section/page loading states with its own padding.
import React from 'react';
import './InlineSpinner.css';

const InlineSpinner = ({ size = 14 }) => (
  <span
    className="inline-spinner"
    style={{ width: size, height: size }}
    aria-label="Loading"
    role="status"
  />
);

export default InlineSpinner;
