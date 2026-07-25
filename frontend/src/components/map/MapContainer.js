// src/components/map/MapContainer.js
import React, { useEffect, useRef } from 'react';
import Map from '@arcgis/core/Map';
import MapView from '@arcgis/core/views/MapView';
import Graphic from '@arcgis/core/Graphic';
import Point from '@arcgis/core/geometry/Point';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol';
import PopupTemplate from '@arcgis/core/PopupTemplate';
import "@arcgis/core/assets/esri/themes/light/main.css";
import { formatDamageType } from '../../utils/formatters';
import './MapContainer.css';

const MapContainer = ({ damages = [], onMapClick }) => {
  const mapDivRef = useRef(null);
  const viewRef = useRef(null);

  // Helper function to color-code severity points
  const getSeverityColor = (severity) => {
    switch (severity?.toLowerCase()) {
      case 'severe': return '#dc2626';     // Red
      case 'moderate': return '#d97706';   // Orange
      case 'minor': return '#16a34a';      // Green
      default: return '#6b7280';           // Gray
    }
  };

  // 1. Initialize core ArcGIS view canvas environment
  useEffect(() => {
    if (!mapDivRef.current) return;

    const map = new Map({
      basemap: 'satellite' // High-resolution DPWH satellite tracking layer standard
    });

    const view = new MapView({
      container: mapDivRef.current,
      map: map,
      center: [120.9842, 14.5995], // Luneta Park (KM 0 Base Coordinate) [cite: 70]
      zoom: 12,
      popup: {
        includeDefaultActions: false // drops the built-in "Zoom to" popup action
      }
    });

    // 2. Wire up crosshair tracking map-click coordinate hook handlers
    view.on("click", (event) => {
      if (!onMapClick || !event.mapPoint) return;
      
      onMapClick({
        latitude: parseFloat(event.mapPoint.latitude.toFixed(5)),
        longitude: parseFloat(event.mapPoint.longitude.toFixed(5))
      });
    });

    viewRef.current = view;

    return () => {
      if (viewRef.current) {
        viewRef.current.destroy();
      }
    };
  }, [onMapClick]);

  // 3. Render and update dataset layer markers dynamically
  useEffect(() => {
    if (!viewRef.current) return;

    // Clear existing vector pins from layer cache before loading fresh sets
    viewRef.current.graphics.removeAll();

    damages.forEach((damage) => {
      // Coerce string fields back to floats safely to prevent vector rendering drops
      const lat = parseFloat(damage.latitude);
      const lng = parseFloat(damage.longitude);

      if (isNaN(lat) || isNaN(lng)) return;

      const geometryPoint = new Point({
        longitude: lng,
        latitude: lat
      });

      const markerSymbol = new SimpleMarkerSymbol({
        color: getSeverityColor(damage.severity),
        size: '12px',
        outline: {
          color: '#ffffff',
          width: 2
        }
      });

      // damage_type_display covers non-detection pins (e.g. the plain project-location
      // marker on the Project Details map), which have no real damage_type at all.
      const displayType = damage.damage_type_display || formatDamageType(damage.damage_type);

      // Construct a premium descriptive info card popup module
      const template = new PopupTemplate({
        title: displayType,
        content: `
          <div style="font-family: inherit; font-size: 13px;">
            <div style="font-size: 13px; font-weight: 600; color: #4b5563; margin: -6px 0 10px;">${damage.road_name || 'N/A'}</div>
            ${damage.image_url ? `<img src="${damage.image_url}" alt="${displayType}" style="width: 100%; border-radius: 6px; margin-bottom: 10px;" />` : ''}
            <b>Kilometer Marker:</b> KM ${damage.km_post || '0'}<br/>
            <b>Severity Class:</b> <span style="text-transform: uppercase; font-weight: bold;">${damage.severity}</span>
          </div>
        `
      });

      const graphicMarker = new Graphic({
        geometry: geometryPoint,
        symbol: markerSymbol,
        attributes: damage,
        popupTemplate: template
      });

      viewRef.current.graphics.add(graphicMarker);
    });
  }, [damages]);

  return (
    <div className="map-view-wrapper">
      <div ref={mapDivRef} className="arcgis-live-viewport-pane" />
      <div className="map-instruction-overlay">
        Click anywhere inside boundaries to pin project coordinates automatically.
      </div>
    </div>
  );
};

export default MapContainer;