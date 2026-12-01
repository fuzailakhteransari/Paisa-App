// Reproduce the offline export assets from exact, lockfile-pinned dependencies.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'..'),out=path.join(root,'app/src/main/assets/vendor'),fonts=path.join(__dirname,'report-fonts');
fs.mkdirSync(out,{recursive:true});
const dependencies=[['exceljs','dist/exceljs.min.js','exceljs.min.js'],['pdfmake','build/pdfmake.min.js','pdfmake.min.js']];
for(const [name,source,target] of dependencies){
 const base=path.join(root,'node_modules',name);fs.copyFileSync(path.join(base,source),path.join(out,target));
}
const source=JSON.parse(fs.readFileSync(path.join(fonts,'source.json'),'utf8').replace(/^\uFEFF/,'')),vfs={};
for(const file of source.Files){const bytes=fs.readFileSync(path.join(fonts,file.Name));if(crypto.createHash('sha256').update(bytes).digest('hex').toLowerCase()!==file.Sha256.toLowerCase())throw Error('Report font checksum mismatch');vfs[file.Name]=bytes.toString('base64');}
const fontMap={Body:{normal:'NotoSans-Regular.ttf',bold:'NotoSans-Bold.ttf',italics:'NotoSans-Regular.ttf',bolditalics:'NotoSans-Bold.ttf'},Devanagari:{normal:'NotoSansDevanagari-Regular.ttf',bold:'NotoSansDevanagari-Regular.ttf',italics:'NotoSansDevanagari-Regular.ttf',bolditalics:'NotoSansDevanagari-Regular.ttf'}};
fs.writeFileSync(path.join(out,'report-fonts.js'),'/* Noto fonts: SIL Open Font License. See NOTICE.txt. */\nwindow.pdfMake.addVirtualFileSystem('+JSON.stringify(vfs)+');\nwindow.pdfMake.addFonts('+JSON.stringify(fontMap)+');\n');
fs.writeFileSync(path.join(out,'NOTICE.txt'),dependencies.map(([name])=>name+' '+require(path.join(root,'node_modules',name,'package.json')).version+'\n'+fs.readFileSync(path.join(root,'node_modules',name,'LICENSE'),'utf8')).join('\n\n')+'\n\nNoto fonts\n'+source.FontSource+'\n'+fs.readFileSync(path.join(fonts,'OFL.txt'),'utf8'));
console.log('Prepared offline Excel/PDF export libraries and fonts.');
