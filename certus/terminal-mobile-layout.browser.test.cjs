'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright');
const css=fs.readFileSync('certus/terminal-audit.css','utf8');
const script=fs.readFileSync('certus/terminal.js','utf8');
const DEVICE='Terminal compartilhado da recepção principal';
const BRANCH='Filial Centro Histórico';

test('production shared-terminal header fits 390px mobile viewport and keeps full accessible labels',async t=>{
  const homeStart=script.indexOf('function showHome(device)');
  const homeEnd=script.indexOf('async function syncServerClock',homeStart);
  assert.ok(homeStart>=0&&homeEnd>homeStart,'production showHome component exists');
  const home=script.slice(homeStart,homeEnd);
  const template=home.match(/root\.innerHTML=`([\s\S]*?)`;/)?.[1];
  assert.ok(template,'production showHome HTML template exists');
  const headerEnd=template.indexOf('<section class="kiosk-content"');
  assert.ok(headerEnd>0,'production header boundary exists');
  assert.match(template,/class="device"[\s\S]*?title="\$\{esc\(device\.label\)\}" aria-label="\$\{esc\(device\.label\)\}"/);
  assert.match(template,/title="\$\{esc\(device\.branch_name\)\}" aria-label="\$\{esc\(device\.branch_name\)\}"/);
  const header=template.slice(0,headerEnd)
    .replaceAll('${esc(device.label)}',DEVICE)
    .replaceAll('${esc(device.branch_name)}',BRANCH);
  assert.ok(!header.includes('${'),'production header template interpolation fully resolved');
  const browser=await chromium.launch({headless:true});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1});
  await page.setContent(`<!doctype html><html lang="pt-BR"><head><meta name="viewport" content="width=device-width,initial-scale=1"></head><body>${header}</body></html>`);
  await page.addStyleTag({content:css});
  const headerBox=await page.locator('.topbar').boundingBox();
  const deviceBox=await page.locator('.device').boundingBox();
  assert.ok(headerBox&&deviceBox);
  assert.ok(deviceBox.x>=headerBox.x,'device begins inside the header');
  assert.ok(deviceBox.x+deviceBox.width<=headerBox.x+headerBox.width,'device container stays inside the header');
  const metrics=await page.evaluate(()=>({viewport:innerWidth,documentScrollWidth:document.documentElement.scrollWidth,header:document.querySelector('.topbar').getBoundingClientRect().toJSON(),device:document.querySelector('.device').getBoundingClientRect().toJSON()}));
  assert.ok(metrics.documentScrollWidth<=metrics.viewport,'page has no horizontal overflow');
  for(const [selector,expected] of [['.device b',DEVICE],['.device small',BRANCH]]){
    const label=page.locator(selector),box=await label.boundingBox();
    assert.ok(box&&box.width>8&&box.height>0,`${selector} has visible dimensions`);
    assert.ok(box.x>=headerBox.x&&box.x+box.width<=headerBox.x+headerBox.width,`${selector} stays within header bounds`);
    assert.equal(await label.getAttribute('aria-label'),expected,'full label remains available to assistive technology');
    assert.equal(await label.getAttribute('title'),expected,'full label remains available as a title');
    const style=await label.evaluate(el=>({overflow:getComputedStyle(el).overflow,textOverflow:getComputedStyle(el).textOverflow,whiteSpace:getComputedStyle(el).whiteSpace}));
    assert.deepEqual(style,{overflow:'hidden',textOverflow:'ellipsis',whiteSpace:'nowrap'});
  }
  console.log('Measured 390px viewport:',JSON.stringify(metrics));
});
