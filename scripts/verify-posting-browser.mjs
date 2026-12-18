import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import { createServerClient } from '@supabase/ssr';

// Uses an existing local HR fixture. No email is sent and no posting is published.
const env = Object.fromEntries([...readFileSync('.env.local', 'utf8').matchAll(/^([A-Z_]+)\s*=\s*(.*)$/gm)].map(m => [m[1], m[2].trim().replace(/^['"]|['"]$/g, '')]));
assert(['127.0.0.1', 'localhost'].includes(new URL(env.NEXT_PUBLIC_SUPABASE_URL).hostname));
const admin = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {auth:{persistSession:false}});
const tabs = await (await fetch('http://localhost:9224/json')).json();
const socket = new WebSocket(tabs.find(t => t.type === 'page').webSocketDebuggerUrl);
await new Promise(resolve => socket.addEventListener('open', resolve, {once:true}));
let sequence = 0; const pending = new Map(); const errors = [];
socket.addEventListener('message', ({data}) => {
  const message = JSON.parse(data);
  if(message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.text);
  if(message.id) { const entry = pending.get(message.id); pending.delete(message.id); message.error ? entry.reject(new Error(message.error.message)) : entry.resolve(message.result); }
});
function call(method, params={}) { return new Promise((resolve,reject) => { const id=++sequence; pending.set(id,{resolve,reject}); socket.send(JSON.stringify({id,method,params})); }); }
async function evaluate(expression) { const r=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true}); if(r.exceptionDetails) throw new Error(r.exceptionDetails.text); return r.result.value; }
async function until(expression) { for(let i=0;i<80;i++){if(await evaluate(expression)) return; await new Promise(r=>setTimeout(r,250));} throw new Error('Browser condition timed out: '+expression); }
async function navigate(path) { await call('Page.navigate',{url:'http://localhost:3000'+path}); await until('document.readyState === "complete"'); }
const click = label => evaluate(`Array.from(document.querySelectorAll('button')).find(b=>b.textContent.trim()===${JSON.stringify(label)})?.click()`);
let sessionClient;
let savedDraftId;
try {
  await call('Runtime.enable'); await call('Network.enable'); await call('Network.clearBrowserCookies');
  await navigate('/'); await until('!!document.querySelector("input")');
  assert(await evaluate('!!document.querySelector("meta[name=description]")'));
  assert(await evaluate('document.body.textContent.includes("Apply once.")'));
  for(const width of [390,1440]) {await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500}); assert(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'Login overflow');}
  await navigate('/register'); await until('document.body.textContent.includes("Create")');
  assert(await evaluate('!!document.querySelector("meta[name=description]")'));
  console.log('PASS login/signup rendering, metadata and login responsive widths');
  const {data:users,error:userError}=await admin.auth.admin.listUsers(); assert.ifError(userError);
  const {data:profiles,error:profileError}=await admin.from('profiles').select('id').eq('role','HR'); assert.ifError(profileError);
  const user=users.users.find(u=>u.email==='demo.hr@local.test') ?? users.users.find(u=>profiles.some(p=>p.id===u.id)); assert(user);
  const {data:link,error:linkError}=await admin.auth.admin.generateLink({type:'magiclink',email:user.email}); assert.ifError(linkError);
  let cookies=[];
  sessionClient=createServerClient(env.NEXT_PUBLIC_SUPABASE_URL,env.NEXT_PUBLIC_SUPABASE_ANON_KEY,{cookies:{getAll:()=>cookies,setAll:values=>{cookies=values;}}});
  const {error:otpError}=await sessionClient.auth.verifyOtp({token_hash:link.properties.hashed_token,type:'magiclink'}); assert.ifError(otpError);
  await call('Network.setCookies',{cookies:cookies.map(c=>({name:c.name,value:c.value,url:'http://localhost:3000',path:'/',httpOnly:false,sameSite:'Lax'}))});
  await navigate('/hr/postings/new'); await until('document.body.textContent.includes("Save draft")');
  await evaluate(`(()=>{const input=document.querySelector('input[name=title]'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Browser verification draft'); input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await click('Preview posting'); await until('!!document.querySelector(".ant-modal")');
  assert(await evaluate('document.querySelector(".ant-modal").textContent.includes("Browser verification draft")'));
  await click('Back to editing');
  await click('Review and publish');
  await until('document.body.textContent.includes("Select at least one applicable position.") || document.body.textContent.includes("Choose a hiring type.")');
  assert(!await evaluate('!!document.querySelector(".ant-modal:not([style*=display])")'), 'Invalid posting must not open publish confirmation');
  for(const width of [390,1440]) {await call('Emulation.setDeviceMetricsOverride',{width,height:900,deviceScaleFactor:1,mobile:width<500}); assert(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), 'Posting form overflow');}
  await click('Save draft');
  await until('/\\/hr\\/postings\\/[0-9a-f-]+\\/edit/.test(location.pathname)');
  savedDraftId = await evaluate('location.pathname.split("/")[3]');
  const {data:saved,error:saveError} = await admin.from('job_postings').select('title,status,draft_data').eq('id',savedDraftId).single();
  assert.ifError(saveError); assert.equal(saved.status,'DRAFT'); assert.equal(saved.title,'Browser verification draft');
  assert.deepEqual(saved.draft_data.positionIds,[]);
  await call('Page.reload'); await until('document.querySelector("input[name=title]")?.value === "Browser verification draft"');
  console.log('PASS incomplete draft save and restore after browser reload');
  assert.deepEqual(errors,[]);
  console.log('PASS authenticated posting preview, incomplete-publish validation, responsive widths, no browser exceptions');
} finally {
  if(savedDraftId) {const {error}=await admin.from('job_postings').delete().eq('id',savedDraftId).eq('status','DRAFT'); assert.ifError(error);}
  if(sessionClient) await sessionClient.auth.signOut({scope:'local'});
  await call('Network.clearBrowserCookies');
  socket.close();
}
