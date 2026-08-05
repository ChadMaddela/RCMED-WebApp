// src/components/common/PasswordToggleIcon.js
// Plain eye vs. eye-with-a-slash-through-it, so the two states are visually
// unambiguous -- the previous emoji pair (👁️ / 👁️‍🗨️) looked like two
// unrelated icons rather than an on/off toggle.
import React from 'react';

const PasswordToggleIcon = ({ visible }) => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8Z" />
    <circle cx="12" cy="12" r="3" />
    {!visible && <line x1="2" y1="2" x2="22" y2="22" />}
  </svg>
);

export default PasswordToggleIcon;
