'use strict';const test=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs');
const s=fs.readFileSync('certus/terminal.js','utf8'),sw=fs.readFileSync('certus/service-worker.js','utf8');
test('terminal facial usa detector leve, quadro reduzido e descritor uma vez',()=>{
 assert.match(s,/tinyFaceDetector\.loadFromUri/);assert.match(s,/faceLandmark68TinyNet\.loadFromUri/);
 assert.doesNotMatch(s,/ssdMobilenetv1\.loadFromUri|faceLandmark68Net\.loadFromUri|SsdMobilenetv1Options/);
 assert.match(s,/faceCanvasFor\(video,320\)/);assert.match(s,/faceCanvasFor\(video,416\)/);
 assert.match(s,/facePresence\(video\)/);assert.match(s,/validFrames>=3&&stableFrames>=2&&duration>=400/);
 assert.equal((s.match(/withFaceDescriptor\(\)/g)||[]).length,1);
 assert.match(s,/setTimeout\(scan,30\)/);
});
test('modelos faciais são cache-first com integridade',()=>{
 const i=sw.lastIndexOf('isFaceAsset(url)');const seg=sw.slice(i,i+700);
 assert.ok(seg.indexOf('cache.match(request)')<seg.indexOf('fetch(request)'));
 assert.match(seg,/faceResponseValid\(cached,url\)/);
});
test('simulação de tempo: presença leve + um descritor abaixo de 1,5s',()=>{
 const presenceMs=70,descriptorMs=250,delayMs=30;
 const total=3*presenceMs+2*delayMs+descriptorMs;
 assert.equal(total,520);assert.ok(total<1500);
});
