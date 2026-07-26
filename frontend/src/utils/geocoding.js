// src/utils/geocoding.js
// Reverse geocoding (coordinates -> road/city/region) using OpenStreetMap's
// free Nominatim service. No API key needed -- this project has no ArcGIS
// geocoding key configured, only the anonymous satellite basemap, so
// Nominatim is the only reverse-geocoding option that works out of the box.
// Nominatim's usage policy allows lightweight client-side use like this
// (one lookup per map pin click) without a custom header, identifying the
// caller via the browser's Referer header instead.

const NOMINATIM_REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';

/**
 * Looks up the road, city, region, and a display street address for a
 * pinned coordinate. Returns null fields (never throws) if the lookup
 * fails or the location has no usable address data, so callers can fall
 * back to manual entry without extra error handling.
 */
export const reverseGeocode = async (latitude, longitude) => {
  const empty = { road: null, city: null, region: null, streetAddress: null };

  try {
    const url = `${NOMINATIM_REVERSE_URL}?format=jsonv2&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1`;
    const response = await fetch(url);
    if (!response.ok) return empty;

    const data = await response.json();
    const address = data.address || {};

    const road = address.road || address.pedestrian || address.footway
      || address.cycleway || address.path || address.residential || null;

    const city = address.city || address.town || address.municipality
      || address.county || null;

    const region = address.region || address.state || null;

    const streetAddress = [address.house_number, road, address.suburb || address.village || address.neighbourhood]
      .filter(Boolean)
      .join(' ') || data.display_name || null;

    return { road, city, region, streetAddress };
  } catch (error) {
    console.error('Reverse geocoding lookup failed:', error);
    return empty;
  }
};
