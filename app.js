// Yer İzi Planlayıcı - statik istemci tarafı
// satellite.js + Leaflet ile uydu yer izi ve geçiş tahminleri

const map = L.map("map", { worldCopyJump: true }).setView([20, 30], 2);
L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
  attribution: "© OpenStreetMap", maxZoom: 19
}).addTo(map);

const layers = {
  track: L.layerGroup().addTo(map),
  sat: L.layerGroup().addTo(map),
  gs: L.layerGroup().addTo(map),
  footprint: L.layerGroup().addTo(map),
};

let currentTle = null;
let satrec = null;
let liveTimer = null;

const $ = (id) => document.getElementById(id);

// ---------- URL parametreleri ----------
function readUrlParams() {
  const p = new URLSearchParams(location.search);
  if (p.has("sats")) $("sat-id").value = p.get("sats").split(",")[0];
  if (p.has("gs")) {
    const [lat, lon, alt] = p.get("gs").split(",");
    if (lat) $("gs-lat").value = lat;
    if (lon) $("gs-lon").value = lon;
    if (alt) $("gs-alt").value = alt;
  }
  if (p.has("date")) $("date").value = p.get("date");
  else $("date").value = new Date().toISOString().slice(0, 10);
}

function writeUrlParams() {
  const p = new URLSearchParams();
  p.set("sats", $("sat-id").value);
  p.set("gs", `${$("gs-lat").value},${$("gs-lon").value},${$("gs-alt").value}`);
  p.set("date", $("date").value);
  history.replaceState(null, "", "?" + p.toString());
}

// ---------- TLE indirme ----------
async function fetchTle(noradId) {
  const url = `https://celestrak.org/NORAD/elements/gp.php?CATNR=${noradId}&FORMAT=TLE`;
  const res = await fetch(url);
  if (!res.ok) throw new Error("CelesTrak hatası: " + res.status);
  const text = (await res.text()).trim();
  if (!text || text.toLowerCase().includes("no gp data")) {
    throw new Error("Bu NORAD ID için TLE bulunamadı");
  }
  const lines = text.split(/\r?\n/);
  return { name: lines[0].trim(), line1: lines[1], line2: lines[2] };
}

// ---------- Yörünge / yer izi ----------
function propagate(date) {
  const pv = satellite.propagate(satrec, date);
  if (!pv.position) return null;
  const gmst = satellite.gstime(date);
  const geo = satellite.eciToGeodetic(pv.position, gmst);
  return {
    lat: satellite.degreesLat(geo.latitude),
    lon: satellite.degreesLong(geo.longitude),
    altKm: geo.height,
    eci: pv.position,
  };
}

function drawGroundTrack(centerDate) {
  layers.track.clearLayers();
  const periodMin = (2 * Math.PI) / satrec.no;
  const stepSec = 20;
  const totalSec = periodMin * 60 * 1.5;
  const segments = [[]];
  for (let t = -totalSec / 2; t <= totalSec / 2; t += stepSec) {
    const d = new Date(centerDate.getTime() + t * 1000);
    const p = propagate(d);
    if (!p) continue;
    const last = segments[segments.length - 1];
    if (last.length && Math.abs(last[last.length - 1][1] - p.lon) > 180) {
      segments.push([]);
    }
    segments[segments.length - 1].push([p.lat, p.lon]);
  }
  for (const seg of segments) {
    if (seg.length > 1) L.polyline(seg, { color: "#3b82f6", weight: 2, opacity: 0.85 }).addTo(layers.track);
  }
}

function drawSatellite(date) {
  layers.sat.clearLayers();
  const p = propagate(date);
  if (!p) return;
  const icon = L.divIcon({
    className: "sat-icon",
    html: '<div style="font-size:24px;line-height:24px;">🛰️</div>',
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
  L.marker([p.lat, p.lon], { icon })
    .bindTooltip(`Yükseklik: ${p.altKm.toFixed(0)} km`, { permanent: false })
    .addTo(layers.sat);

  const earthR = 6371;
  const r = earthR * Math.acos(earthR / (earthR + p.altKm));
  L.circle([p.lat, p.lon], { radius: r * 1000, color: "#3b82f6", fill: false, opacity: 0.4, dashArray: "4,4" })
    .addTo(layers.sat);
}

function drawGroundStation() {
  layers.gs.clearLayers();
  layers.footprint.clearLayers();
  const lat = parseFloat($("gs-lat").value);
  const lon = parseFloat($("gs-lon").value);
  if (Number.isNaN(lat) || Number.isNaN(lon)) return;
  const icon = L.divIcon({
    className: "gs-icon",
    html: '<div style="font-size:18px;">📡</div>',
    iconSize: [18, 18], iconAnchor: [9, 9],
  });
  L.marker([lat, lon], { icon }).bindTooltip("Yer İstasyonu").addTo(layers.gs);
}

// ---------- Geçiş tahmini ----------
function predictPasses(dateStr) {
  const lat = parseFloat($("gs-lat").value);
  const lon = parseFloat($("gs-lon").value);
  const alt = parseFloat($("gs-alt").value) / 1000;
  if ([lat, lon, alt].some(Number.isNaN)) return [];

  const observer = {
    longitude: satellite.degreesToRadians(lon),
    latitude: satellite.degreesToRadians(lat),
    height: alt,
  };

  const start = new Date(dateStr + "T00:00:00Z");
  const end = new Date(start.getTime() + 24 * 3600 * 1000);
  const stepSec = 30;
  const passes = [];
  let inPass = false;
  let passStart = null;
  let passMaxEl = -90;
  let passMaxTime = null;

  for (let t = start.getTime(); t <= end.getTime(); t += stepSec * 1000) {
    const d = new Date(t);
    const pv = satellite.propagate(satrec, d);
    if (!pv.position) continue;
    const gmst = satellite.gstime(d);
    const ecf = satellite.eciToEcf(pv.position, gmst);
    const look = satellite.ecfToLookAngles(observer, ecf);
    const elDeg = satellite.radiansToDegrees(look.elevation);

    if (elDeg > 0 && !inPass) {
      inPass = true; passStart = d; passMaxEl = elDeg; passMaxTime = d;
    } else if (elDeg > 0 && inPass) {
      if (elDeg > passMaxEl) { passMaxEl = elDeg; passMaxTime = d; }
    } else if (elDeg <= 0 && inPass) {
      passes.push({
        aos: passStart, los: d,
        maxEl: passMaxEl, maxTime: passMaxTime,
        durationSec: (d - passStart) / 1000,
      });
      inPass = false;
    }
  }
  return passes;
}

function renderPasses(passes) {
  const box = $("passes");
  $("pass-count").textContent = passes.length ? `(${passes.length})` : "(0)";
  if (!passes.length) {
    box.innerHTML = '<div class="muted">Bu tarih için bu yer istasyonundan görünür geçiş yok.</div>';
    return;
  }
  const fmt = (d) => d.toISOString().slice(11, 19);
  box.innerHTML = passes.map(p => `
    <div class="pass">
      <div class="time">AOS ${fmt(p.aos)} → LOS ${fmt(p.los)}</div>
      <div class="meta">Maks elevasyon: ${p.maxEl.toFixed(1)}° · Süre: ${(p.durationSec / 60).toFixed(1)} dk</div>
    </div>
  `).join("");
}

// ---------- Akış ----------
async function loadAndRender() {
  const id = $("sat-id").value.trim();
  if (!id) return;
  $("sat-name").textContent = "Yükleniyor...";
  try {
    currentTle = await fetchTle(id);
    satrec = satellite.twoline2satrec(currentTle.line1, currentTle.line2);
    $("sat-name").textContent = currentTle.name;
    refresh();
  } catch (e) {
    $("sat-name").textContent = "Hata: " + e.message;
  }
}

function refresh() {
  if (!satrec) return;
  writeUrlParams();
  const dateStr = $("date").value;
  const center = new Date(dateStr + "T12:00:00Z");

  drawGroundTrack(center);
  drawGroundStation();
  drawSatellite(new Date());

  const passes = predictPasses(dateStr);
  renderPasses(passes);

  if (liveTimer) clearInterval(liveTimer);
  liveTimer = setInterval(() => drawSatellite(new Date()), 5000);
}

// ---------- Event'ler ----------
$("load-btn").addEventListener("click", loadAndRender);
$("apply-btn").addEventListener("click", refresh);
$("share-btn").addEventListener("click", () => {
  writeUrlParams();
  navigator.clipboard.writeText(location.href).then(() => {
    $("share-btn").textContent = "✅ Kopyalandı";
    setTimeout(() => ($("share-btn").textContent = "🔗 Bağlantıyı kopyala"), 1500);
  });
});

readUrlParams();
loadAndRender();
