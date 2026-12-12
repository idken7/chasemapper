const { loadScript } = require('./helpers/loadScript');

// cesium-map.js's IIFE only *declares* functions at load time (no top-level
// calls into Cesium/jQuery/the map) - it loads cleanly with no extra stubs.
// The functions under test here (isCesiumActive, applyCesiumMapViewState's
// callers etc.) don't touch the real Cesium/Leaflet globals, so none are
// needed for what's covered below.
loadScript('cesium-map.js');

describe('isCesiumActive', () => {
  beforeEach(() => {
    // cesiumState is module-private and persists across tests in this file
    // (loadScript only runs once) - reset it explicitly rather than relying
    // on test declaration order.
    applyCesiumMapViewState(false);
  });

  test('starts inactive', () => {
    expect(isCesiumActive()).toBe(false);
  });

  test('reflects state after applyCesiumMapViewState(true/false) - the real Leaflet/Cesium toggle path', () => {
    // applyCesiumMapViewState(active) sets cesiumState.active unconditionally
    // before it ever touches the real Cesium global (it bails out right after
    // via hasCesium(), which is exactly what makes this safely callable here
    // without a real Cesium.Viewer) - this is the actual code path the app's
    // 2D/3D toggle button drives, not module-private state reached into directly.
    applyCesiumMapViewState(true);
    expect(isCesiumActive()).toBe(true);

    applyCesiumMapViewState(false);
    expect(isCesiumActive()).toBe(false);
  });

  test('is exported on window, matching how balloon.js/predictions.js call it', () => {
    // balloon.js/predictions.js guard their expensive path-copy with
    // `typeof isCesiumActive !== 'function' || isCesiumActive()` - this only
    // protects them if the export actually exists.
    expect(typeof window.isCesiumActive).toBe('function');
    expect(window.isCesiumActive).toBe(isCesiumActive);
  });

  test('returns a real boolean, not a truthy/falsy non-boolean', () => {
    // The !! coercion in isCesiumActive's implementation matters: callers
    // do strict-ish truthiness checks and the function is documented to
    // return a boolean.
    expect(isCesiumActive()).toBe(false);
    expect(typeof isCesiumActive()).toBe('boolean');
  });
});

describe('2D/3D camera mode', () => {
  const KEY = 'chasemapper_cesium_camera';
  const stored = () => JSON.parse(localStorage.getItem(KEY));
  const reload = (camera) => {
    if (camera) {
      localStorage.setItem(KEY, JSON.stringify(camera));
    }
    loadScript('cesium-map.js');
  };

  beforeEach(() => {
    localStorage.clear();
    reload();
  });

  test('is exported on window, matching how settings.js/index.html call it', () => {
    // Both guard with `typeof get2DMode === 'function' && get2DMode()` - this
    // only protects them if the export actually exists.
    expect(window.get2DMode).toBe(get2DMode);
  });

  test('defaults to 3D', () => {
    expect(get2DMode()).toBe(false);
  });

  test('set2DMode is top-down and set3DMode is -35, both before any viewer exists', () => {
    set2DMode();
    expect(get2DMode()).toBe(true);
    expect(stored().pitch).toBe(-90);

    set3DMode();
    expect(get2DMode()).toBe(false);
    expect(stored().pitch).toBe(-35);
  });

  test('the choice survives a reload', () => {
    set2DMode();
    reload();
    expect(get2DMode()).toBe(true);

    set3DMode();
    reload();
    expect(get2DMode()).toBe(false);
  });

  test('restores a saved 3D angle and heading, and keeps the heading across mode changes', () => {
    reload({heading: 354, pitch: -55, range: 9000});
    expect(get2DMode()).toBe(false);

    zoomCesiumViewIn(); // no viewer: just re-persists the current state
    expect(stored()).toEqual({heading: 354, pitch: -55, range: 9000});

    set2DMode();
    expect(stored()).toEqual({heading: 354, pitch: -90, range: 9000});
  });

  test('treats a saved pitch of -89 (how older versions could leave 2D) as 2D', () => {
    reload({heading: 0, pitch: -89, range: 7500});
    expect(get2DMode()).toBe(true);
  });
});
