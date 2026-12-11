// The 3D topo map: real terrain, a blue-gray topo base, forecast zones and the computed overlays.
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { HOME, DEM_TILES, TOPO_TILES, TOPO_ATTRIBUTION } from './config.js';
import { $, esc, L, ELEV } from './util.js';
import { registerProtocol, sampleAt, bandOf, DEM_MAX_Z, SLOPE_LEGEND } from './tiles.js';
import { ratingsFor, problemColor } from './avy.js';

const S = { zones: [], day: 'current', layer: 'danger', problem: -1, ver: 0, opacity: 0.5, zone: null, onZone: null };
let map, labels = [], pins = [], tmpPin = null, pickFn = null, clickFn = null, wps = [], routeCoords = [];

const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];

export function initMap(container, { onZone }) {
  S.onZone = onZone;
  registerProtocol(maplibregl, () => S);
  map = new maplibregl.Map({
    container,
    style: {
      version: 8,
      sources: {
        topo: { type: 'raster', tiles: TOPO_TILES, tileSize: 256, maxzoom: 17, attribution: TOPO_ATTRIBUTION },
        dem: { type: 'raster-dem', tiles: [DEM_TILES], encoding: 'terrarium', tileSize: 256, maxzoom: 15 },
        shade: { type: 'raster-dem', tiles: [DEM_TILES], encoding: 'terrarium', tileSize: 256, maxzoom: 15 },
      },
      layers: [
        { id: 'bg', type: 'background', paint: { 'background-color': '#c9d5e0' } },
        // Topo base, desaturated and tinted toward blue-gray
        { id: 'topo', type: 'raster', source: 'topo', paint: { 'raster-saturation': -0.75, 'raster-contrast': 0.05, 'raster-brightness-max': 0.92, 'raster-brightness-min': 0.12, 'raster-hue-rotate': 0 } },
        { id: 'tint', type: 'background', paint: { 'background-color': '#7f9ab4', 'background-opacity': 0.16 } },
        { id: 'hill', type: 'hillshade', source: 'shade', paint: { 'hillshade-shadow-color': '#2c3e50', 'hillshade-highlight-color': '#ffffff', 'hillshade-exaggeration': 0.35 } },
      ],
    },
    center: HOME.center, zoom: HOME.zoom, pitch: HOME.pitch, bearing: HOME.bearing, maxPitch: 80,
    attributionControl: { compact: true },
    trackResize: false, // we handle resizing ourselves (below) to avoid a map-library freeze
  });
  // Resize the map between frames only. MapLibre's built-in resize handling can freeze the map
  // ("Attempting to run(), but is already running") when the box changes size mid-draw.
  let rz = 0;
  const safeResize = () => { if (rz) return; rz = requestAnimationFrame(() => { rz = 0; try { map.resize(); } catch (e) { console.error('Map resize failed', e); } }); };
  const mapRO = new ResizeObserver(safeResize); mapRO.observe(container);
  addEventListener('orientationchange', safeResize);
  window.__avymap = map; // for troubleshooting from the browser console
  map.on('error', (e) => console.error('Map error:', e && e.error ? e.error : e));
  map.on('load', () => {
    map.setTerrain({ source: 'dem', exaggeration: 1.3 });
    map.addSource('avy', { type: 'raster', tiles: [tileUrl()], tileSize: 256, maxzoom: DEM_MAX_Z });
    map.addLayer({ id: 'avy', type: 'raster', source: 'avy', paint: { 'raster-opacity': S.opacity, 'raster-fade-duration': 0 } });
    map.addSource('zones', { type: 'geojson', data: zonesGeo() });
    map.addLayer({ id: 'zones-fill', type: 'fill', source: 'zones', paint: { 'fill-opacity': 0 } });
    map.addLayer({ id: 'zones-line', type: 'line', source: 'zones', paint: { 'line-color': '#14181c', 'line-width': 1.6, 'line-dasharray': [3, 2] } });
    map.addSource('route', { type: 'geojson', data: routeGeo() });
    map.addLayer({ id: 'route-casing', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 7 } });
    map.addLayer({ id: 'route-line', type: 'line', source: 'route', layout: { 'line-join': 'round', 'line-cap': 'round' }, paint: { 'line-color': '#14181c', 'line-width': 3.5 } });
    refreshZones();
  });
  wireControls();
  return map;
}

const tileUrl = () => `avy://${S.layer === 'terrain' ? 'none' : S.layer}/${S.ver}/{z}/{x}/{y}`;
const zonesGeo = () => ({ type: 'FeatureCollection', features: S.zones.map((z) => ({ type: 'Feature', properties: { id: z.id, name: z.name }, geometry: z.geometry })) });

function zoomHint() {
  const el = $('zhint'); if (!el || !map) return;
  el.hidden = !((S.layer === 'problems' || S.layer === 'slope') && map.getZoom() < 12);
}

function redrawTiles() {
  S.ver++;
  const src = map && map.getSource('avy');
  if (src) src.setTiles([tileUrl()]);
  if (map && map.getLayer('avy')) map.setLayoutProperty('avy', 'visibility', S.layer === 'terrain' ? 'none' : 'visible');
  drawLegend(); zoomHint();
}

function refreshZones() {
  if (!map || !map.getSource('zones')) return;
  map.getSource('zones').setData(zonesGeo());
  map.setPaintProperty('zones-line', 'line-width', ['case', ['==', ['get', 'id'], S.zone || ''], 3.5, 1.6]);
  labels.forEach((m) => m.remove());
  labels = S.zones.map((z) => {
    const el = document.createElement('button');
    el.className = 'zl' + (z.id === S.zone ? ' sel' : ''); el.type = 'button'; el.textContent = z.name;
    el.addEventListener('click', () => S.onZone && S.onZone(z.id));
    return new maplibregl.Marker({ element: el }).setLngLat(labelPoint(z.geometry)).addTo(map);
  });
}

// A point inside the zone for its label: the middle of the outline's bounding box, nudged to a vertex if needed.
function labelPoint(g) {
  const ring = g.type === 'MultiPolygon' ? g.coordinates[0][0] : g.coordinates[0];
  let a = [180, 90, -180, -90]; for (const [x, y] of ring) { a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)]; }
  return [(a[0] + a[2]) / 2, (a[1] + a[3]) / 2];
}

export function zonesBounds(zones) {
  let a = [180, 90, -180, -90];
  for (const z of zones) { const polys = z.geometry.type === 'MultiPolygon' ? z.geometry.coordinates : [z.geometry.coordinates]; for (const p of polys) for (const [x, y] of p[0]) a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)]; }
  return [[a[0], a[1]], [a[2], a[3]]];
}

export function setZones(zones) { S.zones = zones; refreshZones(); redrawTiles(); }
export function setDay(day) { S.day = day; redrawTiles(); }
export function setSelected(id, fly) {
  S.zone = id; refreshZones();
  const z = S.zones.find((x) => x.id === id);
  if (fly && z && map) map.fitBounds(zonesBounds([z]), { padding: 60, pitch: map.getPitch(), bearing: map.getBearing(), duration: 900 });
}
export function goHome() { if (!map) return; if (S.zones.length) map.fitBounds(zonesBounds(S.zones), { padding: 50, pitch: HOME.pitch, bearing: 0, duration: 900 }); else map.flyTo({ ...HOME }); }
export function getMap() { return map; }

function drawLegend() {
  const zone = S.zones.find((z) => z.id === S.zone) || S.zones[0];
  const probs = (zone && zone.forecast && zone.forecast.problems) || [];
  $('pfil').hidden = S.layer !== 'problems';
  $('pfil').innerHTML = '<option value="-1">All of today\'s problems</option>' + probs.map((p, i) => `<option value="${i}"${i === S.problem ? ' selected' : ''}>${esc(p.name)}</option>`).join('');
  $('layName').textContent = '· ' + { danger: 'Danger', problems: 'Problem terrain', slope: 'Slope angle', terrain: 'Terrain' }[S.layer];
  $('mleg').innerHTML = S.layer === 'danger' ? L.slice(1, 5).map((l) => `<div><i style="background:${l.c}"></i>${l.n} ${l.name}</div>`).join('') + '<div class="w">Colored by elevation band</div>'
    : S.layer === 'problems' ? (probs.length ? probs.map((p, i) => `<div class="w"><i style="background:${problemColor(p.name, i)}"></i>${esc(p.name)}</div>`).join('') + '<div class="w">Slopes 30°+ on each problem\'s aspects and elevations. Striped where problems overlap.</div>' : '<div class="w">No avalanche problems listed for this zone.</div>')
    : S.layer === 'slope' ? SLOPE_LEGEND.map(([c, t]) => `<div><i style="background:${c}"></i>${t}</div>`).join('') : '<div class="w">Topo base with shaded relief</div>';
}
export function refreshLegend() { drawLegend(); }

function compass() {
  const b = map.getBearing(), face = ((b % 360) + 360) % 360;
  $('dial').setAttribute('transform', `rotate(${(-b).toFixed(2)} 50 50)`);
  $('hdg').textContent = `${DIRS[Math.round(face / 22.5) % 16]} · ${Math.round(face) % 360}°`;
}

function wireControls() {
  $('ticks').innerHTML = Array.from({ length: 36 }, (_, i) => { if (i % 9 === 0) return ''; const a = (i * 10 * Math.PI) / 180, r0 = i % 3 === 0 ? 36 : 39; return `<line x1="${(50 + r0 * Math.sin(a)).toFixed(2)}" y1="${(50 - r0 * Math.cos(a)).toFixed(2)}" x2="${(50 + 42 * Math.sin(a)).toFixed(2)}" y2="${(50 - 42 * Math.cos(a)).toFixed(2)}" stroke="${i % 3 === 0 ? '#8d98a2' : '#4a545d'}" stroke-width="${i % 3 === 0 ? 1.6 : 1}"/>`; }).join('');
  map.on('rotate', compass); map.on('load', compass); map.on('zoomend', zoomHint);
  $('zhint').addEventListener('click', () => map.easeTo({ zoom: 12.5, duration: 700 }));
  $('comp').addEventListener('click', () => map.easeTo({ bearing: 0, duration: 500 }));
  $('zin').addEventListener('click', () => map.zoomIn());
  $('zout').addEventListener('click', () => map.zoomOut());
  $('rl').addEventListener('click', () => map.easeTo({ bearing: map.getBearing() - 45, duration: 400 }));
  $('rr').addEventListener('click', () => map.easeTo({ bearing: map.getBearing() + 45, duration: 400 }));
  $('zreset').addEventListener('click', goHome);
  document.querySelectorAll('[data-m]').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('[data-m]').forEach((x) => x.setAttribute('aria-pressed', x === b));
    map.easeTo({ pitch: b.dataset.m === '2d' ? 0 : 55, duration: 600 });
  }));
  document.querySelectorAll('[data-l]').forEach((b) => b.addEventListener('click', () => {
    S.layer = b.dataset.l; document.querySelectorAll('[data-l]').forEach((x) => x.setAttribute('aria-pressed', x === b)); redrawTiles();
  }));
  $('pfil').addEventListener('change', (e) => { S.problem = +e.target.value; redrawTiles(); });
  $('opac').addEventListener('input', (e) => { S.opacity = +e.target.value; if (map.getLayer('avy')) map.setPaintProperty('avy', 'raster-opacity', S.opacity); });
  const setLay = (open) => { $('laybtn').setAttribute('aria-expanded', open); $('laybody').hidden = !open; };
  setLay(!matchMedia('(max-width: 700px)').matches);
  $('laybtn').addEventListener('click', () => setLay($('laybtn').getAttribute('aria-expanded') !== 'true'));

  // Trackpad. Each gesture is locked to ONE action when it starts, so a zoom never turns into a rotate halfway through:
  // - two-finger scroll up/down or pinch: zoom (MapLibre's own handler)
  // - two-finger swipe left/right (or Shift + scroll): rotate
  // - Safari two-finger twist: rotate, only if the twist clearly beats the pinch
  const box = map.getCanvasContainer();
  let wMode = null, wLast = 0, wDX = 0, wDY = 0;
  box.addEventListener('wheel', (e) => {
    if (e.ctrlKey) { wMode = 'zoom'; wLast = e.timeStamp; return; } // pinch on Mac arrives as ctrl + wheel
    if (e.timeStamp - wLast > 250) { wMode = null; wDX = 0; wDY = 0; } // a new gesture
    wLast = e.timeStamp;
    if (!wMode) {
      if (e.shiftKey) wMode = 'rotate';
      else {
        wDX += Math.abs(e.deltaX); wDY += Math.abs(e.deltaY);
        if (wDX + wDY < 4) { e.preventDefault(); e.stopPropagation(); return; } // wait for a clear direction
        wMode = wDX > wDY * 1.5 ? 'rotate' : 'zoom';
      }
    }
    if (wMode === 'rotate') { e.preventDefault(); e.stopPropagation(); map.setBearing(map.getBearing() + (e.shiftKey ? e.deltaY || e.deltaX : e.deltaX) * 0.25); }
  }, { capture: true, passive: false });
  // Safari on a Mac sends its own pinch/twist "gesture" events. We do the zoom (and twist-rotate) ourselves from them,
  // and ignore Safari's duplicate pinch-as-wheel events while a gesture is going, so pinch always works exactly once.
  if (!navigator.maxTouchPoints && 'GestureEvent' in window) {
    let g = null;
    const around = (e) => { const r = box.getBoundingClientRect(); return map.unproject([e.clientX - r.left, e.clientY - r.top]); };
    box.addEventListener('wheel', (e) => { if (g && e.ctrlKey) { e.preventDefault(); e.stopImmediatePropagation(); } }, { capture: true, passive: false });
    box.addEventListener('gesturestart', (e) => { e.preventDefault(); map.stop(); g = { r0: e.rotation, last: e.rotation, s: e.scale || 1, z0: map.getZoom(), mode: null }; });
    box.addEventListener('gesturechange', (e) => {
      e.preventDefault(); if (!g) return;
      const scale = e.scale || 1;
      if (!g.mode) {
        const turn = Math.abs(e.rotation - g.r0), pinch = Math.abs(Math.log(scale));
        if (turn > 12 && turn > pinch * 120) g.mode = 'rotate';
        else if (pinch > 0.03) { g.mode = 'zoom'; g.s = scale; g.z0 = map.getZoom(); }
        g.last = e.rotation;
        return;
      }
      if (g.mode === 'rotate') { map.setBearing(map.getBearing() - (e.rotation - g.last)); g.last = e.rotation; return; }
      let at = null; try { at = around(e); } catch (err) { /* off the map */ }
      const z = Math.max(map.getMinZoom(), Math.min(map.getMaxZoom(), g.z0 + Math.log2(scale / g.s)));
      at ? map.zoomTo(z, { around: at, duration: 0 }) : map.setZoom(z);
    });
    box.addEventListener('gestureend', (e) => { e.preventDefault(); setTimeout(() => { g = null; }, 120); });
  }

  // Hover / tap readout
  let pending = null, busy = false;
  const read = async (ll) => {
    if (busy) { pending = ll; return; } busy = true;
    try {
      const q = await sampleAt(ll.lng, ll.lat), band = bandOf(q.ft);
      const hit = map.queryRenderedFeatures(map.project(ll), { layers: ['zones-fill'] })[0];
      const zone = hit && S.zones.find((z) => z.id === String(hit.properties.id));
      let html = `<b>${Math.round(q.ft).toLocaleString()} ft</b> · ${q.slope}° · ${q.asp}-facing`;
      if (zone) { const r = ratingsFor(zone, S.day)[band]; html += `<br>${esc(zone.name)} · ${ELEV[band].toLowerCase()} · <span style="background:${L[r].c};color:${L[r].t};padding:1px 6px;border-radius:4px;font-weight:600">${r} ${L[r].name}</span>`; }
      else html += '<br><span style="color:#9aa6b1">Outside forecast zones</span>';
      $('mread').innerHTML = html;
    } catch (e) { /* tile not loaded yet */ }
    busy = false; if (pending) { const p = pending; pending = null; read(p); }
  };
  map.on('mousemove', (e) => read(e.lngLat));
  map.on('click', async (e) => {
    read(e.lngLat);
    if (clickFn && !pickFn) { clickFn(e.lngLat); return; }
    if (pickFn) { const fn = pickFn; try { const q = await sampleAt(e.lngLat.lng, e.lngLat.lat); const z = zoneAt(e.lngLat.lng, e.lngLat.lat); fn({ lng: e.lngLat.lng, lat: e.lngLat.lat, ...q, zone: z }); } catch (err) { fn({ lng: e.lngLat.lng, lat: e.lngLat.lat, ft: null, slope: null, asp: null, zone: zoneAt(e.lngLat.lng, e.lngLat.lat) }); } return; }
    const hit = map.queryRenderedFeatures(e.point, { layers: ['zones-fill'] })[0];
    if (hit && S.onZone && String(hit.properties.id) !== S.zone) S.onZone(String(hit.properties.id));
  });
}

// ---------- Used by the Observations page ----------
export function moveMap(slot) { const mb = $('mapbox'); if (slot && mb.parentNode !== slot) { slot.appendChild(mb); if (map) requestAnimationFrame(() => { try { map.resize(); } catch (e) {} }); } }

// Which forecast zone contains a point (ray casting on the zone outlines).
function inRing(x, y, ring) { let ins = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins; } return ins; }
export function zoneAt(lng, lat) {
  for (const z of S.zones) {
    const polys = z.geometry.type === 'MultiPolygon' ? z.geometry.coordinates : [z.geometry.coordinates];
    for (const p of polys) if (inRing(lng, lat, p[0]) && !p.slice(1).some((h) => inRing(lng, lat, h))) return z;
  }
  return null;
}

function pinEl(color, label, tmp) {
  const el = document.createElement('button'); el.type = 'button'; el.className = 'opin' + (tmp ? ' tmp' : '');
  el.style.setProperty('--c', color); el.setAttribute('aria-label', label); el.title = label; el.innerHTML = '<i></i>';
  return el;
}
// list: [{lat, lon, color, label, onClick}]
export function setPins(list) {
  pins.forEach((m) => m.remove()); pins = [];
  if (!map) return;
  pins = list.map((p) => { const el = pinEl(p.color, p.label); el.addEventListener('click', (e) => { e.stopPropagation(); p.onClick && p.onClick(); }); return new maplibregl.Marker({ element: el, anchor: 'bottom' }).setLngLat([p.lon, p.lat]).addTo(map); });
}
export function setTempPin(p) { if (tmpPin) { tmpPin.remove(); tmpPin = null; } if (p && map) tmpPin = new maplibregl.Marker({ element: pinEl('#14181c', 'Your new pin', true), anchor: 'bottom' }).setLngLat([p.lng, p.lat]).addTo(map); }
export function setPickHandler(fn) { pickFn = fn; $('mapbox').classList.toggle('picking', !!fn); if (fn) $('mread').innerHTML = '<b>Click the map to place your pin.</b> Pan and zoom first if you need to.'; }

// ---------- Used by Plan a trip ----------
const routeGeo = () => ({ type: 'FeatureCollection', features: routeCoords.length > 1 ? [{ type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: routeCoords } }] : [] });
export function setClickHandler(fn) { clickFn = fn; $('mapbox').classList.toggle('picking', !!fn); }
export function setRoute(points) {
  routeCoords = points.map((p) => [p.lng, p.lat]);
  if (map && map.getSource('route')) map.getSource('route').setData(routeGeo());
  wps.forEach((m) => m.remove()); wps = [];
  if (!map) return;
  wps = points.map((p, i) => { const el = document.createElement('div'); el.className = 'wp'; el.textContent = i === 0 ? 'S' : i === points.length - 1 ? 'E' : String(i + 1); return new maplibregl.Marker({ element: el }).setLngLat([p.lng, p.lat]).addTo(map); });
}
