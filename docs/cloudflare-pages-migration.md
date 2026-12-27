# 零成本迁移至 Cloudflare Pages 指南（应对 GitHub Pages 100GB/月 流量上限）

当 GitHub Pages 免费流量接近或超过 100GB/月 时，可在 5 分钟内无缝迁移至 **Cloudflare Pages**（静态站点不限流量、免费全球 CDN、自动 HTTPS）：

## 1. 创建 Cloudflare Pages 项目
1. 登录 [Cloudflare Dashboard](https://dash.cloudflare.com/) → 左侧进入 **Workers & Pages** → 点击 **Create** → 选择 **Pages** → **Connect to Git**。
2. 授权并选择仓库 **`ngamenolife/milky_web`**，生产分支选择 **`main`**。
3. 构建设置填写：
   - **Framework preset**: `Next.js (Static HTML Export)`（或 None）
   - **Build command**: `npm run build`
   - **Build output directory**: `out`
   - **Root directory**:（若仓库根目录即 `package.json` 留空，否则填 `milkytube-portal`）
4. 在 **Environment variables (Production)** 添加：
   - `NODE_VERSION` = `20`
   - `NEXT_PUBLIC_SUPABASE_URL` = `https://byyekaamnqlscsmhzsoa.supabase.co`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` = `<你的 anon key>`
   - `NEXT_PUBLIC_TURNSTILE_SITE_KEY` = `<你的 Turnstile Site Key>`
5. 点击 **Save and Deploy**，等待首次构建通过并访问 `*.pages.dev` 预览域名验证页面正常。

## 2. 切换自定义域名 `milkyvtuber.space`
1. 在 Cloudflare Pages 项目 → **Custom domains** → 点击 **Set up a custom domain**，输入 `milkyvtuber.space`（可同时添加 `www.milkyvtuber.space`）。
2. 前往 **Namecheap → Advanced DNS**：
   - 删除原 GitHub Pages 的 4 条 `A Record`（`185.199.108~111.153`）与旧 `www` CNAME；
   - 按 Cloudflare 页面提示添加 CNAME（或将域名 Nameservers 托管到 Cloudflare DNS 以支持根域名 CNAME 展平，推荐后者）。
3. 等待 SSL 证书自动签发（通常 2~5 分钟），回到 GitHub 仓库 → **Settings → Pages** 移除自定义域名避免冲突。

## 3. 持续部署兼容说明
- 仓库现有的每日 Action（`daily-archive.yml`、`sync-approved-vups.yml`）在提交代码到 `main` 后会自动触发 Cloudflare Pages 重新构建。
- `weekly-backup.yml` 提交带 `[skip ci]`，不会浪费 Cloudflare Pages 每日构建次数（免费版每月 500 次构建，完全够用）。
