// src/components/reports/ReportFilters.js
// Generic multi-select dropdown (checkboxes + "Select All") used by the
// Reports page for Damage Category and Severity Level. Same interaction
// pattern as the damage-type filter dropdown on the Project Details page.
import React, { useState, useRef, useEffect } from 'react';
import './ReportFilters.css';

const MultiSelectDropdown = ({ label, options, selected, onChange }) => {
  const [isOpen, setIsOpen] = useState(false);
  const wrapperRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const toggleOption = (value) => {
    onChange(selected.includes(value) ? selected.filter(v => v !== value) : [...selected, value]);
  };

  const selectAll = () => onChange(options.map(o => o.value));
  const isAllSelected = options.length > 0 && options.every(o => selected.includes(o.value));

  return (
    <div className="filter-group" ref={wrapperRef}>
      <label className="filter-label">{label}</label>
      <div className="multi-select-dropdown-wrapper">
        <div className="multi-select-dropdown-bar" onClick={() => setIsOpen(prev => !prev)}>
          <div className="multi-select-badges">
            {selected.length === 0 && <span className="multi-select-placeholder">None selected</span>}
            {isAllSelected && <span className="multi-select-chip">All</span>}
            {!isAllSelected && selected.map(val => (
              <span
                key={val}
                className="multi-select-chip"
                onClick={(e) => { e.stopPropagation(); toggleOption(val); }}
              >
                {options.find(o => o.value === val)?.label || val} <strong className="multi-select-chip-x">×</strong>
              </span>
            ))}
          </div>
          <span className="multi-select-arrow">▾</span>
        </div>

        {isOpen && (
          <div className="multi-select-dropdown-menu">
            <div
              className={`multi-select-option select-all-option ${isAllSelected ? 'is-checked' : ''}`}
              onClick={selectAll}
            >
              Select All
            </div>
            {options.map(opt => (
              <label key={opt.value} className="multi-select-option">
                <input
                  type="checkbox"
                  checked={selected.includes(opt.value)}
                  onChange={() => toggleOption(opt.value)}
                />
                {opt.label}
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};

export default MultiSelectDropdown;
