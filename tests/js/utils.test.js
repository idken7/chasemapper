const { loadScript } = require('./helpers/loadScript');

loadScript('utils.js');

describe('getCheckboxState', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  test('returns the checked state of an existing checkbox', () => {
    document.body.innerHTML = '<input type="checkbox" id="myBox" checked>';
    expect(getCheckboxState('myBox', false)).toBe(true);
  });

  test('returns false for an unchecked existing checkbox', () => {
    document.body.innerHTML = '<input type="checkbox" id="myBox">';
    expect(getCheckboxState('myBox', true)).toBe(false);
  });

  test('falls back to the given default when the element is absent, instead of throwing', () => {
    // Several settings toggles were removed from the UI during refactors
    // while code still reads their state - this must not throw
    // "Cannot read properties of null".
    expect(getCheckboxState('doesNotExist', true)).toBe(true);
    expect(getCheckboxState('doesNotExist', false)).toBe(false);
  });

  test('defaults the default itself to false when omitted', () => {
    expect(getCheckboxState('doesNotExist')).toBe(false);
  });
});

describe('escapeHtml', () => {
  test('escapes all five special characters', () => {
    expect(escapeHtml(`<script>alert("x")&'y'</script>`)).toBe(
      '&lt;script&gt;alert(&quot;x&quot;)&amp;&#39;y&#39;&lt;/script&gt;'
    );
  });

  test('handles null/undefined/empty input without throwing', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
    expect(escapeHtml('')).toBe('');
  });

  test('passes through a string with nothing to escape unchanged', () => {
    expect(escapeHtml('VK5QI-9')).toBe('VK5QI-9');
  });
});

describe('calculate_lookangles', () => {
  test('elevation is ~0 for two points at the same altitude and a large horizontal separation', () => {
    const a = { lat: 0, lon: 0, alt: 0 };
    const b = { lat: 0, lon: 1, alt: 0 };
    const info = calculate_lookangles(a, b);
    expect(info.elevation).toBeCloseTo(0, 0);
    expect(info.range).toBeGreaterThan(0);
  });

  test('elevation is close to 90 degrees for a point almost directly overhead', () => {
    const a = { lat: 0, lon: 0, alt: 0 };
    const b = { lat: 0.0001, lon: 0, alt: 30000 };
    const info = calculate_lookangles(a, b);
    expect(info.elevation).toBeGreaterThan(80);
  });

  test('bearing string reflects an eastward, northern-hemisphere-style target', () => {
    const a = { lat: 0, lon: 0, alt: 0 };
    const b = { lat: 0, lon: 1, alt: 0 };
    const info = calculate_lookangles(a, b);
    expect(info.bearing).toContain('E');
  });
});

describe('addBoundedLatLng', () => {
  // addBoundedLatLng mutates a plain array of [lat,lon(,alt)] points in
  // place (push + trim), rather than a Leaflet polyline object.
  test('appends points normally while under the cap', () => {
    const points = [];
    for (let i = 0; i < 10; i++) {
      addBoundedLatLng(points, [i, i], 100, 10);
    }
    expect(points).toHaveLength(10);
    expect(points[9]).toEqual([9, 9]);
  });

  test('does not trim until maxPoints + overshoot is exceeded (batches the O(n) rebuild)', () => {
    const points = [];
    // maxPoints=10, overshoot=5 -> trimming only kicks in once length > 15
    for (let i = 0; i < 15; i++) {
      addBoundedLatLng(points, [i, i], 10, 5);
    }
    expect(points).toHaveLength(15); // still untrimmed at exactly the threshold

    addBoundedLatLng(points, [15, 15], 10, 5); // 16th point crosses the threshold
    expect(points).toHaveLength(10); // trimmed back down to maxPoints
  });

  test('trimming keeps the most recent points and drops the oldest', () => {
    const points = [];
    // maxPoints=5, overshoot=2 -> trim triggers once length > 7, i.e. on the
    // 8th append (index 7), trimming back down to the most recent 5.
    for (let i = 0; i < 8; i++) {
      addBoundedLatLng(points, [i, i], 5, 2);
    }
    expect(points).toHaveLength(5);
    // Points 0..2 must be gone; the most recent (3..7) must remain, in order.
    expect(points).toEqual([[3, 3], [4, 4], [5, 5], [6, 6], [7, 7]]);
  });

  test('uses sane defaults (8000 cap) when maxPoints/overshoot are omitted', () => {
    const points = [];
    for (let i = 0; i < 100; i++) {
      addBoundedLatLng(points, [i, i]);
    }
    // Far under the 8000 default cap - nothing should have been trimmed.
    expect(points).toHaveLength(100);
  });

  test('mutates the array in place, matching how balloon.js relies on it', () => {
    const points = [];
    const returned = addBoundedLatLng(points, [1, 1]);
    expect(returned).toBe(points);
  });
});

describe('calculateDestination', () => {
  test('goes the given distance along the heading', () => {
    const [lat, lon] = calculateDestination([42, -83], 90, 10000);
    expect(lat).toBeCloseTo(42, 2);
    expect(haversineMetres(42, -83, lat, lon) / 10000).toBeCloseTo(1, 2);
    expect(lon).toBeGreaterThan(-83);
  });

  test('wraps across the antimeridian', () => {
    expect(calculateDestination([0, 179.99], 90, 10000)[1]).toBeLessThan(-179);
  });
});

describe('unit formatting', () => {
  test('metric, with speeds from m/s to km/h', () => {
    window.chase_config = { unitselection: 'metric' };
    expect(formatDistance(999)).toBe('999 m');
    expect(formatDistance(1500)).toBe('1.5 km');
    expect(formatAltitude(27586)).toBe('27,586 m');
    expect(formatSpeed(10)).toBe('36 km/h');
    expect(formatVerticalRate(-5)).toBe('-5.0 m/s');
  });

  test('imperial, switching from feet to miles at the configured distance', () => {
    window.chase_config = { unitselection: 'imperial', switch_miles_feet: 1000 };
    expect(formatDistance(900)).toBe('2,953 ft');
    expect(formatDistance(1609.344)).toBe('1.0 mi');
    expect(formatSpeed(10)).toBe('22 mph');
  });

  test('missing values show a dash', () => {
    expect(formatAltitude(undefined)).toBe('—');
    expect(formatSpeed(null)).toBe('—');
  });
});
