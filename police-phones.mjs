// Station landlines that are the same on BOTH public lists (checked 25 December 2026):
// Sindh Government, scsw.sindh.gov.pk/emergency-contacts, and CPLC, cplc.org.pk/list-of-police-station
// Where the two lists disagree, the app calls 15 instead.
const SAME = [[/^gizri/i, '35891709'], [/^darakh?shan/i, '35345100'], [/^defence/i, '35896880'], [/^saddar/i, '32782587'], [/^artillery maidan/i, '99205684'],
  [/^risala/i, '99215506'], [/^kharadar/i, '99217143'], [/^baghdadi/i, '32528566'], [/^kalakot/i, '32524970'], [/^mobina town/i, '34994792'],
  [/^brigade/i, '32780002'], [/^police station jamshed quarter/i, '99230899'], [/^soldier bazar/i, '99215435'], [/^al falah/i, '34513500'],
  [/^shah faisal/i, '99248020'], [/^mehmodabad/i, '35896709'], [/^orangi town/i, '36658085'], [/^mominabad/i, '36650061'],
  [/^(police station )?surjani town/i, '36912221'], [/^baldia/i, '32562322']];
export const policePhone = name => { const hit = SAME.find(([re]) => re.test(name)); return hit ? '021' + hit[1] : null; };
