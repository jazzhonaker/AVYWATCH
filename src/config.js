// AVYWATCH settings. Change these to point the site at a different avalanche center or region.

// Region shown on the site: every avalanche.org forecast zone in this state.
export const REGION_STATE = 'OR';
export const REGION_NAME = 'Oregon';
// Used only if the statewide list can't be loaded.
export const CENTER_IDS = ['COAA', 'NWAC', 'WAC', 'SOAIX'];
export const CENTER_ID = 'COAA';
export const CENTER_NAME = 'Central Oregon Avalanche Center';
export const OFFICIAL_URL = 'https://www.avalanche.org';

// Elevation bands used to color the map by danger (feet).
// Above treeline starts at `above`, near treeline at `near`; below that is below treeline.
// TODO before launch: confirm these with each avalanche center (Mt Hood and the Wallowas differ from the Central Cascades).
export const TREELINE_FT = { default: { near: 5500, above: 6500 } };

// Where the map opens.
export const HOME = { center: [-120.5, 44.3], zoom: 6.3, pitch: 45, bearing: 0 };

// Mountain weather points (National Weather Service point forecasts).
export const WX_POINTS = [
  { id: 'hood', name: 'Mt. Hood', lat: 45.331, lon: -121.711 },
  { id: 'santiam', name: 'Santiam Pass', lat: 44.425, lon: -121.857 },
  { id: 'sisters', name: 'Three Sisters', lat: 44.10, lon: -121.75 },
  { id: 'bachelor', name: 'Mt. Bachelor', lat: 43.99, lon: -121.68 },
  { id: 'wallowas', name: 'Wallowas', lat: 45.25, lon: -117.30 },
  { id: 'elkhorns', name: 'Elkhorns', lat: 44.82, lon: -118.08 },
  { id: 'ashland', name: 'Mt. Ashland', lat: 42.08, lon: -122.71 },
];

// Map tiles. Elevation comes from the free AWS Terrain Tiles (terrarium encoding).
export const DEM_TILES = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
export const TOPO_TILES = ['https://a.tile.opentopomap.org/{z}/{x}/{y}.png', 'https://b.tile.opentopomap.org/{z}/{x}/{y}.png', 'https://c.tile.opentopomap.org/{z}/{x}/{y}.png'];
export const TOPO_ATTRIBUTION = 'Map data © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, SRTM · Map style © <a href="https://opentopomap.org">OpenTopoMap</a> (CC-BY-SA) · Elevation: AWS Terrain Tiles';

// Pages that are switched on. The others arrive in later phases.
export const FEATURES = { plan: false, observations: false, community: false, profile: false };
