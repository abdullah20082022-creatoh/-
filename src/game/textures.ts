import * as THREE from 'three';

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

export interface ProceduralTextures {
  asphalt: THREE.CanvasTexture;
  asphaltMountain: THREE.CanvasTexture;
  sidewalk: THREE.CanvasTexture;
  yemeniFacadeOchre: THREE.CanvasTexture;
  yemeniFacadeCream: THREE.CanvasTexture;
  yemeniFacadeTerracotta: THREE.CanvasTexture;
  yemeniFacadeWhite: THREE.CanvasTexture;
  castleStone: THREE.CanvasTexture;
  shopSignTextures: THREE.CanvasTexture[];
  terrainDetail: THREE.CanvasTexture;
  dustSprite: THREE.CanvasTexture;
  contactShadow: THREE.CanvasTexture;
  dashboard: THREE.CanvasTexture;
  taizPlate: THREE.CanvasTexture;
  yemenFlag: THREE.CanvasTexture;
  tireTread: THREE.CanvasTexture;
  dispose: () => void;
}

function configureTexture(
  tex: THREE.CanvasTexture,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1,
  isColor = true
): THREE.CanvasTexture {
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, anisotropy));
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.needsUpdate = true;
  return tex;
}

function createAsphaltTexture(anisotropy: number, withCenterDashed: boolean): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(withCenterDashed ? 101 : 202);

  // Base worn Taiz charcoal asphalt
  ctx.fillStyle = '#33363b';
  ctx.fillRect(0, 0, size, size);

  // Aggregate speckles
  for (let i = 0; i < 6500; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const shade = 38 + Math.floor(rand() * 34);
    const dustMix = rand() < 0.14;
    ctx.fillStyle = dustMix
      ? `rgba(148, 126, 98, ${0.14 + rand() * 0.15})`
      : `rgba(${shade}, ${shade + 2}, ${shade + 5}, 0.55)`;
    const s = 1 + rand() * 2.2;
    ctx.fillRect(x, y, s, s);
  }

  // Subtle dusty wheel tracks along road
  const drawTrack = (cx: number, w: number) => {
    const grad = ctx.createLinearGradient(cx - w, 0, cx + w, 0);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.5, 'rgba(20,22,25,0.28)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - w, 0, w * 2, size);
  };
  drawTrack(size * 0.25, 42);
  drawTrack(size * 0.75, 42);

  // Reddish dust drift near shoulders
  const shoulderL = ctx.createLinearGradient(0, 0, 72, 0);
  shoulderL.addColorStop(0, 'rgba(155, 118, 82, 0.36)');
  shoulderL.addColorStop(1, 'rgba(155, 118, 82, 0)');
  ctx.fillStyle = shoulderL;
  ctx.fillRect(0, 0, 72, size);

  const shoulderR = ctx.createLinearGradient(size - 72, 0, size, 0);
  shoulderR.addColorStop(0, 'rgba(155, 118, 82, 0)');
  shoulderR.addColorStop(1, 'rgba(155, 118, 82, 0.36)');
  ctx.fillStyle = shoulderR;
  ctx.fillRect(size - 72, 0, 72, size);

  // Edge solid white lines
  ctx.fillStyle = 'rgba(232, 226, 212, 0.72)';
  ctx.fillRect(22, 0, 9, size);
  ctx.fillRect(size - 31, 0, 9, size);

  // Center dashed yellow line
  if (withCenterDashed) {
    ctx.fillStyle = 'rgba(235, 184, 72, 0.85)';
    const dashH = 90;
    const gapH = 68;
    for (let y = 16; y < size; y += dashH + gapH) {
      ctx.fillRect(size / 2 - 5, y, 10, dashH);
    }
  } else {
    ctx.fillStyle = 'rgba(225, 178, 72, 0.75)';
    ctx.fillRect(size / 2 - 11, 0, 7, size);
    ctx.fillRect(size / 2 + 4, 0, 7, size);
  }

  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 1, 1, true);
}

function createSidewalkTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(303);

  ctx.fillStyle = '#c4b69f';
  ctx.fillRect(0, 0, size, size);

  const step = 64;
  for (let y = 0; y < size; y += step) {
    for (let x = 0; x < size; x += step) {
      const tint = Math.floor((rand() - 0.5) * 18);
      ctx.fillStyle = `rgb(${194 + tint}, ${180 + tint}, ${156 + tint})`;
      ctx.fillRect(x + 2, y + 2, step - 4, step - 4);
    }
  }

  // Subtle grime
  for (let i = 0; i < 800; i++) {
    ctx.fillStyle = `rgba(110, 92, 70, ${0.08 + rand() * 0.1})`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 4, 4, true);
}

function createYemeniFacadeTexture(
  anisotropy: number,
  baseColor: string,
  trimColor: string,
  accentColor: string,
  seed: number
): THREE.CanvasTexture {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(seed);

  // Masonry base
  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, w, h);

  // Horizontal stone courses
  for (let y = 0; y < h; y += 22) {
    const shade = (rand() - 0.5) * 0.08;
    ctx.fillStyle = shade > 0 ? `rgba(255,245,225,${shade})` : `rgba(60,40,25,${-shade})`;
    ctx.fillRect(0, y, w, 20);
    ctx.strokeStyle = 'rgba(72, 52, 34, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();

    const offset = (y / 22) % 2 === 0 ? 0 : 28;
    for (let x = offset; x < w; x += 56) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 22);
      ctx.stroke();
    }
  }

  // Yemeni gypsum decorative frieze bands (Hizam) between stories
  const floors = 3;
  const floorH = h / floors;
  for (let f = 0; f < floors; f++) {
    const bandY = Math.round(f * floorH);
    ctx.fillStyle = trimColor;
    ctx.fillRect(0, bandY, w, 18);
    // Zig-zag carved gypsum triangles
    ctx.fillStyle = accentColor;
    for (let x = 0; x < w; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, bandY + 18);
      ctx.lineTo(x + 12, bandY + 4);
      ctx.lineTo(x + 24, bandY + 18);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = trimColor;
    ctx.fillRect(0, bandY + 18, w, 5);

    // Traditional arched Qamariya stained-glass windows across each floor
    const cols = 4;
    const colW = w / cols;
    for (let c = 0; c < cols; c++) {
      const wx = Math.round(c * colW + colW * 0.5);
      const wy = Math.round(bandY + 44);
      const winW = 46;
      const winH = 82;

      // Whitewashed gypsum surround frame
      ctx.fillStyle = trimColor;
      ctx.beginPath();
      ctx.roundRect(wx - winW / 2 - 7, wy + 18, winW + 14, winH - 12, 4);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(wx, wy + 22, winW / 2 + 7, Math.PI, 0);
      ctx.fill();

      // Upper Qamariya semicircle stained glass
      const qGrad = ctx.createRadialGradient(wx, wy + 20, 2, wx, wy + 20, winW / 2);
      qGrad.addColorStop(0, '#f7d154');
      qGrad.addColorStop(0.55, '#c94c2c');
      qGrad.addColorStop(1, '#265878');
      ctx.fillStyle = qGrad;
      ctx.beginPath();
      ctx.arc(wx, wy + 20, winW / 2 - 1, Math.PI, 0);
      ctx.fill();

      // Gypsum lattice lines in Qamariya
      ctx.strokeStyle = trimColor;
      ctx.lineWidth = 2.5;
      for (let a = 1; a <= 3; a++) {
        const ang = Math.PI + (a * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(wx, wy + 20);
        ctx.lineTo(wx + Math.cos(ang) * (winW / 2), wy + 20 + Math.sin(ang) * (winW / 2));
        ctx.stroke();
      }

      // Lower dark wooden window / reflective glass
      ctx.fillStyle = '#242b33';
      ctx.fillRect(wx - winW / 2 + 2, wy + 22, winW - 4, winH - 26);

      // Subtle sky reflection pane
      ctx.fillStyle = 'rgba(130, 175, 205, 0.28)';
      ctx.fillRect(wx - winW / 2 + 5, wy + 25, winW / 2 - 8, winH - 34);

      // Wooden mullions
      ctx.strokeStyle = '#4e3524';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(wx, wy + 22);
      ctx.lineTo(wx, wy + winH - 4);
      ctx.moveTo(wx - winW / 2 + 2, wy + 52);
      ctx.lineTo(wx + winW / 2 - 2, wy + 52);
      ctx.stroke();

      // Window sill
      ctx.fillStyle = '#5a3d28';
      ctx.fillRect(wx - winW / 2 - 10, wy + winH - 3, winW + 20, 8);
    }
  }

  // Light weathering near base
  const grime = ctx.createLinearGradient(0, h - 75, 0, h);
  grime.addColorStop(0, 'rgba(65, 48, 30, 0)');
  grime.addColorStop(1, 'rgba(65, 48, 30, 0.34)');
  ctx.fillStyle = grime;
  ctx.fillRect(0, h - 75, w, 75);

  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 1, 1, true);
}

function createCastleStoneTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(777);

  ctx.fillStyle = '#9c8366';
  ctx.fillRect(0, 0, size, size);

  const rowH = 32;
  for (let y = 0; y < size; y += rowH) {
    let x = ((y / rowH) % 2) * -28;
    while (x < size) {
      const bw = 48 + Math.floor(rand() * 34);
      const t = Math.floor((rand() - 0.5) * 32);
      const r = 166 + t;
      const g = 138 + Math.floor(t * 0.85);
      const b = 104 + Math.floor(t * 0.7);
      ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
      ctx.fillRect(x + 2, y + 2, bw - 3, rowH - 3);
      // Highlight bevel
      ctx.fillStyle = 'rgba(255, 240, 210, 0.14)';
      ctx.fillRect(x + 2, y + 2, bw - 3, 4);
      // Shadow mortar
      ctx.fillStyle = 'rgba(55, 38, 22, 0.22)';
      ctx.fillRect(x + 2, y + rowH - 4, bw - 3, 3);
      x += bw;
    }
  }

  for (let i = 0; i < 3200; i++) {
    ctx.fillStyle =
      rand() > 0.5
        ? `rgba(70, 50, 32, ${rand() * 0.18})`
        : `rgba(220, 195, 160, ${rand() * 0.12})`;
    ctx.fillRect(rand() * size, rand() * size, 2 + rand() * 3, 2 + rand() * 2);
  }

  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 3, 2, true);
}

function createShopSign(
  anisotropy: number,
  bg: string,
  fg: string,
  arabic: string,
  latin: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = fg;
  ctx.lineWidth = 6;
  ctx.strokeRect(8, 8, 496, 112);

  ctx.fillStyle = fg;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = '700 44px sans-serif';
  ctx.fillText(arabic, 256, 48);
  ctx.font = '600 24px sans-serif';
  ctx.fillText(latin, 256, 94);

  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 1, 1, true);
}

function createTerrainDetailTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const rand = seededRand(909);

  // Neutral gray-warm noise so vertex colors tint it accurately
  ctx.fillStyle = '#dcd4c8';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 8000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 165 + Math.floor(rand() * 80);
    ctx.fillStyle = `rgba(${v}, ${v - 5}, ${v - 12}, 0.28)`;
    const r = 1.2 + rand() * 3.8;
    ctx.fillRect(x, y, r, r);
  }

  // Subtle strata lines for natural soil/rock micro-texture
  for (let i = 0; i < 90; i++) {
    const y = rand() * size;
    ctx.strokeStyle = `rgba(95, 80, 62, ${0.06 + rand() * 0.08})`;
    ctx.lineWidth = 1 + rand() * 2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(
      size * 0.33,
      y + (rand() - 0.5) * 20,
      size * 0.66,
      y + (rand() - 0.5) * 20,
      size,
      y
    );
    ctx.stroke();
  }

  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 28, 28, true);
}

function createDustSpriteTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(218, 186, 146, 0.92)');
  grad.addColorStop(0.45, 'rgba(196, 162, 124, 0.55)');
  grad.addColorStop(1, 'rgba(180, 146, 110, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  ctx.save();
  ctx.scale(1, 0.62);
  const cy = (size / 2) / 0.62;
  const grad = ctx.createRadialGradient(size / 2, cy, 24, size / 2, cy, 118);
  grad.addColorStop(0, 'rgba(10, 10, 12, 0.72)');
  grad.addColorStop(0.55, 'rgba(10, 10, 12, 0.38)');
  grad.addColorStop(1, 'rgba(10, 10, 12, 0)');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(size / 2, cy, 118, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createDashboardTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 512;
  const h = 160;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#14171c';
  ctx.fillRect(0, 0, w, h);

  // Subtle heritage beige upper dash strip
  ctx.fillStyle = '#2d2924';
  ctx.fillRect(0, 0, w, 26);

  // Instrument cluster dials
  const drawGauge = (cx: number, cy: number, r: number, label: string, ticks: number) => {
    ctx.strokeStyle = '#3d4550';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#0c0f14';
    ctx.beginPath();
    ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
    ctx.fill();

    for (let i = 0; i <= ticks; i++) {
      const a = Math.PI * 0.75 + (i / ticks) * Math.PI * 1.5;
      const isRed = label === 'RPM' && i >= ticks - 2;
      ctx.strokeStyle = isRed ? '#ef4444' : '#cbd5e1';
      ctx.lineWidth = i % 2 === 0 ? 2.5 : 1.2;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r - 12), cy + Math.sin(a) * (r - 12));
      ctx.lineTo(cx + Math.cos(a) * (r - 5), cy + Math.sin(a) * (r - 5));
      ctx.stroke();
    }

    ctx.fillStyle = '#94a3b8';
    ctx.font = '600 10px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label, cx, cy + 20);
  };

  drawGauge(135, 88, 44, 'RPM', 8);
  drawGauge(245, 88, 48, 'KM/H', 10);
  drawGauge(340, 94, 24, '4WD', 4);

  // Center infotainment / classic Shas digital clock
  ctx.fillStyle = '#0b1914';
  ctx.fillRect(388, 52, 86, 30);
  ctx.strokeStyle = '#2d3748';
  ctx.lineWidth = 2;
  ctx.strokeRect(388, 52, 86, 30);
  ctx.fillStyle = '#34d399';
  ctx.font = '700 14px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('TAIZ 4x4', 431, 72);

  // AC vents
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = '#0a0c10';
    ctx.fillRect(388, 96 + i * 10, 86, 5);
  }

  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 1, 1, true);
}

function createTaizPlateTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 96;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f5f2ea';
  ctx.fillRect(0, 0, 256, 96);

  // Yemeni tricolor left bar
  ctx.fillStyle = '#c81e1e';
  ctx.fillRect(0, 0, 32, 32);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 32, 32, 32);
  ctx.fillStyle = '#111827';
  ctx.fillRect(0, 64, 32, 32);

  ctx.strokeStyle = '#1f2937';
  ctx.lineWidth = 5;
  ctx.strokeRect(3, 3, 250, 90);

  ctx.fillStyle = '#111827';
  ctx.font = '700 20px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('اليمن - تعز  TAIZ', 144, 28);
  ctx.font = '700 40px monospace';
  ctx.fillText('4 · 2026', 144, 70);

  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 1, 1, true);
}

function createYemenFlagTexture(anisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 160;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ce1126';
  ctx.fillRect(0, 0, 256, 54);
  ctx.fillStyle = '#f8f9fa';
  ctx.fillRect(0, 54, 256, 52);
  ctx.fillStyle = '#111315';
  ctx.fillRect(0, 106, 256, 54);
  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 1, 1, true);
}

function createTireTreadTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#1a1c20';
  ctx.fillRect(0, 0, size, size);

  ctx.fillStyle = '#2d3138';
  for (let y = 0; y < size; y += 32) {
    // Center staggered lugs
    ctx.fillRect(14, y + 4, 62, 20);
    ctx.fillRect(96, y + 12, 64, 18);
    ctx.fillRect(180, y + 4, 62, 20);
  }
  ctx.strokeStyle = '#0d0e11';
  ctx.lineWidth = 6;
  for (let y = 0; y < size; y += 32) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  return configureTexture(new THREE.CanvasTexture(canvas), anisotropy, 1, 4, true);
}

export function createProceduralTextures(renderer: THREE.WebGLRenderer): ProceduralTextures {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const asphalt = createAsphaltTexture(maxAniso, true);
  const asphaltMountain = createAsphaltTexture(maxAniso, false);
  const sidewalk = createSidewalkTexture(maxAniso);

  const yemeniFacadeOchre = createYemeniFacadeTexture(
    maxAniso,
    '#c89c68',
    '#f2eadb',
    '#9d5536',
    401
  );
  const yemeniFacadeCream = createYemeniFacadeTexture(
    maxAniso,
    '#d8c8ad',
    '#f8f3ea',
    '#8f6239',
    402
  );
  const yemeniFacadeTerracotta = createYemeniFacadeTexture(
    maxAniso,
    '#b56e4d',
    '#f1e6d2',
    '#703b25',
    403
  );
  const yemeniFacadeWhite = createYemeniFacadeTexture(
    maxAniso,
    '#cfc9bf',
    '#faf7f2',
    '#7b6855',
    404
  );

  const castleStone = createCastleStoneTexture(maxAniso);

  const shopSignTextures = [
    createShopSign(maxAniso, '#17382e', '#f4d58d', 'مطعم السعيد', 'AL-SAEED GRILL'),
    createShopSign(maxAniso, '#5c1e1b', '#f8efe0', 'بن تعز', 'TAIZ MOCHA COFFEE'),
    createShopSign(maxAniso, '#1c2b45', '#f2cc6b', 'معرض جمال', 'JAMAL MOTORS'),
    createShopSign(maxAniso, '#3d2a1d', '#f5e4c3', 'عسل صبر', 'JABAL SABIR HONEY'),
    createShopSign(maxAniso, '#1e3a4c', '#e6f1f5', 'بقالة الأمل', 'AL-AMAL MARKET'),
    createShopSign(maxAniso, '#4a2b3d', '#f6e8d6', 'أقمشة القاهرة', 'QAHIRA TEXTILES'),
  ];

  const terrainDetail = createTerrainDetailTexture(maxAniso);
  const dustSprite = createDustSpriteTexture();
  const contactShadow = createContactShadowTexture();
  const dashboard = createDashboardTexture(maxAniso);
  const taizPlate = createTaizPlateTexture(maxAniso);
  const yemenFlag = createYemenFlagTexture(maxAniso);
  const tireTread = createTireTreadTexture(maxAniso);

  return {
    asphalt,
    asphaltMountain,
    sidewalk,
    yemeniFacadeOchre,
    yemeniFacadeCream,
    yemeniFacadeTerracotta,
    yemeniFacadeWhite,
    castleStone,
    shopSignTextures,
    terrainDetail,
    dustSprite,
    contactShadow,
    dashboard,
    taizPlate,
    yemenFlag,
    tireTread,
    dispose: () => {
      asphalt.dispose();
      asphaltMountain.dispose();
      sidewalk.dispose();
      yemeniFacadeOchre.dispose();
      yemeniFacadeCream.dispose();
      yemeniFacadeTerracotta.dispose();
      yemeniFacadeWhite.dispose();
      castleStone.dispose();
      shopSignTextures.forEach((t) => t.dispose());
      terrainDetail.dispose();
      dustSprite.dispose();
      contactShadow.dispose();
      dashboard.dispose();
      taizPlate.dispose();
      yemenFlag.dispose();
      tireTread.dispose();
    },
  };
}
