<div align="center">

# 📖 GitRead

### Read your GitHub repositories like a beautiful book.

Turn notes, docs, courses and Jupyter notebooks on GitHub into a calm,
distraction-free reading experience, with highlights, notes and course progress.

<br />

<a href="#-quick-start"><img src="https://img.shields.io/badge/Get%20started-→-6366f1?style=for-the-badge" alt="Get started" /></a>
&nbsp;
<a href="#-features"><img src="https://img.shields.io/badge/Features-✨-f97316?style=for-the-badge" alt="Features" /></a>
&nbsp;
<a href="#-how-it-works"><img src="https://img.shields.io/badge/Architecture-🧭-0ea5e9?style=for-the-badge" alt="Architecture" /></a>

<br /><br />

<img src="https://img.shields.io/badge/Next.js-15-000000?logo=nextdotjs&logoColor=white" alt="Next.js 15" />
<img src="https://img.shields.io/badge/React-19-149ECA?logo=react&logoColor=white" alt="React 19" />
<img src="https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white" alt="TypeScript" />
<img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
<img src="https://img.shields.io/badge/Prisma-6-2D3748?logo=prisma&logoColor=white" alt="Prisma 6" />
<img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white" alt="PostgreSQL" />
<img src="https://img.shields.io/badge/Redis-cache-DC382D?logo=redis&logoColor=white" alt="Redis" />
<img src="https://img.shields.io/badge/Auth.js-GitHub_OAuth-181717?logo=github&logoColor=white" alt="Auth.js" />
<img src="https://img.shields.io/badge/Deployed_on-Vercel-000000?logo=vercel&logoColor=white" alt="Vercel" />
<img src="https://img.shields.io/badge/License-MIT-22c55e" alt="MIT License" />

</div>

<!--
  📸 Add a screenshot or GIF here — it's the first thing visitors look at:
  ![GitRead reader](docs/screenshot.png)
-->

---

## 💡 Why GitRead?

GitHub is a fantastic place to **store** Markdown, code and notes, and a poor place to **read** them:
raw files, cramped layouts, no reading flow. GitRead keeps GitHub as the source of truth and gives
you a real reading app on top of it.

<table>
<tr>
<td width="33%" valign="top">

### 🔐 Your repos
Sign in with GitHub and read your **public and private** repositories, exactly where you keep them.

</td>
<td width="33%" valign="top">

### 🌍 Any public repo
Paste any GitHub URL (a repo, a branch, a folder or a single file) and start reading instantly.

</td>
<td width="33%" valign="top">

### ⚡ Always fresh
Push to GitHub and GitRead shows the latest version automatically. No rebuilds, no webhooks.

</td>
</tr>
</table>

---

## ✨ Features

### 📚 A reading experience that feels like a book
- **Editorial typography** with serif or sans, plus adjustable text size, line height and width
- **Beautiful code**: Shiki syntax highlighting, filename headers, line numbers, one-click copy and highlighted lines
- **Diagrams & math**: [Mermaid](https://mermaid.js.org) diagrams and [KaTeX](https://katex.org) equations render automatically
- **Rich Markdown**: GitHub-flavored tables, task lists, footnotes, `> [!NOTE]` alerts, `:::` admonitions and zoomable images
- **Jupyter notebooks**: `.ipynb` files render as documents, with code cells, outputs, plots and pandas tables
- **PDFs** inline, and every other file shown as a syntax-highlighted document
- **5 themes**: Light, Dark, Warm Light, Warm Dark and System
- **Zen mode** (`z`): hides everything but the text and widens the page on large screens

### 🖍️ Highlights & notes
- Highlight any text in **5 colors**, saved to your account and restored on every device
- Add a **note** to any highlight. Noted passages get a subtle underline, and the note shows on hover
- Copy a highlight, or have it **read aloud**

### 🎓 Course progress
- Lessons (Markdown and notebooks) are **marked done automatically** when you reach the end
- ✓ marks in the file tree, **3/8** counters on folders, and a progress bar for the whole repo
- **"Next lesson →"** at the end of every lesson, plus a **Your courses** section on the dashboard

### 🔊 Read aloud
Listen to a whole document, just a selection, or from any point to the end, using the browser's built-in voices.

### 🧭 Navigation & discovery
- **⌘K command palette** to jump to any file, repo or command
- **In-repo search** across titles, headings and content, with highlighted snippets
- Live **on-this-page** contents, breadcrumbs, previous/next document, and a virtualized file tree for huge repos
- **Continue reading**, recently read, bookmarks and favorites on your dashboard
- Built for phones too: bottom navigation, swipe gestures, and a slide-out file tree

### ⌨️ Keyboard shortcuts

| Key | Action | | Key | Action |
| :---: | --- | --- | :---: | --- |
| <kbd>⌘</kbd> / <kbd>Ctrl</kbd> + <kbd>K</kbd> | Command palette | | <kbd>b</kbd> | Bookmark this document |
| <kbd>/</kbd> | Search this repository | | <kbd>[</kbd> / <kbd>]</kbd> | Previous / next document |
| <kbd>t</kbd> | Cycle theme | | <kbd>?</kbd> | Show all shortcuts |
| <kbd>z</kbd> | Toggle Zen mode | | <kbd>Esc</kbd> | Close overlays |

---

## 🧭 How it works

```mermaid
flowchart LR
    U([Reader]) -->|GitHub sign-in| A[Auth.js]
    U --> N[Next.js 15<br/>Server Components]
    N -->|1. check cache| R[(Redis)]
    N -->|2. on a miss| G[GitHub REST API]
    N --> P[Markdown & notebook pipeline<br/>unified · Shiki · KaTeX · sanitizer]
    N --> D[(PostgreSQL<br/>via Prisma)]
    A --> D
    D -.->|progress, highlights, notes,<br/>bookmarks, sessions| N
```

1. **Sign in** with GitHub (Auth.js). Your session and GitHub token live in PostgreSQL, and the token never reaches the browser.
2. **Open a repo.** The server resolves the latest commit and fetches the file tree and documents from GitHub.
3. **Everything is cached by commit SHA** in Redis, so repeat visits are instant. A `git push` produces a new SHA, which means fresh content with no invalidation logic.
4. **Documents are rendered on the server**: Markdown → unified/remark/rehype → **HTML sanitizing** → Shiki, KaTeX and Mermaid → streamed to the browser.
5. **Your reading data** (progress, highlights, notes, bookmarks) is saved through small API routes into PostgreSQL.

---

## 🛡️ Security

- **Every document's HTML is sanitized** (GitHub's allow-list), so a README in any repo can't run scripts in your session.
  Videos and YouTube embeds still work, in a sandbox.
- **Per-user access checks.** Cached content is only served after GitHub confirms *your* token can read that repo.
- Notebook outputs are treated as untrusted: text is escaped, images are validated, and HTML is sanitized.
- Every API route checks your session and scopes data to your account.

---

## 🧱 Tech stack

| Layer | Technologies |
| --- | --- |
| **Framework** | Next.js 15 (App Router, Server Components, Server Actions, Suspense streaming), React 19, TypeScript |
| **UI** | Tailwind CSS 4, Radix UI, Framer Motion, Lucide icons, next-themes, Zustand |
| **Content** | unified · remark · rehype, Shiki, KaTeX, Mermaid, hast-util-sanitize, a custom Jupyter renderer |
| **Auth** | Auth.js (NextAuth v5) with GitHub OAuth, database sessions |
| **Data** | PostgreSQL + Prisma ORM |
| **Cache** | Redis: Upstash REST in production, ioredis locally |
| **GitHub** | Octokit REST client with retries |
| **Browser APIs** | Web Speech API (read aloud), Selection/Range API (highlights) |
| **Infra** | Vercel, Docker Compose for local Postgres + Redis |

---

## 🚀 Quick start

> **Prerequisites:** Node.js 20+, npm and Docker (or your own PostgreSQL). Redis is optional.

**1. Clone and install**

```bash
git clone https://github.com/mayankraj4728/GitRead.git
cd GitRead
npm install
```

**2. Create a GitHub OAuth App** at [github.com/settings/developers](https://github.com/settings/developers) → *New OAuth App*:

| Field | Value |
| --- | --- |
| Homepage URL | `http://localhost:3000` |
| Authorization callback URL | `http://localhost:3000/api/auth/callback/github` |

**3. Configure the environment**

```bash
cp .env.example .env
```

| Variable | Description |
| --- | --- |
| `AUTH_SECRET` | Random secret: `openssl rand -base64 32` |
| `AUTH_GITHUB_ID` / `AUTH_GITHUB_SECRET` | From your GitHub OAuth App |
| `DATABASE_URL` | PostgreSQL connection string (matches `docker-compose.yml` by default) |
| `REDIS_URL` | *Optional.* Local Redis. Leave it unset to run without a cache |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` | *Production.* Upstash Redis over HTTP |

**4. Start the database, run migrations and launch** 🎉

```bash
docker compose up -d        # PostgreSQL + Redis
npm run prisma:migrate      # create the schema
npm run dev                 # → http://localhost:3000
```

---

## ☁️ Deploying (Vercel)

1. Import the repository in Vercel and add the environment variables above, with your production URL in `AUTH_URL`
   and in the OAuth App's callback URL.
2. **Whenever the database schema changes**, apply the migrations to production. The build only regenerates the
   Prisma client:

   ```bash
   DATABASE_URL="<your production direct (non-pooled) URL>" npx prisma migrate deploy
   ```

---

## 🗂️ Project structure

```
src/
├── app/
│   ├── (app)/                   signed-in area
│   │   ├── dashboard/             home: continue reading, courses, favorites, bookmarks
│   │   ├── repos/                 your library + "open any GitHub URL"
│   │   └── read/[owner]/[repo]/   the reader (file tree · document · table of contents)
│   ├── api/                     auth, progress, highlights, bookmarks, favorites, search, raw files
│   └── actions/                 server actions
├── components/
│   ├── reader/                  article, highlights & notes, lesson footer, toolbar, read aloud
│   ├── navigation/              file tree (+ virtualized), table of contents
│   ├── command/                 ⌘K palette, search, shortcuts
│   └── dashboard/ · repos/ · layout/ · theme/ · ui/
├── lib/
│   ├── github/                  Octokit client + repo / tree / content services
│   ├── markdown/                unified pipeline, plugins, HTML sanitizer
│   ├── notebook.ts              Jupyter notebook renderer
│   ├── reader.ts                loads repos & documents (cached, access-checked)
│   ├── cache.ts · redis.ts      SHA-keyed cache over Upstash or ioredis
│   └── course.ts · lessons.ts   course progress
├── hooks/ · stores/ · types/
prisma/                          schema + migrations
```

---

## 📜 Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Generate the Prisma client and build for production |
| `npm run start` | Run the production build |
| `npm run typecheck` | Type-check with `tsc --noEmit` |
| `npm run prisma:migrate` | Create / apply a development migration |
| `npm run db:up` · `npm run db:down` | Start / stop local PostgreSQL + Redis |

---

## 🗺️ Roadmap

- [x] Core reader: auth, file tree, typography, table of contents, themes, progress
- [x] ⌘K palette, search, bookmarks, favorites, reading controls, Zen mode
- [x] Read any public repo, PDF viewer, mobile gestures, virtualized tree
- [x] Persistent multi-color highlights and read aloud
- [x] Notes on highlights, course progress, Jupyter notebooks, HTML sanitizing
- [ ] "My highlights" page with Markdown export
- [ ] What changed since you last read
- [ ] Offline reading (PWA)

---

<div align="center">

### Built with ❤️ for developers, students and lifelong learners
so reading your notes feels as good as writing them.

**[⬆ Back to top](#-gitread)** · [Report a bug](../../issues) · Released under the [MIT License](LICENSE)

</div>
