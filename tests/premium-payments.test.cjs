const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');
const { webcrypto, createHmac } = require('node:crypto');

// Exercise the Edge Function with an isolated Stripe/Supabase transport.
const source = fs.readFileSync(path.join(__dirname, '../supabase/functions/premium-payments/index.ts'), 'utf8');
const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None } }).outputText;
function fixture() {
  const account = { user_id:'user-1', role:'player', premium_lifetime:false, premium_expires_at:null, stripe_customer_id:'cus_1', stripe_subscription_id:null };
  const subscription = { id:'sub_1', customer:'cus_1', status:'active', cancel_at_period_end:false,
    metadata:{gamestats_user_id:'user-1'}, items:{data:[{current_period_end:2000000000}]} };
  const calls = [];
  let handler;
  const json = (body, status=200) => new Response(JSON.stringify(body), {status, headers:{'content-type':'application/json'}});
  const fetch = async (input, options={}) => {
    const url = String(input); const method = options.method || 'GET';
    calls.push({url, method, body:options.body});
    if (url.includes('/auth/v1/user')) return json({id:'user-1',email:'test@example.com'});
    if (url.includes('/rpc/gamestats_consume_rate_limit')) return json(true);
    if (url.includes('/rpc/gamestats_grant_month_pass')) return json(null);
    if (url.includes('/rest/v1/gamestats_accounts')) {
      if (method === 'PATCH') { Object.assign(account, JSON.parse(options.body)); return new Response(null,{status:204}); }
      return json([account]);
    }
    if (url.includes('/v1/checkout/sessions')) return json({id:'cs_test_1',url:'https://checkout.stripe.com/example'});
    if (url.includes('/v1/subscriptions/sub_1')) {
      if (method === 'POST') subscription.cancel_at_period_end = new URLSearchParams(options.body).get('cancel_at_period_end') === 'true';
      return json(subscription);
    }
    throw new Error('Unexpected request: '+url);
  };
  const env = {SUPABASE_URL:'https://db.example',SUPABASE_ANON_KEY:'anon',SUPABASE_SERVICE_ROLE_KEY:'service',
    STRIPE_SECRET_KEY:'test-secret',STRIPE_WEBHOOK_SECRET:'whsec_test'};
  vm.runInNewContext(js, {Deno:{env:{get:k=>env[k]},serve:fn=>{handler=fn;}},fetch,crypto:webcrypto,
    TextEncoder,TextDecoder,URL,URLSearchParams,Headers,Request,Response,Uint8Array,Date,console});
  const action = body => handler(new Request('https://db.example/premium-payments', {
    method:'POST',headers:{authorization:'Bearer test','content-type':'application/json'},body:JSON.stringify(body)
  }));
  const webhook = (type, object, valid=true) => {
    const body=JSON.stringify({type,data:{object}}); const time=Math.floor(Date.now()/1000);
    const signature=createHmac('sha256','whsec_test').update(time+'.'+body).digest('hex');
    return handler(new Request('https://db.example/premium-payments/webhook', {method:'POST',
      headers:{'stripe-signature':'t='+time+',v1='+(valid?signature:'0'.repeat(64))},body}));
  };
  return {account,subscription,calls,action,webhook};
}

test('checkout uses dynamic payment methods and excludes BLIK only for renewing plans', async()=>{
  const f=fixture();
  for (const plan of ['month_pass','monthly','lifetime']) {
    const response=await f.action({plan,currency:'pln',language:'pl'});
    assert.equal(response.status,200);
    const form=new URLSearchParams(f.calls.filter(c=>c.url.includes('/v1/checkout/sessions')).at(-1).body);
    assert.equal(form.get('mode'),plan==='monthly'?'subscription':'payment');
    assert.equal(form.get('excluded_payment_method_types[0]'),plan==='monthly'?'blik':null);
    assert.equal(form.get('payment_method_types[0]'),null);
    assert.equal(form.get('line_items[0][price_data][unit_amount]'),plan==='lifetime'?'12999':'1699');
  }
});
test('unsigned and unpaid events cannot grant access', async()=>{
  const f=fixture(); const session={id:'cs_test_1',payment_status:'paid',metadata:{gamestats_user_id:'user-1',gamestats_plan:'lifetime'}};
  assert.equal((await f.webhook('checkout.session.completed',session,false)).status,400);
  await f.webhook('checkout.session.completed',{...session,payment_status:'unpaid'});
  assert.equal(f.account.role,'player');
});
test('paid lifetime and monthly checkout grant the appropriate role', async()=>{
  const lifetime=fixture();
  await lifetime.webhook('checkout.session.completed',{id:'cs_test_1',payment_status:'paid',customer:'cus_1',
    metadata:{gamestats_user_id:'user-1',gamestats_plan:'lifetime'}});
  assert.equal(lifetime.account.role,'premium'); assert.equal(lifetime.account.premium_lifetime,true);
  const monthly=fixture();
  await monthly.webhook('checkout.session.completed',{id:'cs_test_2',payment_status:'paid',customer:'cus_1',subscription:'sub_1',
    metadata:{gamestats_user_id:'user-1',gamestats_plan:'monthly'}});
  assert.equal(monthly.account.role,'premium'); assert.equal(monthly.account.stripe_subscription_id,'sub_1');
  assert.ok(Date.parse(monthly.account.premium_expires_at)>Date.now());
});
test('month pass invokes the idempotent database grant and protects staff', async()=>{
  const f=fixture(); const session={id:'cs_test_1',payment_status:'paid',metadata:{gamestats_user_id:'user-1',gamestats_plan:'month_pass'}};
  await f.webhook('checkout.session.completed',session);
  const grant=f.calls.find(c=>c.url.includes('/rpc/gamestats_grant_month_pass'));
  assert.deepEqual(JSON.parse(grant.body),{p_user_id:'user-1',p_session_id:'cs_test_1'});
  f.account.role='owner'; const count=f.calls.length;
  await f.webhook('checkout.session.completed',session);
  assert.equal(f.account.role,'owner'); assert.ok(!f.calls.slice(count).some(c=>c.url.includes('/rpc/gamestats_grant_month_pass')));
});
test('cancellation stops renewal without removing paid access and checks ownership', async()=>{
  const f=fixture(); Object.assign(f.account,{role:'premium',stripe_subscription_id:'sub_1',premium_expires_at:'2033-05-18T00:00:00Z'});
  const result=await f.action({action:'cancel-subscription'});
  assert.equal((await result.json()).subscription.cancelAtPeriodEnd,true);
  assert.equal(f.account.role,'premium'); assert.equal(f.subscription.cancel_at_period_end,true);
  const foreign=fixture(); foreign.account.stripe_subscription_id='sub_1'; foreign.subscription.metadata.gamestats_user_id='other';
  assert.notEqual((await foreign.action({action:'cancel-subscription'})).status,200);
  assert.equal(foreign.subscription.cancel_at_period_end,false);
});
test('paid renewal extends access and old or staff events do not remove roles', async()=>{
  const f=fixture();
  Object.assign(f.account,{role:'premium',stripe_subscription_id:'sub_1',premium_expires_at:'2025-01-01T00:00:00Z'});
  await f.webhook('invoice.paid',{subscription:'sub_1'});
  assert.equal(f.account.role,'premium');
  assert.equal(f.account.premium_expires_at,new Date(2000000000*1000).toISOString());
  f.account.role='owner';
  await f.webhook('customer.subscription.deleted',f.subscription);
  assert.equal(f.account.role,'owner');
});
test('late monthly events cannot downgrade lifetime access', async()=>{
  const f=fixture(); Object.assign(f.account,{role:'premium',premium_lifetime:true});
  await f.webhook('checkout.session.completed',{id:'cs_test_3',payment_status:'paid',customer:'cus_1',subscription:'sub_1',
    metadata:{gamestats_user_id:'user-1',gamestats_plan:'monthly'}});
  assert.equal(f.account.premium_lifetime,true);
  assert.equal(f.account.premium_expires_at,null);
});
