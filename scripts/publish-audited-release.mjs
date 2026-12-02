import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const REPO='valfrid/nerenportal-releases';
export const ASSETS=['build-dependencies.lock.json','portal-worker-package.tar.gz','release-manifest.json','release-manifest.sig','schema-migrations.tar.gz'];
const digest=bytes=>'sha256:'+createHash('sha256').update(bytes).digest('hex');
const assert=(ok,code)=>{if(!ok)throw Error(code);};
const sameDraft=(r,id,tag)=>r?.id===id&&r.tag_name===tag&&r.draft===true&&r.prerelease===false&&r.target_commitish==='main';

export async function publishAuditedRelease({tag,body,files,token,fetchImpl=fetch,log=console.log,pause=ms=>new Promise(r=>setTimeout(r,ms))}){
 assert(/^v1\.[1-5]\.(0|[1-9][0-9]*)$/.test(tag||''),'INVALID_RELEASE_TAG');
 assert(typeof token==='string'&&token.length>0&&typeof body==='string'&&body.length>0,'MISSING_PUBLISH_INPUT');
 assert(files instanceof Map&&files.size===ASSETS.length&&ASSETS.every(n=>files.get(n) instanceof Uint8Array&&files.get(n).byteLength>0),'INVALID_ASSET_SET');
 const expected=new Map(ASSETS.map(n=>[n,{size:files.get(n).byteLength,digest:digest(files.get(n))}]));
 const base='https://api.github.com/repos/'+REPO+'/releases';
 const uploadBase='https://uploads.github.com/repos/'+REPO+'/releases/';
 const request=async(url,method,payload,type='application/json')=>{
  let r;
  try{r=await fetchImpl(url,{method,redirect:'error',headers:{Authorization:'Bearer '+token,Accept:'application/vnd.github+json','X-GitHub-Api-Version':'2022-11-28',...(payload!==undefined?{'Content-Type':type}: {})},...(payload!==undefined?{body:payload}:{}),signal:AbortSignal.timeout(60000)});}
  catch{throw Error('GITHUB_'+method+'_NETWORK_ERROR');}
  if(!r.ok)throw Error('GITHUB_'+method+'_HTTP_'+r.status);
  try{return await r.json();}catch{throw Error('GITHUB_'+method+'_INVALID_JSON');}
 };
 // Use the ID in the POST response; never search a possibly stale release list.
 // No automatic retries of writes. A failed or ambiguous operation leaves the
 // draft unpublished for inspection; never overwrite existing assets.
 const draft=await request(base,'POST',JSON.stringify({tag_name:tag,target_commitish:'main',name:'Family Portal '+tag,body,draft:true,prerelease:false}));
 const id=draft?.id;
 assert(Number.isSafeInteger(id)&&id>0,'DRAFT_ID_MISSING');
 log('Created unpublished release draft ID '+id+' for '+tag+'; retain this ID if recovery is needed.');
 assert(sameDraft(draft,id,tag),'DRAFT_IDENTITY_MISMATCH');
 const upload=uploadBase+id+'/assets';
 assert(draft.upload_url===upload+'{?name,label}','DRAFT_UPLOAD_URL_MISMATCH');
 for(const name of ASSETS){
  const asset=await request(upload+'?name='+encodeURIComponent(name),'POST',files.get(name),'application/octet-stream');
  assert(asset?.name===name,'ASSET_UPLOAD_IDENTITY_MISMATCH');
 }
 const exact=base+'/'+id;
 let verified=false;
 for(let attempt=0;attempt<15;attempt++){
  const actual=await request(exact,'GET');
  assert(sameDraft(actual,id,tag),'DRAFT_IDENTITY_MISMATCH');
  const assets=actual.assets;
  assert(Array.isArray(assets)&&assets.length<=ASSETS.length&&new Set(assets.map(a=>a.name)).size===assets.length&&assets.every(a=>expected.has(a.name)),'UNEXPECTED_ASSETS');
  verified=assets.length===ASSETS.length&&assets.every(a=>a.state==='uploaded'&&a.size===expected.get(a.name).size&&a.digest===expected.get(a.name).digest);
  if(verified)break;
  if(attempt<14)await pause(2000);
 }
 assert(verified,'UPLOAD_CHECKSUM_AUDIT_FAILED');
 log('All five remote asset sizes and SHA-256 digests verified on draft '+id+'.');
 const published=await request(exact,'PATCH',JSON.stringify({draft:false}));
 assert(published?.id===id&&published.tag_name===tag&&published.draft===false,'PUBLICATION_NOT_CONFIRMED');
 const final=await request(exact,'GET');
 assert(final?.id===id&&final.tag_name===tag&&final.draft===false&&final.prerelease===false,'PUBLICATION_NOT_CONFIRMED');
 log('Published signed release '+tag+'. No Cloudflare write performed.');
 return {id,tag};
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 try{
  assert(process.env.GITHUB_ACTIONS==='true'&&process.env.GITHUB_REPOSITORY===REPO&&process.env.GITHUB_REF==='refs/heads/main'&&process.env.OPERATION==='PUBLISH','PUBLISH_CONTEXT_FORBIDDEN');
  const [dir,notes]=process.argv.slice(2);
  assert(dir&&notes,'MISSING_PUBLISH_INPUT');
  await publishAuditedRelease({tag:process.env.RELEASE_TAG,body:fs.readFileSync(notes,'utf8'),files:new Map(ASSETS.map(n=>[n,fs.readFileSync(path.join(dir,n))])),token:process.env.GH_TOKEN});
 }catch(e){console.error('::error::'+String(e.message));process.exitCode=1;}
}
