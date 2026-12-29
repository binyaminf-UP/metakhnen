// אייקונים של "כבישים ופקקים": node scripts/icons-kvishim.mjs
import sharp from 'sharp';
import { readFileSync } from 'node:fs';
const dir = 'kvishim/public/', svg = readFileSync(dir + 'icon.svg'), at = n => sharp(svg, { density: 300 }).resize(n, n).png();
for (const n of [180, 192, 512]) await at(n).toFile(`${dir}icon-${n}.png`);
await sharp({ create: { width: 512, height: 512, channels: 4, background: '#fafafa' } }).composite([{ input: await at(400).toBuffer(), top: 56, left: 56 }]).png().toFile(dir + 'icon-maskable-512.png');
