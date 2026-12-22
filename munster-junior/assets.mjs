import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {gzip} from 'node:zlib';
import {promisify} from 'node:util';

const compress=promisify(gzip);
const hash=bytes=>createHash('sha256').update(bytes).digest('base64');
const read=file=>readFile(new URL(file,import.meta.url));
const types={woff2:'font/woff2',png:'image/png',webmanifest:'application/manifest+json',js:'text/javascript',css:'text/css',html:'text/html'};

export function setHeaders(res){
 res.setHeader('X-Content-Type-Options','nosniff');
 res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Referrer-Policy','strict-origin-when-cross-origin');
 res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=(), payment=(), usb=()');
 res.setHeader('Cache-Control','no-store');
}

function documentPolicy(html){
 const hashes=[...html.matchAll(/<script>([\s\S]*?)<\/script>/gi)].map(m=>"'sha256-"+hash(m[1].replace(/\r\n?/g,'\n'))+"'");
 return ["default-src 'self'","base-uri 'none'","frame-ancestors 'none'","object-src 'none'",
  "script-src 'self' "+hashes.join(' '),"style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://cdn.munsterrugby.ie https://www.munsterrugby.ie https://munsterrugby.ie https://eu-cdn.rugbypass.com https://i.ytimg.com",
  "frame-src https://www.youtube-nocookie.com","worker-src 'self'","form-action 'self'"].join('; ');
}

// Cache only the fixed, public asset list. API responses and subscriptions never
// enter this cache. Concurrent visits share the same read and compression work.
export function createAssets(seed){
 const cache=new Map();
 let compact;
 async function domestic(){
  if(!compact)compact=Promise.all([read('public/domestic-data.js'),read('club-badges.json')]).then(([source,badges])=>{
   const split=source.indexOf('window.MJ_LOGOS=');
   if(split<0)throw Error('Missing domestic bootstrap');
   return source.subarray(0,split).toString()+'window.MJ_LOGOS='+JSON.stringify(JSON.parse(badges)).replaceAll('<','\\u003c')+';';
  }).catch(e=>{compact=null;throw e});
  return compact;
 }
 async function build(file){
  let bytes=file==='domestic-lite.js'?Buffer.from(await domestic()):await read('public/'+file);
  const type=types[file.split('.').pop()];
  if(file==='hub.html'){
   bytes=Buffer.from(bytes.toString().replace('</head>',()=>'<script id="published" type="application/json">'+
    JSON.stringify(seed).replaceAll('<','\\u003c')+'</script></head>'));
  }
  if(file==='index.html'){
   const data=await domestic();
   bytes=Buffer.from(bytes.toString().replace(/<script>window\.MJ_DIVISIONS=[\s\S]*?<\/script>/,()=>'<script>'+data+'</script>')
    .replace(/<body([^>]*)>/i,'<body$1><a href="/#clubs" style="display:block;background:#222326;color:white;padding:12px 16px;text-decoration:none;font-weight:700;font-family:system-ui">← Munster Rugby supporter hub</a>'));
  }
  const policy=type==='text/html'?documentPolicy(bytes.toString()):null;
  const zipped=bytes.length>1000&&type!=='image/png'&&type!=='font/woff2'?await compress(bytes):null;
  return {bytes,zipped,type,policy,etag:'W/"'+hash(bytes)+'"'};
 }
 return async function serve(req,res,file){
  if(!cache.has(file))cache.set(file,build(file).catch(e=>{cache.delete(file);throw e}));
  const {type,policy,bytes,zipped,etag}=await cache.get(file);
  if(policy)res.setHeader('Content-Security-Policy',policy);
  res.setHeader('Content-Type',type+(type==='text/html'?'; charset=utf-8':''));
  res.setHeader('Cache-Control',policy||file==='sw.js'||file==='manifest.webmanifest'?'no-cache':'public, max-age=3600, must-revalidate');
  res.setHeader('ETag',etag);
  if(zipped)res.setHeader('Vary','Accept-Encoding');
  if(req.headers['if-none-match']?.split(/,\s*/).includes(etag)){res.writeHead(304);return res.end()}
  const accepts=req.headers['accept-encoding']?.split(',').some(v=>/^\s*gzip\s*(?:;\s*q=(?!0(?:\.0*)?\s*$)[\d.]+)?\s*$/i.test(v));
  const content=accepts&&zipped?zipped:bytes;
  if(content===zipped)res.setHeader('Content-Encoding','gzip');
  res.setHeader('Content-Length',content.length);
  res.writeHead(200);
  res.end(req.method==='HEAD'?undefined:content);
 };
}
