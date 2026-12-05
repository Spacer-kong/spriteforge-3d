import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { crc32, deflateSync } from 'node:zlib';

const width = 1200;
const height = 630;
const stride = width * 3 + 1;
const raster = Buffer.alloc(stride * height);

function rect(x, y, w, h, color) {
  const rgb = Number.parseInt(color, 16);
  for (let row = Math.max(0, y); row < Math.min(height, y + h); row++) {
    for (let col = Math.max(0, x); col < Math.min(width, x + w); col++) {
      const offset = row * stride + col * 3 + 1;
      raster[offset] = rgb >> 16;
      raster[offset + 1] = rgb >> 8;
      raster[offset + 2] = rgb;
    }
  }
}

// A compact 5 × 7 bitmap alphabet. Each row is a five-bit mask.
const font = {
  ' ': [0,0,0,0,0,0,0], '.': [0,0,0,0,0,0,4], '&': [12,18,20,8,21,18,13],
  '3': [30,1,1,14,1,1,30],
  A: [14,17,17,31,17,17,17], B: [30,17,17,30,17,17,30], D: [30,17,17,17,17,17,30],
  E: [31,16,16,30,16,16,31], F: [31,16,16,30,16,16,16], G: [14,17,16,23,17,17,15],
  H: [17,17,17,31,17,17,17], I: [14,4,4,4,4,4,14], L: [16,16,16,16,16,16,31],
  M: [17,27,21,21,17,17,17], N: [17,25,21,19,17,17,17], O: [14,17,17,17,17,17,14],
  P: [30,17,17,30,16,16,16], R: [30,17,17,30,20,18,17], S: [15,16,16,14,1,1,30],
  T: [31,4,4,4,4,4,4], W: [17,17,17,21,21,21,10],
  a: [0,0,14,1,15,17,15], b: [16,16,22,25,17,17,30], e: [0,0,14,17,31,16,15],
  g: [0,0,15,17,15,1,14], h: [16,16,22,25,17,17,17], i: [4,0,12,4,4,4,14],
  l: [12,4,4,4,4,4,14], m: [0,0,26,21,21,21,21], n: [0,0,22,25,17,17,17],
  o: [0,0,14,17,17,17,14], p: [0,0,30,17,30,16,16], r: [0,0,22,25,16,16,16],
  s: [0,0,15,16,14,1,30], t: [8,8,30,8,8,9,6], w: [0,0,17,17,21,21,10],
  x: [0,0,17,10,4,10,17],
};

function text(label, x, y, scale, color) {
  for (const [index, character] of [...label].entries()) {
    const glyph = font[character];
    if (!glyph) throw new Error(`Missing bitmap glyph: ${character}`);
    for (const [row, bits] of glyph.entries()) {
      for (let col = 0; col < 5; col++) {
        if (bits & (16 >> col)) rect(x + (index * 6 + col) * scale, y + row * scale, scale, scale, color);
      }
    }
  }
}

function knightShape(points, color) {
  const pixel = 10;
  for (let y = 0; y < 34; y++) {
    for (let x = 0; x < 32; x++) {
      let inside = false;
      for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
        const [ax, ay] = points[i];
        const [bx, by] = points[j];
        if ((ay > y + 0.5) !== (by > y + 0.5) &&
          x + 0.5 < ax + ((y + 0.5 - ay) * (bx - ax)) / (by - ay)) inside = !inside;
      }
      if (inside) rect(790 + x * pixel, 142 + y * pixel, pixel, pixel, color);
    }
  }
}

rect(0, 0, width, height, '10151e');
for (let y = 24; y < height; y += 24) {
  for (let x = 24; x < width; x += 24) rect(x, y, 2, 2, '293647');
}

const accent = 'c5f17b';
rect(58, 96, 10, 7, accent);
rect(79, 83, 10, 20, accent);
rect(100, 70, 10, 33, accent);
text('BROWSER TOOL', 133, 78, 3, 'a5b7cb');
text('SpriteForge 3D', 58, 181, 8, accent);
text('3D .GLB to Pixel Art', 60, 297, 4, 'ecf3fc');
text('Sprite Sheets & Normal', 60, 344, 4, 'ecf3fc');
text('Maps in Browser', 60, 391, 4, 'ecf3fc');
rect(60, 490, 580, 2, '344354');

rect(756, 101, 386, 426, '344354');
rect(758, 103, 382, 422, '16202b');
for (let row = 0; row < 18; row++) {
  for (let col = 0; col < 16; col++) rect(765 + col * 23, 107 + row * 23, 23, 23,
    (row + col) % 2 ? '1c2937' : '172330');
}
rect(756, 101, 28, 3, accent);
rect(756, 101, 3, 28, accent);
rect(1114, 524, 28, 3, accent);
rect(1139, 499, 3, 28, accent);

knightShape([[0,19],[3,16],[10,19],[14,15],[14,8],[19,5],[20,1],[23,2],[24,6],
  [27,8],[27,13],[25,15],[29,15],[32,18],[32,24],[28,27],[27,27],[30,31],
  [28,33],[22,33],[19,29],[17,31],[16,33],[10,33],[9,30],[12,24],[11,23],[7,24],[2,22]], '0b1018');
knightShape([[24,14],[28,15],[31,25],[27,29],[24,25],[22,21]], '3e5c52');
knightShape([[15,22],[20,23],[19,28],[16,32],[11,32],[12,29]], '667f95');
knightShape([[20,22],[25,22],[25,26],[29,30],[27,32],[23,31],[20,27]], '526d82');
knightShape([[14,30],[16,30],[16,32],[11,32],[12,31]], 'a7bcc8');
knightShape([[24,30],[28,29],[29,31],[25,32]], '98acbf');
knightShape([[14,14],[22,14],[27,17],[25,22],[20,25],[14,23],[13,19]], '7f99ad');
knightShape([[16,15],[22,15],[23,19],[20,22],[16,21]], 'c6d6d9');
knightShape([[19,20],[21,20],[21,22],[19,22]], accent);
knightShape([[15,15],[13,15],[12,17],[10,19],[11,22],[14,20],[16,18]], '9fb3bf');
knightShape([[1,19],[3,17],[11,20],[10,23],[5,22]], 'd4e8e4');
knightShape([[3,19],[10,21],[10,22],[5,21]], '718ea4');
knightShape([[10,18],[12,19],[11,23],[9,23]], accent);
knightShape([[15,8],[18,6],[24,7],[26,9],[26,12],[23,15],[18,15],[15,13]], 'a8bec8');
knightShape([[16,8],[18,7],[24,8],[25,9],[21,10],[16,10]], 'd2e2e2');
knightShape([[16,11],[24,10],[24,12],[17,13],[16,12]], '243442');
knightShape([[17,11],[23,11],[23,12],[17,12]], accent);
knightShape([[19,6],[21,2],[24,3],[24,6],[22,7]], 'a1cf66');
knightShape([[24,16],[28,15],[31,18],[31,23],[27,27],[23,24],[21,20]], accent);
knightShape([[24,17],[28,16],[30,18],[30,23],[27,25],[24,23],[22,20]], '405d68');
knightShape([[26,18],[29,20],[27,23],[24,21]], 'b5dd81');

function chunk(type, data) {
  const payload = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const buffer = Buffer.alloc(payload.length + 8);
  buffer.writeUInt32BE(data.length, 0);
  payload.copy(buffer, 4);
  buffer.writeUInt32BE(crc32(payload), payload.length + 4);
  return buffer;
}

const header = Buffer.alloc(13);
header.writeUInt32BE(width, 0);
header.writeUInt32BE(height, 4);
header.set([8, 2], 8); // Eight-bit RGB with an unfiltered byte before each row.
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', header),
  chunk('sRGB', Buffer.from([0])),
  chunk('IDAT', deflateSync(raster, { level: 9 })),
  chunk('IEND', Buffer.alloc(0)),
]);
const output = new URL('../public/og-image.png', import.meta.url);
await writeFile(output, png);
console.log(`${fileURLToPath(output)} (${width} × ${height}, ${png.length} bytes)`);
