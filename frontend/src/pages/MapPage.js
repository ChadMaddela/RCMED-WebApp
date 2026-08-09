// src/pages/MapPage.js
import React, { useEffect } from 'react';
import Header from '../components/layout/Header';
import MapContainer from '../components/map/MapContainer';
import LoadingSpinner from '../components/common/LoadingSpinner';
import { useDamageData } from '../context/DamageDataContext';
import './MapPage.css';

const MapPage = () => {
  const {
    filteredDamages,
    isLoadingData,
    activeFilters,
    updateFilters,
    clearAllFilters,
    loadAllDamages
  } = useDamageData();

  // Refetch on every visit -- the context only fetches once at app mount, so
  // without this, damages uploaded/processed elsewhere stay stale until a
  // full browser refresh.
  useEffect(() => {
    loadAllDamages();
  }, [loadAllDamages]);

  const availableTypes = [
    { key: 'pothole', label: 'Pothole' },
    { key: 'crack', label: 'Crack' },
    { key: 'alligator-crack', label: 'Alligator Cracks' },
    { key: 'pumping-and-depression', label: 'Pumping and Depression' }
  ];

  const handleTypeToggle = (typeKey) => {
    const currentTypes = activeFilters.damageTypes;
    const newTypes = currentTypes.includes(typeKey)
      ? currentTypes.filter(t => t !== typeKey)
      : [...currentTypes, typeKey];
    
    updateFilters({ damageTypes: newTypes });
  };

  const handleSeverityToggle = (severityKey) => {
    const currentSeverities = activeFilters.severityLevels;
    const newSeverities = currentSeverities.includes(severityKey)
      ? currentSeverities.filter(s => s !== severityKey)
      : [...currentSeverities, severityKey];
    
    updateFilters({ severityLevels: newSeverities });
  };

  if (isLoadingData) {
    return (
      <div className="page-layout">
        <Header />
        <div className="page-content flex-center-spinner">
          <LoadingSpinner size="large" message="Initializing ArcGIS Map Engine layers..." />
        </div>
      </div>
    );
  }

  return (
    <div className="page-layout layout-map-view-frame">
      <Header />
      
      <div className="map-page-body">
        
        {/* Left Control Sidebar Layer */}
        {/* SCREENSHOT 4 RESOLUTION: Heading successfully updated and targeted for mobile centering */}
        <aside className="map-sidebar">
          <div className="sidebar-text-header">
            <h2 className="map-sidebar-title">Analytics</h2>
            <p className="map-sidebar-subtitle">Filter live indicators across national infrastructure networks.</p>
            <div className="total-plots-badge">
              📊 Total Plots Visible: <strong>{filteredDamages.length}</strong>
            </div>
          </div>

          <hr className="sidebar-divider" />

          {/* Filter Group: Severity Level Checks */}
          <div className="filter-block">
            <h4 className="filter-group-heading">Severity Level</h4>
            <div className="responsive-filter-group-container">
              {['severe', 'moderate', 'minor'].map((level) => (
                <label key={level} className="checkbox-filter-label">
                  <input
                    type="checkbox"
                    checked={activeFilters.severityLevels.includes(level)}
                    onChange={() => handleSeverityToggle(level)}
                    className="checkbox-input-node"
                  />
                  <span className={`dot dot-${level}`}></span>
                  <span className="checkbox-text-string">{level}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Filter Group: AI Anomaly Damage Type Categories */}
          <div className="filter-block">
            <h4 className="filter-group-heading">Damage Category</h4>
            <div className="responsive-filter-group-container">
              {availableTypes.map((type) => (
                <label key={type.key} className="checkbox-filter-label">
                  <input
                    type="checkbox"
                    checked={activeFilters.damageTypes.includes(type.key)}
                    onChange={() => handleTypeToggle(type.key)}
                    className="checkbox-input-node"
                  />
                  <span className="checkbox-text-string">{type.label}</span>
                </label>
              ))}
            </div>
          </div>

          {/* Reset Actions Button */}
          <button type="button" onClick={clearAllFilters} className="reset-filters-btn">
            Clear All Active Filters
          </button>
        </aside>

        {/* Right Canvas Area Viewport */}
        {/* SCREENSHOT 3 RESOLUTION: Styled wrapper automatically snaps maps full width on mobile viewports */}
        <main className="map-viewport-area">
          <MapContainer damages={filteredDamages} allowPrint />
        </main>

      </div>
    </div>
  );
};

export default MapPage;