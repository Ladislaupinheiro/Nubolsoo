// O app em http://localhost:8123. Uso: npm start [-- porta]
import { serve } from '../tests/lib/chrome.mjs';
const { base } = await serve({}, Number(process.argv[2] || 8123));
console.log(`Nubolso em ${base} (com dados inventados: ${base}__seed.html)`);
