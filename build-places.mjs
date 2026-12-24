// Turns an OpenStreetMap export into data/places.json.  node build-places.mjs osm.json
import fs from 'node:fs';
import { policePhone } from './police-phones.mjs';
const els = JSON.parse(fs.readFileSync(process.argv[2], 'utf8')).elements;
const notEmergency = /homoeo|plastic|dermat|cancer|radiothe|atomic|hostel|venterat|hospital road|mental|isolation|bahawalpur|reproduct|advancement|soulmind|karwan|^hospital$|^medical centre$|^medical institute$|kidney dis|modern clinics|tb chest|rahi goth|pet|veterin|animal|dental|dentist|teeth|hair|laser|cosmetic|skin|eye|optic|homeo|hakeem|herbal|matab|dawakhana|thalass|hemophil|foot care|lab\b|laborator|diagnos|x-?ray|ultrasound|pharmac|medicos|medical store|chemist|school|college of|nursing|biomedical|office|ward|opd|dialysis|collection|rehab|psychi|physio|welfare society|club|business|shamzai|blood bank|vaccin|clinic|clnix|dispensary|matern|metrn|homes?\b|dr\.? m\./i;
const reallyHospital = /hosp|medical cent|medical complex|trauma|heart|cardio|nicvd|jpmc|institute|emergency/i;
const notStation = /حب|traffic|trrafic|narcotics|fia|forensic|naval|reserve|lines|head ?quarter|phq|motorway|nhmp|nh mp|rangers|s\.?s\.?p|superintendent|cplc|office|crime|special branch|rapid|government|cmc|choki?|chowki|siu|s\.i\.u|post/i;
// Only numbers written on the hospital's own entry or repeated by several public sources.
const known = [[/aga khan univ.*hospital(?!.*(malir|garden))/i, '02111911911', '021111911911'], [/^liaquat national hospital/i, '', '021111456456']];
const cleanPhone = t => {
  const raw = (t.phone || t['contact:phone'] || t['contact:mobile'] || '').split(/[;,/]/)[0].replace(/[^\d+]/g, '');
  const n = raw.replace(/^\+?92/, '0').replace(/^00/, '0');
  return /^0\d{9,11}$/.test(n) ? n : null;
};
// Large hospitals with an emergency department, shown first when they are close.
const major = /jinnah post|jpmc|trauma cent|civil hospital|abbasi shaheed|aga?h?a khan univ.*hosp|^liaquat national|^indus hospital|ziauddin|cardiovascular diseases|dow university hospital|patel hospital|memon medical institute hosp|national medical centre|tabba heart inst|south city hosp/i;
const out = [];
for (const e of els) {
  const t = e.tags, name = (t['name:en'] || t.name || '').trim();
  const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
  if (!name || !lat) continue;
  const type = t.amenity;
  if (type === 'hospital' && (notEmergency.test(name) || !reallyHospital.test(name)) && t.emergency !== 'yes') continue;
  if (type === 'police' && (notStation.test(name) || !/police|thana|station/i.test(name) || /^police station$/i.test(name))) continue;
  // Police entries on the map carry officers' own mobiles, so those are never used.
  let phone = type === 'police' ? policePhone(name) : cleanPhone(t);
  for (const [re, , p] of known) if (type === 'hospital' && re.test(name)) phone = p;
  const twin = out.find(o => o.type === type && Math.hypot(o.lat - lat, o.lng - lng) < 0.0025 &&
    (type === 'police' || o.name.slice(0, 6).toLowerCase() === name.slice(0, 6).toLowerCase()));
  if (twin) { twin.phone ||= phone; continue; }
  out.push({ id: e.type[0] + e.id, type, name, lat: +lat.toFixed(6), lng: +lng.toFixed(6), phone, major: type === 'hospital' && major.test(name), area: t['addr:suburb'] || t['addr:street'] || null });
}
fs.writeFileSync('data/places.json', JSON.stringify(out));
const h = out.filter(o => o.type === 'hospital');
console.log('hospitals', h.length, 'police', out.length - h.length, 'with phone', out.filter(o => o.phone).length);
console.log(h.filter(o => o.major).map(o => o.name).join(' ; '));
