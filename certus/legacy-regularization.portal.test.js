'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const source=fs.readFileSync(path.join(__dirname,'operacao-schedules-v2.js'),'utf8');
test('retroactive schedule option is gated by a server-issued company capability, with no company identifier in the public bundle',()=>{
 assert.match(source,/companyCapability\('legacy_schedule_regularization'\)&&assignmentCanWrite/);
 assert.match(source,/!companyCapability\('legacy_schedule_regularization'\)/);
 assert.match(source,/\/api\/support\/company-capabilities/);
 assert.doesNotMatch(source,/company\?\.slug==='empresa-exemplo'/);
});
test('retroactive association enforces minimum date, previews before apply, and invalidates stale preview',()=>{
 assert.match(source,/min=\"2026-12-01\"/);assert.match(source,/from<'2026-12-01'/);
 assert.match(source,/schedule-assignments\/legacy-regularization\/preview/);assert.match(source,/schedule-assignments\/legacy-regularization\/apply/);
 assert.match(source,/legacyPreviewFingerprint!==legacyCurrentFingerprint\(\)/);
 assert.match(source,/legacyInvalidatePreview/);
});
test('retroactive association keeps single employee selection and closed-period safeguards in backend calls',()=>{
 assert.match(source,/items:\[\{employee_id:employee,schedule_id:schedule,valid_from:from,valid_to:to\}\]/);
 assert.match(source,/confirm_preserve_clock_events:true/);
});
