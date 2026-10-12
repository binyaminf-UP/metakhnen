// Generates PNG app icons from public/icon.svg. Run once with `npm run icons` and commit the PNGs.
import sharp from 'sharp';
import { readFileSync } from 'node:fs';

const svg = readFileSync('public/icon.svg');
await sharp(svg).resize(192, 192).png().toFile('public/icon-192.png');
await sharp(svg).resize(512, 512).png().toFile('public/icon-512.png');
// Maskable: shrink artwork into the safe zone on a solid background.
const inner = await sharp(svg).resize(380, 380).png().toBuffer();
await sharp({ create: { width: 512, height: 512, channels: 4, background: '#F4F1EA' } })
  .composite([{ input: inner, top: 66, left: 66 }])
  .png()
  .toFile('public/icon-maskable-512.png');
console.log('icons written');
