import { supabase } from './supabase';
export async function readPremiumDetails(userId:string) {
  if(!supabase)return null;
  const {data,error}=await supabase.from('gamestats_accounts').select('premium_lifetime,premium_expires_at').eq('user_id',userId).maybeSingle();
  if(error||!data)return null;
  let hasSubscription=false;
  if(!data.premium_lifetime && data.premium_expires_at){
    const result=await supabase.functions.invoke('premium-payments',{body:{action:'billing-status'}});
    hasSubscription=Boolean(result.data?.subscription);
  }
  return {lifetime:Boolean(data.premium_lifetime),expiresAt:data.premium_expires_at as string|null,hasSubscription};
}
