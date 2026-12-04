import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCrystalPolyhedron,
  clipPlanePolygon,
  evaluateWallSunlight,
  generateCrystalPlanes,
} from './geometry';
import {
  AnalyticalBeamTracer,
  fresnelUnpolarized,
} from './beam-tracer';
import {
  catmullRomPoint,
  catmullRomTangent,
  computeChainLinkMatrices,
  VerletChainPhysics,
} from './physics';
import {
  DEFAULT_OPTICAL_CONFIG,
  DEFAULT_WALL_LIGHT_CONFIG,
} from './presets';

test('Sutherland-Hodgman 3D plane clipper builds 41-facet briolette crystal polyhedron (Codevember 018)', () => {
  const rawPlanes = generateCrystalPlanes('briolette-41');
  assert.equal(rawPlanes.length, 41, 'Expected 1 top cap + 5x8 = 41 half-space planes');

  const topCapPoly = clipPlanePolygon(rawPlanes, 0);
  assert.equal(topCapPoly.length, 8, 'Top cap plane should clip to an octagonal facet');

  const polyhedron = buildCrystalPolyhedron('briolette-41');
  assert.equal(polyhedron.count, 41);
  assert.equal(polyhedron.planes.length, 41 * 4);
  assert.ok(polyhedron.bound > 0.25 && polyhedron.bound < 0.45);
  assert.ok(polyhedron.low < -0.3 && polyhedron.low > -0.45);
  assert.ok(polyhedron.positions.length > 300);
  assert.equal(polyhedron.positions.length, polyhedron.normals.length);
});

test('All 4 procedural crystal cuts generate valid closed convex polyhedra', () => {
  const cuts = [
    'briolette-41',
    'pendeloque-57',
    'emerald-26',
    'stardrop-49',
  ] as const;

  for (const cut of cuts) {
    const poly = buildCrystalPolyhedron(cut);
    assert.ok(poly.count >= 18, `Cut ${cut} should have at least 18 active facets`);
    assert.equal(poly.polys.length, poly.count);
    for (const faceVerts of poly.polys) {
      assert.ok(faceVerts.length >= 9, `Every facet in ${cut} must have >= 3 3D vertices`);
    }
  }
});

test('Unpolarized Fresnel reflection matches exact optical boundary limits', () => {
  const ior = 1.66;
  // Normal incidence (cosTheta = 1): R = ((n - 1) / (n + 1))^2
  const rNormal = fresnelUnpolarized(1.0, ior);
  const expectedNormal = Math.pow((ior - 1) / (ior + 1), 2);
  assert.ok(Math.abs(rNormal - expectedNormal) < 1e-6);

  // Grazing incidence (cosTheta -> 0): R -> 1.0
  const rGrazing = fresnelUnpolarized(0.0001, ior);
  assert.ok(rGrazing > 0.99);
});

test('Wall sunlight evaluator produces illuminated window shafts and shaded plaster', () => {
  const sunlitSample = evaluateWallSunlight(-0.5, 0.2, DEFAULT_WALL_LIGHT_CONFIG);
  const shadedSample = evaluateWallSunlight(1.1, -0.8, DEFAULT_WALL_LIGHT_CONFIG);
  assert.ok(sunlitSample > 0.5, `Expected sunlit position to be bright, got ${sunlitSample}`);
  assert.ok(shadedSample < 0.2, `Expected shaded position to be dim, got ${shadedSample}`);
});

test('AnalyticalBeamTracer traces polychromatic caustic instances through crystal facets', () => {
  const poly = buildCrystalPolyhedron('briolette-41');
  const tracer = new AnalyticalBeamTracer(
    poly.planes,
    poly.count,
    poly.polys,
    false,
    DEFAULT_OPTICAL_CONFIG,
    DEFAULT_WALL_LIGHT_CONFIG
  );

  // Identity 3x3 rotation matrix at sunlit position (-0.32, 0.32, 0.76)
  const identityRot = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const instanceCount = tracer.trace(identityRot, -0.32, 0.32, 0.76);

  assert.ok(
    instanceCount > 20,
    `Expected > 20 caustic beam triangle instances, got ${instanceCount}`
  );
  // Check that interleaved buffer contains valid finite coordinates and spectral radiance
  for (let i = 0; i < Math.min(instanceCount, 10) * 24; i++) {
    assert.ok(Number.isFinite(tracer.data[i]), `Non-finite caustic data at index ${i}`);
  }
});

test('480Hz VerletChainPhysics simulates swing, slack chain lifting, and Catmull-Rom link framing', () => {
  const poly = buildCrystalPolyhedron('briolette-41');
  const chain = new VerletChainPhysics({
    planes: poly.planes,
    count: poly.count,
    bound: poly.bound,
    cap: 0.02,
  });

  chain.rig(1.0, 0.75);
  chain.tilt(-0.27);

  const initialX = chain.out[177];
  const isAwake = chain.advance(1 / 60, 0.5);
  assert.equal(isAwake, true);
  assert.notEqual(chain.out[177], initialX, 'Crystal ball should swing under gravity');

  // Test lifting the crystal so chain goes slack and collides with crystal hull
  chain.held = true;
  chain.aim(-0.32, 0.72, 0.76);
  chain.advance(0.1, 0.6);
  assert.ok(chain.out[178] > 0.4, 'Lifted crystal should move upward toward aim target');

  // Test Catmull-Rom instanced chain link matrix generation
  const linkCount = 60;
  const matrices = new Float32Array(linkCount * 16);
  computeChainLinkMatrices(chain.out, matrices, linkCount, 0.015);
  assert.equal(matrices[15], 1, 'Homogeneous matrix w component should be 1');
  assert.ok(Number.isFinite(matrices[12]) && Number.isFinite(matrices[13]));

  // Catmull-Rom midpoint check
  const mid = catmullRomPoint(0, 1, 2, 3, 0.5);
  const slope = catmullRomTangent(0, 1, 2, 3, 0.5);
  assert.ok(Math.abs(mid - 1.5) < 1e-6);
  assert.ok(Math.abs(slope - 1.0) < 1e-6);
});
