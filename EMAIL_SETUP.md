# Turn on email sign-in

The code is ready but hidden. It appears only when `TURNSTILE_SITE_KEY` is set in Vercel, so do that last. Do everything on the Supabase test project first, then repeat it for the live one.

You need a web address you own, and accounts at an email-sending service (such as Resend) and Cloudflare. Never put a secret or password in this repository or in chat.

## 1. Email service
1. Add your web address and copy the DNS records it gives you to wherever you bought the address. Wait until it says verified.
2. Create sending (SMTP) details for Supabase.

## 2. Cloudflare Turnstile (the bot check)
1. Create a widget in Managed mode.
2. Add the hostnames that will use it: your web address, and the preview's hostname for testing.
3. It gives you a **site key**, which is public, and a **secret key**, which goes only into Supabase.

## 3. Supabase, under Authentication
| Setting | Value |
| --- | --- |
| Email provider | On |
| Confirm email | On |
| Email code length | 8 (the website accepts only 8) |
| Email code expiry | 900 seconds |
| Minimum password length | 10 |
| Require current password to change it | Off, because a new account has no password the person knows |
| Custom SMTP | The details from step 1 |
| Bot protection (CAPTCHA) | On, Turnstile, with the secret key |
| Rate limits | Raise emails per hour, sign-ins and code checks. All customers share the website server's addresses. |

Change **both** the "Confirm signup" and "Magic Link" email templates to show the code and no link:

```html
<p>Your Portfolio Lab code is <strong>{{ .Token }}</strong></p>
<p>It works for 15 minutes. If you didn't ask for it, ignore this email. Never share this code.</p>
```

## 4. Vercel
First limit how often one visitor can try, so a script sending wrong codes can't use up the limit everyone shares. Under Firewall, add a custom rule (the free plan includes one of this kind), then publish it:

| Setting | Value |
| --- | --- |
| If | Request path equals `/api/auth-email` |
| Then | Rate limit, fixed window |
| Window and limit | 10 minutes, 100 requests. A whole class can share one school address. |
| Key | IP address |
| Action | Too many requests (429) |

Keep Supabase's own limits from step 3 well above 100 per 10 minutes, or one visitor can still use them up.

Then add `TURNSTILE_SITE_KEY` with the site key, for Preview only at first, then redeploy.

## 5. Try it on the preview
1. Create an account with an email that has never been used. The code should arrive within a minute.
2. Sign out, then sign in with the password.
3. Use "Email me a code" again and choose a new password. The old one should stop working.
4. Use the email of an existing Google account. You should see the same saved work.
5. Enter a wrong code. You should stay signed out.

To turn email sign-in off again, remove `TURNSTILE_SITE_KEY` and redeploy. People who only use email can't sign in until it is back.
