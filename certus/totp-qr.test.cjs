'use strict';
const assert = require('node:assert/strict');
const qr = require('./totp-qr.js');

const ECC = [-1,10,16,26,18,24,16,18,22,22,26];
const BLOCKS = [-1,1,1,1,2,2,4,4,4,5,5];
const ALIGN = [[],[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50]];

function functionMap(ver, size) {
  const f = Array.from({length:size},()=>new Array(size).fill(false));
  const mark=(x,y)=>{if(0<=x&&x<size&&0<=y&&y<size)f[y][x]=true};
  for(let i=0;i<size;i++){mark(6,i);mark(i,6);}
  for(const [cx,cy] of [[3,3],[size-4,3],[3,size-4]])
    for(let dy=-4;dy<=4;dy++)for(let dx=-4;dx<=4;dx++)mark(cx+dx,cy+dy);
  const a=ALIGN[ver];
  for(const ay of a)for(const ax of a){
    if((ax===a[0]&&ay===a[0])||(ax===a[0]&&ay===a[a.length-1])||(ax===a[a.length-1]&&ay===a[0]))continue;
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++)mark(ax+dx,ay+dy);
  }
  for(let i=0;i<=5;i++)mark(8,i);
  mark(8,7);mark(8,8);mark(7,8);
  for(let j=9;j<15;j++)mark(14-j,8);
  for(let i=0;i<8;i++)mark(size-1-i,8);
  for(let i=8;i<15;i++)mark(8,size-15+i);
  mark(8,size-8);
  if(ver>=7)for(let i=0;i<18;i++){mark(size-11+i%3,Math.floor(i/3));mark(Math.floor(i/3),size-11+i%3);}
  return f;
}
function extract(modules, ver, size) {
  const f=functionMap(ver,size), bits=[];
  for(let right=size-1;right>=1;right-=2){
    if(right===6)right=5;
    for(let vert=0;vert<size;vert++)for(let j=0;j<2;j++){
      const x=right-j, upward=((right+1)&2)===0, y=upward?size-1-vert:vert;
      if(!f[y][x]){let dark=modules[y][x]; if((x+y)%2===0)dark=!dark; bits.push(dark?1:0);}
    }
  }
  const cw=[];
  for(let i=0;i+8<=bits.length;i+=8){let b=0;for(let j=0;j<8;j++)b=(b<<1)|bits[i+j];cw.push(b);}
  return cw;
}
function gfMul(x,y){let z=0;for(let i=7;i>=0;i--){z=(z<<1)^((z>>7)*0x11D);if(((y>>i)&1)!==0)z^=x;}return z;}
function rsRemainder(data,deg){
  const div=new Array(deg-1).fill(0).concat([1]);let root=1;
  for(let j=0;j<deg;j++){for(let k=0;k<div.length;k++){div[k]=gfMul(div[k],root);if(k+1<div.length)div[k]^=div[k+1];}root=gfMul(root,2);}
  const res=new Array(deg).fill(0);
  for(const b of data){const factor=b^res.shift();res.push(0);div.forEach((c,i)=>{res[i]^=gfMul(c,factor);});}
  return res;
}
function rawModules(ver){let r=(16*ver+128)*ver+64;if(ver>=2){const n=Math.floor(ver/7)+2;r-=(25*n-10)*n-55;if(ver>=7)r-=36;}return r;}

function check(text){
  const {version,size,modules}=qr._buildMatrix(text);
  const cw=extract(modules,version,size);
  const numBlocks=BLOCKS[version], eccLen=ECC[version];
  const rawCw=Math.floor(rawModules(version)/8);
  assert.equal(cw.length,rawCw,'codewords extraídos');
  const numShort=numBlocks-rawCw%numBlocks, shortLen=Math.floor(rawCw/numBlocks);
  // desintercala
  const blocks=Array.from({length:numBlocks},()=>[]);
  let idx=0;
  for(let col=0;col<=shortLen;col++)for(let row=0;row<numBlocks;row++){
    if(col===shortLen-eccLen&&row<numShort)continue;
    blocks[row].push(cw[idx++]);
  }
  assert.equal(idx,cw.length);
  const data=[];
  blocks.forEach((block,row)=>{
    assert.deepEqual(rsRemainder(block,eccLen),new Array(eccLen).fill(0),'síndrome RS bloco '+row);
    const datLen=shortLen-eccLen+(row>=numShort?1:0);
    data.push(...block.slice(0,datLen));
  });
  // lê payload byte mode
  const bits=[];data.forEach(b=>{for(let i=7;i>=0;i--)bits.push((b>>i)&1);});
  let p=0;const take=n=>{let v=0;for(let i=0;i<n;i++)v=(v<<1)|bits[p++];return v;};
  assert.equal(take(4),0x4,'modo byte');
  const len=take(version<=9?8:16);
  const bytes=[];for(let i=0;i<len;i++)bytes.push(take(8));
  assert.equal(Buffer.from(bytes).toString('utf8'),text,'payload');
  return version;
}

const url=qr.otpauthUrl('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP','Certus','mateus@exemplo.com.br');
console.log('otpauth versão',check(url));
console.log('curto versão',check('HELLO'));
console.log('master versão',check(qr.otpauthUrl('JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP','Certus Master','fabio@exemplo.com.br')));
console.log('acentos versão',check('Certus — autenticação çãõ'));
assert.ok(qr.svgFor(url).includes('<svg'));
assert.equal(qr._buildMatrix('x'.repeat(500)),null);
console.log('QR OK');
