import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {ASSETS,publishAuditedRelease} from './publish-audited-release.mjs';
const repo='valfrid/nerenportal-releases',base='https://api.github.com/repos/'+repo+'/releases',upload='https://uploads.github.com/repos/'+repo+'/releases/123/assets',tag='v1.5.7';
const files=new Map(ASSETS.map(n=>[n,Buffer.from(n)]));
const draft={id:123,tag_name:tag,draft:true,prerelease:false,target_commitish:'main',upload_url:upload+'{?name,label}',assets:[]};
function mock({badHash=false,wrongDraft=false,uploadFail=false,lag=false}={}){
 const calls=[],assets=[];let published=false,reads=0;
 const fetchImpl=async(url,opts)=>{
  calls.push({url,method:opts.method});
  assert.equal(opts.redirect,'error');
  assert.equal(opts.headers.Authorization,'Bearer test-token');
  if(url===base&&opts.method==='POST'){assert.equal(JSON.parse(opts.body).draft,true);return Response.json(draft,{status:201});}
  if(url.startsWith(upload+'?name=')&&opts.method==='POST'){
   const name=new URL(url).searchParams.get('name');
   assert.deepEqual(opts.body,files.get(name));
   if(uploadFail)return Response.json({}, {status:502});
   const asset={name,state:'uploaded',size:opts.body.byteLength,digest:'sha256:'+createHash('sha256').update(opts.body).digest('hex')};assets.push(asset);return Response.json(asset,{status:201});
  }
  assert.equal(url,base+'/123');
  if(opts.method==='GET'){
   reads++;
   return Response.json({...draft,id:wrongDraft?456:123,draft:!published,assets:lag&&reads===1?[]:assets.map(a=>badHash?{...a,digest:'sha256:wrong'}:a)});
  }
  assert.equal(opts.method,'PATCH');assert.deepEqual(JSON.parse(opts.body),{draft:false});
  assert.equal(assets.length,5);published=true;return Response.json({...draft,draft:false});
 };
 return {calls,run:()=>publishAuditedRelease({tag,body:'notes',files,token:'test-token',fetchImpl,log:()=>{},pause:async()=>{}})};
}
test('publishes the exact returned draft ID without release-list lookup, tolerating read lag',async()=>{
 const m=mock({lag:true});
 assert.deepEqual(await m.run(),{id:123,tag});
 assert.equal(m.calls.filter(c=>c.method==='POST').length,6);
 assert.equal(m.calls.filter(c=>c.method==='PATCH').length,1);
 assert.ok(m.calls.filter(c=>c.method==='GET').every(c=>c.url===base+'/123'));
});
test('failed upload, wrong draft identity or checksum mismatch never publishes or creates another draft',async()=>{
 for(const opts of [{badHash:true},{wrongDraft:true},{uploadFail:true}]){
  const m=mock(opts);
  await assert.rejects(m.run(),/UPLOAD_CHECKSUM_AUDIT_FAILED|DRAFT_IDENTITY_MISMATCH|GITHUB_POST_HTTP_502/);
  assert.equal(m.calls.filter(c=>c.url===base&&c.method==='POST').length,1);
  assert.equal(m.calls.filter(c=>c.method==='PATCH').length,0);
 }
});
