# Allyfe website

The public company website (home page and privacy policy) for Allyfe Limited, RC 10069703.
Plain static files: `index.html`, `privacy.html`, `style.css`, `allyfe-mark.svg`. No build step.

Apple's D-U-N-S check and the app stores need a live website on the company's own domain,
and the stores need the privacy policy URL (`https://<domain>/privacy.html`).

## Put it online

Any static host works. The simplest free option is Cloudflare Pages or Netlify:

1. Create a project and upload this `website` folder (or connect the GitHub repo with `website` as the root folder and no build command).
2. Add the custom domain (for example `allyfe.app` and `www.allyfe.app`) and follow the host's DNS steps.
3. Keep the app itself on its own subdomain later (for example `app.allyfe.app`).

If the domain is not `allyfe.app`, change `hello@allyfe.app` in both pages.
