// src/pages/ProjectsPage.js
import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import Header from '../components/layout/Header';
import MapContainer from '../components/map/MapContainer';
import Button from '../components/common/Button';
import LoadingSpinner from '../components/common/LoadingSpinner';
import ConfirmModal from '../components/common/ConfirmModal';
import { useAuth } from '../context/AuthContext';
import { reverseGeocode, searchAddress } from '../utils/geocoding';
// @jobuntux/psgc's own dist/index.js entry has a packaging bug (relative
// imports without file extensions, invalid under strict ESM resolution --
// webpack refuses it). Its listRegions()/listMuncities() with no argument
// just return these raw JSON arrays untouched anyway, so importing the
// bundled official PSA PSGC data files directly sidesteps the broken entry
// point entirely without losing anything.
import PH_REGIONS from '@jobuntux/psgc/data/2025-2Q/regions.json';
import PH_MUNCITIES from '@jobuntux/psgc/data/2025-2Q/muncities.json';
import './ProjectsPage.css';

// Nominatim (the free reverse-geocoder used on map-pin click) names things
// slightly differently than the official PSGC list the Region/City dropdowns
// are built from -- e.g. "Metro Manila" vs "National Capital Region (NCR)",
// or "Quezon City" vs a PSGC entry that may itself say just "Quezon City" but
// occasionally carries a "City of X" style prefix. An exact string match
// would silently fail to pre-select the right dropdown option, so these
// normalize both sides and allow a substring match either direction.
const normalizeForMatch = (str) => str
  .toLowerCase()
  .replace(/\(.*?\)/g, ' ')
  .replace(/\bcity of\b/g, ' ')
  .replace(/\bmunicipality of\b/g, ' ')
  .replace(/\bcity\b/g, ' ')
  .replace(/[^a-z0-9]/g, '')
  .trim();

const findMatchingRegion = (nominatimRegion) => {
  if (!nominatimRegion) return null;

  // Nominatim commonly reports NCR as "Metro Manila" or "National Capital
  // Region" with no shared substring against the PSGC name otherwise.
  if (/metro\s*manila|ncr|national capital region/i.test(nominatimRegion)) {
    return PH_REGIONS.find(r => r.regCode === '13') || null;
  }

  const target = normalizeForMatch(nominatimRegion);
  if (!target) return null;

  return PH_REGIONS.find((r) => {
    const name = normalizeForMatch(r.regionName);
    return name === target || name.includes(target) || target.includes(name);
  }) || null;
};

const findMatchingCity = (nominatimCity, regCode) => {
  if (!nominatimCity || !regCode) return null;
  const target = normalizeForMatch(nominatimCity);
  if (!target) return null;

  const candidates = PH_MUNCITIES.filter(m => m.regCode === regCode);
  return candidates.find((m) => {
    const name = normalizeForMatch(m.munCityName);
    return name === target || name.includes(target) || target.includes(name);
  }) || null;
};

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000/api';

const ProjectsPage = () => {
  const navigate = useNavigate();
  const { checkIfUserIsAdmin } = useAuth();

  // State Containers
  const [projects, setProjects] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [submitLoading, setSubmitLoading] = useState(false);

  // Form Input Tracking Map
  const [formData, setFormData] = useState({
    name: '',
    region: '',
    city: '',
    street_address: '',
    latitude: '',
    longitude: ''
  });

  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isGeocoding, setIsGeocoding] = useState(false);

  // STREET ADDRESS AUTOSUGGEST STATE
  const [addressSuggestions, setAddressSuggestions] = useState([]);
  const [showAddressSuggestions, setShowAddressSuggestions] = useState(false);
  const addressSearchTimeout = useRef(null);

  // City options cascade from whichever Region is currently selected --
  // PH_MUNCITIES carries its own regCode per entry, so no need to go
  // through provinces to filter it.
  const cityOptions = useMemo(() => {
    const selectedRegion = PH_REGIONS.find(r => r.regionName === formData.region);
    if (!selectedRegion) return [];
    return PH_MUNCITIES
      .filter(m => m.regCode === selectedRegion.regCode)
      .sort((a, b) => a.munCityName.localeCompare(b.munCityName));
  }, [formData.region]);

  // ✅ HELPER METHOD: SILENTLY RENEW EXPIRED BACKEND SECURITY TOKENS
  const refreshSessionToken = useCallback(async () => {
    try {
      const refreshToken = localStorage.getItem('dpwh_rcmed_refresh');
      if (!refreshToken) return null;

      const response = await fetch(`${API_URL}/auth/token/refresh/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refresh: refreshToken })
      });

      if (!response.ok) throw new Error('Refresh token has expired or is invalid.');

      const data = await response.json();
      if (data.access) {
        localStorage.setItem('dpwh_rcmed_token', data.access);
        return data.access;
      }
    } catch (err) {
      console.error('Session expiration. Forcing login redirect:', err);
      localStorage.removeItem('dpwh_rcmed_token');
      localStorage.removeItem('dpwh_rcmed_refresh');
      navigate('/login');
    }
    return null;
  }, [navigate]);

  // ✅ UPDATED: CENTRALIZED NETWORK FETCH HANDLER WITH AUTO-RETRY LOOP
  const fetchProjects = useCallback(async () => {
    let token = localStorage.getItem('dpwh_rcmed_token');
    if (!token) {
      setIsLoading(false);
      navigate('/login');
      return;
    }

    try {
      setIsLoading(true);
      let response = await fetch(`${API_URL}/projects/`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        }
      });

      // If token expired, trigger silent automatic token renewal sequence
      if (response.status === 401) {
        const renewedToken = await refreshSessionToken();
        if (renewedToken) {
          response = await fetch(`${API_URL}/projects/`, {
            method: 'GET',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${renewedToken}`
            }
          });
        }
      }

      if (!response.ok) throw new Error('API server rejected listing fetch operation.');
      const data = await response.json();
      setProjects(data || []);
      setErrorMessage('');
    } catch (err) {
      console.error('Project synchronization error:', err);
      setErrorMessage('Failed to populate infrastructure project profiles.');
    } finally {
      setIsLoading(false);
    }
  }, [navigate, refreshSessionToken]);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects]);

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    setErrorMessage('');
  };

  const handleRegionChange = (e) => {
    const { value } = e.target;
    // Whatever city was picked almost certainly doesn't belong to the newly
    // selected region, so it resets along with it.
    setFormData(prev => ({ ...prev, region: value, city: '' }));
    setErrorMessage('');
  };

  const handleStreetAddressChange = (e) => {
    const { value } = e.target;
    setFormData(prev => ({ ...prev, street_address: value }));
    setErrorMessage('');

    if (addressSearchTimeout.current) clearTimeout(addressSearchTimeout.current);
    // Debounced so a Nominatim lookup only fires once typing pauses, not on
    // every keystroke -- keeps this well within their free-tier usage policy.
    addressSearchTimeout.current = setTimeout(async () => {
      const suggestions = await searchAddress(value, { city: formData.city, region: formData.region });
      setAddressSuggestions(suggestions);
      setShowAddressSuggestions(suggestions.length > 0);
    }, 400);
  };

  const handleSelectAddressSuggestion = (suggestion) => {
    setFormData(prev => ({ ...prev, street_address: suggestion.label }));
    setShowAddressSuggestions(false);
    setAddressSuggestions([]);
  };

  const handleMapSelectionCallback = async (coordinates) => {
    setFormData(prev => ({
      ...prev,
      latitude: coordinates.latitude.toFixed(6),
      longitude: coordinates.longitude.toFixed(6)
    }));
    setErrorMessage('');
    setSuccessMessage('Pin placed. Looking up the address...');
    setIsGeocoding(true);

    const { road, city, region, streetAddress } = await reverseGeocode(coordinates.latitude, coordinates.longitude);

    if (road || city || region) {
      const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD

      // Resolve Nominatim's free-text region/city against the official PSGC
      // dropdown options (see findMatchingRegion/findMatchingCity above) so
      // the Region/City <select>s actually land on the right option instead
      // of just holding a string that matches nothing in the list.
      const matchedRegion = findMatchingRegion(region);
      const matchedCity = matchedRegion ? findMatchingCity(city, matchedRegion.regCode) : null;

      setFormData(prev => ({
        ...prev,
        name: `${road || city} - ${today}`,
        region: matchedRegion ? matchedRegion.regionName : prev.region,
        city: matchedCity ? matchedCity.munCityName : prev.city,
        street_address: streetAddress || prev.street_address,
      }));

      const unmatchedNote = region && !matchedRegion
        ? ' Region/city couldn’t be auto-matched to the dropdown lists -- please pick them manually.'
        : '';
      setSuccessMessage(`Pinned location target: Lat ${coordinates.latitude.toFixed(4)}, Lng ${coordinates.longitude.toFixed(4)}${unmatchedNote}`);
    } else {
      setSuccessMessage(`Pinned location target: Lat ${coordinates.latitude.toFixed(4)}, Lng ${coordinates.longitude.toFixed(4)}. Could not auto-detect an address here -- please fill in the fields manually.`);
    }
    setIsGeocoding(false);
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setErrorMessage('Project Name registration is mandatory.');
      return;
    }

    setSubmitLoading(true);
    setErrorMessage('');
    setSuccessMessage('');

    const parsedLatitude = formData.latitude.trim() !== '' ? parseFloat(formData.latitude) : null;
    const parsedLongitude = formData.longitude.trim() !== '' ? parseFloat(formData.longitude) : null;

    if ((parsedLatitude !== null && isNaN(parsedLatitude)) || (parsedLongitude !== null && isNaN(parsedLongitude))) {
      setErrorMessage('Coordinates must comprise valid floating numeric vectors.');
      setSubmitLoading(false);
      return;
    }

    const payload = {
      name: formData.name.trim(),
      region: formData.region.trim(),
      city: formData.city.trim(),
      street_address: formData.street_address.trim(),
      latitude: parsedLatitude,
      longitude: parsedLongitude
    };

    try {
      let token = localStorage.getItem('dpwh_rcmed_token');
      let response = await fetch(`${API_URL}/projects/`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(payload)
      });

      if (response.status === 401) {
        const renewedToken = await refreshSessionToken();
        if (renewedToken) {
          response = await fetch(`${API_URL}/projects/`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${renewedToken}`
            },
            body: JSON.stringify(payload)
          });
        }
      }

      const result = await response.json();

      if (response.ok) {
        setFormData({ name: '', region: '', city: '', street_address: '', latitude: '', longitude: '' });
        setShowModal(false);
        navigate(`/projects/${result.id}`);
      } else {
        setErrorMessage(result.error || 'Server validation error. Check your inputs.');
      }
    } catch (err) {
      setErrorMessage('Network link error. Check server connectivity.');
    } finally {
      setSubmitLoading(false);
    }
  };

  const [deletingProjectId, setDeletingProjectId] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const handleDeleteProject = (e, projectId, projectName) => {
    e.stopPropagation();
    setDeleteTarget({ id: projectId, name: projectName });
  };

  const handleConfirmDeleteProject = async () => {
    if (!deleteTarget) return;
    const { id: projectId, name: projectName } = deleteTarget;

    setDeletingProjectId(projectId);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      let token = localStorage.getItem('dpwh_rcmed_token');
      let response = await fetch(`${API_URL}/projects/${projectId}/`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (response.status === 401) {
        const renewedToken = await refreshSessionToken();
        if (renewedToken) {
          response = await fetch(`${API_URL}/projects/${projectId}/`, {
            method: 'DELETE',
            headers: { 'Authorization': `Bearer ${renewedToken}` }
          });
        }
      }

      if (response.ok) {
        setProjects(prev => prev.filter(p => p.id !== projectId));
        setSuccessMessage(`Project "${projectName}" deleted.`);
        setDeleteTarget(null);
      } else {
        setErrorMessage('Failed to delete project. Please try again.');
      }
    } catch (err) {
      setErrorMessage('Network error while deleting project.');
    } finally {
      setDeletingProjectId(null);
    }
  };

  if (isLoading) return <LoadingSpinner message="Loading registered project workspace matrix..." />;

  return (
    <div className="projects-workspace-layout">
      <Header />
      
      <main className="projects-container-view">
        <div className="projects-header-deck">
          <div className="deck-title-block">
            <h1>Projects</h1>
          </div>
          <Button variant="primary" size="medium" onClick={() => setShowModal(true)}>
            + New Project
          </Button>
        </div>

        {errorMessage && <div className="banner-alert error-banner">{errorMessage}</div>}
        {successMessage && <div className="banner-alert success-banner">{successMessage}</div>}

        {projects.length === 0 ? (
          <div className="empty-directory-notice">
            No infrastructure projects cataloged yet inside this directory workspace.
          </div>
        ) : (
          <div className="projects-matrix-grid">
            {projects.map((project) => {
              const hasImages = project.media_files && project.media_files.length > 0;
              const displayThumbnail = hasImages ? project.media_files[0].file_path : null;

              const addressParts = [
                project.street_address,
                project.city,
                project.region
              ].map(val => val ? val.trim() : "").filter(Boolean);
              
              const formattedAddress = addressParts.length > 0 ? addressParts.join(', ') : 'No location specified';

              const dateObj = new Date(project.created_at);
              const year = dateObj.getFullYear();
              const month = String(dateObj.getMonth() + 1).padStart(2, '0');
              const day = String(dateObj.getDate()).padStart(2, '0');
              const hours = String(dateObj.getHours()).padStart(2, '0');
              const minutes = String(dateObj.getMinutes()).padStart(2, '0');
              const formattedTimestamp = `${year}-${month}-${day} ${hours}:${minutes}`;

              return (
                <div key={project.id} className="project-summary-card">
                  <div className="card-media-canvas">
                    {displayThumbnail ? (
                      <img src={displayThumbnail} alt={project.name} className="project-thumbnail-img" />
                    ) : (
                      <div className="fallback-folder-wrapper">
                        <span className="yellow-folder-glyph">📁</span>
                      </div>
                    )}
                  </div>

                  <div className="card-body-metadata">
                    <h3 className="project-title-label">{project.name}</h3>
                    
                    <p className="metadata-row address-row">
                      <span className="icon-marker">📍</span> {formattedAddress}
                    </p>
                    
                    <p className="metadata-row coordinate-row">
                      <span className="icon-marker">🧭</span> {project.latitude && project.longitude ? `${parseFloat(project.latitude).toFixed(4)}, ${parseFloat(project.longitude).toFixed(4)}` : 'No Coordinates Attached'}
                    </p>
                    
                    <p className="metadata-row timestamp-row">
                      <span className="icon-marker">🕒</span> {formattedTimestamp}
                    </p>
                    
                    <p className="metadata-row account-row">
                      <span className="icon-marker">👤</span> Created by: <span className="user-email-anchor">{project.user_name || 'Chad Maddela'}</span>
                    </p>
                  </div>

                  <div className="card-footer-actions">
                    <button
                      className="btn-open-project-link"
                      onClick={() => navigate(`/projects/${project.id}`)}
                    >
                      Open Project →
                    </button>
                    {checkIfUserIsAdmin() && (
                      <button
                        className="btn-delete-project-card"
                        onClick={(e) => handleDeleteProject(e, project.id, project.name)}
                        disabled={deletingProjectId === project.id}
                        title="Delete this project"
                      >
                        {deletingProjectId === project.id ? 'Deleting…' : '🗑 Delete'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {showModal && (
          <div className="modal-backdrop-shield">
            <div className="modal-card-surface-panel">
              <div className="modal-title-row">
                <h2>Create New Project</h2>
                <button className="modal-close-dismiss-x" onClick={() => { setShowModal(false); setErrorMessage(''); setSuccessMessage(''); }}>✕</button>
              </div>

              <p className="modal-subtitle-text">Click a location on the map below to auto-fill the name and address, or fill in the details manually.</p>

              <form onSubmit={handleFormSubmit} className="modal-interactive-form">
                <div className="form-group">
                  <label>Project Name *</label>
                  <input
                    type="text"
                    name="name"
                    value={formData.name}
                    onChange={handleInputChange}
                    placeholder="Auto-filled from map pin, or enter one manually"
                    disabled={submitLoading}
                    required
                  />
                </div>

                <div className="form-row-split-inputs">
                  <div className="form-group flex-1">
                    <label>Region</label>
                    <select
                      name="region"
                      value={formData.region}
                      onChange={handleRegionChange}
                      disabled={submitLoading}
                    >
                      <option value="">Select a region</option>
                      {PH_REGIONS.map(r => (
                        <option key={r.regCode} value={r.regionName}>{r.regionName}</option>
                      ))}
                    </select>
                  </div>
                  <div className="form-group flex-1">
                    <label>City</label>
                    <select
                      name="city"
                      value={formData.city}
                      onChange={handleInputChange}
                      disabled={submitLoading || !formData.region}
                    >
                      <option value="">
                        {formData.region ? 'Select a city' : 'Select a region first'}
                      </option>
                      {cityOptions.map(c => (
                        <option key={c.munCityCode} value={c.munCityName}>{c.munCityName}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="form-group address-autosuggest-wrapper">
                  <label>Street Address</label>
                  <input
                    type="text"
                    name="street_address"
                    value={formData.street_address}
                    onChange={handleStreetAddressChange}
                    onFocus={() => setShowAddressSuggestions(addressSuggestions.length > 0)}
                    onBlur={() => setTimeout(() => setShowAddressSuggestions(false), 150)}
                    placeholder="Start typing to search, or enter manually"
                    autoComplete="off"
                    disabled={submitLoading}
                  />
                  {showAddressSuggestions && (
                    <ul className="address-suggestions-list">
                      {addressSuggestions.map(suggestion => (
                        <li
                          key={suggestion.id}
                          // onMouseDown (not onClick) fires before the input's
                          // onBlur closes this list, so the click still lands.
                          onMouseDown={() => handleSelectAddressSuggestion(suggestion)}
                        >
                          {suggestion.label}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="modal-map-containment-frame">
                  <label className="map-embed-label">
                    📌 Pin Location on Map
                    {isGeocoding && <span className="geocoding-status-text"> — looking up address...</span>}
                  </label>
                  <MapContainer damages={[]} onMapClick={handleMapSelectionCallback} allowFullscreen />
                </div>

                <div className="form-row-split-inputs">
                  <div className="form-group flex-1">
                    <label>Latitude (Optional)</label>
                    <input
                      type="text"
                      name="latitude"
                      value={formData.latitude}
                      onChange={handleInputChange}
                      placeholder="Latitude coordinate"
                      disabled={submitLoading}
                    />
                  </div>
                  <div className="form-group flex-1">
                    <label>Longitude (Optional)</label>
                    <input
                      type="text"
                      name="longitude"
                      value={formData.longitude}
                      onChange={handleInputChange}
                      placeholder="Longitude coordinate"
                      disabled={submitLoading}
                    />
                  </div>
                </div>

                <div className="modal-action-buttons-row-footer">
                  <button 
                    type="button" 
                    className="btn-cancel-modal" 
                    onClick={() => { setShowModal(false); setErrorMessage(''); setSuccessMessage(''); }}
                    disabled={submitLoading}
                  >
                    Cancel
                  </button>
                  <Button type="submit" variant="primary" size="medium" disabled={submitLoading}>
                    {submitLoading ? 'Saving Project Record...' : 'Save Project'}
                  </Button>
                </div>
              </form>
            </div>
          </div>
        )}
      </main>

      <ConfirmModal
        isOpen={!!deleteTarget}
        title="Delete Project"
        message={deleteTarget ? `Are you sure you want to delete "${deleteTarget.name}"? This removes all its media and AI detections too.` : ''}
        confirmLabel="Delete"
        onConfirm={handleConfirmDeleteProject}
        onCancel={() => setDeleteTarget(null)}
        isProcessing={deletingProjectId === deleteTarget?.id}
        danger
      />
    </div>
  );
};

export default ProjectsPage;