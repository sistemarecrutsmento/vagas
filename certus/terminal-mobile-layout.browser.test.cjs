'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const css=fs.readFileSync('certus/terminal-audit.css','utf8');
const script=fs.readFileSync('certus/terminal.js','utf8');
const DEVICE='Terminal compartilhado da recepção principal';
const BRANCH='Filial Centro Histórico';

test('terminal and branch names stay visible and accessible in a 390px mobile header',async t=>{
  assert.match(script,/title="\$\{esc\(device\.label\)\}" aria-label="\$\{esc\(device\.label\)\}"/);
  assert.match(script,/title="\$\{esc\(device\.branch_name\)\}" aria-label="\$\{esc\(device\.branch_name\)\}"/);
  const browser=await chromium.launch({headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
  await page.setContent(`<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body><header class="topbar"><div class="brand"><img class="brand-logo" alt="Certus by VagasIO"><div><strong>Registro de ponto</strong><small>terminal compartilhado</small></div></div><div class="device"><span class="online"></span><span><b title="${DEVICE}" aria-label="${DEVICE}">${DEVICE}</b><small title="${BRANCH}" aria-label="${BRANCH}">${BRANCH}</small></span></div><button class="settings" aria-label="Configurar ou desconectar terminal">⚙</button></header></body></html>`);
  await page.addStyleTag({content:css});
  const header=page.locator('.topbar'),device=page.locator('.device'),labels=[page.locator('.device b'),page.locator('.device small')];
  const headerBox=await header.boundingBox(),deviceBox=await device.boundingBox();
  assert.ok(headerBox&&deviceBox);
  assert.ok(deviceBox.x>=headerBox.x,'device begins inside the header');
  assert.ok(deviceBox.x+deviceBox.width<=headerBox.x+headerBox.width,'device container stays inside the header');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'page has no horizontal overflow');
  for(const [label,expected] of labels.map((locator,i)=>[locator,[DEVICE,BRANCH][i]])){
    const box=await label.boundingBox();
    assert.ok(box&&box.width>8&&box.height>0,'label has visible dimensions');
    assert.ok(box.x>=headerBox.x&&box.x+box.width<=headerBox.x+headerBox.width,'label is not clipped outside the header');
    assert.equal(await label.getAttribute('aria-label'),expected,'full label remains available to assistive technology');
    assert.equal(await label.getAttribute('title'),expected,'full label remains available as a title');
    const style=await label.evaluate(el=>({overflow:getComputedStyle(el).overflow,textOverflow:getComputedStyle(el).textOverflow,whiteSpace:getComputedStyle(el).whiteSpace}));
    assert.equal(style.overflow,'hidden');assert.equal(style.textOverflow,'ellipsis');assert.equal(style.whiteSpace,'nowrap');
  }
});
