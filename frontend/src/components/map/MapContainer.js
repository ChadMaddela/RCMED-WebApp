// src/components/map/MapContainer.js
import React, { useEffect, useRef, useState } from 'react';
import Map from '@arcgis/core/Map';
import MapView from '@arcgis/core/views/MapView';
import Graphic from '@arcgis/core/Graphic';
import Point from '@arcgis/core/geometry/Point';
import SimpleMarkerSymbol from '@arcgis/core/symbols/SimpleMarkerSymbol';
import PopupTemplate from '@arcgis/core/PopupTemplate';
import "@arcgis/core/assets/esri/themes/light/main.css";
import { formatDamageType } from '../../utils/formatters';
import './MapContainer.css';

const MapContainer = ({ damages = [], onMapClick, allowFullscreen = false, allowPrint = false }) => {
  const mapDivRef = useRef(null);
  const viewRef = useRef(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);

  // Esri's MapView watches its container with a ResizeObserver and resizes
  // itself automatically, so toggling the wrapper's size via CSS class here
  // is enough -- no need to reinitialize the view.
  useEffect(() => {
    if (!allowFullscreen || !isFullscreen) return;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape') setIsFullscreen(false);
    };
    document.addEventListener('keydown', handleKeyDown);

    // Prevent the page behind the fullscreen map from scrolling.
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [allowFullscreen, isFullscreen]);

  // Helper function to color-code severity points
  const getSeverityColor = (severity) => {
    switch (severity?.toLowerCase()) {
      case 'severe': return '#dc2626';     // Red
      case 'moderate': return '#d97706';   // Orange
      case 'minor': return '#16a34a';      // Green
      default: return '#6b7280';           // Gray
    }
  };

  // Higher rank = drawn later = ends up on top when pins overlap at (or near)
  // the same coordinates, so the most severe marking is always the visible one.
  const getSeverityRank = (severity) => {
    switch (severity?.toLowerCase()) {
      case 'severe': return 3;
      case 'moderate': return 2;
      case 'minor': return 1;
      default: return 0;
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

    // Ascending severity order: later graphics draw on top, so when multiple
    // damages sit at the same location, the most severe one ends up visible
    // instead of whichever happened to be last in the API response.
    const orderedDamages = [...damages].sort(
      (a, b) => getSeverityRank(a.severity) - getSeverityRank(b.severity)
    );

    orderedDamages.forEach((damage) => {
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

  // Esri's takeScreenshot renders exactly what's on screen right now --
  // basemap, current pan/zoom, and every marker -- into a PNG data URL.
  // That image gets dropped into a blank tab and printed from there, since
  // window.print() on the app itself would try to print the whole page
  // chrome (header, nav, sidebar) around the map, not just the map.
  const handlePrintMap = async () => {
    if (!viewRef.current || isPrinting) return;
    setIsPrinting(true);
    try {
      const screenshot = await viewRef.current.takeScreenshot({ format: 'png' });
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        alert('Please allow pop-ups for this site to print the map.');
        return;
      }
      // The browser's own print header/footer (showing the page's title and
      // its URL -- "about:blank" here, since this window never navigates
      // anywhere real) isn't something a page can override; only the user's
      // own print dialog settings control it ("More settings" > uncheck
      // "Headers and footers"). What a page *can* control is its own
      // content, so the copyright notice below is printed as part of the
      // page itself, not a replacement for that browser-level header/footer.
      const year = new Date().getFullYear();
      printWindow.document.write(`
        <!DOCTYPE html>
        <html>
          <head>
            <title>DPWH RCMED - Map</title>
            <style>
              @page { margin: 12mm; }
              body { margin: 0; font-family: Arial, sans-serif; }
              img { width: 100%; display: block; }
              .print-footer {
                margin-top: 8px;
                text-align: center;
                font-size: 11px;
                color: #6b7280;
              }
            </style>
          </head>
          <body>
            <img src="${screenshot.dataUrl}" alt="Map view" />
            <p class="print-footer">&copy; ${year} DPWH RCMED &mdash; Road Condition Monitoring and Evaluation Dashboard</p>
            <script>
              window.onload = () => {
                window.print();
                window.onafterprint = () => window.close();
              };
            </script>
          </body>
        </html>
      `);
      printWindow.document.close();
    } catch (error) {
      console.error('Failed to capture map for printing:', error);
      alert('Could not prepare the map for printing. Please try again.');
    } finally {
      setIsPrinting(false);
    }
  };

  return (
    <div className={`map-view-wrapper ${isFullscreen ? 'map-view-wrapper--fullscreen' : ''}`}>
      {(allowFullscreen || allowPrint) && (
        <div className="map-toolbar-overlay">
          {allowPrint && (
            <button
              type="button"
              className="map-toolbar-btn"
              onClick={handlePrintMap}
              disabled={isPrinting}
              aria-label="Print current map view"
              title="Print current map view"
            >
              {isPrinting ? '…' : '🖨️ Print Map'}
            </button>
          )}
          {allowFullscreen && (
            <button
              type="button"
              className="map-toolbar-btn"
              onClick={() => setIsFullscreen(!isFullscreen)}
              aria-label={isFullscreen ? 'Exit full screen' : 'Open full screen'}
              title={isFullscreen ? 'Exit full screen' : 'Open full screen'}
            >
              {isFullscreen ? '✕ Exit Full Screen' : '⛶ Full Screen'}
            </button>
          )}
        </div>
      )}
      <div ref={mapDivRef} className="arcgis-live-viewport-pane" />
      <div className="map-instruction-overlay">
        Click anywhere inside boundaries to pin project coordinates automatically.
      </div>
    </div>
  );
};

export default MapContainer;