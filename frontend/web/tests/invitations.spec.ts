import {test, expect} from '@playwright/test';
const email = 'invited@example.invalid';
const uid = 'invitation-fixture-uid';
const part = (v: object) => Buffer.from(JSON.stringify(v)).toString('base64url');
const idToken = `${part({alg:'none',typ:'JWT'})}.${part({sub:uid,user_id:uid,email,email_verified:true,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600,auth_time:Math.floor(Date.now()/1000),firebase:{sign_in_provider:'password'}})}.fixture`;
const link = '/invite/accept?mode=signIn&apiKey=fixture-public-key&oobCode=fixture-one-time-code&invitation='+'a'.repeat(43);

test('invalid invitation is scrubbed and does not authenticate', async ({page}) => {
  let calls=0;
  await page.route('https://identitytoolkit.googleapis.com/**', async route => {calls++;await route.abort();});
  await page.goto('/invite/accept?invitation=invalid&oobCode=do-not-log');
  await expect(page.getByText('Accept your invitation',{exact:true})).toBeVisible();
  await expect(page.getByText(/Open the complete link/)).toBeVisible();
  await expect(page).toHaveURL(/\/invite\/accept$/);
  expect(calls).toBe(0);
});

for (const retryBackend of [false, true]) {
test(`official email-link authentication and deliberate tenant acceptance${retryBackend ? ' recover after a backend failure' : ''}`, async ({page}) => {
  let backendReady = !retryBackend;
  let role: string|null=null;
  const mutations:string[]=[];
  let signIns=0;
  await page.route('https://identitytoolkit.googleapis.com/**',async route => {
    if(route.request().url().includes('signInWithEmailLink')) signIns++;
    await route.fulfill({json:route.request().url().includes('lookup') ? {users:[{localId:uid,email,emailVerified:true,providerUserInfo:[{providerId:'password',email}]}]} : {localId:uid,email,idToken,refreshToken:'synthetic-refresh',expiresIn:'3600',isNewUser:true}});
  });
  await page.route('https://securetoken.googleapis.com/**', async route => route.fulfill({json:{access_token:idToken,id_token:idToken,refresh_token:'synthetic-refresh',expires_in:'3600',user_id:uid,project_id:'leaseguard-9141a'}}));
  await page.route('https://leaseguard-api-dyrb.onrender.com/api/**',async route => {
    const path=new URL(route.request().url()).pathname;
    const request=route.request();
    expect(request.headers().cookie).toBeUndefined();
    if(path.endsWith('/preflight/')) {
      expect(request.headers().authorization).toBeUndefined();
      expect(request.postDataJSON()).toEqual({token:'a'.repeat(43),email});
      return route.fulfill({json:{canComplete:true}});
    }
    expect(request.headers().authorization).toBe(`Bearer ${idToken}`);
    let data:object={};
    if(path==='/api/auth/role/') {role='tenant';mutations.push('role');}
    if(path.startsWith('/api/auth/') && !backendReady) return route.fulfill({status:503,json:{detail:'Account service temporarily unavailable. Retry the account check.'}});
    if(path.startsWith('/api/auth/')) data={user:{id:'aaaaaaaaaaaaaaaaaaaaaaaa',email,name:'Synthetic invited tenant',role,canChooseRole:role===null}};
    if(path==='/api/housing/consent/') {mutations.push('consent');data={consented:true};}
    if(path==='/api/tenant/invite/accept/') {mutations.push('accept');expect(request.postDataJSON()).toEqual({token:'a'.repeat(43)});}
    if(path==='/api/tenant/state/') data={consented:true,welcomed:true,baselineReviewed:false,movePhotos:{},unit:null,details:null,pendingInvite:null};
    if(path.includes('guided-inspections')) data={inspections:[],next:null};
    if(path.includes('maintenance')) data={requests:[],units:[],next:null};
    await route.fulfill({json:data});
  });
  await page.goto(link);
  await expect(page).toHaveURL(/\/invite\/accept$/);
  await page.getByLabel('Invited email').fill(email);
  await page.getByRole('button',{name:'Verify invitation email',exact:true}).click();
  if (retryBackend) {
    await expect(page.getByRole('button',{name:'Retry account check',exact:true})).toBeEnabled();
    backendReady = true;
    await page.getByRole('button',{name:'Retry account check',exact:true}).click();
  }
  await expect(page.getByRole('button',{name:'Accept invitation and privacy policy',exact:true})).toBeVisible();
  expect(mutations).toEqual([]);
  expect(signIns).toBe(1);
  await page.getByRole('button',{name:'Read privacy policy',exact:true}).click();
  await expect(page.getByText('1. Information we collect',{exact:true})).toBeVisible();
  await page.getByRole('checkbox', {name: 'I have read the Privacy Policy.'}).check();
  await page.getByRole('button',{name:'Accept invitation and privacy policy',exact:true}).click();
  await expect(page).toHaveURL(/\/tenant\/?$/);
  expect(mutations).toEqual(['role','consent','accept']);
});
}

test('preflight refusal does not consume the Firebase email link',async ({page}) => {
  let signIns=0;
  await page.route('https://identitytoolkit.googleapis.com/**',async route=>{signIns++;await route.abort();});
  await page.route('https://leaseguard-api-dyrb.onrender.com/api/auth/invitation/preflight/',async route=>route.fulfill({status:409,json:{detail:'Verify your existing account using your current sign-in method first.'}}));
  await page.goto(link);
  await page.getByLabel('Invited email').fill(email);
  await page.getByRole('button',{name:'Verify invitation email',exact:true}).click();
  await expect(page.getByRole('alert')).toContainText('Verify your existing account');
  expect(signIns).toBe(0);
});

test('an existing landlord session requires deliberate account choice before email-link consumption',async ({page}) => {
  const ownerEmail='owner@example.invalid', ownerUid='owner-fixture-uid';
  const ownerToken=`${part({alg:'none',typ:'JWT'})}.${part({sub:ownerUid,user_id:ownerUid,email:ownerEmail,email_verified:true,iat:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+3600,firebase:{sign_in_provider:'password'}})}.fixture`;
  let emailLinkCalls=0;
  await page.route('https://identitytoolkit.googleapis.com/**',async route=>{
    if(route.request().url().includes('signInWithEmailLink')) emailLinkCalls++;
    await route.fulfill({json:route.request().url().includes('lookup')?{users:[{localId:ownerUid,email:ownerEmail,emailVerified:true,providerUserInfo:[{providerId:'password',email:ownerEmail}]}]}:{localId:ownerUid,email:ownerEmail,idToken:ownerToken,refreshToken:'synthetic-refresh',expiresIn:'3600'}});
  });
  await page.route('https://leaseguard-api-dyrb.onrender.com/api/**',async route=>{
    const path=new URL(route.request().url()).pathname;
    await route.fulfill({json:path.startsWith('/api/auth/')?{user:{id:'bbbbbbbbbbbbbbbbbbbbbbbb',email:ownerEmail,name:'Synthetic owner',role:'landlord'}}:{consented:true,properties:[],activity:[]}});
  });
  await page.goto('/');
  await page.getByLabel('Email',{exact:true}).fill(ownerEmail);
  await page.getByLabel('Password',{exact:true}).fill('synthetic-password');
  await page.getByRole('button',{name:'Sign in',exact:true}).click();
  await expect(page).toHaveURL(/\/landlord\/?$/);
  await page.goto(link);
  await expect(page.getByText(`You are currently signed in as ${ownerEmail}. Continue only if this is the invited tenant account.`)).toBeVisible();
  await expect(page.getByRole('button',{name:'Verify invitation email',exact:true})).toBeDisabled();
  expect(emailLinkCalls).toBe(0);
  await page.getByRole('button',{name:'Sign out and use invited account',exact:true}).click();
  await expect(page.getByRole('button',{name:'Use current account',exact:true})).toHaveCount(0);
  expect(emailLinkCalls).toBe(0);
});

test('verifying a new account keeps the desktop registration state and opens role selection', async ({ page }) => {
  let emailVerified = false;
  let selectedRole: 'landlord' | null = null;
  let verificationMail = 0;
  await page.route('https://identitytoolkit.googleapis.com/**', async route => {
    const endpoint = new URL(route.request().url()).pathname;
    if (endpoint.endsWith(':lookup')) {
      await route.fulfill({ json: { users: [{
        localId: uid, email, emailVerified, displayName: 'New user fixture',
        providerUserInfo: [{ providerId: 'password', email }],
      }] } });
      return;
    }
    if (endpoint.endsWith(':sendOobCode')) {
      expect(route.request().postDataJSON()).toMatchObject({ requestType: 'VERIFY_EMAIL' });
      verificationMail++;
    }
    await route.fulfill({ json: {
      localId: uid, email, idToken, refreshToken: 'synthetic-refresh',
      expiresIn: '3600', displayName: 'New user fixture',
    } });
  });
  await page.route('https://securetoken.googleapis.com/**', route => route.fulfill({ json: {
    access_token: idToken, id_token: idToken, refresh_token: 'synthetic-refresh',
    expires_in: '3600', user_id: uid, project_id: 'leaseguard-9141a',
  } }));
  await page.route('https://leaseguard-api-dyrb.onrender.com/api/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/auth/firebase/session/' && !emailVerified) {
      await route.fulfill({ status: 401, json: { detail: 'Email verification required.' } });
      return;
    }
    if (path === '/api/auth/role/') {
      expect(route.request().postDataJSON()).toEqual({ role: 'landlord' });
      selectedRole = 'landlord';
    }
    if (path.startsWith('/api/auth/')) {
      await route.fulfill({ json: { user: {
        id: 'a'.repeat(24), email, name: 'New user fixture',
        role: selectedRole, canChooseRole: !selectedRole,
      } } });
    } else if (path === '/api/landlord/state/') {
      await route.fulfill({ json: { consented: true, properties: [], activity: [] } });
    } else {
      await route.fulfill({ json: { inspections: [], notifications: [], requests: [], documents: [], next: null } });
    }
  });
  await page.goto('/register');
  await page.getByLabel('Full name', { exact: true }).fill('New user fixture');
  await page.getByRole('textbox', { name: 'Email', exact: true }).fill(email);
  await page.getByPlaceholder('Create a password', { exact: true }).fill('artificial-only-936!');
  await page.getByLabel('Confirm password', { exact: true }).fill('artificial-only-936!');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByRole('heading', { name: 'Verify your email' })).toBeVisible();
  await expect(page.getByLabel('Confirm password', { exact: true })).toHaveCount(0);
  expect(verificationMail).toBe(1);
  await page.getByRole('button', { name: 'I verified my email' }).click();
  await expect(page.getByRole('alert')).toContainText('Your email is not verified yet');
  emailVerified = true;
  await page.getByRole('button', { name: 'I verified my email' }).click();
  await expect(page.getByRole('heading', { name: 'How will you use LeaseGuard?' })).toBeVisible();
  await page.getByRole('radio', { name: /I'm a Landlord/ }).click();
  await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await expect(page.getByRole('navigation', { name: 'Workspace' })).toBeVisible();
  await expect(page).toHaveURL(/\/landlord\/?$/);
});
