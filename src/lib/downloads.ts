import { supabase } from './supabase';
export const installerVersion='1.0.28';
export const installerUrl='https://github.com/Akszuli/gamestat-source/releases/download/v1.0.28/gamestats-setup-1.0.28.exe';
// These are download starts, not confirmations that the installer finished.
export async function startInstallerDownload(signedIn:boolean) {
  if(signedIn&&supabase){
    await Promise.race([
      Promise.resolve(supabase.rpc('gamestats_record_download',{p_version:installerVersion})).catch(()=>undefined),
      new Promise(resolve=>window.setTimeout(resolve,1500)),
    ]);
  }
  window.location.assign(installerUrl);
}
