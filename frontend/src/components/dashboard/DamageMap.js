import React, { useEffect } from 'react';
import { MapContainer, TileLayer, CircleMarker, Tooltip, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

// Logic for the "Fly to Location" feature
const FlyToLocation = ({ center }) => {
  const map = useMap();
  useEffect(() => {
    if (center && center[0] && center[1]) {
      map.flyTo(center, 18, { duration: 1.5 });
    }
  }, [center, map]);
  return null;
};

const DamageMap = ({ damages = [], selectedLocation }) => {
  const defaultPosition = [14.5995, 120.9842]; // Luneta Park coordinates baseline

  // Helper function to match severity to colors
  const getSeverityColor = (severity) => {
    switch (severity?.toLowerCase()) {
      case 'severe': return '#dc2626';   // Red
      case 'moderate': return '#d97706'; // Yellow/Orange
      case 'minor': return '#16a34a';    // Green
      default: return '#6b7280';         // Gray
    }
  };

  return (
    <div style={{ height: '100%', width: '100%' }}>
      <MapContainer 
        center={defaultPosition} 
        zoom={12} 
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        
        <FlyToLocation center={selectedLocation} />

        {damages.map((damage) => {
          // Parse string decimals coming out of Django DB safely into floats for Leaflet engine
          const lat = parseFloat(damage.latitude);
          const lng = parseFloat(damage.longitude);
          const displayType = damage.damage_type_display || damage.damage_type || 'DAMAGE';

          // Skip rendering seamlessly if data coordinates happen to be invalid or empty
          if (isNaN(lat) || isNaN(lng)) return null;

          return (
            <CircleMarker
              key={damage.id}
              center={[lat, lng]}
              pathOptions={{
                fillColor: getSeverityColor(damage.severity),
                color: '#ffffff', // White border
                weight: 2,
                opacity: 1,
                fillOpacity: 0.8
              }}
              radius={10}
            >
              {/* Tooltip shows on hover */}
              <Tooltip direction="top" offset={[0, -10]} opacity={1}>
                <div className="map-hover-preview" style={{ minWidth: '150px' }}>
                  <strong style={{ display: 'block', marginBottom: '5px', textTransform: 'uppercase' }}>
                    {displayType}
                  </strong>
                  {damage.image_url && (
                    <img 
                      src={damage.image_url} 
                      alt={displayType} 
                      style={{ width: '150px', height: '112px', objectFit: 'cover', borderRadius: '4px', display: 'block' }} 
                    />
                  )}
                  <p style={{ margin: '5px 0 0', fontSize: '12px', color: '#374151' }}>
                    {damage.road_name} {damage.km_post ? `(KM ${damage.km_post})` : ''}
                  </p>
                </div>
              </Tooltip>
            </CircleMarker>
          );
        })}
      </MapContainer>
    </div>
  );
};

export default DamageMap;