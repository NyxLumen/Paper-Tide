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
    bumpScale: 0.024,
    roughnessMap: paperTextures.roughnessMap,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.16,
    vertexColors: true,
    flatShading: true,
    side: THREE.FrontSide,
  });

  // Dynamic wet-edge waterline wicking, crease/pocket AO, cool ocean bounce light,
  // and subtle warm ivory translucency along thin upper peaks catching the sun.
  const wetUniforms = {
    uWaterY: { value: 0.0 },
    uSunDir: { value: SUN_DIRECTION.clone() },
    uCreaseAO: { value: 1.0 },
    uWaterlineWear: { value: 1.0 },
    uDesertProgress: { value: 0.0 },
  };
  material.userData.wetUniforms = wetUniforms;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uWaterY = wetUniforms.uWaterY;
    shader.uniforms.uSunDir = wetUniforms.uSunDir;
    shader.uniforms.uCreaseAO = wetUniforms.uCreaseAO;
    shader.uniforms.uWaterlineWear = wetUniforms.uWaterlineWear;
    shader.uniforms.uDesertProgress = wetUniforms.uDesertProgress;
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
        uniform float uCreaseAO;
        uniform float uWaterlineWear;
        uniform float uDesertProgress;
        varying vec3 vBoatWorldPos;
        varying vec3 vBoatWorldNormal;
        varying vec3 vBoatLocalPos;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // 1. Crevice / AO darkening inside inner V-fold pocket & overlapping center flap seam
        float seamProx = exp(-pow(vBoatLocalPos.x / 0.085, 2.0));
        float innerPocket = (1.0 - smoothstep(0.10, 0.34, abs(vBoatLocalPos.z)))
                          * (1.0 - smoothstep(0.14, 0.42, vBoatLocalPos.y))
                          * smoothstep(0.95, 0.15, abs(vBoatLocalPos.x));
        float foldAO = clamp((seamProx * 0.14 + innerPocket * 0.34) * uCreaseAO, 0.0, 0.52);
        diffuseColor.rgb *= (1.0 - foldAO);

        // 2. Narrow damp-waterline band (ocean) -> subtle dusty sand tint (desert) along bottom ~3%
        float wickNoise = sin(vBoatLocalPos.x * 13.0 + vBoatLocalPos.z * 9.0) * 0.009
                        + sin(vBoatLocalPos.x * 29.0 - vBoatLocalPos.z * 17.0) * 0.004;
        float relWater = vBoatWorldPos.y - uWaterY + wickNoise;
        float wetMask = 1.0 - smoothstep(-0.008, 0.055, relWater);
        float wetRim = exp(-pow(max(relWater, 0.0) - 0.024, 2.0) / 0.00055);
        float oceanAmt = 1.0 - uDesertProgress;
        vec3 wetTint = vec3(0.68, 0.77, 0.85);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * wetTint, wetMask * 0.62 * uWaterlineWear * oceanAmt);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.84, 0.88, 0.92), wetRim * 0.28 * uWaterlineWear * oceanAmt);

        // Dusty warm sand grain hugging the bottom ~3% when nestled in the dune crest
        float sandDustNoise = 0.5 + 0.5 * sin(vBoatLocalPos.x * 46.0 + vBoatLocalPos.z * 38.0);
        float dustBand = wetMask * (0.58 + 0.42 * sandDustNoise) * uDesertProgress;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.76, 0.68, 0.55), dustBand * 0.52);

        // 3. Subtle warm ivory translucency tint near the thin top peak/edges
        float tipHeight = smoothstep(0.55, 1.28, vBoatLocalPos.y);
        diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.05, 1.02, 0.97), tipHeight * 0.46);`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 bViewDir = normalize(cameraPosition - vBoatWorldPos);
        vec3 bN = normalize(vBoatWorldNormal);

        // Cool pale blue ocean bounce -> soft warm sandy-beige bounce on shadow sides as desert morphs in
        float downMask = smoothstep(0.28, -0.52, bN.y);
        float shadowSide = 1.0 - clamp(dot(bN, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
        vec3 bounceCol = mix(vec3(0.11, 0.17, 0.24), vec3(0.24, 0.20, 0.15), uDesertProgress);
        totalEmissiveRadiance += bounceCol * downMask * (0.42 + 0.58 * shadowSide) * 0.36;

        // Subtle warm ivory translucency glow near thin top edges catching the light
        float bFresnel = pow(1.0 - clamp(dot(bN, bViewDir), 0.0, 1.0), 2.8);
        float bSunBias = 0.35 + 0.65 * clamp(dot(bN, uSunDir) * 0.5 + 0.5, 0.0, 1.0);
        float bDry = smoothstep(-0.005, 0.14, vBoatWorldPos.y - uWaterY);
        float bTop = smoothstep(0.25, 1.25, vBoatLocalPos.y);
        totalEmissiveRadiance += vec3(0.21, 0.18, 0.13) * bFresnel * bSunBias * bDry * (0.45 + 0.55 * bTop);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float rWick = sin(vBoatLocalPos.x * 13.0 + vBoatLocalPos.z * 9.0) * 0.009;
        float rWet = 1.0 - smoothstep(-0.008, 0.052, vBoatWorldPos.y - uWaterY + rWick);
        // Only the very narrow damp edge lowers roughness slightly in ocean mode; desert stays ultra-matte
        roughnessFactor = mix(roughnessFactor, 0.62, rWet * 0.65 * uWaterlineWear * (1.0 - uDesertProgress));`,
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
  group.userData.material = material;

  group.position.copy(BOAT_CONFIG.position);
  group.rotation.set(BOAT_CONFIG.rotationX, BOAT_CONFIG.rotationY, BOAT_CONFIG.rotationZ);
  group.scale.setScalar(BOAT_CONFIG.scale);

  return group;
}
