'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const read = file => fs.readFileSync(path.join(__dirname, file), 'utf8');
const source = read('operacao-schedules-v2.js');
const mark = {id:'request', employee_id:'employee', branch_id:'branch'};
const item = {idempotency_key:mark.id, employee_id:'employee', branch_id:'branch'};
const receipt = vm.runInNewContext('('+source.slice(source.indexOf('function isEmployeeCaptureReceipt('),source.indexOf('const OFFLINE_DB=')).trim()+')');

test('offline receipt belongs to the queued employee capture even after classification', () => {
  const response = {item:{...item, event_type:'exit', validation_status:'validated'}};
  assert.equal(receipt(response, mark), true);
  for(const key of ['employee_id','branch_id','idempotency_key'])
    assert.equal(receipt({...response,item:{...response.item,[key]:'other'}},mark),false);
  const pending = {item:{...item, event_type:'unclassified', validation_status:'pending'}};
  assert.equal(receipt(pending,mark),false);
  assert.equal(receipt({...pending, requires_review:true, official_time_confirmed:false},mark),true);
});

for(const online of [true,false]) test('capture after four marks preserves raw data '+(online?'online':'offline'), async()=>{
  const queued=[], posts=[], messages=[];
  const environment={
    navigator:{onLine:online,geolocation:{getCurrentPosition:resolve=>resolve({coords:{latitude:1,longitude:1,accuracy:5}})}},
    user:{employee_id:'employee',company:{id:'company'}},
    cache:{worker:{records:['entry','break_start','break_end','exit'].map(event_type=>({...mark,event_type,occurred_at:new Date().toISOString()}))}},
    $:()=>({disabled:false}), crypto:require('node:crypto').webcrypto,
    faceDescriptor:async()=>[0.1,0.2],state:()=>{},
    sessionStorage:{setItem:()=>{}},load:async()=>{},offlineSyncStatus:{},
    readOfflineMarks:async()=>[],queueOfflineMark:async mark=>queued.push(mark),
    message:(...args)=>messages.push(args),
    api:async(route,request)=>{if(route.endsWith('work-location'))return{latitude:1,longitude:1,branch_id:'branch'};posts.push(request);return{}},
    withCamera:async callback=>{for(let frame=0;frame<4;frame++){try{return await callback({},()=>{})}catch(error){if(error.message!=='__FACE_NOT_FOUND__')throw error}}}
  };
  const start=source.indexOf('async function recordClock(');
  const end=source.indexOf('function employeeOfflineQueueNotice', start);
  const capture=vm.runInNewContext('('+source.slice(start,end).trim()+')',environment);
  await capture('auto');
  assert.equal(online?posts.length:queued.length,1,JSON.stringify(messages));
  const raw=online?JSON.parse(posts[0].body):queued[0];
  assert.equal(raw.auto_sequence,true);
  assert.equal(raw.event_type,undefined);
  assert.ok(online?posts[0].headers['Idempotency-Key']:raw.id);
});

test('terminal queues the raw timestamp and matched identity without estimating a type', async()=>{
  let queued;
  const environment={
    terminalOfflineContext:()=>({}), loadTerminalOfflineFaceCache:async()=>({templates:[{}]}),
    matchOfflineFace:()=>({employee_id:'employee',full_name:'Pessoa de teste'}), queueTerminalOfflineMark:async mark=>{queued=mark},
    esc:value=>value, loadRecent:()=>{},setTimeout:()=>{}
  };
  const terminal=read('terminal.js'),start=terminal.indexOf('async function showOfflinePunch('),end=terminal.indexOf('async function queueTerminalOfflineMark(',start);
  const capture=vm.runInNewContext('('+terminal.slice(start,end).trim()+')',environment);
  const mark={id:'request',client_captured_at:'2026-12-03T11:00:00Z',auto_sequence:true};
  await capture(mark,{});
  assert.equal(queued.id,mark.id);
  assert.equal(queued.expected_employee_id,'employee');
  assert.equal(queued.client_captured_at,mark.client_captured_at);
  assert.equal(queued.local_event_type,undefined);
});
