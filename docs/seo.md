# SEO configuration

Set `SITE_URL` to the production HTTPS origin (without a path), and set
`SEO_INDEXING_ENABLED=true` only on the production deployment. Redeploy after
changing these values. Keep indexing disabled for local and preview environments.
An absent or invalid origin disables indexing and omits canonical links.

The public sign-in page (`/`) and registration page (`/register`) have unique
titles, descriptions, canonical URLs, and Open Graph URLs. The sitemap includes
only these public pages. Existing page-specific Open Graph and Twitter text is
preserved. Private pages default to `noindex, nofollow`; authentication and
authorization continue to protect their data. Robots directives are not access
controls.

After deployment, check `/robots.txt`, `/sitemap.xml`, and the rendered public
page metadata. Verify the domain in Google Search Console and submit the sitemap
there. Search engine verification/submission requires the domain owner's account
and has not been performed by this implementation.

Job listings currently require applicant authentication. They are intentionally
excluded from the sitemap and JobPosting structured data. Public job discovery
pages would be a separate feature before vacancy SEO can be implemented.

Reference: https://nextjs.org/docs/app/api-reference/file-conventions/metadata/robots
