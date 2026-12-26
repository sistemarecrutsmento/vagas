'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const root=__dirname,source=fs.readFileSync(path.join(root,'operacao-schedules-v2.js'),'utf8');
test('baixar PDF do espelho não exige reconsulta nem envia revisão vencida',()=>{
 const start=source.indexOf('async function downloadIndividualTimesheetPdf'),end=source.indexOf('async function downloadTimesheetPdf',start);
 assert.ok(start>=0&&end>start);const fn=source.slice(start,end);
 assert.doesNotMatch(fn,/presentation_revision|Atualize a consulta do espelho/);
 assert.match(fn,/cache:'no-store'/);assert.match(fn,/\/api\/employee\/timesheet\.pdf/);
});
test('cache do portal sobe para entregar o download corrigido',()=>{
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8'),sw=fs.readFileSync(path.join(root,'service-worker.js'),'utf8');
 assert.match(html,/espelho-pdf=20261226-v1/);assert.match(sw,/espelho-pdf=20261226-v1/);assert.match(sw,/certus-static-v247-espelho-pdf-20261226-v1/);
});
