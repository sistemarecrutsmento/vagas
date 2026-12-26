'use strict';const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
const s=fs.readFileSync('certus/terminal.js','utf8'),sw=fs.readFileSync('certus/service-worker.js','utf8');
test('terminal facial restaurado: SSD video cheio, score 0.70, 3 descritores estaveis',()=>{
 assert.match(s,/ssdMobilenetv1\.loadFromUri/);assert.match(s,/faceLandmark68Net\.loadFromUri/);
 assert.doesNotMatch(s,/tinyFaceDetector\.loadFromUri|faceLandmark68TinyNet\.loadFromUri|TinyFaceDetectorOptions/);
 assert.match(s,/detectSingleFace\(video,new f\.SsdMobilenetv1Options\(\{minConfidence:\.65\}\)\)\.withFaceLandmarks\(\)\.withFaceDescriptor\(\)/);
 assert.match(s,/x\.detection\.score<\.7/);
 assert.match(s,/delta<0\.24/);assert.match(s,/validFrames>=3&&stableFrames>=2/);
 assert.match(s,/distance>\.60/);assert.match(s,/distance<\.08/);
});
test('sem rosto nao registra: detectSingleFace nulo vira erro, sem fallback',()=>{
 assert.match(s,/if\(!x\)throw Object\.assign\(Error\('Não encontrei um rosto\.'\)/);
 assert.doesNotMatch(s,/expected_employee_number/);
});
test('modelos faciais sao cache-first com integridade',()=>{
 const i=sw.lastIndexOf('isFaceAsset(url)');const seg=sw.slice(i,i+700);
 assert.ok(seg.indexOf('cache.match(request)')<seg.indexOf('fetch(request)'));
 assert.match(seg,/faceResponseValid\(cached,url\)/);
});
test('evidencia usa horario do servidor e cache novo',()=>{assert.match(s,/captured_at:new Date\(Date\.now\(\)\+serverClockOffset\)/);assert.match(sw,/certus-static-v264-facial-banco-20261226-v1/)});
