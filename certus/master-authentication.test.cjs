'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const master=fs.readFileSync(path.join(__dirname,'master.html'),'utf8');
test('Master TOTP verification uses the relative API path expected by masterAuthPost',()=>{
 assert.match(master,/masterAuthPost\('auth\/totp\/verify',\{challenge_token:masterTotpChallenge,code\}\)/);
 assert.doesNotMatch(master,/masterAuthPost\(API\+'\/api\/auth\/totp\/verify'/);
});
