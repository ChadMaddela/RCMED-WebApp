// src/utils/geocoding.js
// Reverse geocoding (coordinates -> road/city/region) using OpenStreetMap's
// free Nominatim service. No API key needed -- this project has no ArcGIS
// geocoding key configured, only the anonymous satellite basemap, so
// Nominatim is the only reverse-geocoding option that works out of the box.
// Nominatim's usage policy allows lightweight client-side use like this
// (one lookup per map pin click) without a custom header, identifying the
// caller via the browser's Referer header instead.

const NOMINATIM_REVERSE_URL = 'https://nominatim.openstreetmap.org/reverse';
const NOMINATIM_SEARCH_URL = 'https://nominatim.openstreetmap.org/search';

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

/**
 * Forward geocoding / address autosuggest -- same free Nominatim service as
 * reverseGeocode above, no API key needed. Restricted to the Philippines
 * (countrycodes=ph) since that's the only relevant scope for this app, and
 * biased toward whatever city/region context is already picked in the form
 * so short queries like "Rizal" resolve to nearby results instead of
 * anywhere in the country. Returns [] (never throws) on failure or an
 * empty/too-short query, so callers can treat "no suggestions" uniformly.
 */
export const searchAddress = async (query, { city = '', region = '' } = {}) => {
  const trimmed = query.trim();
  if (trimmed.length < 3) return [];

  try {
    const contextual = [trimmed, city, region, 'Philippines'].filter(Boolean).join(', ');
    const url = `${NOMINATIM_SEARCH_URL}?format=jsonv2&q=${encodeURIComponent(contextual)}&countrycodes=ph&limit=5&addressdetails=1`;
    const response = await fetch(url);
    if (!response.ok) return [];

    const results = await response.json();
    return results.map((result) => ({
      id: result.place_id,
      label: result.display_name,
    }));
  } catch (error) {
    console.error('Address search failed:', error);
    return [];
  }
};
