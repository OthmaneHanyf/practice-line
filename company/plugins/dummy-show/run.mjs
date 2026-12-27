import { mkdirSync, writeFileSync } from 'node:fs';
if (process.argv.includes('--self-check')) { console.log('ready dummy-show 1.0.0'); process.exit(0); }
mkdirSync(process.env.OUT + '/show', { recursive: true });
writeFileSync(process.env.OUT + '/show/video.txt', 'Pretend that this is a video.\n');
