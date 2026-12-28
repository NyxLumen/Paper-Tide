import * as THREE from 'three';
import { BOAT_CONFIG, PALETTE, SUN_DIRECTION } from './constants.js';
import { createPaperTextures } from './noise.js';

function pushOrientedTri(positions, normals, uvs, colors, a, b, c, desiredDir, colA, colB, colC) {
  const ab = new THREE.Vector3().subVectors(b, a);
  const ac = new THREE.Vector3().subVectors(c, a);
  const n = new THREE.Vector3().crossVectors(ab, ac);
  if (n.lengthSq() < 1e-10) return;
  n.normalize();

  let v1 = a, v2 = b, v3 = c;
  let c1 = colA, c2 = colB, c3 = colC;
  if (n.dot(desiredDir) < 0) {
    v2 = c; v3 = b;
    c2 = colC; c3 = colB;
    n.negate();
  }

  positions.push(v1.x, v1.y, v1.z, v2.x, v2.y, v2.z, v3.x, v3.y, v3.z);
  normals.push(n.x, n.y, n.z, n.x, n.y, n.z, n.x, n.y, n.z);

  const projectUV = (v) => {
    const ax = Math.abs(n.x), ay = Math.abs(n.y), az = Math.abs(n.z);
    if (az >= ax && az >= ay) return [v.x * 0.52 + 0.5, v.y * 0.52 + 0.5];
    if (ax >= ay) return [v.z * 0.52 + 0.5, v.y * 0.52 + 0.5];
    return [v.x * 0.52 + 0.5, v.z * 0.52 + 0.5];
  };
  const uv1 = projectUV(v1);
  const uv2 = projectUV(v2);
  const uv3 = projectUV(v3);
  uvs.push(uv1[0], uv1[1], uv2[0], uv2[1], uv3[0], uv3[1]);

  colors.push(
    c1.r, c1.g, c1.b,
    c2.r, c2.g, c2.b,
    c3.r, c3.g, c3.b,
  );
}

function pushOrientedQuad(positions, normals, uvs, colors, a, b, c, d, desiredDir, colA, colB, colC, colD) {
  pushOrientedTri(positions, normals, uvs, colors, a, b, c, desiredDir, colA, colB, colC);
  pushOrientedTri(positions, normals, uvs, colors, a, c, d, desiredDir, colA, colC, colD);
}

/**
 * Sleek, authentic 3D folded origami paper boat (Round 12 reset):
 *   - Longer, sleeker hull proportions matching ref.jpg
 *   - Taller, crisper central diamond sail pyramid
 *   - 3/4 angle showing recessed interior fold depth receding into space
 *   - Subtle dark crease lines along exterior overlap seams & interior folds
 *   - Soft warm off-white (#F2F4F7) paper grain + cool slate-blue (#5C738A) shadows
 *   - Zero poke-through, zero z-fighting
 */
export function createOrigamiBoat() {
  const group = new THREE.Group();
  group.name = 'OrigamiBoat';

  const positions = [];
  const normals = [];
  const uvs = [];
  const colors = [];

  // Calibrated soft warm off-white paper with gentle cool interior & waterline AO
  const cWhite = new THREE.Color(0.95, 0.955, 0.965);
  const cWarm = new THREE.Color(0.97, 0.945, 0.935);
  const cInnerLit = new THREE.Color(0.94, 0.92, 0.915);
  const cCrease = new THREE.Color(0.80, 0.85, 0.90);
  const cDeepCrease = new THREE.Color(0.58, 0.67, 0.76);
  const cWetKeel = new THREE.Color(0.72, 0.80, 0.87);
  const cEdge = new THREE.Color(0.96, 0.96, 0.965);

  // Sleeker, longer hull proportions + taller center pyramid!
  const tipX = 1.72;
  const tipY = 0.88;
  const keelX = 1.06;
  const keelY = -0.04;
  const centerKeelY = -0.055;
  const centerBottomZ = 0.36;
  const centerTopY = 0.35;
  const centerTopZ = 0.54;
  const wallT = 0.022;

  for (const side of [1, -1]) {
    const outZ = side;
    const inZ = -side;

    const bL = new THREE.Vector3(-keelX, keelY, 0.015 * side);
    const bC = new THREE.Vector3(0.0, centerKeelY, centerBottomZ * side);
    const bR = new THREE.Vector3(keelX, keelY, 0.015 * side);

    const tL = new THREE.Vector3(-tipX, tipY, 0.008 * side);
    const tC = new THREE.Vector3(0.0, centerTopY, centerTopZ * side);
    const tR = new THREE.Vector3(tipX, tipY, 0.008 * side);

    // Outer left hull facet (crisp sleek sweep catching soft warm light)
    const dirLeft = new THREE.Vector3(-0.30, 0.05, outZ).normalize();
    pushOrientedTri(positions, normals, uvs, colors, bL, bC, tC, dirLeft, cWetKeel, cWetKeel, cWhite);
    pushOrientedTri(positions, normals, uvs, colors, bL, tC, tL, dirLeft, cWetKeel, cWhite, cWarm);

    // Outer right hull facet (slight physical overlap step across center seam!)
    const bC_R = new THREE.Vector3(0.014, centerKeelY, (centerBottomZ + 0.014) * side);
    const tC_R = new THREE.Vector3(0.014, centerTopY, (centerTopZ + 0.014) * side);
    const dirRight = new THREE.Vector3(0.36, 0.04, outZ).normalize();
    pushOrientedTri(positions, normals, uvs, colors, bC_R, bR, tC_R, dirRight, cWetKeel, cWetKeel, cCrease);
    pushOrientedTri(positions, normals, uvs, colors, tC_R, bR, tR, dirRight, cCrease, cWetKeel, cWhite);

    // Paper-thickness vertical overlap lip along the center fold crease
    pushOrientedQuad(
      positions, normals, uvs, colors,
      bC, bC_R, tC_R, tC,
      new THREE.Vector3(-1.0, 0.0, outZ * 0.25).normalize(),
      cDeepCrease, cCrease, cCrease, cDeepCrease
    );

    // Inner hull pocket walls sloping gracefully inward so interior fold reads clearly at 3/4!
    const ibL = new THREE.Vector3(-keelX + 0.12, keelY + 0.19, 0.0);
    const ibC = new THREE.Vector3(0.0, centerKeelY + 0.16, (centerBottomZ - 0.14) * side);
    const ibR = new THREE.Vector3(keelX - 0.12, keelY + 0.19, 0.0);

    const itL = new THREE.Vector3(-tipX + 0.038, tipY - 0.022, 0.0);
    const itC = new THREE.Vector3(0.0, centerTopY - 0.016, (centerTopZ - wallT) * side);
    const itR = new THREE.Vector3(tipX - 0.038, tipY - 0.022, 0.0);

    pushOrientedQuad(
      positions, normals, uvs, colors,
      itL, itC, ibC, ibL,
      new THREE.Vector3(0.14, 0.48, inZ).normalize(),
      cInnerLit, cCrease, cDeepCrease, cCrease
    );
    pushOrientedQuad(
      positions, normals, uvs, colors,
      itC, itR, ibR, ibC,
      new THREE.Vector3(-0.14, 0.48, inZ).normalize(),
      cCrease, cWhite, cCrease, cDeepCrease
    );

    // Crisp gunwale top rim strips (real paper thickness from side & 3/4 angles)
    pushOrientedQuad(
      positions, normals, uvs, colors,
      tL, tC, itC, itL,
      new THREE.Vector3(0, 1, outZ * 0.18).normalize(),
      cEdge, cEdge, cEdge, cEdge
    );
    pushOrientedQuad(
      positions, normals, uvs, colors,
      tC_R, tR, itR, itC,
      new THREE.Vector3(0, 1, outZ * 0.18).normalize(),
      cEdge, cEdge, cEdge, cEdge
    );

    // Inner deck floor closing bottom around the central pyramid
    pushOrientedTri(
      positions, normals, uvs, colors,
      ibL, ibC, new THREE.Vector3(-0.56, 0.16, 0.0),
      new THREE.Vector3(0, 1, 0),
      cDeepCrease, cDeepCrease, cDeepCrease
    );
    pushOrientedTri(
      positions, normals, uvs, colors,
      ibC, ibR, new THREE.Vector3(0.56, 0.16, 0.0),
      new THREE.Vector3(0, 1, 0),
      cDeepCrease, cDeepCrease, cDeepCrease
    );
  }

  // Bow & stern leading folded edge strips
  for (const xSign of [-1, 1]) {
    const bF = new THREE.Vector3(keelX * xSign, keelY, 0.015);
    const bB = new THREE.Vector3(keelX * xSign, keelY, -0.015);
    const tF = new THREE.Vector3(tipX * xSign, tipY, 0.008);
    const tB = new THREE.Vector3(tipX * xSign, tipY, -0.008);
    pushOrientedQuad(
      positions, normals, uvs, colors,
      bF, bB, tB, tF,
      new THREE.Vector3(xSign, -0.25, 0).normalize(),
      cCrease, cCrease, cWarm, cWarm
    );
  }

  // === Taller, Crisper Central 4-sided Origami Diamond Pyramid ===
  // Base tucked cleanly inside inner hull (±0.30, y=0.20) => zero poke-through!
  const apex = new THREE.Vector3(0.0, 1.32, 0.0);
  const pFront = new THREE.Vector3(0.0, 0.20, 0.30);
  const pBack = new THREE.Vector3(0.0, 0.20, -0.30);
  const pLeft = new THREE.Vector3(-0.60, 0.20, 0.0);
  const pRight = new THREE.Vector3(0.60, 0.20, 0.0);

  pushOrientedTri(
    positions, normals, uvs, colors,
    pLeft, pFront, apex,
    new THREE.Vector3(-0.62, 0.38, 0.68).normalize(),
    cWarm, cWhite, cWarm
  );
  pushOrientedTri(
    positions, normals, uvs, colors,
    pFront, pRight, apex,
    new THREE.Vector3(0.62, 0.38, 0.68).normalize(),
    cWhite, cCrease, cWhite
  );
  pushOrientedTri(
    positions, normals, uvs, colors,
    pRight, pBack, apex,
    new THREE.Vector3(0.62, 0.38, -0.68).normalize(),
    cCrease, cCrease, cWhite
  );
  pushOrientedTri(
    positions, normals, uvs, colors,
    pBack, pLeft, apex,
    new THREE.Vector3(-0.62, 0.38, -0.68).normalize(),
    cCrease, cCrease, cWarm
  );

  // Underside hull cap closing geometry cleanly below waterline
  const capFL = new THREE.Vector3(-keelX, keelY, 0.015);
  const capFC = new THREE.Vector3(0, centerKeelY, centerBottomZ);
  const capFR = new THREE.Vector3(keelX, keelY, 0.015);
  const capBC = new THREE.Vector3(0, centerKeelY, -centerBottomZ);
  pushOrientedTri(positions, normals, uvs, colors, capFL, capBC, capFC, new THREE.Vector3(0, -1, 0), cDeepCrease, cDeepCrease, cDeepCrease);
  pushOrientedTri(positions, normals, uvs, colors, capFC, capBC, capFR, new THREE.Vector3(0, -1, 0), cDeepCrease, cDeepCrease, cDeepCrease);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.computeBoundingSphere();

  const paperTextures = createPaperTextures(512);

  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(PALETTE.paperBase),
    map: paperTextures.map,
    bumpMap: paperTextures.bumpMap,
    bumpScale: 0.015,
    roughnessMap: paperTextures.roughnessMap,
    roughness: 0.92,
    metalness: 0.0,
    vertexColors: true,
    flatShading: true,
    side: THREE.FrontSide,
  });

  // Dynamic wet-edge waterline wicking, damp paper gloss drop, micro crease depth,
  // and warm sun-side Fresnel rim light so crisp origami edges pop against bright clouds.
  const wetUniforms = {
    uWaterY: { value: 0.0 },
    uSunDir: { value: SUN_DIRECTION.clone() },
  };
  material.userData.wetUniforms = wetUniforms;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterY = wetUniforms.uWaterY;
    shader.uniforms.uSunDir = wetUniforms.uSunDir;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vBoatWorldPos;
        varying vec3 vBoatWorldNormal;
        varying vec3 vBoatLocalPos;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
        vBoatLocalPos = position;
        vBoatWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        vBoatWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uWaterY;
        uniform vec3 uSunDir;
        varying vec3 vBoatWorldPos;
        varying vec3 vBoatWorldNormal;
        varying vec3 vBoatLocalPos;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Organic capillary wicking tide mark along the paper keel where seawater laps it
        float wickNoise = sin(vBoatLocalPos.x * 13.0 + vBoatLocalPos.z * 9.0) * 0.016
                        + sin(vBoatLocalPos.x * 29.0 - vBoatLocalPos.z * 17.0) * 0.008;
        float relWater = vBoatWorldPos.y - uWaterY + wickNoise;
        float wetMask = 1.0 - smoothstep(-0.015, 0.135, relWater);
        float wetRim = exp(-pow(max(relWater, 0.0) - 0.045, 2.0) / 0.0018);

        // Damp cotton paper turns slightly darker & cooler slate-blue
        vec3 wetTint = vec3(0.62, 0.72, 0.81);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * wetTint, wetMask * 0.78);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.82, 0.86, 0.90), wetRim * 0.35);

        // Subtle warm-cream micro paper crease accent near top folded edges & sail apex
        float tipHeight = smoothstep(0.55, 1.28, vBoatLocalPos.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.05, 1.02, 0.98), tipHeight * 0.44);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        // Warm sun-side Fresnel paper rim glow so folded silhouettes pop cleanly against bright clouds
        vec3 bViewDir = normalize(cameraPosition - vBoatWorldPos);
        vec3 bN = normalize(vBoatWorldNormal);
        float bFresnel = pow(1.0 - clamp(dot(bN, bViewDir), 0.0, 1.0), 2.6);
        float bSunBias = 0.35 + 0.65 * clamp(dot(bN, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
        float bDry = smoothstep(-0.01, 0.18, vBoatWorldPos.y - uWaterY);
        totalEmissiveRadiance += vec3(0.24, 0.22, 0.19) * bFresnel * bSunBias * bDry;`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float rWick = sin(vBoatLocalPos.x * 13.0 + vBoatLocalPos.z * 9.0) * 0.016;
        float rWet = 1.0 - smoothstep(-0.015, 0.125, vBoatWorldPos.y - uWaterY + rWick);
        // Wet paper develops a softer damp sheen compared to dry matte cotton fibers
        roughnessFactor = mix(roughnessFactor, 0.44, rWet * 0.72);`,
      );
  };

  const boatMesh = new THREE.Mesh(geometry, material);
  boatMesh.name = 'OrigamiBoatMesh';
  boatMesh.castShadow = true;
  boatMesh.receiveShadow = true;
  group.add(boatMesh);

  // Subtle dark crease accent lines along exterior center overlap seams & interior fold valleys
  const creasePoints = new Float32Array([
    // Front center vertical tuck seam
    0.007, centerKeelY + 0.01, centerBottomZ + 0.012,
    0.007, centerTopY - 0.004, centerTopZ + 0.012,
    // Back center vertical tuck seam
    0.007, centerKeelY + 0.01, -(centerBottomZ + 0.012),
    0.007, centerTopY - 0.004, -(centerTopZ + 0.012),
    // Subtle inner ridge crease along left & right pyramid edges
    pFront.x, pFront.y, pFront.z + 0.004,
    apex.x, apex.y, apex.z + 0.004,
    pBack.x, pBack.y, pBack.z - 0.004,
    apex.x, apex.y, apex.z - 0.004,
    // Subtle interior pocket seam lines receding down from top center notch
    0.0, centerTopY - 0.02, centerTopZ - wallT - 0.004,
    0.0, centerKeelY + 0.16, centerBottomZ - 0.145,
  ]);
  const creaseGeo = new THREE.BufferGeometry();
  creaseGeo.setAttribute('position', new THREE.BufferAttribute(creasePoints, 3));
  const creaseMat = new THREE.LineBasicMaterial({
    color: 0x354f67,
    transparent: true,
    opacity: 0.68,
  });
  const creaseLines = new THREE.LineSegments(creaseGeo, creaseMat);
  creaseLines.name = 'OrigamiCreaseSeam';
  group.add(creaseLines);

  group.userData.wetUniforms = wetUniforms;

  group.position.copy(BOAT_CONFIG.position);
  group.rotation.set(BOAT_CONFIG.rotationX, BOAT_CONFIG.rotationY, BOAT_CONFIG.rotationZ);
  group.scale.setScalar(BOAT_CONFIG.scale);

  return group;
}
