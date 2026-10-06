const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const root = path.resolve(__dirname, "..");
const iconsDir = path.join(root, "icons");
const sizes = [16, 32, 48, 128];

fs.mkdirSync(iconsDir, { recursive: true });

function crc32(buffer) {
  let crc = -1;
  for (const byte of buffer) {
    crc ^= byte;
    for (let i = 0; i < 8; i += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const typeBuffer = Buffer.from(type);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuffer, data])), 0);
  return Buffer.concat([length, typeBuffer, data, crc]);
}

function blend(base, top) {
  const alpha = top[3] / 255;
  return [
    Math.round(top[0] * alpha + base[0] * (1 - alpha)),
    Math.round(top[1] * alpha + base[1] * (1 - alpha)),
    Math.round(top[2] * alpha + base[2] * (1 - alpha)),
    255
  ];
}

function insideRoundedRect(x, y, width, height, radius) {
  const px = x + 0.5;
  const py = y + 0.5;
  const cx = Math.max(radius, Math.min(width - radius, px));
  const cy = Math.max(radius, Math.min(height - radius, py));
  return (px - cx) ** 2 + (py - cy) ** 2 <= radius ** 2;
}

function insideCircle(x, y, cx, cy, radius) {
  return (x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 <= radius ** 2;
}

function drawIcon(size) {
  const rows = [];
  const radius = size * 0.2;
  const bubble = {
    x: size * 0.18,
    y: size * 0.24,
    w: size * 0.64,
    h: size * 0.42,
    r: size * 0.1
  };
  const mini = {
    x: size * 0.56,
    y: size * 0.35,
    w: size * 0.25,
    h: size * 0.28,
    r: size * 0.06
  };

  for (let y = 0; y < size; y += 1) {
    const row = [0];
    for (let x = 0; x < size; x += 1) {
      let pixel = [0, 0, 0, 0];
      if (insideRoundedRect(x, y, size, size, radius)) {
        const t = (x + y) / (size * 2);
        pixel = [
          Math.round(20 * (1 - t) + 15 * t),
          Math.round(184 * (1 - t) + 118 * t),
          Math.round(166 * (1 - t) + 110 * t),
          255
        ];
      }

      const bubbleBody = insideRoundedRect(x - bubble.x, y - bubble.y, bubble.w, bubble.h, bubble.r);
      const bubbleTail =
        x > size * 0.34 &&
        x < size * 0.48 &&
        y > size * 0.62 &&
        y < size * 0.8 &&
        y - size * 0.62 > Math.abs(x - size * 0.41) * 0.55;
      if (bubbleBody || bubbleTail) {
        pixel = blend(pixel, [255, 255, 255, 255]);
      }

      if (insideRoundedRect(x - mini.x, y - mini.y, mini.w, mini.h, mini.r)) {
        pixel = blend(pixel, [15, 118, 110, 255]);
      }

      const dotRadius = Math.max(1, size * 0.035);
      [0.3, 0.41, 0.52].forEach((cx) => {
        if (insideCircle(x, y, size * cx, size * 0.48, dotRadius)) {
          pixel = blend(pixel, [15, 118, 110, 255]);
        }
      });

      if (size >= 32) {
        const stroke = Math.max(1, Math.round(size / 32));
        const left = mini.x + mini.w * 0.25;
        const right = mini.x + mini.w * 0.78;
        const midY = mini.y + mini.h * 0.42;
        const lowY = mini.y + mini.h * 0.65;
        const verticalX = mini.x + mini.w * 0.48;
        const nearLine = Math.abs(y - midY) <= stroke && x >= left && x <= right;
        const nearLowLine = Math.abs(y - lowY) <= stroke && x >= left && x <= right;
        const nearVertical = Math.abs(x - verticalX) <= stroke && y >= mini.y + mini.h * 0.25 && y <= lowY;
        const diagA = Math.abs((y - lowY) - (x - left) * -0.35) <= stroke && x >= left && x <= verticalX;
        const diagB = Math.abs((y - lowY) - (x - verticalX) * 0.35) <= stroke && x >= verticalX && x <= right;
        if (nearLine || nearLowLine || nearVertical || diagA || diagB) {
          pixel = blend(pixel, [255, 255, 255, 255]);
        }
      }

      row.push(pixel[0], pixel[1], pixel[2], pixel[3]);
    }
    rows.push(Buffer.from(row));
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(Buffer.concat(rows))),
    chunk("IEND", Buffer.alloc(0))
  ]);
}

for (const size of sizes) {
  fs.writeFileSync(path.join(iconsDir, `icon-${size}.png`), drawIcon(size));
}

console.log(`Generated ${sizes.length} icon files.`);
