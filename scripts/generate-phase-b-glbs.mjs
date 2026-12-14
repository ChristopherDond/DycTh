/**
 * Generates high-detail, lightweight watertight PBR glTF 2.0 binary (.glb) models
 * for all 34 Phase B components.
 *
 * Key architecture:
 * - Static sub-meshes sharing a PBR material are merged into a single glTF primitive
 *   per material (drastically fewer draw calls and smaller file sizes).
 * - Dynamic named sub-meshes (LEDs, 7-seg bars, joystick cap/shaft, rotary shaft,
 *   DIP toggles, relay armatures/LEDs, PIR dome, capacitor body/stripe, DC motor shaft)
 *   are emitted as standalone glTF nodes with local-origin geometry and glTF `translation`
 *   so runtime animation in GlbDynamicLayer.tsx pivots/translates accurately with zero offset.
 * - Every model is self-audited with measureComponentGeometry() (<= 0.50 mm deviation,
 *   Y_min = 0, XZ centered, exact pin contact) and strict file size <= 300 KB.
 *
 * Run: npx vite-node scripts/generate-phase-b-glbs.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { PHASE_B_COMPONENTS } from '../src/catalog/phaseBComponents';
import { measureComponentGeometry } from '../src/scene/inspectionMetrics';

const OUT_DIR = path.resolve(process.cwd(), 'public', 'models');

function hexToLinearRgb(hex) {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b, 1];
}

function materialKey(mat) {
  const colorHex = mat?.color ? `#${mat.color.getHexString()}` : '#94a3b8';
  const metalness = mat?.metalness ?? 0.1;
  const roughness = mat?.roughness ?? 0.55;
  return `${colorHex}|${metalness.toFixed(2)}|${roughness.toFixed(2)}`;
}

/** Merge BufferGeometries and weld exact duplicate (pos, normal) vertices for compact GLB size. */
function mergeGeometries(geoms) {
  const uniquePos = [];
  const uniqueNorm = [];
  const indices = [];
  const vertMap = new Map();

  const q = (v) => Math.round(v * 1e5);
  const getVertIdx = (px, py, pz, nx, ny, nz) => {
    const key = `${q(px)},${q(py)},${q(pz)}|${Math.round(nx * 1e3)},${Math.round(ny * 1e3)},${Math.round(nz * 1e3)}`;
    const found = vertMap.get(key);
    if (found !== undefined) return found;
    const idx = uniquePos.length / 3;
    uniquePos.push(px, py, pz);
    uniqueNorm.push(nx, ny, nz);
    vertMap.set(key, idx);
    return idx;
  };

  for (const g of geoms) {
    const pos = g.attributes.position.array;
    if (!g.attributes.normal) g.computeVertexNormals();
    const norm = g.attributes.normal.array;
    if (g.index) {
      const idx = g.index.array;
      for (let k = 0; k < idx.length; k++) {
        const vi = idx[k] * 3;
        indices.push(getVertIdx(pos[vi], pos[vi + 1], pos[vi + 2], norm[vi], norm[vi + 1], norm[vi + 2]));
      }
    } else {
      const count = g.attributes.position.count;
      for (let v = 0; v < count; v++) {
        const vi = v * 3;
        indices.push(getVertIdx(pos[vi], pos[vi + 1], pos[vi + 2], norm[vi], norm[vi + 1], norm[vi + 2]));
      }
    }
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(new Float32Array(uniquePos), 3));
  out.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(uniqueNorm), 3));
  const use32 = uniquePos.length / 3 > 65535;
  out.setIndex(new THREE.BufferAttribute(use32 ? new Uint32Array(indices) : new Uint16Array(indices), 1));
  return out;
}

/**
 * Pure-JS glTF 2.0 binary (.glb) encoder:
 * - Static meshes (userData.dynamic !== true) are baked into world space and merged by material.
 * - Dynamic meshes (userData.dynamic === true) keep local-origin vertices and emit glTF `translation`/`rotation`.
 */
function encodeGroupToGlb(root) {
  root.updateMatrixWorld(true);
  const nodes = [];
  const meshes = [];
  const materials = [];
  const matIndexByKey = new Map();
  const accessors = [];
  const bufferViews = [];
  const chunks = [];
  let byteOffset = 0;

  const pushBuffer = (typedArray, target) => {
    const raw = Buffer.from(typedArray.buffer, typedArray.byteOffset, typedArray.byteLength);
    const pad = (4 - (raw.length % 4)) % 4;
    const bvIndex = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: raw.length,
      ...(target ? { target } : {}),
    });
    chunks.push(raw);
    if (pad > 0) chunks.push(Buffer.alloc(pad));
    byteOffset += raw.length + pad;
    return bvIndex;
  };

  const getMaterialIndex = (mat) => {
    const key = materialKey(mat);
    if (matIndexByKey.has(key)) return matIndexByKey.get(key);
    const [colorHex, mStr, rStr] = key.split('|');
    const idx = materials.length;
    materials.push({
      name: `mat_${idx}`,
      pbrMetallicRoughness: {
        baseColorFactor: hexToLinearRgb(colorHex),
        metallicFactor: parseFloat(mStr),
        roughnessFactor: parseFloat(rStr),
      },
    });
    matIndexByKey.set(key, idx);
    return idx;
  };

  const meshIndexByGeomKey = new Map();
  const emitMeshNode = (name, geom, matIndex, translation, quaternion, dedupKey = null) => {
    let meshIndex = dedupKey !== null ? meshIndexByGeomKey.get(dedupKey) : undefined;
    if (meshIndex === undefined) {
      const welded = mergeGeometries([geom]);
      const posAttr = welded.attributes.position;
      const normAttr = welded.attributes.normal;
      const posArr = new Float32Array(posAttr.array);
      const normArr = new Float32Array(normAttr.array);

      const min = [Infinity, Infinity, Infinity];
      const max = [-Infinity, -Infinity, -Infinity];
      for (let i = 0; i < posArr.length; i += 3) {
        for (let k = 0; k < 3; k++) {
          if (posArr[i + k] < min[k]) min[k] = posArr[i + k];
          if (posArr[i + k] > max[k]) max[k] = posArr[i + k];
        }
      }

      const posBv = pushBuffer(posArr, 34962);
      const posAcc = accessors.length;
      accessors.push({ bufferView: posBv, componentType: 5126, count: posAttr.count, type: 'VEC3', min, max });

      const normBv = pushBuffer(normArr, 34962);
      const normAcc = accessors.length;
      accessors.push({ bufferView: normBv, componentType: 5126, count: normAttr.count, type: 'VEC3' });

      let indicesAcc;
      if (welded.index) {
        const idxArr =
          posAttr.count > 65535 ? new Uint32Array(welded.index.array) : new Uint16Array(welded.index.array);
        const idxBv = pushBuffer(idxArr, 34963);
        indicesAcc = accessors.length;
        accessors.push({
          bufferView: idxBv,
          componentType: posAttr.count > 65535 ? 5125 : 5123,
          count: idxArr.length,
          type: 'SCALAR',
        });
      }

      meshIndex = meshes.length;
      meshes.push({
        name,
        primitives: [
          {
            attributes: { POSITION: posAcc, NORMAL: normAcc },
            ...(indicesAcc !== undefined ? { indices: indicesAcc } : {}),
            material: matIndex,
          },
        ],
      });
      if (dedupKey !== null) meshIndexByGeomKey.set(dedupKey, meshIndex);
    }

    const node = { name, mesh: meshIndex };
    if (translation && (translation[0] !== 0 || translation[1] !== 0 || translation[2] !== 0)) {
      node.translation = translation;
    }
    if (
      quaternion &&
      (Math.abs(quaternion[0]) > 1e-6 ||
        Math.abs(quaternion[1]) > 1e-6 ||
        Math.abs(quaternion[2]) > 1e-6 ||
        Math.abs(quaternion[3] - 1) > 1e-6)
    ) {
      node.rotation = quaternion;
    }
    const nodeIndex = nodes.length;
    nodes.push(node);
    return nodeIndex;
  };

  const staticByMat = new Map();
  const dynamicMeshes = [];

  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const matIdx = getMaterialIndex(obj.material);
    if (obj.userData?.dynamic) {
      dynamicMeshes.push({ obj, matIdx });
    } else {
      const g = obj.geometry.clone();
      g.applyMatrix4(obj.matrixWorld);
      const bucket = staticByMat.get(matIdx) ?? [];
      bucket.push(g);
      staticByMat.set(matIdx, bucket);
    }
  });

  const rootChildren = [];
  for (const [matIdx, geoms] of staticByMat.entries()) {
    const merged = mergeGeometries(geoms);
    rootChildren.push(emitMeshNode(`static_mat_${matIdx}`, merged, matIdx, null, null));
  }
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  for (const { obj, matIdx } of dynamicMeshes) {
    obj.matrixWorld.decompose(tmpPos, tmpQuat, tmpScale);
    const g = obj.geometry.clone();
    if (tmpScale.x !== 1 || tmpScale.y !== 1 || tmpScale.z !== 1) {
      g.scale(tmpScale.x, tmpScale.y, tmpScale.z);
    }
    const dedupKey = `${matIdx}|${g.type}|${JSON.stringify(g.parameters ?? null)}|${g.attributes.position.count}`;
    rootChildren.push(
      emitMeshNode(
        obj.name || `dyn_${rootChildren.length}`,
        g,
        matIdx,
        [tmpPos.x, tmpPos.y, tmpPos.z],
        [tmpQuat.x, tmpQuat.y, tmpQuat.z, tmpQuat.w],
        g.parameters ? dedupKey : null,
      ),
    );
  }

  const binBuf = Buffer.concat(chunks);
  const gltf = {
    asset: { version: '2.0', generator: 'dycth-phase-b-pbr-v2' },
    scene: 0,
    scenes: [{ nodes: rootChildren }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: binBuf.length }],
  };

  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonBuf = Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]);

  const totalLength = 12 + 8 + jsonBuf.length + 8 + binBuf.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4);

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuf.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4);

  return Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binBuf]);
}

// ============================================================================
// Rich PBR Geometry Helpers
// ============================================================================

function mat(color, metalness = 0.1, roughness = 0.5) {
  return new THREE.MeshStandardMaterial({ color, metalness, roughness });
}

function addMesh(group, name, geom, material, x = 0, y = 0, z = 0, dynamic = false) {
  const m = new THREE.Mesh(geom, material);
  m.name = name;
  m.position.set(x, y, z);
  if (dynamic) m.userData.dynamic = true;
  group.add(m);
  return m;
}

function addBox(group, name, w, h, d, x, y, z, color, metalness = 0.1, roughness = 0.5, dynamic = false) {
  return addMesh(group, name, new THREE.BoxGeometry(w, h, d), mat(color, metalness, roughness), x, y, z, dynamic);
}

function addCyl(
  group,
  name,
  rTop,
  rBot,
  h,
  x,
  y,
  z,
  color,
  segs = 18,
  metalness = 0.2,
  roughness = 0.4,
  dynamic = false,
) {
  return addMesh(
    group,
    name,
    new THREE.CylinderGeometry(rTop, rBot, h, segs),
    mat(color, metalness, roughness),
    x,
    y,
    z,
    dynamic,
  );
}

/** Rounded-corner horizontal plate (PCB, bezel, base) with exact width w, height h, depth d centered at (x,y,z). */
function createRoundedRectShape(w, d, r) {
  const rr = Math.min(r, w * 0.45, d * 0.45);
  const hw = w / 2;
  const hd = d / 2;
  const s = new THREE.Shape();
  s.moveTo(-hw + rr, -hd);
  s.lineTo(hw - rr, -hd);
  s.quadraticCurveTo(hw, -hd, hw, -hd + rr);
  s.lineTo(hw, hd - rr);
  s.quadraticCurveTo(hw, hd, hw - rr, hd);
  s.lineTo(-hw + rr, hd);
  s.quadraticCurveTo(-hw, hd, -hw, hd - rr);
  s.lineTo(-hw, -hd + rr);
  s.quadraticCurveTo(-hw, -hd, -hw + rr, -hd);
  return s;
}

function addRoundedSlab(
  group,
  name,
  w,
  h,
  d,
  x,
  yBottom,
  z,
  color,
  radius = 0.0012,
  bevel = 0.00025,
  metalness = 0.12,
  roughness = 0.48,
  holes = [],
) {
  const b = Math.min(bevel, h * 0.25, w * 0.12, d * 0.12);
  const shape = createRoundedRectShape(w - b * 2, d - b * 2, Math.max(0.0002, radius - b));
  for (const [hx, hz, hr] of holes) {
    const holePath = new THREE.Path();
    // Shape is in XY, rotated -PI/2 around X -> shapeY maps to -worldZ
    holePath.absarc(hx, -hz, hr, 0, Math.PI * 2, true);
    shape.holes.push(holePath);
  }
  const depth = Math.max(0.0002, h - b * 2);
  const geom = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: b > 0,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 1,
    curveSegments: 4,
  });
  geom.rotateX(-Math.PI / 2);
  geom.translate(0, b, 0);
  return addMesh(group, name, geom, mat(color, metalness, roughness), x, yBottom, z);
}

/** Gold/copper mounting hole annular ring around a drilled PCB corner hole. */
function addMountingRing(group, x, yTop, z, rOuter = 0.0017, rInner = 0.001) {
  const ring = new THREE.Shape();
  ring.absarc(0, 0, rOuter, 0, Math.PI * 2, false);
  const hole = new THREE.Path();
  hole.absarc(0, 0, rInner, 0, Math.PI * 2, true);
  ring.holes.push(hole);
  const g = new THREE.ExtrudeGeometry(ring, { depth: 0.00018, bevelEnabled: false, curveSegments: 8 });
  g.rotateX(-Math.PI / 2);
  addMesh(group, 'mnt_ring', g, mat('#eab308', 0.85, 0.25), x, yTop, z);
}

/** Realistic 2.54mm black header shroud + gold square pins + copper solder pads. */
function addHeaderPins(group, pins, pcbTopY = 0.0022, options = {}) {
  const { shroud = true, pinColor = '#eab308', metalness = 0.88 } = options;
  for (const pin of pins) {
    const [px, py, pz] = pin.localPos;
    // Copper solder pad on PCB top
    addCyl(group, `pad_${pin.id}`, 0.00085, 0.00085, 0.00025, px, pcbTopY + 0.0001, pz, '#d97706', 10, 0.85, 0.28);
    if (shroud) {
      addBox(group, `shroud_${pin.id}`, 0.0021, 0.0016, 0.0021, px, pcbTopY + 0.0008, pz, '#18181b', 0.06, 0.55);
    }
    const pinTop = Math.max(py + 0.0004, pcbTopY + 0.0024);
    const pinBot = Math.min(py - 0.002, pcbTopY - 0.0002);
    const pinH = Math.max(0.0022, pinTop - pinBot);
    addBox(group, `pin_${pin.id}`, 0.00068, pinH, 0.00068, px, pinBot + pinH / 2, pz, pinColor, metalness, 0.22);
  }
}

/** Tiny realistic SMD components (resistor, capacitor, led, ic) for PCB richness. */
function addSmd(group, x, yBase, z, kind = 'res', rotY = 0) {
  const sub = new THREE.Group();
  sub.position.set(x, yBase, z);
  sub.rotation.y = rotY;
  if (kind === 'res' || kind === 'cap') {
    const bodyCol = kind === 'res' ? '#18181b' : '#b45309';
    addBox(sub, 'smd_body', 0.0013, 0.00055, 0.00085, 0, 0.00028, 0, bodyCol, 0.1, 0.45);
    addBox(sub, 'smd_e1', 0.00038, 0.0006, 0.00088, -0.00072, 0.0003, 0, '#e2e8f0', 0.85, 0.22);
    addBox(sub, 'smd_e2', 0.00038, 0.0006, 0.00088, 0.00072, 0.0003, 0, '#e2e8f0', 0.85, 0.22);
  } else if (kind === 'led_green' || kind === 'led_red') {
    addBox(sub, 'smd_led_base', 0.0016, 0.00035, 0.0009, 0, 0.00018, 0, '#f8fafc', 0.1, 0.4);
    addBox(
      sub,
      'smd_led_lens',
      0.001,
      0.00045,
      0.00075,
      0,
      0.00055,
      0,
      kind === 'led_green' ? '#22c55e' : '#ef4444',
      0.05,
      0.25,
    );
  } else if (kind === 'tantalum') {
    addBox(sub, 'tant_body', 0.0032, 0.0015, 0.0018, 0, 0.00075, 0, '#facc15', 0.08, 0.35);
    addBox(sub, 'tant_pol', 0.0005, 0.00155, 0.00182, -0.0011, 0.00078, 0, '#b45309', 0.1, 0.4);
    addBox(sub, 'tant_t1', 0.0004, 0.0009, 0.0015, -0.00165, 0.00045, 0, '#e2e8f0', 0.85, 0.22);
    addBox(sub, 'tant_t2', 0.0004, 0.0009, 0.0015, 0.00165, 0.00045, 0, '#e2e8f0', 0.85, 0.22);
  }
  group.add(sub);
}

/** Blue square 3362 trimpot with white cross-slot adjustment rotor. */
function addTrimpot(group, x, yBase, z, size = 0.0068, h = 0.0055) {
  addRoundedSlab(group, 'pot_body', size, h, size, x, yBase, z, '#0284c7', 0.0006, 0.0002, 0.08, 0.42);
  addCyl(group, 'pot_rotor', size * 0.32, size * 0.32, 0.0007, x, yBase + h + 0.00015, z, '#f8fafc', 12, 0.05, 0.4);
  addBox(group, 'pot_slot1', size * 0.45, 0.0004, 0.0005, x, yBase + h + 0.00045, z, '#475569', 0.1, 0.6);
  addBox(group, 'pot_slot2', 0.0005, 0.0004, size * 0.45, x, yBase + h + 0.00045, z, '#475569', 0.1, 0.6);
}

/** Green Phoenix-style screw terminal block with recessed brass slotted screws. */
function addScrewTerminalBlock(group, x, yBase, z, ways, pitch = 0.005, h = 0.0085, d = 0.0072) {
  const totalW = ways * pitch + 0.0012;
  addRoundedSlab(group, 'term_body', totalW, h, d, x, yBase, z, '#16a34a', 0.0005, 0.00025, 0.06, 0.48);
  for (let i = 0; i < ways; i++) {
    const px = x - ((ways - 1) * pitch) / 2 + i * pitch;
    // Top circular screw well + brass screw head with slot
    addCyl(group, 'term_well', 0.0017, 0.0017, 0.0008, px, yBase + h - 0.0002, z, '#14532d', 12, 0.1, 0.6);
    addCyl(group, 'term_screw', 0.0014, 0.0014, 0.0005, px, yBase + h + 0.00005, z, '#e2e8f0', 12, 0.85, 0.22);
    addBox(group, 'term_slot', 0.0022, 0.0003, 0.00035, px, yBase + h + 0.00025, z, '#475569', 0.3, 0.5);
    // Front wire-entry cavity
    addBox(group, 'term_entry', 0.0028, 0.0032, 0.0012, px, yBase + 0.0028, z - d / 2 + 0.0004, '#0f172a', 0.1, 0.7);
  }
}

/** Adds authentic 7-segment LED bars + decimal point for one digit on top of a display housing. */
function addSevenSegDigit(group, digitIdx, cx, yTop, cz, digitW, digitH) {
  const barT = Math.max(0.00075, digitW * 0.14);
  const hLen = digitW * 0.54;
  const vLen = digitH * 0.34;
  const offX = digitW * 0.32;
  const offZ = digitH * 0.21;
  const segH = 0.00035;
  const offColor = '#331515';

  // Bits: 0=A(top), 1=B(TR), 2=C(BR), 3=D(bot), 4=E(BL), 5=F(TL), 6=G(mid), 7=DP
  const specs = [
    [0, hLen, barT, cx, cz - offZ * 2], // A
    [1, barT, vLen, cx + offX, cz - offZ], // B
    [2, barT, vLen, cx + offX, cz + offZ], // C
    [3, hLen, barT, cx, cz + offZ * 2], // D
    [4, barT, vLen, cx - offX, cz + offZ], // E
    [5, barT, vLen, cx - offX, cz - offZ], // F
    [6, hLen, barT, cx, cz], // G
  ];
  for (const [bit, sw, sd, sx, sz] of specs) {
    addBox(group, `seg_${digitIdx}_${bit}`, sw, segH, sd, sx, yTop + segH * 0.45, sz, offColor, 0.05, 0.32, true);
  }
  addCyl(
    group,
    `seg_${digitIdx}_7`,
    barT * 0.58,
    barT * 0.58,
    segH,
    cx + offX + barT * 1.15,
    yTop + segH * 0.45,
    cz + offZ * 2,
    offColor,
    8,
    0.05,
    0.32,
    true,
  );
}

// ============================================================================
// Component Builders (All 34 Phase B Parts)
// ============================================================================

function buildComponentGroup(type, def) {
  const [w, h, d] = def.size;
  const g = new THREE.Group();

  if (type === 'max7219_matrix') {
    const pcbH = 0.0022;
    const mOffX = w / 2 - 0.0026;
    const mOffZ = d / 2 - 0.0026;
    const holes = [
      [-mOffX, -mOffZ, 0.001],
      [mOffX, -mOffZ, 0.001],
      [-mOffX, mOffZ, 0.001],
      [mOffX, mOffZ, 0.001],
    ];
    addRoundedSlab(g, 'pcb', w, pcbH, d, 0, 0, 0, '#14532d', 0.0018, 0.00025, 0.12, 0.48, holes);
    for (const [hx, hz] of holes) addMountingRing(g, hx, pcbH, hz, 0.0016, 0.001);

    // Beveled matte-black 8x8 matrix block + slightly recessed dark face
    const bodyW = w * 0.84;
    const bodyD = d * 0.82;
    const bodyH = h - pcbH - 0.0004;
    addRoundedSlab(g, 'matrix_body', bodyW, bodyH, bodyD, 0, pcbH, 0, '#111827', 0.0009, 0.00035, 0.08, 0.42);
    // Subtle dark frame rim on top
    addBox(g, 'rim_n', bodyW * 0.96, 0.0004, 0.0009, 0, pcbH + bodyH + 0.0001, -bodyD * 0.47, '#1f2937', 0.1, 0.5);
    addBox(g, 'rim_s', bodyW * 0.96, 0.0004, 0.0009, 0, pcbH + bodyH + 0.0001, bodyD * 0.47, '#1f2937', 0.1, 0.5);
    addBox(g, 'rim_w', 0.0009, 0.0004, bodyD * 0.96, -bodyW * 0.47, pcbH + bodyH + 0.0001, 0, '#1f2937', 0.1, 0.5);
    addBox(g, 'rim_e', 0.0009, 0.0004, bodyD * 0.96, bodyW * 0.47, pcbH + bodyH + 0.0001, 0, '#1f2937', 0.1, 0.5);

    // 64 diffused LED dots (dynamic)
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        addCyl(
          g,
          `dot_${r}_${c}`,
          0.00125,
          0.00135,
          0.0005,
          -0.0115 + c * 0.00328,
          h - 0.00025,
          -0.0115 + r * 0.00328,
          '#450a0a',
          10,
          0.05,
          0.32,
          true,
        );
      }
    }
    addSmd(g, -w * 0.44, pcbH, 0.003, 'cap', Math.PI / 2);
    addSmd(g, w * 0.44, pcbH, -0.003, 'res', Math.PI / 2);
    addHeaderPins(g, def.pins, pcbH, { shroud: false });
  } else if (type === 'seven_seg_1' || type === 'seven_seg_4' || type === 'tm1637_display') {
    const pcbH = 0.002;
    const isTm = type === 'tm1637_display';
    const is4 = type === 'seven_seg_4' || isTm;
    const pcbCol = isTm ? '#1d4ed8' : '#1e293b';
    const holes = isTm
      ? [
          [-w / 2 + 0.0024, -d / 2 + 0.0024, 0.001],
          [w / 2 - 0.0024, -d / 2 + 0.0024, 0.001],
          [-w / 2 + 0.0024, d / 2 - 0.0024, 0.001],
          [w / 2 - 0.0024, d / 2 - 0.0024, 0.001],
        ]
      : [];
    addRoundedSlab(g, 'pcb', w, pcbH, d, 0, 0, 0, pcbCol, 0.0014, 0.00022, 0.12, 0.48, holes);
    for (const [hx, hz] of holes) addMountingRing(g, hx, pcbH, hz, 0.0016, 0.001);

    const bw = isTm ? w * 0.82 : w * 0.94;
    const bd = isTm ? d * 0.72 : d * 0.82;
    const bz = isTm ? -0.0016 : 0;
    const housingH = h - pcbH - 0.0004;
    // Chamfered matte-charcoal LED display module housing
    addRoundedSlab(g, 'display_housing', bw, housingH, bd, 0, pcbH, bz, '#1e293b', 0.0007, 0.0003, 0.08, 0.45);
    // Dark recessed smoked display face
    addBox(g, 'display_face', bw * 0.94, 0.0004, bd * 0.88, 0, pcbH + housingH - 0.0001, bz, '#090d16', 0.05, 0.28);

    const faceY = pcbH + housingH + 0.00005;
    if (is4) {
      const slotW = (bw * 0.86) / 4;
      for (let i = 0; i < 4; i++) {
        const cx = -(bw * 0.43) + slotW * (i + 0.5);
        addSevenSegDigit(g, i, cx, faceY, bz, slotW * 0.72, bd * 0.68);
      }
      if (isTm) {
        // Center clock colon dots
        addCyl(g, 'colon_top', 0.0006, 0.0006, 0.00035, 0, faceY + 0.00018, bz - 0.0022, '#450a0a', 8, 0.05, 0.3);
        addCyl(g, 'colon_bot', 0.0006, 0.0006, 0.00035, 0, faceY + 0.00018, bz + 0.0022, '#450a0a', 8, 0.05, 0.3);
        addSmd(g, w * 0.43, pcbH, 0, 'cap', Math.PI / 2);
      }
    } else {
      addSevenSegDigit(g, 0, 0, faceY, bz, bw * 0.62, bd * 0.68);
    }
    addHeaderPins(g, def.pins, pcbH, { shroud: isTm, pinColor: isTm ? '#eab308' : '#cbd5e1' });
  } else if (type === 'lcd_20x4') {
    const pcbH = 0.0024;
    const holes = [
      [-w / 2 + 0.003, -d / 2 + 0.003, 0.0014],
      [w / 2 - 0.003, -d / 2 + 0.003, 0.0014],
      [-w / 2 + 0.003, d / 2 - 0.003, 0.0014],
      [w / 2 - 0.003, d / 2 - 0.003, 0.0014],
    ];
    addRoundedSlab(g, 'pcb', w, pcbH, d, 0, 0, 0, '#15803d', 0.002, 0.00025, 0.12, 0.48, holes);
    for (const [hx, hz] of holes) addMountingRing(g, hx, pcbH, hz, 0.0024, 0.0014);

    // Metallic black LCD bezel frame with recessed green glass
    const bezW = w * 0.87;
    const bezD = d * 0.80;
    const bezH = h - pcbH;
    addRoundedSlab(g, 'lcd_bezel', bezW, bezH * 0.88, bezD, 0.002, pcbH, 0, '#18181b', 0.0012, 0.0004, 0.32, 0.38);
    // Raised metallic bezel borders framing the glass window
    const winW = w * 0.78;
    const winD = d * 0.64;
    const rimH = bezH * 0.16;
    const rimY = pcbH + bezH * 0.84 + rimH / 2;
    const sideW = (bezW - winW) / 2;
    const sideD = (bezD - winD) / 2;
    addBox(g, 'rim_top', bezW, rimH, sideD, 0.002, rimY, -(winD + sideD) / 2, '#111827', 0.38, 0.34);
    addBox(g, 'rim_bot', bezW, rimH, sideD, 0.002, rimY, (winD + sideD) / 2, '#111827', 0.38, 0.34);
    addBox(g, 'rim_l', sideW, rimH, winD, 0.002 - (winW + sideW) / 2, rimY, 0, '#111827', 0.38, 0.34);
    addBox(g, 'rim_r', sideW, rimH, winD, 0.002 + (winW + sideW) / 2, rimY, 0, '#111827', 0.38, 0.34);
    // Olive-green backlit LCD glass pane sitting cleanly inside the frame
    addBox(g, 'lcd_screen', winW, 0.0006, winD, 0.002, pcbH + bezH * 0.86, 0, '#84cc16', 0.06, 0.25);

    // Top 16-pin solder pad row + I2C contrast trimpot on left
    for (let i = 0; i < 16; i++) {
      addCyl(g, 'lcd_pad', 0.0007, 0.0007, 0.0003, -0.028 + i * 0.00254, pcbH + 0.00015, -d / 2 + 0.0028, '#eab308', 8, 0.85, 0.25);
    }
    addHeaderPins(g, def.pins, pcbH, { shroud: true });
  } else if (type === 'tft_ili9341') {
    const pcbH = 0.0022;
    const holes = [
      [-w / 2 + 0.0028, -d / 2 + 0.0028, 0.0012],
      [w / 2 - 0.0028, -d / 2 + 0.0028, 0.0012],
      [-w / 2 + 0.0028, d / 2 - 0.0028, 0.0012],
      [w / 2 - 0.0028, d / 2 - 0.0028, 0.0012],
    ];
    addRoundedSlab(g, 'pcb', w, pcbH, d, 0, 0, 0, '#dc2626', 0.0018, 0.00025, 0.12, 0.45, holes);
    for (const [hx, hz] of holes) addMountingRing(g, hx, pcbH, hz, 0.002, 0.0012);

    // Metallic silver inner LCD carrier + black glass bezel + glossy obsidian active screen
    const bezW = w * 0.86;
    const bezD = d * 0.78;
    const bezH = h - pcbH;
    addRoundedSlab(g, 'tft_carrier', bezW + 0.0012, bezH * 0.72, bezD + 0.0012, 0, pcbH, -0.002, '#cbd5e1', 0.0008, 0.0002, 0.78, 0.28);
    addRoundedSlab(g, 'tft_bezel', bezW, bezH * 0.34, bezD, 0, pcbH + bezH * 0.66, -0.002, '#0f172a', 0.0008, 0.00025, 0.12, 0.22);
    addBox(g, 'tft_screen', w * 0.78, 0.0004, d * 0.66, 0, h - 0.0002, -0.002, '#020617', 0.08, 0.12);
    // Golden flex-ribbon edge strip
    addBox(g, 'tft_flex', w * 0.32, 0.0003, 0.0022, 0, pcbH + 0.0003, d * 0.39, '#d97706', 0.65, 0.35);
    addSmd(g, -w * 0.4, pcbH, d * 0.36, 'tantalum');
    addSmd(g, w * 0.38, pcbH, d * 0.36, 'res');
    addHeaderPins(g, def.pins, pcbH, { shroud: true });
  } else if (type === 'dht11') {
    const baseH = 0.0022;
    const bodyH = h - baseH;
    // Stepped sky-blue ABS base flange + rounded main housing
    addRoundedSlab(g, 'dht_base', w, baseH, d, 0, 0, 0, '#0369a1', 0.0012, 0.0002, 0.06, 0.45);
    addRoundedSlab(g, 'dht_body', w * 0.94, bodyH, d * 0.94, 0, baseH, 0, '#0ea5e9', 0.0014, 0.00035, 0.06, 0.38);
    // Authentic recessed dark ventilation louver grid on top face (3x4 grid)
    const gridW = w * 0.68;
    const gridD = d * 0.56;
    const gridZ = -0.0015;
    addBox(g, 'dht_grid_bg', gridW, 0.0004, gridD, 0, h - 0.0003, gridZ, '#075985', 0.05, 0.6);
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 4; c++) {
        const sx = -gridW * 0.36 + c * (gridW * 0.24);
        const sz = gridZ - gridD * 0.3 + r * (gridD * 0.3);
        addBox(g, 'dht_slot', gridW * 0.16, 0.00055, gridD * 0.18, sx, h - 0.0002, sz, '#0c4a6e', 0.05, 0.7);
      }
    }
    addHeaderPins(g, def.pins, baseH, { shroud: false, pinColor: '#e2e8f0' });
  } else if (type === 'ds18b20' || type === 'transistor_npn' || type === 'transistor_pnp') {
    // Authentic TO-92 D-shaped molded black epoxy body standing on 3 tinned-silver leads
    const bodyBotY = h * 0.38;
    const bodyH = h - bodyBotY;
    const r = Math.min(w, d) * 0.48;
    // Build extruded D-profile in XZ (curved back -Z, flat front +Z)
    const shape = new THREE.Shape();
    const flatY = -d * 0.22; // shapeY = -worldZ -> flat front at +Z = d*0.22
    shape.moveTo(-r, flatY);
    shape.lineTo(r, flatY);
    shape.absarc(0, flatY, r, 0, Math.PI, false);
    shape.closePath();
    const b = 0.00035;
    const to92Geom = new THREE.ExtrudeGeometry(shape, {
      depth: Math.max(0.001, bodyH - b * 2),
      bevelEnabled: true,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: 2,
      curveSegments: 14,
    });
    to92Geom.rotateX(-Math.PI / 2);
    to92Geom.translate(0, b, 0);
    // Keep exact XZ footprint centered and grounded via subtle breadboard carrier bar + 3 silver leads
    const bodyCol = type === 'transistor_pnp' ? '#1e293b' : '#111827';
    addMesh(g, 'to92_body', to92Geom, mat(bodyCol, 0.12, 0.4), 0, bodyBotY, d * 0.08);
    // Thin matte mounting footpad + 3 tall metallic silver leads reaching Y = 0
    addRoundedSlab(g, 'lead_foot', w, 0.0007, d, 0, 0, 0, '#1e293b', 0.0008, 0.00015, 0.15, 0.6);
    for (const pin of def.pins) {
      const [px, , pz] = pin.localPos;
      addBox(g, `lead_${pin.id}`, 0.00055, bodyBotY + 0.0006, 0.00045, px, (bodyBotY + 0.0006) / 2, pz, '#e2e8f0', 0.9, 0.2);
    }
  } else if (type === 'bme280') {
    const pcbH = 0.002;
    const holes = [
      [-w / 2 + 0.0022, -d / 2 + 0.0022, 0.0009],
      [w / 2 - 0.0022, -d / 2 + 0.0022, 0.0009],
    ];
    addRoundedSlab(g, 'pcb', w, pcbH, d, 0, 0, 0, '#6d28d9', 0.0014, 0.0002, 0.12, 0.45, holes);
    for (const [hx, hz] of holes) addMountingRing(g, hx, pcbH, hz, 0.0015, 0.0009);

    // Authentic brushed-stainless BME280 LGA metallic lid with circular pressure vent hole
    const canH = h - pcbH;
    addRoundedSlab(g, 'sensor_can', 0.0046, canH, 0.0046, 0, pcbH, -0.0025, '#e2e8f0', 0.0004, 0.0002, 0.92, 0.18);
    addCyl(g, 'vent_hole', 0.00055, 0.00055, 0.0003, 0.0009, h - 0.0001, -0.0033, '#0f172a', 10, 0.1, 0.8);
    addSmd(g, -0.0048, pcbH, -0.001, 'res', Math.PI / 2);
    addSmd(g, 0.0048, pcbH, -0.001, 'res', Math.PI / 2);
    addSmd(g, 0, pcbH, 0.0025, 'cap');
    addHeaderPins(g, def.pins, pcbH, { shroud: false });
  } else if (type === 'pir_sensor') {
    const pcbH = 0.0022;
    const holes = [
      [-w / 2 + 0.0025, 0, 0.0011],
      [w / 2 - 0.0025, 0, 0.0011],
    ];
    addRoundedSlab(g, 'pcb', w, pcbH, d, 0, 0, 0, '#15803d', 0.0016, 0.00025, 0.12, 0.48, holes);
    for (const [hx, hz] of holes) addMountingRing(g, hx, pcbH, hz, 0.0018, 0.0011);

    // White Fresnel lens collar base
    const collarW = Math.min(w, d) * 0.78;
    addRoundedSlab(g, 'pir_collar', collarW, 0.0028, collarW, 0, pcbH, -0.0012, '#e2e8f0', 0.0012, 0.00025, 0.04, 0.55);

    // Faceted geodesic Fresnel dome (low-poly icosahedron hemisphere style for authentic PIR lens facets!)
    const domeR = collarW * 0.46;
    const domeGeom = new THREE.SphereGeometry(domeR, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
    domeGeom.computeVertexNormals(); // flat-shaded faceted Fresnel look!
    const domeH = h - (pcbH + 0.0028);
    domeGeom.scale(1, domeH / domeR, 1);
    addMesh(g, 'pir_dome', domeGeom, mat('#f8fafc', 0.03, 0.52), 0, pcbH + 0.0028, -0.0012, true);

    // Side orange sensitivity/delay adjustment trimpots + yellow jumper
    addTrimpot(g, -w * 0.38, pcbH, d * 0.34, 0.0046, 0.0036);
    addTrimpot(g, w * 0.38, pcbH, d * 0.34, 0.0046, 0.0036);
    addBox(g, 'pir_jumper', 0.0022, 0.0038, 0.0045, w * 0.42, pcbH + 0.0019, -d * 0.3, '#facc15', 0.05, 0.45);
    addHeaderPins(g, def.pins, pcbH, { shroud: true });
  } else if (type === 'mq2_gas') {
    const pcbH = 0.0022;
    const holes = [
      [-w / 2 + 0.0024, -d / 2 + 0.0024, 0.001],
      [w / 2 - 0.0024, -d / 2 + 0.0024, 0.001],
    ];
    addRoundedSlab(g, 'pcb', w, pcbH, d, 0, 0, 0, '#1e3a8a', 0.0016, 0.00025, 0.12, 0.48, holes);
    for (const [hx, hz] of holes) addMountingRing(g, hx, pcbH, hz, 0.0016, 0.001);

    // Bakelite brown base ring + stainless double-ring steel mesh cage + top crimp bezel
    const cx = -0.0055;
    const cz = -0.001;
    const cageH = h - pcbH - 0.0022;
    addCyl(g, 'mq2_bakelite', 0.0086, 0.0088, 0.0022, cx, pcbH + 0.0011, cz, '#78350f', 20, 0.1, 0.55);
    addCyl(g, 'mq2_mesh', 0.0076, 0.008, cageH - 0.0012, cx, pcbH + 0.0022 + (cageH - 0.0012) / 2, cz, '#cbd5e1', 16, 0.85, 0.32);
    // Vertical metallic cage ribs + top polished steel crimp ring
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      addBox(
        g,
        'mq2_rib',
        0.0006,
        cageH - 0.0008,
        0.0006,
        cx + Math.cos(a) * 0.0079,
        pcbH + 0.0022 + cageH / 2,
        cz + Math.sin(a) * 0.0079,
        '#94a3b8',
        0.88,
        0.24,
      );
    }
    addCyl(g, 'mq2_cap', 0.0081, 0.0078, 0.0014, cx, h - 0.0007, cz, '#e2e8f0', 20, 0.9, 0.2);
    addCyl(g, 'mq2_cap_inner', 0.0062, 0.0062, 0.0004, cx, h - 0.00018, cz, '#94a3b8', 16, 0.78, 0.35);

    // Sensitivity blue trimpot + LM393 comparator + status SMD LEDs
    addTrimpot(g, 0.0095, pcbH, -0.0025, 0.0068, 0.0056);
    addBox(g, 'lm393', 0.0046, 0.0014, 0.0038, 0.0095, pcbH + 0.0007, 0.0045, '#0f172a', 0.1, 0.45);
    addSmd(g, 0.004, pcbH, 0.006, 'led_green');
    addSmd(g, 0.004, pcbH, 0.003, 'led_red');
    addHeaderPins(g, def.pins, pcbH, { shroud: false });
  } else if (type === 'soil_moisture') {
    const pcbH = 0.002;
    // Sculpted fork-shaped soil probe PCB with pointed tips
    addRoundedSlab(g, 'pcb_head', w, pcbH + 0.0004, d * 0.32, 0, 0, -d * 0.34, '#18181b', 0.0016, 0.00022, 0.12, 0.45);
    // Top electronics housing / SMD 555 + regulator + passives
    addRoundedSlab(g, 'soil_cap_blk', w * 0.78, h - pcbH - 0.0004, d * 0.22, 0, pcbH + 0.0004, -d * 0.33, '#0f172a', 0.001, 0.00025, 0.1, 0.42);
    addSmd(g, -0.005, pcbH + 0.0004, -d * 0.22, 'res');
    addSmd(g, 0.005, pcbH + 0.0004, -d * 0.22, 'cap');

    // Two tapered fork prongs with bright gold sensing electrodes
    for (const side of [-1, 1]) {
      const px = side * w * 0.28;
      const prongW = w * 0.34;
      const prongD = d * 0.68;
      addRoundedSlab(g, `prong_${side}`, prongW, pcbH, prongD, px, 0, d * 0.16, '#18181b', 0.0018, 0.0002, 0.12, 0.45);
      // Raised gold sensing strip on top
      addRoundedSlab(
        g,
        `pad_${side}`,
        prongW * 0.66,
        0.00045,
        prongD * 0.84,
        px,
        pcbH,
        d * 0.17,
        '#eab308',
        0.0012,
        0.0001,
        0.9,
        0.22,
      );
    }
    addHeaderPins(g, def.pins, pcbH + 0.0004, { shroud: false });
  } else if (type === 'rfid_mfrc522') {
    const pcbH = 0.0022;
    const holes = [
      [-w / 2 + 0.0026, -d / 2 + 0.0026, 0.0012],
      [w / 2 - 0.0026, -d / 2 + 0.0026, 0.0012],
      [-w / 2 + 0.0026, d / 2 - 0.0026, 0.0012],
      [w / 2 - 0.0026, d / 2 - 0.0026, 0.0012],
    ];
    addRoundedSlab(g, 'pcb', w, pcbH, d, 0, 0, 0, '#1d4ed8', 0.002, 0.00025, 0.12, 0.45, holes);
    for (const [hx, hz] of holes) addMountingRing(g, hx, pcbH, hz, 0.002, 0.0012);

    // 3 concentric raised copper/silver RFID 13.56 MHz PCB antenna trace loops
    for (let ring = 0; ring < 3; ring++) {
      const rw = w * (0.78 - ring * 0.1);
      const rd = d * (0.56 - ring * 0.08);
      const t = 0.00085;
      const cz = -0.0065;
      const col = ring === 1 ? '#93c5fd' : '#e2e8f0';
      addBox(g, 'ant_n', rw, 0.00035, t, 0, pcbH + 0.00018, cz - rd / 2, col, 0.72, 0.28);
      addBox(g, 'ant_s', rw, 0.00035, t, 0, pcbH + 0.00018, cz + rd / 2, col, 0.72, 0.28);
      addBox(g, 'ant_w', t, 0.00035, rd, -rw / 2, pcbH + 0.00018, cz, col, 0.72, 0.28);
      addBox(g, 'ant_e', t, 0.00035, rd, rw / 2, pcbH + 0.00018, cz, col, 0.72, 0.28);
    }

    // Central QFN-32 MFRC522 chip + 27.12 MHz metallic crystal can + SMD parts + LED
    const icH = h - pcbH;
    addRoundedSlab(g, 'rfid_ic', 0.0075, icH * 0.55, 0.0075, 0, pcbH, 0.0115, '#0f172a', 0.0004, 0.0002, 0.12, 0.38);
    // Silver oval-ish crystal oscillator
    addRoundedSlab(g, 'rfid_xtal', 0.0085, icH, 0.0036, -0.0105, pcbH, 0.0125, '#e2e8f0', 0.0016, 0.0003, 0.92, 0.18);
    addSmd(g, 0.0105, pcbH, 0.0105, 'cap');
    addSmd(g, 0.0105, pcbH, 0.0135, 'res');
    addSmd(g, 0.0125, pcbH, 0.017, 'led_red');
    addHeaderPins(g, def.pins, pcbH, { shroud: false });
  } else if (type === 'hx711_loadcell') {
    const pcbH = 0.0022;
    // Machined brushed-aluminum strain-gauge load bar (with signature twin-hole cutout recess + white epoxy seal)
    const barW = w;
    const barH = h * 0.62;
    const barD = d * 0.52;
    const barZ = -d * 0.24;
    addRoundedSlab(g, 'load_bar', barW, barH, barD, 0, 0, barZ, '#cbd5e1', 0.001, 0.00035, 0.85, 0.24);
    // Dark recessed strain-gauge figure-8 cutout hint on front/back faces
    addCyl(g, 'cut_l', 0.0022, 0.0022, barD + 0.0004, -0.0035, barH * 0.5, barZ, '#334155', 12, 0.4, 0.5);
    addCyl(g, 'cut_r', 0.0022, 0.0022, barD + 0.0004, 0.0035, barH * 0.5, barZ, '#334155', 12, 0.4, 0.5);
    g.children[g.children.length - 1].rotation.x = Math.PI / 2;
    g.children[g.children.length - 2].rotation.x = Math.PI / 2;
    // White silicone strain-gauge seal on top + weighing platform pad on left end
    addRoundedSlab(g, 'gauge_seal', 0.013, 0.0012, barD * 0.65, 0, barH, barZ, '#f8fafc', 0.0008, 0.0002, 0.04, 0.45);
    addRoundedSlab(g, 'hx711_plate', w * 0.34, h - barH, barD * 0.88, -w * 0.3, barH, barZ, '#94a3b8', 0.001, 0.0003, 0.72, 0.3);
    // Two stainless mounting bolts on the right fixed end
    addCyl(g, 'bolt1', 0.0018, 0.0018, 0.0014, w * 0.36, barH + 0.0007, barZ, '#e2e8f0', 12, 0.9, 0.2);
    addCyl(g, 'bolt2', 0.0018, 0.0018, 0.0014, w * 0.24, barH + 0.0007, barZ, '#e2e8f0', 12, 0.9, 0.2);

    // Green HX711 amplifier breakout PCB beside the load bar
    const pcbW = w * 0.64;
    const pcbD = d * 0.44;
    const pcbZ = d * 0.28;
    addRoundedSlab(g, 'hx711_pcb', pcbW, pcbH, pcbD, 0, 0, pcbZ, '#15803d', 0.0012, 0.0002, 0.12, 0.48);
    addRoundedSlab(g, 'hx711_ic', 0.0095, 0.0015, 0.0042, 0, pcbH, pcbZ - 0.001, '#0f172a', 0.0003, 0.00015, 0.1, 0.42);
    addSmd(g, -0.008, pcbH, pcbZ - 0.001, 'cap');
    addSmd(g, 0.008, pcbH, pcbZ - 0.001, 'res');
    addHeaderPins(g, def.pins, pcbH, { shroud: false });
  } else if (type === 'joystick') {
    const pcbH = 0.0022;
    const holes = [
      [-w / 2 + 0.0025, -d / 2 + 0.0025, 0.0012],
      [w / 2 - 0.0025, -d / 2 + 0.0025, 0.0012],
      [-w / 2 + 0.0025, d / 2 - 0.0025, 0.0012],
      [w / 2 - 0.0025, d / 2 - 0.0025, 0.0012],
    ];
    addRoundedSlab(g, 'pcb', w, pcbH, d, 0, 0, 0, '#18181b', 0.0018, 0.00025, 0.12, 0.48, holes);
    for (const [hx, hz] of holes) addMountingRing(g, hx, pcbH, hz, 0.002, 0.0012);

    // Steel-framed 2-axis gimbal cube + 2 side rotary potentiometer barrels (classic KY-023 look!)
    const gz = -0.002;
    addRoundedSlab(g, 'gimbal_base', 0.017, 0.0105, 0.017, 0, pcbH, gz, '#64748b', 0.0008, 0.0003, 0.72, 0.32);
    // Dark inner gimbal recess
    addBox(g, 'gimbal_inner', 0.013, 0.003, 0.013, 0, pcbH + 0.0095, gz, '#1e293b', 0.2, 0.55);
    // Side green/teal X & Y potentiometer housings
    addRoundedSlab(g, 'pot_x', 0.0032, 0.0088, 0.0095, 0.01, pcbH, gz, '#0f766e', 0.0005, 0.0002, 0.1, 0.45);
    addRoundedSlab(g, 'pot_y', 0.0095, 0.0088, 0.0032, 0, pcbH, gz - 0.01, '#0f766e', 0.0005, 0.0002, 0.1, 0.45);
    // Tactile click switch box on opposite side
    addBox(g, 'sw_box', 0.0035, 0.006, 0.0065, -0.01, pcbH + 0.003, gz, '#334155', 0.2, 0.5);

    // Dynamic central shaft (local origin centered, placed at [0, 0.0165, -0.002])
    addCyl(g, 'joy_shaft', 0.0028, 0.0034, 0.0075, 0, 0.0165, gz, '#cbd5e1', 14, 0.72, 0.28, true);

    // Dynamic sculpted concave rubber thumbstick cap via LatheGeometry (local origin at y=0, placed at [0, 0.023, -0.002])
    const profile = [
      new THREE.Vector2(0.0045, -0.003),
      new THREE.Vector2(0.0088, -0.0018),
      new THREE.Vector2(0.0112, 0.0005),
      new THREE.Vector2(0.0115, 0.0024),
      new THREE.Vector2(0.0102, 0.003), // raised outer grip rim
      new THREE.Vector2(0.0065, 0.0022), // concave thumb dish
      new THREE.Vector2(0.0, 0.0018),
    ];
    const capGeom = new THREE.LatheGeometry(profile, 22);
    addMesh(g, 'joy_cap', capGeom, mat('#111827', 0.08, 0.62), 0, h - 0.003, gz, true);
    addHeaderPins(g, def.pins, pcbH, { shroud: true });
  } else if (type === 'rotary_encoder') {
    const pcbH = 0.0022;
    const holes = [
      [-w / 2 + 0.0025, -d / 2 + 0.0025, 0.0011],
      [w / 2 - 0.0025, -d / 2 + 0.0025, 0.0011],
    ];
    addRoundedSlab(g, 'pcb', w, pcbH, d, 0, 0, 0, '#18181b', 0.0016, 0.00025, 0.12, 0.48, holes);
    for (const [hx, hz] of holes) addMountingRing(g, hx, pcbH, hz, 0.0018, 0.0011);

    const ez = -0.002;
    // Classic EC11 blue body + brushed metallic top cover + 4 corner crimps
    addRoundedSlab(g, 'enc_body', 0.0126, 0.0056, 0.0126, 0, pcbH, ez, '#0284c7', 0.0008, 0.00025, 0.1, 0.42);
    addRoundedSlab(g, 'enc_lid', 0.013, 0.0012, 0.013, 0, pcbH + 0.0056, ez, '#cbd5e1', 0.0008, 0.0002, 0.88, 0.24);
    // Threaded bushing collar + hexagonal nut
    addCyl(g, 'enc_bushing', 0.0038, 0.0038, 0.0032, 0, pcbH + 0.0084, ez, '#94a3b8', 16, 0.85, 0.28);
    addCyl(g, 'enc_hexnut', 0.0056, 0.0056, 0.0016, 0, pcbH + 0.0076, ez, '#cbd5e1', 6, 0.88, 0.22);

    // Dynamic knurled metallic shaft (centered at y = 0.0156 so GlbDynamicLayer rotates around Y cleanly!)
    const shaftH = h - 0.0092;
    const shaftCy = 0.0092 + shaftH / 2;
    // Build knurled cylinder + top indicator notch baked into one dynamic geometry
    const shaftParts = [
      new THREE.CylinderGeometry(0.0031, 0.0031, shaftH, 18),
    ];
    const topCap = new THREE.CylinderGeometry(0.0029, 0.0031, 0.0006, 18);
    topCap.translate(0, shaftH / 2 - 0.0003, 0);
    shaftParts.push(topCap);
    // Indicator groove rib on top
    const notch = new THREE.BoxGeometry(0.0058, 0.0004, 0.0008);
    notch.translate(0, shaftH / 2 - 0.0002, 0);
    shaftParts.push(notch);
    const mergedShaft = mergeGeometries(shaftParts);
    addMesh(g, 'enc_shaft', mergedShaft, mat('#e2e8f0', 0.9, 0.2), 0, shaftCy, ez, true);

    addSmd(g, -0.007, pcbH, 0.006, 'res');
    addSmd(g, 0.007, pcbH, 0.006, 'res');
    addHeaderPins(g, def.pins, pcbH, { shroud: true });
  } else if (type === 'dip_switch_8') {
    const bodyBot = 0.0016;
    const bodyH = h * 0.72 - bodyBot;
    // Matte-red chamfered DIP-16 switch housing
    addRoundedSlab(g, 'dip_base', w, bodyH, d, 0, bodyBot, 0, '#dc2626', 0.0009, 0.00035, 0.08, 0.42);
    // Thin dark carrier lip at Y=0 + 16 realistic bent tinned-silver DIP leads
    addBox(g, 'dip_well_bar', w * 0.84, 0.0012, d * 0.42, 0, bodyBot + bodyH - 0.0003, 0, '#18181b', 0.08, 0.65);
    for (const pin of def.pins) {
      const [px, , pz] = pin.localPos;
      addBox(g, `lead_${pin.id}`, 0.0006, bodyBot + 0.0012, 0.00045, px, (bodyBot + 0.0012) / 2, pz, '#e2e8f0', 0.88, 0.22);
    }
    // 8 crisp dynamic white actuator sliders sitting inside the recessed dark wells
    for (let i = 0; i < 8; i++) {
      const x = -((7 * 0.00254) / 2) + i * 0.00254;
      addBox(g, `dip_sw_${i}`, 0.0015, h * 0.28, 0.0028, x, h * 0.86, 0.0014, '#f8fafc', 0.05, 0.35, true);
    }
  } else if (type === 'relay_2ch') {
    const pcbH = 0.0022;
    const holes = [
      [-w / 2 + 0.0028, -d / 2 + 0.0028, 0.0013],
      [w / 2 - 0.0028, -d / 2 + 0.0028, 0.0013],
      [-w / 2 + 0.0028, d / 2 - 0.0028, 0.0013],
      [w / 2 - 0.0028, d / 2 - 0.0028, 0.0013],
    ];
    addRoundedSlab(g, 'pcb', w, pcbH, d, 0, 0, 0, '#1e3a8a', 0.002, 0.00025, 0.12, 0.48, holes);
    for (const [hx, hz] of holes) addMountingRing(g, hx, pcbH, hz, 0.0022, 0.0013);

    // 2 glossy sky-blue SRD-05VDC relay cubes with chamfered top edges
    const relayH = h - pcbH - 0.0014;
    for (let i = 0; i < 2; i++) {
      const rx = i === 0 ? -0.0115 : 0.0115;
      addRoundedSlab(g, `relay_coil_${i + 1}`, 0.019, relayH, 0.0155, rx, pcbH, 0.0015, '#0284c7', 0.0009, 0.0004, 0.08, 0.3);
      // Dark top indicator window + dynamic moving white armature indicator
      addBox(g, `arm_well_${i + 1}`, 0.009, 0.0006, 0.0046, rx, pcbH + relayH, 0.0015, '#0f172a', 0.1, 0.5);
      addBox(g, `armature_${i + 1}`, 0.0042, 0.0014, 0.0036, rx, h - 0.0007, 0.0015, '#f8fafc', 0.55, 0.28, true);
      // Optocoupler PC817 + status SMD LED + flyback diode
      addRoundedSlab(g, `opto_${i + 1}`, 0.0048, 0.0026, 0.0062, rx, pcbH, 0.013, '#111827', 0.0003, 0.00015, 0.1, 0.45);
      addBox(g, `relay_led_${i + 1}`, 0.0018, 0.0009, 0.0014, rx + 0.0055, pcbH + 0.00045, 0.0135, '#14532d', 0.05, 0.3, true);
      addCyl(g, `diode_${i + 1}`, 0.0008, 0.0008, 0.0036, rx - 0.0055, pcbH + 0.0008, 0.013, '#18181b', 8, 0.15, 0.45);
      g.children[g.children.length - 1].rotation.z = Math.PI / 2;
    }

    // Two 3-way green Phoenix screw terminal blocks with brass slotted screws
    addScrewTerminalBlock(g, -0.015, pcbH, -0.0155, 3, 0.005, 0.0095, 0.0076);
    addScrewTerminalBlock(g, 0.015, pcbH, -0.0155, 3, 0.005, 0.0095, 0.0076);
    addHeaderPins(g, def.pins.filter((p) => p.localPos[2] > 0), pcbH, { shroud: true });
    addHeaderPins(g, def.pins.filter((p) => p.localPos[2] < 0), pcbH, { shroud: false, pinColor: '#eab308' });
  } else if (type === 'tb6612fng') {
    const pcbH = 0.0022;
    addRoundedSlab(g, 'pcb', w, pcbH, d, 0, 0, 0, '#dc2626', 0.0014, 0.00022, 0.12, 0.45);
    // Central SSOP-24 TB6612FNG IC with metallic gull-wing leads on both sides
    const icH = h - pcbH;
    addRoundedSlab(g, 'tb_ic', 0.0086, icH, 0.0064, 0, pcbH, 0, '#0f172a', 0.00035, 0.0002, 0.12, 0.38);
    addCyl(g, 'tb_dot', 0.0006, 0.0006, 0.0002, -0.003, h - 0.00005, -0.002, '#64748b', 8, 0.1, 0.5);
    for (let i = 0; i < 8; i++) {
      const lx = -0.0035 + i * 0.001;
      addBox(g, 'gull_n', 0.00035, 0.0006, 0.0012, lx, pcbH + 0.0003, -0.0036, '#e2e8f0', 0.88, 0.22);
      addBox(g, 'gull_s', 0.00035, 0.0006, 0.0012, lx, pcbH + 0.0003, 0.0036, '#e2e8f0', 0.88, 0.22);
    }
    addSmd(g, -0.0075, pcbH, 0, 'cap', Math.PI / 2);
    addSmd(g, 0.0075, pcbH, 0, 'cap', Math.PI / 2);
    addSmd(g, 0, pcbH, -0.0055, 'res');
    addHeaderPins(g, def.pins, pcbH, { shroud: true });
  } else if (type === 'dc_motor') {
    // Iconic Yellow TT Dual-Shaft Geared DC Motor!
    const gbW = w * 0.62;
    const gbH = h;
    const gbD = d * 0.8;
    const gbX = w * 0.19;
    // Chamfered yellow ABS gearbox housing
    addRoundedSlab(g, 'gearbox', gbW, gbH, gbD, gbX, 0, 0, '#eab308', 0.0022, 0.0005, 0.08, 0.38);
    // Gearbox side reinforcement rib + top/bottom mounting ear tabs
    addBox(g, 'gb_rib', gbW * 0.86, 0.0016, gbD + 0.0006, gbX, h * 0.5, 0, '#ca8a04', 0.08, 0.45);
    addCyl(g, 'gb_hole1', 0.0018, 0.0018, gbD + 0.0008, gbX + 0.008, h * 0.78, 0, '#713f12', 12, 0.1, 0.6);
    g.children[g.children.length - 1].rotation.x = Math.PI / 2;
    addCyl(g, 'gb_hole2', 0.0018, 0.0018, gbD + 0.0008, gbX + 0.008, h * 0.22, 0, '#713f12', 12, 0.1, 0.6);
    g.children[g.children.length - 1].rotation.x = Math.PI / 2;

    // Brushed-steel cylindrical DC motor can + black retention strap + dark rear plastic endbell
    const canR = d * 0.4;
    const canLen = w * 0.34;
    const canX = -w * 0.29;
    const can = addCyl(g, 'motor_can', canR, canR, canLen, canX, h / 2, 0, '#cbd5e1', 20, 0.86, 0.24);
    can.rotation.z = Math.PI / 2;
    const strap = addCyl(g, 'motor_strap', canR + 0.0006, canR + 0.0006, 0.0045, -w * 0.14, h / 2, 0, '#18181b', 20, 0.1, 0.5);
    strap.rotation.z = Math.PI / 2;
    const endbell = addCyl(g, 'motor_endbell', canR * 0.96, canR * 0.96, 0.0032, -w * 0.47, h / 2, 0, '#1e293b', 20, 0.12, 0.5);
    endbell.rotation.z = Math.PI / 2;

    // Copper solder terminals M+ / M- at rear
    for (const pin of def.pins) {
      const [px, py, pz] = pin.localPos;
      addBox(g, `term_${pin.id}`, 0.0032, 0.0022, 0.0008, px, py, pz, '#d97706', 0.88, 0.25);
    }

    // Dynamic white double-D output axle (centered at [0.012, h/2, 0] so GlbDynamicLayer spins around Z cleanly!)
    const axleParts = [];
    const mainAxle = new THREE.CylinderGeometry(0.0031, 0.0031, d, 14);
    mainAxle.rotateX(Math.PI / 2);
    axleParts.push(mainAxle);
    // Cross-slot wing key on axle tips so rotation is visibly obvious!
    const keyBar = new THREE.BoxGeometry(0.0074, 0.0014, d * 0.96);
    axleParts.push(keyBar);
    addMesh(g, 'motor_shaft', mergeGeometries(axleParts), mat('#f8fafc', 0.12, 0.35), 0.012, h / 2, 0, true);
  } else if (type === 'regulator_ams1117') {
    const pcbH = 0.002;
    addRoundedSlab(g, 'pcb', w, pcbH, d, 0, 0, 0, '#15803d', 0.0012, 0.0002, 0.12, 0.48);
    // Authentic SOT-223 black IC + wide silver heatsink tab + 3 gull-wing leads
    const icH = h - pcbH;
    addRoundedSlab(g, 'sot223_body', 0.0064, icH, 0.0036, 0, pcbH, -0.0012, '#0f172a', 0.0003, 0.00018, 0.12, 0.38);
    addBox(g, 'sot223_tab', 0.0034, 0.0006, 0.0022, 0, pcbH + 0.0003, -0.0038, '#e2e8f0', 0.9, 0.2);
    for (const lx of [-0.0022, 0, 0.0022]) {
      addBox(g, 'sot_leg', 0.00075, 0.00055, 0.0016, lx, pcbH + 0.00028, 0.0012, '#e2e8f0', 0.9, 0.2);
    }
    // Two chunky yellow tantalum decoupling capacitors + red power SMD LED
    addSmd(g, -0.0046, pcbH, -0.0015, 'tantalum', Math.PI / 2);
    addSmd(g, 0.0046, pcbH, -0.0015, 'tantalum', Math.PI / 2);
    addSmd(g, -0.0046, pcbH, 0.0028, 'led_red');
    addHeaderPins(g, def.pins, pcbH, { shroud: false });
  } else if (type === 'capacitor') {
    // Realistic Radial Electrolytic Aluminum Capacitor (can switch to orange ceramic in GlbDynamicLayer)
    const r = w * 0.495;
    const baseY = 0.003;
    const canH = h - baseY - 0.0005;
    // Rubber bottom bung + subtle alignment seat + 2 silver radial leads to Y=0
    addCyl(g, 'cap_bung', r * 0.92, r * 0.92, 0.001, 0, baseY - 0.0004, 0, '#18181b', 18, 0.05, 0.7);
    addCyl(g, 'cap_foot', r, r, 0.0005, 0, 0.00025, 0, '#334155', 18, 0.2, 0.6);
    for (const pin of def.pins) {
      const [px, , pz] = pin.localPos;
      addCyl(g, `lead_${pin.id}`, 0.00035, 0.00035, baseY + 0.0004, px, (baseY + 0.0004) / 2, pz, '#e2e8f0', 8, 0.9, 0.2);
    }
    // Dynamic blue PVC sleeve cylinder (centered at local origin for color tinting)
    addCyl(g, 'cap_body', r, r, canH, 0, baseY + canH / 2, 0, '#1d4ed8', 22, 0.22, 0.3, true);
    // Dynamic vertical silver-white polarity stripe on cathode (+) side
    addBox(g, 'cap_stripe', 0.0014, canH * 0.92, 0.0022, r * 0.92, baseY + canH / 2, 0, '#e2e8f0', 0.15, 0.35, true);
    // Brushed aluminum top pressure-relief vent cap with stamped K/cross score lines
    addCyl(g, 'cap_top_al', r * 0.9, r * 0.95, 0.0006, 0, h - 0.0003, 0, '#e2e8f0', 22, 0.92, 0.18);
    addBox(g, 'vent_score_1', r * 1.4, 0.0002, 0.00035, 0, h - 0.00005, 0, '#94a3b8', 0.6, 0.4);
    addBox(g, 'vent_score_2', 0.00035, 0.0002, r * 1.4, 0, h - 0.00005, 0, '#94a3b8', 0.6, 0.4);
  } else if (type === 'mosfet_n') {
    // True TO-220 Power MOSFET Package with circular M3 heatsink mounting hole!
    const leadH = h * 0.32;
    const bodyH = h * 0.38;
    const tabH = h - leadH - bodyH;
    const tabD = d * 0.28;
    const tabZ = -d * 0.26;

    // Extruded brushed-aluminum heatsink tab with real circular M3 mounting hole
    const tabShape = createRoundedRectShape(w * 0.96, tabH, 0.0008);
    const hole = new THREE.Path();
    hole.absarc(0, 0.0002, 0.0018, 0, Math.PI * 2, true);
    tabShape.holes.push(hole);
    const tabGeom = new THREE.ExtrudeGeometry(tabShape, {
      depth: tabD,
      bevelEnabled: true,
      bevelThickness: 0.00018,
      bevelSize: 0.00018,
      bevelSegments: 2,
      curveSegments: 14,
    });
    tabGeom.translate(0, 0, -tabD / 2);
    addMesh(g, 'to220_tab', tabGeom, mat('#e2e8f0', 0.92, 0.2), 0, leadH + bodyH + tabH / 2, tabZ);

    // Chamfered black molded epoxy body with lower shoulder step
    addRoundedSlab(g, 'to220_body', w * 0.98, bodyH, d * 0.78, 0, leadH, d * 0.04, '#111827', 0.0005, 0.0003, 0.1, 0.42);
    // Subtle dark alignment seat at Y=0 + 3 stepped metallic leads (G, D, S)
    addRoundedSlab(g, 'lead_seat', w, 0.0006, d, 0, 0, 0, '#1e293b', 0.0006, 0.0001, 0.15, 0.6);
    for (const pin of def.pins) {
      const [px, , pz] = pin.localPos;
      // Wide upper shoulder + narrower lower pin
      addBox(g, `sh_${pin.id}`, 0.0012, leadH * 0.38, 0.00055, px, leadH - (leadH * 0.38) / 2, pz, '#cbd5e1', 0.9, 0.2);
      addBox(g, `lead_${pin.id}`, 0.00072, leadH, 0.00048, px, leadH / 2, pz, '#e2e8f0', 0.92, 0.18);
    }
  } else {
    // All 9 DIP ICs: 74HC595, 74HC165, 74HC00/04/08/32/86, CI 555, LM358
    // Authentic trapezoidal beveled Texas Instruments DIP-8 / DIP-14 / DIP-16 package!
    const legH = 0.0024;
    const pkgH = h - legH;
    const pkgD = d * 0.72;
    // Lower half slightly wider, upper half chamfered for crisp light-catching edge highlights
    addRoundedSlab(g, 'dip_lower', w * 0.96, pkgH * 0.48, pkgD, 0, legH, 0, '#18181b', 0.0005, 0.00025, 0.12, 0.44);
    addRoundedSlab(g, 'dip_upper', w * 0.93, pkgH * 0.56, pkgD * 0.94, 0, legH + pkgH * 0.44, 0, '#0f172a', 0.0005, 0.0003, 0.14, 0.38);
    // Pin-1 U-notch on left edge + subtle circular Pin-1 dimple on bottom-left corner
    addCyl(g, 'dip_notch', 0.001, 0.001, 0.0006, -w * 0.4, h - 0.0003, 0, '#475569', 10, 0.1, 0.55);
    addCyl(g, 'dip_p1_dot', 0.00065, 0.00065, 0.00025, -w * 0.36, h - 0.00008, pkgD * 0.28, '#64748b', 10, 0.1, 0.5);

    // Thin dark breadboard-contact base shadow rail + authentic bent silver DIP shoulder leads!
    addRoundedSlab(g, 'dip_seat', w, 0.0005, d, 0, 0, 0, '#1e293b', 0.0006, 0.0001, 0.15, 0.6);
    for (const pin of def.pins) {
      const [px, , pz] = pin.localPos;
      const signZ = pz >= 0 ? 1 : -1;
      // Horizontal exit stub from IC body
      addBox(g, `stub_${pin.id}`, 0.0011, 0.00045, 0.0014, px, legH + 0.0012, signZ * (pkgD * 0.5 + 0.0004), '#cbd5e1', 0.9, 0.2);
      // Wide upper shoulder descending down
      addBox(g, `sh_${pin.id}`, 0.0011, 0.0014, 0.00042, px, legH + 0.0005, pz, '#cbd5e1', 0.9, 0.2);
      // Narrow lower DIP leg tip reaching Y=0
      addBox(g, `lead_${pin.id}`, 0.00055, legH + 0.0004, 0.00038, px, (legH + 0.0004) / 2, pz, '#e2e8f0', 0.92, 0.18);
    }
  }

  return g;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
let failures = 0;
let generated = 0;
let totalBytes = 0;
let maxBytes = 0;
let maxName = '';

for (const [type, def] of Object.entries(PHASE_B_COMPONENTS)) {
  const group = buildComponentGroup(type, def);
  const report = measureComponentGeometry(group, def);
  const glb = encodeGroupToGlb(group);
  const outPath = path.join(OUT_DIR, `${type}.glb`);
  fs.writeFileSync(outPath, glb);
  generated++;
  totalBytes += glb.length;
  if (glb.length > maxBytes) {
    maxBytes = glb.length;
    maxName = type;
  }

  const okSize = glb.length > 1024 && glb.length <= 300 * 1024;
  if (!report.withinTolerance || !okSize) {
    failures++;
    console.error(
      `FAIL ${type}: bytes=${glb.length}, withinTolerance=${report.withinTolerance}, devs=${JSON.stringify(report.deviations)}, maxPin=${report.maxPinDeviationMm.toFixed(2)}mm`,
    );
  }
}

console.log(
  `Generated ${generated} upgraded Phase B .glb models in ${OUT_DIR} (failures: ${failures}, total: ${(totalBytes / 1024).toFixed(1)} KB, largest: ${maxName} ${(maxBytes / 1024).toFixed(1)} KB)`,
);
if (failures > 0) process.exit(1);
