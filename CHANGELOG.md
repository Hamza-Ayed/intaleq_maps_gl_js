## 1.0.2 (2026-12-04)

* Installs straight from GitHub (`npm install github:Hamza-Ayed/intaleq_maps_gl_js#v1.0.2`): the `prepare` script builds `dist/`.

## 1.0.1 (2026-12-04)

* **Fix:** the map style, search and routing used URLs that never existed (`maps.siro.com`, `map-saas.siro.com/v1`),
  so no map or API call worked. They now use `https://map-saas.intaleqapp.com/api` (configurable with `baseUrl`).
* **Fix:** tiles from `tiles.intaleqapp.com` get the key (`transformRequest`); without it the tile gate answers 401
  to browsers for the place layers. The key is never added to third-party URLs.
* API calls send the key in the `x-api-key` header instead of the URL.
* `search()` takes `{ near, country, limit, language }`; new `autocomplete()` and `reverse()`.
* `getRoute()` returns the live response (`distance`, `duration`, encoded `points`, `instructions`, ...).

## 1.0.0

* Initial release of the Siro Maps JS SDK (`siro-maps-gl`).
* Full feature parity with the Flutter SDK.
* Friendly methods for Markers, Polylines, Polygons, and Circles.
* Integrated search and routing API helpers.
* Built-in Siro branding palette.
* Built-in Polyline decoding utility.
