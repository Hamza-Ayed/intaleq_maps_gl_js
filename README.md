# Siro Maps JS SDK (`siro-maps-gl`)

A premium JavaScript/TypeScript SDK for the Siro Map Platform, built on top of MapLibre GL. Optimized for high-performance mapping in Jordan, Syria, and the broader region.

## Features

- **Simplified Geometry**: Use `addSiroMarker`, `addSiroPolyline`, `addSiroPolygon`, and `addSiroCircle` for rapid development.
- **Siro Routing**: Integrated multi-profile routing API.
- **Siro Geocoding**: High-performance place search and reverse geocoding.
- **Branding-Ready**: Built-in Siro branding colors and premium map styles (Obsidian, Light, Satellite).
- **Polyline decoding**: Built-in support for decoding server-side encoded routes.

## Installation

```bash
npm install siro-maps-gl
```

Or via CDN:

```html
<script src="https://unpkg.com/siro-maps-gl/dist/index.js"></script>
```

## Quick Start

### Initialize the Map

```javascript
import { SiroMap } from 'siro-maps-gl';

const map = new SiroMap({
  container: 'map',
  apiKey: 'YOUR_SIRO_API_KEY',
  styleType: 'obsidian'
});

map.on('load', () => {
    // Add a marker
    map.addSiroMarker({
        position: [36.2765, 33.5138], // [lng, lat]
        color: '#0D47A1'
    });
});
```

### Search for Places

```javascript
const results = await map.search('Amman');
console.log(results);
```

### Get a Route

```javascript
const route = await map.getRoute([36.2, 33.5], [36.3, 33.6]);
map.addSiroPolyline({
    id: 'route-line',
    coordinates: route.geometry.coordinates
});
```

## Documentation

For full documentation and API reference, visit the [Siro Documentation](https://map-dashboard.intaleqapp.com/console/documentation).

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
