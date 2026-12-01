const fs=require('node:fs'),path=require('node:path'),root=path.resolve(__dirname,'..');
for(const name of ['finance','sync-core'])fs.copyFileSync(path.join(root,'app/src/main/assets',name+'.js'),path.join(root,'cloud',name==='finance'?'finance-core.cjs':'sync-core.cjs'));
