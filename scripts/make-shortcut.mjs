// `npm run shortcut`: an Clipster icon on the desktop and in the Start menu. Run it again after moving this folder.
import fs from 'node:fs';import path from 'node:path';import {spawnSync} from 'node:child_process';import {ROOT} from '../server/config.mjs';
if(process.platform!=='win32')throw new Error('The desktop icon is for Windows. Use npm start here.');
// An .ico file may hold a PNG as it is: a 22-byte header in front of it.
const png=fs.readFileSync(path.join(ROOT,'desktop','icon.png')),side=n=>n>=256?0:n,head=Buffer.alloc(22);
head.writeUInt16LE(1,2);head.writeUInt16LE(1,4);head[6]=side(png.readUInt32BE(16));head[7]=side(png.readUInt32BE(20));head.writeUInt16LE(1,10);head.writeUInt16LE(32,12);head.writeUInt32LE(png.length,14);head.writeUInt32LE(22,18);
const ico=path.join(ROOT,'desktop','icon.ico');fs.writeFileSync(ico,Buffer.concat([head,png]));
const script=`$ErrorActionPreference='Stop'
$shell=New-Object -ComObject WScript.Shell
foreach($dir in 'Desktop','Programs'){
 $link=$shell.CreateShortcut((Join-Path ([Environment]::GetFolderPath($dir)) 'Clipster.lnk'))
 $link.TargetPath=$env:OC_NODE;$link.Arguments='"'+$env:OC_MAIN+'"';$link.WorkingDirectory=$env:OC_ROOT;$link.IconLocation=$env:OC_ICON+',0';$link.WindowStyle=7;$link.Description='Clipster video editor'
 $link.Save();Write-Output $link.FullName
}`;
const r=spawnSync('powershell.exe',['-NoProfile','-Command',script],{encoding:'utf8',windowsHide:true,env:{...process.env,OC_NODE:process.execPath,OC_MAIN:path.join(ROOT,'desktop','launch.mjs'),OC_ROOT:ROOT,OC_ICON:ico}});
if(r.status!==0)throw new Error(r.stderr||'The shortcut could not be made');
console.log(r.stdout.trim());
