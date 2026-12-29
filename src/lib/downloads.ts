import { supabase } from './supabase';
const latestReleaseApi='https://api.github.com/repos/Akszuli/gamestat-source/releases/latest';
export const installerUrl='https://github.com/Akszuli/gamestat-source/releases/latest';
// These are download starts, not confirmations that the installer finished.
export async function startInstallerDownload(signedIn:boolean) {
  let destination=installerUrl;
  let releaseVersion='';
  try {
    const response=await fetch(latestReleaseApi,{headers:{Accept:'application/vnd.github+json'},cache:'no-store',signal:AbortSignal.timeout(5000)});
    if(!response.ok) throw new Error('Latest release lookup failed');
    const release=await response.json() as {tag_name?:string;assets?:Array<{name:string;browser_download_url:string}>};
    const asset=release.assets?.find(item=>/^gamestats-setup-\d+\.\d+\.\d+\.exe$/i.test(item.name));
    if(!asset) throw new Error('Latest installer asset was not found');
    destination=asset.browser_download_url;
    releaseVersion=(release.tag_name||'').replace(/^v/i,'');
  } catch {
    // Let GitHub show the current release if its API is temporarily unavailable.
  }
  if(signedIn&&supabase){
    if(/^\d+\.\d+\.\d+$/.test(releaseVersion)) await Promise.race([
      Promise.resolve(supabase.rpc('gamestats_record_download',{p_version:releaseVersion})).catch(()=>undefined),
      new Promise(resolve=>window.setTimeout(resolve,1500)),
    ]);
  }
  window.location.assign(destination);
}
