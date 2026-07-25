// src/pages/DashboardPage.js
import React, { useEffect } from 'react';
import Header from '../components/layout/Header';
import Button from '../components/common/Button';
import MapContainer from '../components/map/MapContainer'; // Re-integrated the map canvas engine component
import { useDamageData } from '../context/DamageDataContext';
import { formatDamageType } from '../utils/formatters';
import './DashboardPage.css';

const DashboardPage = () => {
  const { filteredDamages, activeFilters, updateFilters, getSummaryStats, loadAllDamages } = useDamageData();

  // Refetch on every visit -- the context only fetches once at app mount, so
  // without this, damages uploaded/processed elsewhere stay stale until a
  // full browser refresh.
  useEffect(() => {
    loadAllDamages();
  }, [loadAllDamages]);

  const handleSeverityToggle = (level) => {
    const currentSeverities = activeFilters.severityLevels;
    const newSeverities = currentSeverities.includes(level)
      ? currentSeverities.filter(s => s !== level)
      : [...currentSeverities, level];
    
    updateFilters({ severityLevels: newSeverities });
  };

  // Pull calculations using your unified context summary matrix helper block
  const stats = getSummaryStats();

  return (
    <div className="page-layout">
      <Header />
      
      <div className="page-content">
        <div className="dashboard-container">
          
          {/* Top Row: Welcome Header & Quick Action Payload Dispatch Controls */}
          <div className="dashboard-header-row">
            <div className="header-left-title-block">
              <h1 className="dashboard-main-title">Dashboard</h1>
              <p className="dashboard-main-subtitle">
                Overview of road damage reports and statistics for Project RCMED
              </p>
            </div>
            <div className="header-right-action-block">
              <Button 
                variant="primary" 
                size="medium"
                onClick={() => window.print()} // Fallback quick print/export handler
                className="quick-export-action-btn"
              >
                📥 Quick Export
              </Button>
            </div>
          </div>

          {/* 📊 RESTORED TOP METRIC CARD SYSTEM COMPONENT COUNTERS */}
          <div className="stats-cards-grid">
            <div className="kpi-metric-card total-counter-card">
              <div className="kpi-card-icon">📊</div>
              <div className="kpi-card-data-info">
                <h3 className="kpi-card-numerical-value">{stats.total}</h3>
                <p className="kpi-card-label-string">Total System Plots</p>
              </div>
            </div>

            <div className="kpi-metric-card severe-counter-card">
              <div className="kpi-card-icon">🔴</div>
              <div className="kpi-card-data-info">
                <h3 className="kpi-card-numerical-value">{stats.severe}</h3>
                <p className="kpi-card-label-string">Severe</p>
              </div>
            </div>

            <div className="kpi-metric-card moderate-counter-card">
              <div className="kpi-card-icon">🟠</div>
              <div className="kpi-card-data-info">
                <h3 className="kpi-card-numerical-value">{stats.moderate}</h3>
                <p className="kpi-card-label-string">Moderate</p>
              </div>
            </div>

            <div className="kpi-metric-card minor-counter-card">
              <div className="kpi-card-icon">🟢</div>
              <div className="kpi-card-data-info">
                <h3 className="kpi-card-numerical-value">{stats.minor}</h3>
                <p className="kpi-card-label-string">Minor</p>
              </div>
            </div>
          </div>

          {/* Core Multi-Panel Workspace Workspace Segment Split */}
          <div className="dashboard-workspace-grid">
            
            {/* PANEL A: RECENT REPORTED ANOMALIES LISTING */}
            <div className="dashboard-card recent-damages-panel">
              <h2 className="dashboard-card-title">Recent Reported Damages</h2>
              <div className="panel-content-body flex-center-empty">
                {filteredDamages.length === 0 ? (
                  <p className="empty-placeholder-text">No recent damages to display</p>
                ) : (
                  <div className="dashboard-live-list-feed-container" style={{ width: '100%' }}>
                    {filteredDamages.slice(0, 4).map((damage) => (
                      <div key={damage.id} className="live-feed-row-item" style={{ display: 'flex', justifyContent: 'space-between', padding: '12px 0', borderBottom: '1px solid #f3f4f6', alignItems: 'center', gap: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                          {damage.image_url && (
                            <img
                              src={damage.image_url}
                              alt={formatDamageType(damage.damage_type)}
                              style={{ width: '48px', height: '48px', objectFit: 'cover', borderRadius: '8px', flexShrink: 0 }}
                            />
                          )}
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
                            <strong style={{ fontSize: '14px', color: '#1f2937' }}>{formatDamageType(damage.damage_type)}</strong>
                            <span style={{ fontSize: '12px', color: '#9ca3af', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{damage.road_name || 'National Highway'}</span>
                          </div>
                        </div>
                        <span className={`badge-pill-severity font-bold text-uppercase ${damage.severity?.toLowerCase()}`} style={{ fontSize: '11px', padding: '3px 8px', borderRadius: '12px', background: damage.severity?.toLowerCase() === 'severe' ? '#fee2e2' : damage.severity?.toLowerCase() === 'moderate' ? '#fef3c7' : '#d1fae5', color: damage.severity?.toLowerCase() === 'severe' ? '#dc2626' : damage.severity?.toLowerCase() === 'moderate' ? '#b45309' : '#15803d', flexShrink: 0 }}>
                          {damage.severity}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* PANEL B: DAMAGE DISTRIBUTION INTERACTIVE MAP CANVAS */}
            <div className="dashboard-card map-distribution-panel">
              <h2 className="dashboard-card-title">Damage Distribution Map</h2>
              
              <div className="panel-content-body">
                {/* Checkbox Interactive Multi-select filter options row */}
                <div className="dashboard-map-filters">
                  <span className="filter-label-prompt">Filter by Severity:</span>
                  <div className="filter-checkboxes-row-wrapper">
                    {['severe', 'moderate', 'minor'].map((level) => (
                      <label key={level} className="dashboard-checkbox-label">
                        <input
                          type="checkbox"
                          checked={activeFilters.severityLevels.includes(level)}
                          onChange={() => handleSeverityToggle(level)}
                          className="dashboard-checkbox-node"
                        />
                        <span className={`severity-dot dot-${level}`}></span>
                        <span className="severity-text-label">{level}</span>
                      </label>
                    ))}
                  </div>
                </div>

                {/* 🗺️ RESTORED FULL LIVE MAP CORE CANVAS CONTAINER LAYER */}
                <div className="dashboard-mini-map-viewport-wrapper">
                  <MapContainer damages={filteredDamages} />
                </div>

                {/* Inline Counter Statistics Subgrid Overlay */}
                <div className="severity-breakdown-card">
                  <h3 className="breakdown-section-heading">Damage by Severity Breakdown</h3>
                  <div className="breakdown-metrics-list">
                    <div className="breakdown-metric-row">
                      <div className="metric-left-label">
                        <span className="severity-dot dot-severe"></span>
                        <span>Severe</span>
                      </div>
                      <strong className="metric-badge-count count-severe">{stats.severe}</strong>
                    </div>
                    
                    <div className="breakdown-metric-row">
                      <div className="metric-left-label">
                        <span className="severity-dot dot-moderate"></span>
                        <span>Moderate</span>
                      </div>
                      <strong className="metric-badge-count count-moderate">{stats.moderate}</strong>
                    </div>

                    <div className="breakdown-metric-row">
                      <div className="metric-left-label">
                        <span className="severity-dot dot-minor"></span>
                        <span>Minor</span>
                      </div>
                      <strong className="metric-badge-count count-minor">{stats.minor}</strong>
                    </div>
                  </div>
                </div>

              </div>
            </div>

          </div>

        </div>
      </div>
    </div>
  );
};

export default DashboardPage;