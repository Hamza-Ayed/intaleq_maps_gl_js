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
npm install maplibre-gl github:Hamza-Ayed/intaleq_maps_gl_js#v1.0.2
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
// near is [lng, lat]; country accepts an ISO code or a name (JO, SA, jordan...)
const { results } = await map.search('مستشفى الأردن', { near: [35.91, 31.95], country: 'JO' });
console.log(results[0].name, results[0].latitude, results[0].longitude);

const suggestions = await map.autocomplete('مكة', { near: [35.91, 31.95] });
const address = await map.reverse([35.91, 31.95]);
```

### Get a Route

```javascript
import { PolylineUtils } from 'siro-maps-gl';

// [lng, lat] each; profile car | foot | bike
const route = await map.getRoute([35.9106, 31.9539], [35.871, 31.987], 'car');
console.log(route.distance, 'm', route.duration, 's');
map.addSiroPolyline({
    id: 'route-line',
    coordinates: PolylineUtils.decode(route.points) // points is an encoded polyline (precision 1e5)
});
```

The SDK talks to `https://map-saas.intaleqapp.com` (override with the `baseUrl` option). The API key goes in the
`x-api-key` header for API calls, and is added to tile, style and font requests to `*.intaleqapp.com` only.

## Documentation

For full documentation and API reference, visit the [Siro Documentation](https://map-dashbord.intaleqapp.com/console/documentation).

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
