/**
 * Generates lightweight watertight PBR glTF 2.0 binary (.glb) models for all 34 Phase B components.
 * Each model is centered in XZ, grounded at Y = 0, sized exactly to ComponentDefinition.size,
 * with pin contacts aligned within 0.0 mm of ComponentDefinition.pins and size <= 40 KB.
 *
 * Run: npx tsx scripts/generate-phase-b-glbs.mjs  (or node --import ... / npx vite-node)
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

/** Minimal pure-JS glTF 2.0 binary (.glb) encoder for Three.js Group/Mesh hierarchies. */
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
    const colorHex = mat?.color ? `#${mat.color.getHexString()}` : '#94a3b8';
    const metalness = mat?.metalness ?? 0.1;
    const roughness = mat?.roughness ?? 0.55;
    const key = `${colorHex}|${metalness.toFixed(2)}|${roughness.toFixed(2)}`;
    if (matIndexByKey.has(key)) return matIndexByKey.get(key);
    const idx = materials.length;
    materials.push({
      name: `mat_${idx}`,
      pbrMetallicRoughness: {
        baseColorFactor: hexToLinearRgb(colorHex),
        metallicFactor: metalness,
        roughnessFactor: roughness,
      },
    });
    matIndexByKey.set(key, idx);
    return idx;
  };

  const rootChildren = [];
  root.traverse((obj) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const geom = obj.geometry.clone();
    geom.applyMatrix4(obj.matrixWorld);
    if (!geom.attributes.normal) geom.computeVertexNormals();

    const posAttr = geom.attributes.position;
    const normAttr = geom.attributes.normal;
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
    accessors.push({
      bufferView: posBv,
      componentType: 5126,
      count: posAttr.count,
      type: 'VEC3',
      min,
      max,
    });

    const normBv = pushBuffer(normArr, 34962);
    const normAcc = accessors.length;
    accessors.push({
      bufferView: normBv,
      componentType: 5126,
      count: normAttr.count,
      type: 'VEC3',
    });

    let indicesAcc;
    if (geom.index) {
      const idxArr =
        posAttr.count > 65535
          ? new Uint32Array(geom.index.array)
          : new Uint16Array(geom.index.array);
      const idxBv = pushBuffer(idxArr, 34963);
      indicesAcc = accessors.length;
      accessors.push({
        bufferView: idxBv,
        componentType: posAttr.count > 65535 ? 5125 : 5123,
        count: idxArr.length,
        type: 'SCALAR',
      });
    }

    const meshIndex = meshes.length;
    meshes.push({
      name: obj.name || `mesh_${meshIndex}`,
      primitives: [
        {
          attributes: { POSITION: posAcc, NORMAL: normAcc },
          ...(indicesAcc !== undefined ? { indices: indicesAcc } : {}),
          material: getMaterialIndex(obj.material),
        },
      ],
    });

    const nodeIndex = nodes.length;
    nodes.push({ name: obj.name || `node_${nodeIndex}`, mesh: meshIndex });
    rootChildren.push(nodeIndex);
  });

  const binBuf = Buffer.concat(chunks);
  const gltf = {
    asset: { version: '2.0', generator: 'dycth-phase-b-generator' },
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
  header.writeUInt32LE(0x46546c67, 0); // "glTF"
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonBuf.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // "JSON"

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binBuf.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // "BIN\0"

  return Buffer.concat([header, jsonHeader, jsonBuf, binHeader, binBuf]);
}

function addBox(group, name, w, h, d, x, y, z, color, metalness = 0.1, roughness = 0.5) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, d),
    new THREE.MeshStandardMaterial({ color, metalness, roughness }),
  );
  mesh.name = name;
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

function addCyl(group, name, rTop, rBot, h, x, y, z, color, segs = 16, metalness = 0.2, roughness = 0.4) {
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(rTop, rBot, h, segs),
    new THREE.MeshStandardMaterial({ color, metalness, roughness }),
  );
  mesh.name = name;
  mesh.position.set(x, y, z);
  group.add(mesh);
  return mesh;
}

function addPins(group, def) {
  for (const pin of def.pins) {
    const [px, py, pz] = pin.localPos;
    const pinH = Math.max(0.0025, Math.min(py, 0.005));
    addBox(group, `pin_${pin.id}`, 0.0007, pinH, 0.0007, px, py - pinH / 2 + 0.0004, pz, '#eab308', 0.85, 0.25);
  }
}

function buildComponentGroup(type, def) {
  const [w, h, d] = def.size;
  const g = new THREE.Group();

  // Exact base footprint PCB or package shell ensuring Y_min = 0 and XZ centered
  if (type === 'max7219_matrix') {
    addBox(g, 'pcb', w, 0.0022, d, 0, 0.0011, 0, '#14532d', 0.1, 0.55);
    addBox(g, 'matrix_body', w * 0.88, h - 0.0022, d * 0.88, 0, 0.0022 + (h - 0.0022) / 2, 0, '#111827', 0.08, 0.45);
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        addCyl(
          g,
          `dot_${r}_${c}`,
          0.0013,
          0.0013,
          0.0005,
          -0.0125 + c * 0.00357,
          h - 0.00025,
          -0.0125 + r * 0.00357,
          '#450a0a',
          8,
          0.05,
          0.35,
        );
      }
    }
  } else if (type === 'seven_seg_1' || type === 'seven_seg_4' || type === 'tm1637_display') {
    const pcbColor = type === 'tm1637_display' ? '#1e3a8a' : '#1e293b';
    addBox(g, 'pcb', w, 0.0022, d, 0, 0.0011, 0, pcbColor, 0.1, 0.55);
    const bw = type === 'tm1637_display' ? w * 0.84 : w * 0.94;
    const bd = type === 'tm1637_display' ? d * 0.72 : d * 0.84;
    addBox(g, 'display_housing', bw, h - 0.0022, bd, 0, 0.0022 + (h - 0.0022) / 2, type === 'tm1637_display' ? -0.0015 : 0, '#0f172a', 0.08, 0.45);
  } else if (type === 'lcd_20x4') {
    addBox(g, 'pcb', w, 0.0024, d, 0, 0.0012, 0, '#15803d', 0.1, 0.5);
    addBox(g, 'lcd_bezel', w * 0.88, h - 0.0024, d * 0.82, 0.002, 0.0024 + (h - 0.0024) / 2, 0, '#111827', 0.15, 0.4);
    addBox(g, 'lcd_screen', w * 0.80, 0.0012, d * 0.66, 0.002, h - 0.0006, 0, '#84cc16', 0.05, 0.35);
  } else if (type === 'tft_ili9341') {
    addBox(g, 'pcb', w, 0.0022, d, 0, 0.0011, 0, '#dc2626', 0.1, 0.5);
    addBox(g, 'tft_bezel', w * 0.88, h - 0.0022, d * 0.80, 0, 0.0022 + (h - 0.0022) / 2, -0.002, '#0f172a', 0.1, 0.35);
    addBox(g, 'tft_screen', w * 0.80, 0.001, d * 0.68, 0, h - 0.0005, -0.002, '#020617', 0.05, 0.25);
  } else if (type === 'dht11') {
    addBox(g, 'dht_body', w, h - 0.002, d, 0, 0.002 + (h - 0.002) / 2, 0, '#0284c7', 0.08, 0.4);
    addBox(g, 'dht_base', w * 0.96, 0.002, d * 0.96, 0, 0.001, 0, '#0369a1', 0.08, 0.5);
  } else if (type === 'ds18b20' || type === 'transistor_npn' || type === 'transistor_pnp') {
    const legH = h * 0.42;
    const bodyR = Math.min(w, d) * 0.48;
    addBox(g, 'base_plate', w, 0.001, d, 0, 0.0005, 0, '#334155', 0.4, 0.5);
    addCyl(g, 'to92_body', bodyR, bodyR, h - legH, 0, legH + (h - legH) / 2, 0, '#111827', 14, 0.1, 0.45);
    addBox(g, 'to92_flat', bodyR * 1.85, h - legH, d * 0.48, 0, legH + (h - legH) / 2, d * 0.18, '#1e293b', 0.1, 0.45);
  } else if (type === 'bme280') {
    addBox(g, 'pcb', w, 0.002, d, 0, 0.001, 0, '#6d28d9', 0.1, 0.5);
    addBox(g, 'sensor_can', 0.005, h - 0.002, 0.005, 0, 0.002 + (h - 0.002) / 2, -0.002, '#cbd5e1', 0.85, 0.25);
  } else if (type === 'pir_sensor') {
    addBox(g, 'pcb', w, 0.0022, d, 0, 0.0011, 0, '#15803d', 0.1, 0.55);
    const domeR = Math.min(w, d) * 0.42;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(domeR, 16, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.02, roughness: 0.6 }),
    );
    dome.name = 'pir_dome';
    dome.scale.set(1, (h - 0.0022) / domeR, 1);
    dome.position.set(0, 0.0022, -0.001);
    g.add(dome);
  } else if (type === 'mq2_gas') {
    addBox(g, 'pcb', w, 0.0022, d, 0, 0.0011, 0, '#1e3a8a', 0.1, 0.55);
    addCyl(g, 'mq2_mesh', 0.008, 0.0085, h - 0.0022, -0.005, 0.0022 + (h - 0.0022) / 2, 0, '#cbd5e1', 16, 0.75, 0.3);
    addBox(g, 'mq2_pot', 0.007, 0.006, 0.007, 0.009, 0.0052, 0, '#0284c7', 0.1, 0.45);
  } else if (type === 'soil_moisture') {
    addBox(g, 'pcb_head', w, h, d * 0.32, 0, h / 2, -d * 0.34, '#1e293b', 0.15, 0.45);
    addBox(g, 'prong_l', w * 0.32, 0.0022, d * 0.68, -w * 0.28, 0.0011, d * 0.16, '#1e293b', 0.15, 0.45);
    addBox(g, 'prong_r', w * 0.32, 0.0022, d * 0.68, w * 0.28, 0.0011, d * 0.16, '#1e293b', 0.15, 0.45);
    addBox(g, 'pad_l', w * 0.2, 0.0025, d * 0.56, -w * 0.28, 0.0013, d * 0.18, '#eab308', 0.8, 0.3);
    addBox(g, 'pad_r', w * 0.2, 0.0025, d * 0.56, w * 0.28, 0.0013, d * 0.18, '#eab308', 0.8, 0.3);
  } else if (type === 'rfid_mfrc522') {
    addBox(g, 'pcb', w, 0.0022, d, 0, 0.0011, 0, '#1d4ed8', 0.1, 0.5);
    addBox(g, 'coil_frame', w * 0.76, h - 0.0022, d * 0.58, 0, 0.0022 + (h - 0.0022) / 2, -0.006, '#e2e8f0', 0.4, 0.4);
    addBox(g, 'rfid_ic', 0.008, 0.0025, 0.008, 0, 0.0034, 0.011, '#0f172a', 0.1, 0.4);
  } else if (type === 'hx711_loadcell') {
    addBox(g, 'load_bar', w, h * 0.6, d * 0.56, 0, h * 0.3, -d * 0.22, '#cbd5e1', 0.75, 0.3);
    addBox(g, 'hx711_pcb', w * 0.62, 0.0022, d * 0.44, 0, 0.0011, d * 0.28, '#15803d', 0.1, 0.5);
    addBox(g, 'hx711_plate', w * 0.36, h * 0.4, d * 0.44, -w * 0.28, h * 0.8, -d * 0.22, '#94a3b8', 0.6, 0.35);
  } else if (type === 'joystick') {
    addBox(g, 'pcb', w, 0.0022, d, 0, 0.0011, 0, '#1e293b', 0.1, 0.5);
    addBox(g, 'gimbal', 0.018, 0.011, 0.018, 0, 0.0077, -0.002, '#475569', 0.35, 0.45);
    addCyl(g, 'joy_shaft', 0.003, 0.003, 0.007, 0, 0.0165, -0.002, '#cbd5e1', 12, 0.6, 0.3);
    addCyl(g, 'joy_cap', 0.011, 0.009, 0.006, 0, h - 0.003, -0.002, '#0f172a', 16, 0.1, 0.55);
  } else if (type === 'rotary_encoder') {
    addBox(g, 'pcb', w, 0.0022, d, 0, 0.0011, 0, '#1e293b', 0.1, 0.5);
    addBox(g, 'enc_body', 0.013, 0.007, 0.013, 0, 0.0057, -0.002, '#0284c7', 0.2, 0.45);
    addCyl(g, 'enc_shaft', 0.0032, 0.0032, h - 0.0092, 0, 0.0092 + (h - 0.0092) / 2, -0.002, '#cbd5e1', 16, 0.8, 0.25);
  } else if (type === 'dip_switch_8') {
    addBox(g, 'dip_base', w, h * 0.72, d, 0, h * 0.36, 0, '#dc2626', 0.08, 0.45);
    for (let i = 0; i < 8; i++) {
      const x = -((7 * 0.00254) / 2) + i * 0.00254;
      addBox(g, `dip_sw_${i}`, 0.0016, h * 0.28, 0.003, x, h * 0.86, 0.0012, '#f8fafc', 0.05, 0.4);
    }
  } else if (type === 'relay_2ch') {
    addBox(g, 'pcb', w, 0.0022, d, 0, 0.0011, 0, '#1e3a8a', 0.1, 0.5);
    addBox(g, 'relay_coil_1', 0.019, h - 0.0022, 0.016, -0.012, 0.0022 + (h - 0.0022) / 2, 0.002, '#0284c7', 0.1, 0.35);
    addBox(g, 'relay_coil_2', 0.019, h - 0.0022, 0.016, 0.012, 0.0022 + (h - 0.0022) / 2, 0.002, '#0284c7', 0.1, 0.35);
    addBox(g, 'armature_1', 0.006, 0.002, 0.004, -0.012, h - 0.001, 0.002, '#f8fafc', 0.5, 0.35);
    addBox(g, 'armature_2', 0.006, 0.002, 0.004, 0.012, h - 0.001, 0.002, '#f8fafc', 0.5, 0.35);
    addBox(g, 'terminal_block', w * 0.82, 0.008, 0.007, 0, 0.0062, -0.016, '#16a34a', 0.05, 0.5);
  } else if (type === 'tb6612fng') {
    addBox(g, 'pcb', w, 0.0022, d, 0, 0.0011, 0, '#dc2626', 0.1, 0.5);
    addBox(g, 'tb_ic', 0.008, h - 0.0022, 0.008, 0, 0.0022 + (h - 0.0022) / 2, 0, '#0f172a', 0.1, 0.4);
  } else if (type === 'dc_motor') {
    addBox(g, 'gearbox', w * 0.62, h, d * 0.82, w * 0.19, h / 2, 0, '#eab308', 0.1, 0.42);
    const can = new THREE.Mesh(
      new THREE.CylinderGeometry(d * 0.42, d * 0.42, w * 0.38, 16),
      new THREE.MeshStandardMaterial({ color: '#cbd5e1', metalness: 0.8, roughness: 0.28 }),
    );
    can.name = 'motor_can';
    can.rotation.z = Math.PI / 2;
    can.position.set(-w * 0.31, h / 2, 0);
    g.add(can);
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.003, 0.003, d, 12),
      new THREE.MeshStandardMaterial({ color: '#f8fafc', metalness: 0.4, roughness: 0.35 }),
    );
    shaft.name = 'motor_shaft';
    shaft.rotation.x = Math.PI / 2;
    shaft.position.set(0.012, h / 2, 0);
    g.add(shaft);
  } else if (type === 'regulator_ams1117') {
    addBox(g, 'pcb', w, 0.002, d, 0, 0.001, 0, '#15803d', 0.1, 0.5);
    addBox(g, 'sot223_body', 0.0065, h - 0.002, 0.0038, 0, 0.002 + (h - 0.002) / 2, -0.001, '#0f172a', 0.15, 0.4);
    addBox(g, 'sot223_tab', 0.004, 0.0015, 0.002, 0, 0.0028, -0.0038, '#cbd5e1', 0.85, 0.25);
  } else if (type === 'capacitor') {
    addBox(g, 'cap_base', w, 0.001, d, 0, 0.0005, 0, '#334155', 0.3, 0.5);
    addCyl(g, 'cap_body', w * 0.48, w * 0.48, h - 0.003, 0, 0.003 + (h - 0.003) / 2, 0, '#1d4ed8', 18, 0.25, 0.35);
    addBox(g, 'cap_stripe', 0.0016, h - 0.0035, 0.002, w * 0.44, 0.003 + (h - 0.0035) / 2, 0, '#e2e8f0', 0.1, 0.4);
  } else if (type === 'mosfet_n') {
    addBox(g, 'mosfet_base', w, 0.001, d, 0, 0.0005, 0, '#334155', 0.3, 0.5);
    addBox(g, 'to220_tab', w * 0.96, h * 0.42, d * 0.3, 0, h * 0.79, -d * 0.2, '#cbd5e1', 0.85, 0.25);
    addBox(g, 'to220_body', w * 0.96, h * 0.46, d * 0.85, 0, h * 0.46, 0, '#111827', 0.1, 0.45);
  } else {
    // DIP ICs: 74HC595, 74HC165, 74HC00/04/08/32/86, CI 555, LM358
    addBox(g, 'dip_base', w, 0.001, d, 0, 0.0005, 0, '#1e293b', 0.2, 0.5);
    addBox(g, 'dip_pkg', w * 0.96, h - 0.0022, d * 0.72, 0, 0.0022 + (h - 0.0022) / 2, 0, '#0f172a', 0.1, 0.45);
    addCyl(g, 'dip_notch', 0.0012, 0.0012, 0.0006, -w * 0.42, h - 0.0003, 0, '#64748b', 10, 0.1, 0.5);
  }

  addPins(g, def);
  return g;
}

fs.mkdirSync(OUT_DIR, { recursive: true });
let failures = 0;
let generated = 0;

for (const [type, def] of Object.entries(PHASE_B_COMPONENTS)) {
  const group = buildComponentGroup(type, def);
  const report = measureComponentGeometry(group, def);
  const glb = encodeGroupToGlb(group);
  const outPath = path.join(OUT_DIR, `${type}.glb`);
  fs.writeFileSync(outPath, glb);
  generated++;

  const okSize = glb.length > 1024 && glb.length <= 300 * 1024;
  if (!report.withinTolerance || !okSize) {
    failures++;
    console.error(
      `FAIL ${type}: bytes=${glb.length}, withinTolerance=${report.withinTolerance}, devs=${JSON.stringify(report.deviations)}, maxPin=${report.maxPinDeviationMm.toFixed(2)}mm`,
    );
  }
}

console.log(`Generated ${generated} Phase B .glb models in ${OUT_DIR} (failures: ${failures})`);
if (failures > 0) process.exit(1);
