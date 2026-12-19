// Optional asset build: run with sharp installed after updating the source logos.
// The standalone download retains the originals. The Hub renders 36 CSS px badges.
const sharp=require('sharp');
const fs=require('node:fs/promises');
const {join}=require('node:path');
const root=join(__dirname,'..');
const read=async file=>JSON.parse(await fs.readFile(join(root,file),'utf8'));
(async()=>{
 const originals={...await read('club-logos.json'),...await read('club-logos-south.json')};
 const icons={};
 for(const [club,uri] of Object.entries(originals)){
  const source=Buffer.from(uri.split(',')[1],'base64');
  const bytes=await sharp(source).rotate().resize(108,108,{fit:'inside',withoutEnlargement:true})
   .webp({quality:89,effort:5}).toBuffer();
  icons[club]='data:image/webp;base64,'+bytes.toString('base64');
 }
 await fs.writeFile(join(root,'club-badges.json'),JSON.stringify(icons,null,1)+'\n');
})().catch(err=>{console.error(err.message);process.exitCode=1});
