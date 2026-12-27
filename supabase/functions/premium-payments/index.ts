/// <reference lib="deno.ns" />

const allowedOrigins = new Set(['https://gamestat.eu', 'https://www.gamestat.eu', 'http://localhost:3000']);
const languages = new Set(['en', 'pl', 'de', 'fr', 'es', 'it', 'ru']);
const currencies = {
  pln: { monthly: 1699, regular: 2399, lifetime: 12999 },
  eur: { monthly: 399, regular: 599, lifetime: 3699 },
  usd: { monthly: 417, regular: 599, lifetime: 3899 },
  gbp: { monthly: 349, regular: 499, lifetime: 3299 },
  chf: { monthly: 379, regular: 549, lifetime: 3499 },
  cad: { monthly: 579, regular: 849, lifetime: 5499 },
  aud: { monthly: 649, regular: 949, lifetime: 5999 },
} as const;
type Plan = 'monthly' | 'month_pass' | 'lifetime';
type Currency = keyof typeof currencies;

function response(origin: string, body: unknown, status = 200) {
  const headers = new Headers({ 'Content-Type': 'application/json', 'Vary': 'Origin' });
  if (allowedOrigins.has(origin)) {
    headers.set('Access-Control-Allow-Origin', origin);
    // Supabase's browser client sends x-client-info on function invocations.
    headers.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info, x-retry-count, traceparent, tracestate, baggage, stripe-signature');
    headers.set('Access-Control-Allow-Methods', 'POST, OPTIONS');
  }
  return new Response(JSON.stringify(body), { status, headers });
}

async function readTextLimited(request: Request, maximumBytes: number) {
  const length = Number(request.headers.get('content-length') ?? 0);
  if (length > maximumBytes) throw new Error('Payload is too large');
  if (!request.body) throw new Error('Missing request body');
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maximumBytes) {
      await reader.cancel();
      throw new Error('Payload is too large');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder().decode(bytes);
}

function required(name: string) {
  const value = Deno.env.get(name);
  if (!value) throw new Error(`Missing server secret: ${name}`);
  return value;
}

async function authenticatedUser(request: Request) {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Bearer ')) return null;
  const userResponse = await fetch(`${required('SUPABASE_URL')}/auth/v1/user`, {
    headers: { authorization, apikey: required('SUPABASE_ANON_KEY') },
  });
  if (!userResponse.ok) return null;
  return await userResponse.json() as { id: string; email?: string };
}

async function accountFor(userId: string) {
  const base = required('SUPABASE_URL');
  const serviceKey = required('SUPABASE_SERVICE_ROLE_KEY');
  const url = `${base}/rest/v1/gamestats_accounts?user_id=eq.${encodeURIComponent(userId)}&select=user_id,role,premium_lifetime,premium_expires_at,stripe_customer_id,stripe_subscription_id&limit=1`;
  const result = await fetch(url, { headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` } });
  if (!result.ok) throw new Error('Account lookup failed');
  const rows = await result.json() as Array<{ user_id: string; role: string; premium_lifetime: boolean; premium_expires_at: string | null; stripe_customer_id: string | null; stripe_subscription_id: string | null }>;
  return rows[0] ?? null;
}

async function consumeQuota(userId: string) {
  const result = await fetch(`${required('SUPABASE_URL')}/rest/v1/rpc/gamestats_consume_rate_limit`, {
    method: 'POST',
    headers: { apikey: required('SUPABASE_SERVICE_ROLE_KEY'), authorization: `Bearer ${required('SUPABASE_SERVICE_ROLE_KEY')}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_action: 'premium-action', p_subject: userId, p_limit: 12, p_window_seconds: 600 }),
  });
  if (!result.ok) throw new Error('Rate limit service unavailable');
  return await result.json() === true;
}

async function createStripeSession(fields: URLSearchParams) {
  const result = await fetch('https://api.stripe.com/v1/checkout/sessions', {
    method: 'POST',
    headers: { Authorization: `Bearer ${required('STRIPE_SECRET_KEY')}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': '2026-09-30.endive' },
    body: fields,
  });
  const data = await result.json();
  if (!result.ok || !data.url) throw new Error(data?.error?.message ?? 'Stripe could not start Checkout');
  return data as { id: string; url: string };
}

async function startCheckout(user: { id: string; email?: string }, body: Record<string, unknown>) {
  const plan = body.plan;
  const currency = body.currency;
  const language = typeof body.language === 'string' && languages.has(body.language) ? body.language : 'en';
  if (plan !== 'monthly' && plan !== 'month_pass' && plan !== 'lifetime') throw new Error('Invalid Premium plan');
  if (typeof currency !== 'string' || !(currency in currencies)) throw new Error('Invalid currency');
  const account = await accountFor(user.id);
  if (!account) throw new Error('Account migration has not been applied');
  if (['admin', 'head_admin', 'owner'].includes(account.role)) throw new Error('Staff accounts already have Premium access');
  const premiumActive = account.role === 'premium' && (account.premium_lifetime || (account.premium_expires_at && new Date(account.premium_expires_at).getTime() > Date.now()));
  if (premiumActive) throw new Error('Premium is already active on this account');
  if (account.stripe_subscription_id) {
    const existing = await stripeSubscription(account.stripe_subscription_id);
    if (!['canceled', 'incomplete_expired'].includes(existing.status)) throw new Error('A subscription already exists. Manage it in Stripe billing settings.');
  }

  const prices = currencies[currency as Currency];
  const amount = plan === 'month_pass' ? prices.monthly : prices[plan];
  const productNames: Record<string, string> = {
    en: 'gamestats.eu Premium', pl: 'gamestats.eu Premium', de: 'gamestats.eu Premium', fr: 'gamestats.eu Premium', es: 'gamestats.eu Premium', it: 'gamestats.eu Premium', ru: 'gamestats.eu Premium',
  };
  const form = new URLSearchParams({
    mode: plan === 'monthly' ? 'subscription' : 'payment',
    success_url: 'https://gamestat.eu/?premium=success',
    cancel_url: 'https://gamestat.eu/?premium=cancelled',
    locale: language,
    client_reference_id: user.id,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': (currency as string).toLowerCase(),
    'line_items[0][price_data][unit_amount]': String(amount),
    'line_items[0][price_data][product_data][name]': productNames[language],
    'metadata[gamestats_user_id]': user.id,
    'metadata[gamestats_plan]': plan,
    'metadata[gamestats_currency]': currency,
    allow_promotion_codes: 'true',
  });
  if (plan === 'month_pass') {
    form.delete('allow_promotion_codes');
  }
  if (plan === 'monthly') {
    // One-month passes use dynamic payment methods. Keep BLIK out of the
    // renewing flow so it never creates a recurring BLIK mandate.
    form.set('excluded_payment_method_types[0]', 'blik');
    form.set('line_items[0][price_data][recurring][interval]', 'month');
    form.set('subscription_data[metadata][gamestats_user_id]', user.id);
    form.set('subscription_data[metadata][gamestats_plan]', plan);
  } else {
    form.set('payment_intent_data[metadata][gamestats_user_id]', user.id);
    form.set('payment_intent_data[metadata][gamestats_plan]', plan);
  }
  if (account.stripe_customer_id) form.set('customer', account.stripe_customer_id);
  else if (user.email) form.set('customer_email', user.email);
  return await createStripeSession(form);
}

async function subscriptionAction(userId: string, cancel: boolean) {
  const account = await accountFor(userId);
  if (!account || account.premium_lifetime || ['admin', 'head_admin', 'owner'].includes(account.role) || !account.stripe_subscription_id) {
    return { subscription: null };
  }
  const subscription = await stripeSubscription(account.stripe_subscription_id);
  if (subscription.metadata?.gamestats_user_id !== userId || subscription.customer !== account.stripe_customer_id) {
    throw new Error('Subscription ownership could not be verified');
  }
  if (['canceled', 'incomplete_expired'].includes(subscription.status)) return { subscription: null };
  let current = subscription;
  if (cancel && !subscription.cancel_at_period_end) {
    const result = await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(subscription.id)}`, {
      method: 'POST', headers: { Authorization: `Bearer ${required('STRIPE_SECRET_KEY')}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ cancel_at_period_end: 'true', proration_behavior: 'none' }),
    });
    if (!result.ok) throw new Error('Could not cancel subscription');
    current = await result.json() as StripeSubscription;
  }
  return { subscription: { cancelAtPeriodEnd: Boolean(current.cancel_at_period_end), expiresAt: subscriptionPeriodEnd(current) } };
}

async function createPortal(userId: string) {
  const account = await accountFor(userId);
  if (!account?.stripe_customer_id) throw new Error('No Stripe billing account found for this user');
  const form = new URLSearchParams({ customer: account.stripe_customer_id, return_url: 'https://gamestat.eu/' });
  const result = await fetch('https://api.stripe.com/v1/billing_portal/sessions', {
    method: 'POST', headers: { Authorization: `Bearer ${required('STRIPE_SECRET_KEY')}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: form,
  });
  const data = await result.json();
  if (!result.ok || !data.url) throw new Error(data?.error?.message ?? 'Stripe could not open billing settings');
  return data.url as string;
}

function hexToBytes(hex: string) {
  const bytes = new Uint8Array(hex.length / 2);
  for (let index = 0; index < bytes.length; index += 1) bytes[index] = Number.parseInt(hex.slice(index * 2, index * 2 + 2), 16);
  return bytes;
}

async function verifyStripeSignature(rawBody: string, signatureHeader: string) {
  const parts = signatureHeader.split(',');
  const timestamp = parts.find(part => part.startsWith('t='))?.slice(2);
  const signatures = parts.filter(part => part.startsWith('v1=')).map(part => part.slice(3));
  if (!timestamp || !/^\d+$/.test(timestamp) || Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 || signatures.length === 0) return false;
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(required('STRIPE_WEBHOOK_SECRET')), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
  const message = new TextEncoder().encode(`${timestamp}.${rawBody}`);
  const checks = await Promise.all(signatures.filter(signature => /^[a-f0-9]{64}$/i.test(signature)).map(signature => crypto.subtle.verify('HMAC', key, hexToBytes(signature), message).catch(() => false)));
  return checks.some(Boolean);
}

async function patchAccount(userId: string, changes: Record<string, unknown>) {
  const serviceKey = required('SUPABASE_SERVICE_ROLE_KEY');
  const result = await fetch(`${required('SUPABASE_URL')}/rest/v1/gamestats_accounts?user_id=eq.${encodeURIComponent(userId)}`, {
    method: 'PATCH',
    headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}`, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify(changes),
  });
  if (!result.ok) throw new Error(`Database role update failed (${result.status})`);
}

async function recordPayment(reference: string, userId: string, amount: unknown, currency: unknown, plan: string, created: unknown) {
  if (!reference || !Number.isSafeInteger(amount) || Number(amount)<0 ||
      typeof currency!=='string' || !/^[a-z]{3}$/.test(currency) ||
      typeof created!=='number' || !Number.isFinite(created)) throw new Error('Invalid paid event');
  const key=required('SUPABASE_SERVICE_ROLE_KEY');
  const result=await fetch(`${required('SUPABASE_URL')}/rest/v1/rpc/gamestats_record_payment`,{
    method:'POST',headers:{apikey:key,authorization:`Bearer ${key}`,'Content-Type':'application/json'},
    body:JSON.stringify({p_reference:reference,p_user:userId,p_amount:amount,p_currency:currency,p_plan:plan,p_created:new Date(created*1000).toISOString()}),
  });
  if(!result.ok)throw new Error('Payment audit could not be saved');
}

type StripeSubscription = { id: string; customer: string; status: string; cancel_at_period_end?: boolean; current_period_end?: number; items?: { data?: Array<{ current_period_end?: number }> }; metadata?: Record<string, string> };

function subscriptionPeriodEnd(subscription: StripeSubscription) {
  const end = subscription.items?.data?.[0]?.current_period_end ?? subscription.current_period_end;
  if (!end || !Number.isFinite(end)) throw new Error('Stripe subscription has no billing period');
  return new Date(end * 1000).toISOString();
}

async function stripeSubscription(subscriptionId: string) {
  const result = await fetch(`https://api.stripe.com/v1/subscriptions/${encodeURIComponent(subscriptionId)}`, { headers: { Authorization: `Bearer ${required('STRIPE_SECRET_KEY')}` } });
  if (!result.ok) throw new Error('Could not verify the Stripe subscription');
  return await result.json() as StripeSubscription;
}

async function fulfillCheckout(session: Record<string, unknown>) {
  if (session.payment_status !== 'paid') return;
  const metadata = session.metadata as Record<string, string> | undefined;
  const userId = metadata?.gamestats_user_id ?? (typeof session.client_reference_id === 'string' ? session.client_reference_id : '');
  if (!userId) throw new Error('Checkout session has no account id');
  const plan = metadata?.gamestats_plan;
  const customerId = typeof session.customer === 'string' ? session.customer : null;
  const account = await accountFor(userId);
  if (!account || account.premium_lifetime || ['admin', 'head_admin', 'owner'].includes(account.role)) return;
  if (plan === 'month_pass') {
    if (typeof session.id !== 'string') throw new Error('Checkout session has no id');
    const key = required('SUPABASE_SERVICE_ROLE_KEY');
    const result = await fetch(`${required('SUPABASE_URL')}/rest/v1/rpc/gamestats_grant_month_pass`, {
      method: 'POST', headers: { apikey: key, authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_user_id: userId, p_session_id: session.id }),
    });
    if (!result.ok) throw new Error('Monthly pass activation failed');
    return;
  }
  if (plan === 'lifetime') {
    if (session.payment_status !== 'paid') return;
    await patchAccount(userId, { role: 'premium', premium_lifetime: true, premium_expires_at: null, stripe_customer_id: customerId });
    return;
  }
  if (plan === 'monthly' && typeof session.subscription === 'string') {
    const subscription = await stripeSubscription(session.subscription);
    if (subscription.metadata?.gamestats_user_id !== userId || subscription.customer !== customerId) throw new Error('Subscription ownership could not be verified');
    if (!['active', 'trialing'].includes(subscription.status)) return;
    await patchAccount(userId, { role: 'premium', premium_lifetime: false, premium_expires_at: subscriptionPeriodEnd(subscription), stripe_customer_id: customerId, stripe_subscription_id: subscription.id });
  }
}

async function handleWebhook(request: Request) {
  const rawBody = await readTextLimited(request, 1_000_000);
  const signature = request.headers.get('stripe-signature') ?? '';
  if (!await verifyStripeSignature(rawBody, signature)) return new Response('Invalid signature', { status: 400 });
  const event = JSON.parse(rawBody) as { type: string; data: { object: Record<string, unknown> } };
  if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
    const session=event.data.object;
    await fulfillCheckout(session);
    const metadata=session.metadata as Record<string,string>|undefined;
    if(session.payment_status==='paid' && typeof session.id==='string' && metadata?.gamestats_user_id &&
       ['monthly','month_pass','lifetime'].includes(metadata.gamestats_plan)) {
      await recordPayment(session.id,metadata.gamestats_user_id,session.amount_total,session.currency,metadata.gamestats_plan,session.created);
    }
  } else if (event.type === 'customer.subscription.updated' || event.type === 'customer.subscription.deleted') {
    const subscription = event.data.object;
    const userId = (subscription.metadata as Record<string, string> | undefined)?.gamestats_user_id;
    if (userId) {
      const account = await accountFor(userId);
      if (['admin', 'head_admin', 'owner'].includes(account?.role ?? '')) return new Response('ok');
      if (account?.premium_lifetime) return new Response('ok');
      // Renewal is granted on invoice.paid. A cancellation at period end keeps
      // access until the paid period expires. Ignore events for older subscriptions.
      if (event.type === 'customer.subscription.deleted' && account?.stripe_subscription_id === subscription.id) {
        const expires = account.premium_expires_at ? new Date(account.premium_expires_at).getTime() : 0;
        if (expires <= Date.now()) await patchAccount(userId, { role: 'player', premium_expires_at: null, stripe_subscription_id: null });
      }
    }
  } else if (event.type === 'invoice.paid') {
    const invoice = event.data.object;
    const parent = invoice.parent as { subscription_details?: { subscription?: string } } | undefined;
    const subscriptionId = typeof invoice.subscription === 'string' ? invoice.subscription : parent?.subscription_details?.subscription;
    if (subscriptionId) {
      const subscription = await stripeSubscription(subscriptionId);
      const userId = subscription.metadata?.gamestats_user_id;
      if (userId && subscription.status === 'active') {
        const account = await accountFor(userId);
        if (account && !account.premium_lifetime && !['admin', 'head_admin', 'owner'].includes(account.role) && (!account.stripe_subscription_id || account.stripe_subscription_id === subscription.id)) {
          await patchAccount(userId, { role: 'premium', premium_lifetime: false, premium_expires_at: subscriptionPeriodEnd(subscription), stripe_customer_id: subscription.customer, stripe_subscription_id: subscription.id });
        }
        // The first payment is recorded from Checkout. Record subsequent invoices once.
        if(invoice.billing_reason==='subscription_cycle' && typeof invoice.id==='string')
          await recordPayment(invoice.id,userId,invoice.amount_paid,invoice.currency,'monthly',invoice.created);
      }
    }
  }
  return new Response('ok');
}

Deno.serve(async request => {
  const origin = request.headers.get('origin') ?? '';
  if (request.method === 'OPTIONS') return response(origin, {});
  const url = new URL(request.url);
  try {
    if (url.pathname.endsWith('/webhook')) return await handleWebhook(request);
    if (origin && !allowedOrigins.has(origin)) return response(origin, { error: 'Origin not allowed' }, 403);
    if (request.method !== 'POST') return response(origin, { error: 'Method not allowed' }, 405);
    const user = await authenticatedUser(request);
    if (!user) return response(origin, { error: 'Sign in is required' }, 401);
    if (!await consumeQuota(user.id)) {
      const limited = response(origin, { error: 'Too many Premium requests. Try again in 10 minutes.' }, 429);
      limited.headers.set('retry-after', '600');
      return limited;
    }
    if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) return response(origin, { error: 'Content-Type must be application/json' }, 415);
    const body = JSON.parse(await readTextLimited(request, 32_000)) as Record<string, unknown>;
    if (body.action === 'billing-status' || body.action === 'cancel-subscription') return response(origin, await subscriptionAction(user.id, body.action === 'cancel-subscription'));
    if (body.action === 'portal') return response(origin, { url: await createPortal(user.id) });
    const session = await startCheckout(user, body);
    return response(origin, { url: session.url });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Payment setup failed';
    const status = message === 'Payload is too large' ? 413 : message === 'Rate limit service unavailable' ? 503 : message.includes('Sign in') ? 401 : message.includes('already active') || message.includes('already have') ? 409 : 400;
    return response(origin, { error: message }, status);
  }
});
