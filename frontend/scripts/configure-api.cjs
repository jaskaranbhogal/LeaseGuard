/* Public URL selection only. Never copy backend environment files into Metro. */
const fs = require('fs');
const path = require('path');
const config = require('../src/services/api.config.json');
const target = path.join(__dirname, '../src/services/api.config.local.json');
const mode = process.argv[2];
if (mode === 'local') {
  fs.rmSync(target, {force: true});
  console.log('Using automatic local simulator/Metro networking. Restart Metro with --reset-cache.');
} else {
  const value = mode === 'hosted' ? config.productionBaseUrl : process.env.LEASEGUARD_API_URL;
  let url;
  try { url = new URL(value); } catch { throw new Error('Set a public LEASEGUARD_API_URL including /api.'); }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash || url.pathname.replace(/\/$/, '') !== '/api') {
    throw new Error('Use an HTTP(S) API origin ending in /api without credentials, query, or fragment.');
  }
  if (mode === 'hosted' && url.protocol !== 'https:') throw new Error('Hosted API must use HTTPS.');
  fs.writeFileSync(target, JSON.stringify({...config, developmentBaseUrl: value.replace(/\/$/, '')}, null, 2) + '\n');
  console.log('Saved a gitignored development API override. Restart Metro with --reset-cache.');
}
