// ─── CONFIGURATION ────────────────────────────────────────────────────────
const CONFIG = {
  showMarkers: true, // show markers at each stop
  numberedMarkers: true, // use numbered markers (requires showMarkers: true)
}

// Each stop is an object with:
//   location      → "City Name, State" (geocoded) or [lat, lng] (used directly)
//   title         → (optional) shown in popup heading instead of location
//   link          → (optional) URL — makes the popup heading a clickable link
//   color         → (optional) hex color for the marker (default: "#3b82f6")
//   details       → (optional) array of strings rendered in the popup
//   detailsFormat → (optional) "paragraphs" | "ordered" | "unordered"  (default: "paragraphs")
const STOPS = [
  {
    location: 'Los Angeles, CA',
    title: 'Hollywood',
    link: 'https://www.discoverlosangeles.com',
    color: '#f59e0b',
    detailsFormat: 'paragraphs',
    details: ['Start of the journey', 'Walk the famous Hollywood Walk of Fame'],
  },
  {
    location: [36.1699, -115.1398],
    title: 'Las Vegas, NV',
    link: 'https://www.visitlasvegas.com',
    color: '#8b5cf6',
    detailsFormat: 'unordered',
    details: ['The Entertainment Capital of the World', 'Visit the Strip', 'Try your luck at the casinos'],
  },
  {
    location: 'Grand Canyon Village, AZ',
    link: 'https://www.nps.gov/grca/index.htm',
    color: '#ef4444',
    detailsFormat: 'ordered',
    details: ['Arrive at the South Rim', 'Hike the Bright Angel Trail', 'Watch the sunset from Mather Point'],
  },
  { location: 'Denver, CO', title: 'Mile High City', color: '#10b981' },
  { location: 'Tulsa, OK', title: 'You are on Tulsa time', color: '#10b981' },
  {
    location: 'Chicago, IL',
    title: 'The Windy City',
    link: 'https://www.choosechicago.com',
    color: '#3b82f6',
    detailsFormat: 'unordered',
    details: ['Final destination', "Don't miss deep dish pizza", 'Walk along the Riverwalk'],
  },
]
// ─────────────────────────────────────────────────────────────────────────

const map = L.map('map')

L.tileLayer('https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png', {
  attribution:
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
  subdomains: 'abcd',
  maxZoom: 19,
}).addTo(map)

function showError(message) {
  const banner = document.createElement('div')
  banner.className = 'error-banner'
  banner.textContent = message
  document.querySelector('.map-container').insertAdjacentElement('afterend', banner)
}

function hideLoading() {
  document.getElementById('loading').classList.add('loading-overlay--hidden')
}

async function geocode(cityName) {
  const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(cityName)}&format=json&limit=1`
  const response = await fetch(url, {
    headers: { 'Accept-Language': 'en' },
  })
  if (!response.ok) throw new Error(`Geocoding request failed for "${cityName}"`)
  const results = await response.json()
  if (!results.length) throw new Error(`Could not find "${cityName}"`)
  return [parseFloat(results[0].lat), parseFloat(results[0].lon)]
}

function resolveStop(stop) {
  const { location, title, link, color, details, detailsFormat } = stop
  const meta = {
    title,
    link,
    color,
    details,
    detailsFormat,
    location: Array.isArray(location) ? `[${location[0]}, ${location[1]}]` : location,
  }
  if (Array.isArray(location)) return Promise.resolve({ coords: location, ...meta })
  return geocode(location).then((coords) => ({ coords, ...meta }))
}

function renderDetails(details, format) {
  if (!details || !details.length) return ''
  switch (format) {
    case 'ordered':
      return `<ol>${details.map((d) => `<li>${d}</li>`).join('')}</ol>`
    case 'unordered':
      return `<ul>${details.map((d) => `<li>${d}</li>`).join('')}</ul>`
    default: // paragraphs
      return details.map((d) => `<p>${d}</p>`).join('')
  }
}

function haversineDistance([lat1, lon1], [lat2, lon2]) {
  const R = 3958.8 // miles
  const toRad = (d) => (d * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))
}

function populateHeader(resolved) {
  const count = resolved.length
  const totalMiles = resolved.reduce((sum, stop, i) => {
    if (i === 0) return 0
    return sum + haversineDistance(resolved[i - 1].coords, stop.coords)
  }, 0)

  // Badge
  const badge = document.getElementById('route-badge')
  document.getElementById('route-badge-stops').textContent = `${count} stop${count !== 1 ? 's' : ''}`
  document.getElementById('route-badge-miles').textContent = `~${Math.round(totalMiles).toLocaleString()} miles`
  badge.classList.remove('route-badge--hidden')

  // Decoration dots
  const stopsEl = document.getElementById('route-decoration-stops')
  resolved.forEach((_, i) => {
    const dot = document.createElement('div')
    dot.className =
      'route-decoration__stop' +
      (i === 0 ? ' route-decoration__stop--first' : '') +
      (i === count - 1 ? ' route-decoration__stop--last' : '')
    stopsEl.appendChild(dot)
  })
}

function makeMarkerIcon(number, color) {
  const bg = color || '#3b82f6'
  const html = `
    <div class="marker-icon" style="background:${bg};border-color:color-mix(in srgb,${bg} 70%,#000);">
      <span class="marker-icon__number">${number}</span>
    </div>`
  return L.divIcon({ html, className: '', iconSize: [32, 32], iconAnchor: [16, 32], popupAnchor: [0, -34] })
}

async function buildRoute() {
  const resolved = await Promise.all(STOPS.map(resolveStop))
  const coords = resolved.map((s) => s.coords)

  // Shadow layer drawn first, underneath
  L.polyline(coords, {
    color: '#1e3a5f',
    weight: 9,
    opacity: 0.15,
  }).addTo(map)

  // Main route line
  const polyline = L.polyline(coords, {
    color: '#3b82f6',
    weight: 5,
    opacity: 0.9,
  }).addTo(map)

  // Add markers
  if (CONFIG.showMarkers) {
    resolved.forEach(({ coords }, i) => {
      const isStart = i === 0
      const isEnd = i === resolved.length - 1
      const number = i + 1

      const { title, location, link, color, details, detailsFormat } = resolved[i]
      const marker = CONFIG.numberedMarkers ? L.marker(coords, { icon: makeMarkerIcon(number, color) }) : L.marker(coords)

      const headingText = title || location
      const headingHtml = link ? `<a href="${link}" target="_blank" rel="noopener">${headingText}</a>` : headingText
      const detailsHtml = renderDetails(details, detailsFormat)
      const popupHtml = `
        <div class="popup-card" style="--marker-color:${color || '#3b82f6'}">
          <div class="popup-card__title">${headingHtml}</div>
          ${detailsHtml ? `<div class="popup-card__details">${detailsHtml}</div>` : ''}
        </div>`

      marker.bindPopup(popupHtml, { maxWidth: 260 }).addTo(map)
    })
  }

  // Fit map to route
  map.fitBounds(polyline.getBounds(), { padding: [40, 40] })
  populateHeader(resolved)
  hideLoading()
}

buildRoute().catch((err) => {
  hideLoading()
  showError(`Error: ${err.message}`)
  console.error(err)
})
