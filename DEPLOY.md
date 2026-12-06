# Redeploy Bất Động Sản USA (GitHub Pages)

Live site: https://batdongsanusa.com  
Repo: https://github.com/erikle927/batdongsanusa  
Pages source: branch `main`, folder `/` (repo root). Custom domain: `batdongsanusa.com`.

The published site is static HTML/CSS/JS plus JSON under `data/`. There is no server. Relative paths and `fetch("data/...")` work on GitHub Pages.

## After a data refresh

On the box, with the latest Researcher files in `/workspace/tax-deed-data/`:

```bash
cd /workspace/vn-taxdeeds-local
python3 scripts/rebuild_local.py
```

That rewrites only the JSON under `data/` (and county slices). It does not change `index.html`. Confirm the homepage heading is still `Bất Động Sản USA`.

Then commit and push to `main` (GitHub Pages rebuilds automatically):

```bash
cd /workspace/vn-taxdeeds-local
git add data/
git status
git commit -m "Refresh tax deed listings"
git push origin main
```

If you also changed HTML, CSS, or JS, add those files in the same commit. Do not commit `screenshots/` or `.zip` files (they are gitignored). Keep `.nojekyll` and the `CNAME` file (`batdongsanusa.com`) in the repo root.

The local preview server (`python3 scripts/serve.py`, http://127.0.0.1:8766/) is only for checking the rebuild on the box. Do not point the live site at it.

## First-time Pages setup (already done)

These commands were used once. Re-run only if Pages is disabled or the domain changes:

```bash
gh auth setup-git
gh api -X POST repos/erikle927/batdongsanusa/pages \
  -f 'source[branch]=main' -f 'source[path]=/'
gh api -X PUT repos/erikle927/batdongsanusa/pages \
  -f cname=batdongsanusa.com
# After DNS points at GitHub and the certificate is issued:
gh api -X PUT repos/erikle927/batdongsanusa/pages \
  -F https_enforced=true
```

## DNS at Namecheap (already configured separately)

- `A` record for `@` / `batdongsanusa.com` → `185.199.108.153`, `185.199.109.153`, `185.199.110.153`, `185.199.111.153`
- `CNAME` for `www` → `erikle927.github.io`

Check DNS and Pages:

```bash
dig +short batdongsanusa.com
dig +short www.batdongsanusa.com
gh api repos/erikle927/batdongsanusa/pages
```

After a push, the site is usually live within a minute or two at https://batdongsanusa.com and (with a redirect once the custom domain is active) https://erikle927.github.io/batdongsanusa/.
