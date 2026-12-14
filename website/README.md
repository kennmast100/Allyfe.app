# Allyfe website

The public company website (home page and privacy policy) for Allyfe Limited, RC 10069703.
Plain static files: `index.html`, `privacy.html`, `style.css`, `allyfe-mark.svg`. No build step.

Apple's D-U-N-S check and the app stores need a live website on the company's own domain,
and the stores need the privacy policy URL (`https://<domain>/privacy.html`).

## Where it is hosted

On Railway, by the same server as the app (no extra service). `server/index.ts` serves this folder:

- on every domain listed in the `WEBSITE_HOSTS` variable (for example `allyfe.app,www.allyfe.app`): `/` is the home page, `/privacy` the privacy policy;
- under `/website/` on any domain, so it can be previewed on staging: https://allyfeapp-staging.up.railway.app/website/.

The app itself stays on its own domain, for example `app.allyfe.app`.

## Connecting the domain (production service in Railway)

1. Settings → Networking → Custom domain: add `allyfe.app`, `www.allyfe.app` and `app.allyfe.app`.
2. At the domain registrar, add the DNS records Railway shows for each (CNAME; for the bare `allyfe.app` use the registrar's ALIAS/flattened CNAME, or point it at Cloudflare DNS, which supports this).
3. Variables: set `WEBSITE_HOSTS=allyfe.app,www.allyfe.app` and redeploy.

If the domain is not `allyfe.app`, change `admin@allyfe.app` in both pages.
