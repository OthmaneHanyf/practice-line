// A slot starts this file. "--self-check" must answer "ready <name> <version>".
import { mkdirSync, writeFileSync } from 'node:fs';
if (process.argv.includes('--self-check')) { console.log('ready dummy-one 1.0.0'); process.exit(0); }
mkdirSync(process.env.OUT + '/prove', { recursive: true });
// It hands back an ordinary test file. Exit code 3 means "the product is wrong".
writeFileSync(process.env.OUT + '/prove/one.test.mjs', `
import { execFileSync } from 'node:child_process';
const got = execFileSync(process.execPath, [process.env.PRODUCT + '/price.mjs', '19.99', '3'], { encoding: 'utf8' }).trim();
if (got !== '59.97') { console.log('19.99 x 3 should be 59.97, but the product says ' + got); process.exit(3); }
console.log('19.99 x 3 = 59.97');
`);
