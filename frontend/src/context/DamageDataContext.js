// src/context/DamageDataContext.js
import React, { createContext, useContext, useState, useEffect, useMemo, useCallback } from 'react';
import { fetchWithAuth } from '../utils/fetchInterceptor';

const DamageDataContext = createContext();

export const useDamageData = () => {
  const context = useContext(DamageDataContext);
  if (!context) {
    throw new Error('useDamageData must be used inside DamageDataProvider');
  }
  return context;
};

const API_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000/api';

export const DamageDataProvider = ({ children }) => {
  const [allDamages, setAllDamages] = useState([]);
  const [isLoadingData, setIsLoadingData] = useState(true);
  
  // Initialized to match the exact structural keys used in your preferred MapPage.js array configuration
  const [activeFilters, setActiveFilters] = useState({
    dateFrom: null,
    dateTo: null,
    damageTypes: ['pothole', 'crack', 'alligator-crack', 'pumping-and-depression'],
    severityLevels: ['severe', 'moderate', 'minor'],
    roadNames: []
  });

  // Fetch full data records from server on mount
  useEffect(() => {
    loadAllDamages();
  }, []); 

  const loadAllDamages = useCallback(async () => {
    try {
      setIsLoadingData(true);

      const response = await fetchWithAuth('/damages/', {
        method: 'GET',
      });

      if (response.status === 401) {
        console.warn('Session expired or token verification failed.');
        return;
      }

      const data = await response.json();
      if (response.ok) {
        setAllDamages(data);
      }
    } catch (error) {
      console.error('Error loading damages from Django API backend:', error);
    } finally {
      setIsLoadingData(false);
    }
  }, []);

  // Local data filtering handles layout mutations instantly with no network reloads
  const filteredDamages = useMemo(() => {
    return allDamages.filter(damage => {
      // 1. Date Range Assessment Node
      if (activeFilters.dateFrom && new Date(damage.reported_date) < new Date(activeFilters.dateFrom)) return false;
      if (activeFilters.dateTo && new Date(damage.reported_date) > new Date(activeFilters.dateTo)) return false;

      // 2. Structural Severity Level Check
      if (activeFilters.severityLevels.length > 0) {
        if (!activeFilters.severityLevels.includes(damage.severity.toLowerCase())) return false;
      }

      // 3. FRONTEND-BACKEND SPLIT BRIDGE MAPPING (Translates pumping-and-depression keys safely)
      if (activeFilters.damageTypes.length > 0) {
        const expandedDatabaseTypes = [];
        
        activeFilters.damageTypes.forEach(type => {
          if (type === 'pumping-and-depression') {
            // Expands the custom UI checkbox selection into separate keys used by your database choices model
            expandedDatabaseTypes.push('pumping');
            expandedDatabaseTypes.push('depression');
          } else {
            expandedDatabaseTypes.push(type);
          }
        });

        if (!expandedDatabaseTypes.includes(damage.damage_type.toLowerCase())) return false;
      }

      // 4. National Route Search Name Check
      if (activeFilters.roadNames.length > 0) {
        if (!activeFilters.roadNames.includes(damage.road_name)) return false;
      }

      return true;
    });
  }, [allDamages, activeFilters]);

  const updateFilters = (newFilters) => {
    setActiveFilters(prev => ({ ...prev, ...newFilters }));
  };

  const clearAllFilters = () => {
    // Empty arrays, not "everything selected" -- the checkboxes in MapPage
    // derive their checked state from these arrays via .includes(), so a
    // full array left every box checked instead of clearing them. Filtering
    // behavior is unchanged either way: filteredDamages only applies each
    // filter when its array is non-empty, so empty also means "show all".
    setActiveFilters({
      dateFrom: null,
      dateTo: null,
      damageTypes: [],
      severityLevels: [],
      roadNames: []
    });
  };

  const getSummaryStats = () => {
    const total = filteredDamages.length;
    const stats = {
      total,
      severe: 0,
      moderate: 0,
      minor: 0,
      byType: {}
    };

    filteredDamages.forEach(damage => {
      const sev = damage.severity.toLowerCase();
      const type = damage.damage_type.toLowerCase(); 
      
      if (stats.hasOwnProperty(sev)) stats[sev]++;
      stats.byType[type] = (stats.byType[type] || 0) + 1;
    });

    return stats;
  };

  const dataValue = {
    allDamages,
    filteredDamages,
    isLoadingData,
    activeFilters,
    updateFilters,
    clearAllFilters,
    getSummaryStats,
    loadAllDamages
  };

  return (
    <DamageDataContext.Provider value={dataValue}>
      {children}
    </DamageDataContext.Provider>
  );
};