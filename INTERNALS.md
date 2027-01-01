# dev-links internals

How this repository works: what lives on which branch, how the site is built, and what each workflow and script does. For the links themselves, see [README.md](README.md).

**Contents**

- [Overview](#overview)
- [Branches](#branches)
- [Data files](#data-files)
- [Workflows](#workflows)
- [Site (Jekyll)](#site-jekyll)
- [Scripts](#scripts)
- [Common tasks](#common-tasks)
- [Known quirks](#known-quirks)
- [History](#history)

* * *

## Overview

dev-links is a curated list of developer links, published with GitHub Pages at <https://jurakovic.github.io/dev-links/>. The site has these pages:

| Page                     | URL                      | Source                                                                               |
|--------------------------|--------------------------|--------------------------------------------------------------------------------------|
| dev-links                | `/`                      | `README.md` on master                                                                |
| dev-blogs                | `/blogs/`                | `blogs/README.md` on master                                                          |
| dev-news                 | `/news/`                 | `posts/` on dev-news, generated into `news/README.md` at build time                  |
| dev-news category pages  | `/news/category/<slug>/` | `posts/` on dev-news, generated into `news/category/<slug>/README.md` at build time  |
| dev-news blog pages      | `/news/blog/<id>.html`   | `posts/` on dev-news, generated into `news/blog/<id>.md` at build time               |
| dev-tools                | `/tools/`                | the dev-tools branch, copied into `tools/` at build time                             |
| internals                | `/INTERNALS.html`        | this file, `INTERNALS.md` on master                                                  |

The same Markdown files are readable on GitHub, with these differences:

- **Latest Posts lists.** Every blog with a feed has an empty `<div id="<blog-id>" class="blog-posts"></div>` in the READMEs. The Pages build fills it with the blog's 5 latest posts and a link to its blog page. On GitHub it stays empty.
- **Placeholders.** On master, `news/README.md` and `tools/README.md` are one-line notes that point to the dev-news branch and the Pages site. The build replaces them.
- **GitHub-only content.** Elements with the `pages-hidden` class are hidden on the site with CSS: the `README.md` heading (the theme header already shows the title there) and the note that the site has lists of latest posts. Don't put the `top` anchor inside them: on the site, "↑ Top" can't scroll to a hidden element.
- **dev-news links.** In `README.md`, the description link and the "news updated" badge open the dev-news branch on GitHub. The Pages build rewrites them to open the news page on the site.

### How the pieces fit

```
cron-job.org, every 6 hours
   │ workflow_dispatch
   ▼
Update Posts workflow ◄─── blogs.json + src/ from master
   │                  ◄─── RSS / Atom feeds
   │ commit posts/*.json + README.md + category/ + blog/
   ▼
dev-news ───push───► Deploy GitHub Pages workflow ◄───push─── master
                       ▲          │
dev-tools ─────────────┘          ▼
                     jurakovic.github.io/dev-links
```

There are two loops:

1. **Content, by hand.** You edit master: `blogs.json`, the READMEs, favicons. Scripts in `src/` regenerate the generated parts. A push to master deploys the site.
2. **News, automatic.** Every 6 hours the Update Posts workflow fetches every feed and commits the updated `posts/*.json` and the regenerated news, category and blog pages to dev-news. That push deploys the site again.

* * *

## Branches

| Branch    | Holds                                                                                   | Written by                                   |
|-----------|-----------------------------------------------------------------------------------------|----------------------------------------------|
| master    | everything edited by hand: READMEs, `blogs.json`, favicons, scripts, workflows, Jekyll config | you, through PRs                       |
| dev-news  | generated data only: `posts/<id>.json`, the news page `README.md`, the category and blog pages | `github-actions[bot]`, "Update posts" commits |
| dev-tools | standalone HTML tools                                                                   | you                                          |

### master

The default branch.

```
.github/workflows/
  github_pages.yaml     build and deploy the Pages site
  update_posts.yaml     fetch feeds, update dev-news
_includes/              Jekyll includes: CSS, "Expand all blog posts" button
blogs/README.md         dev-blogs page: every blog in blogs.json, except the *-main categories
favicons/               16×16 icons, <icon>.png
news/README.md          placeholder, replaced at build time by the news page generated from dev-news
src/                    scripts (not published)
tools/README.md         placeholder, replaced at build time by the dev-tools branch
_config.yml             Jekyll config
blogs.json              every blog: the source of truth
blogs.opml              the blogs with a feed as OPML, generated
INTERNALS.md            this file
README.md               dev-links page
```

### dev-news

```
.github/workflows/github_pages.yaml   on push, calls master's Deploy GitHub Pages workflow
posts/<blog-id>.json                  the latest posts of one feed, up to 50
README.md                             the news page as read on GitHub: the 100 newest posts, at most 5 per blog, generated by gen_news.js
category/<slug>/README.md             a category page: the 100 newest posts of that category's blogs, at most 5 per blog, generated by gen_news.js
blog/<blog-id>.md                     a blog page: every stored post of one blog, generated by gen_news.js
```

The data lives off master so the bot's commits (several a day, over 1,300 so far) stay out of master's history, and so news can update without touching content. dev-news holds no scripts. The update workflow takes them from master for each run and deletes them before committing.

The dev-news `README.md`, `category/` and `blog/` are the news pages as read on GitHub. The site doesn't use them: the Pages build generates its own from `posts/`, with links within the site (see [Deploy GitHub Pages](#deploy-github-pages)).

Their links to master content (dev-links, dev-blogs, favicons) are absolute URLs to the content branch, the one `blogs.json` came from (Update Posts' `content_branch`, normally master): `https://github.com/jurakovic/dev-links/blob/<branch>/...` and `https://raw.githubusercontent.com/jurakovic/dev-links/refs/heads/<branch>/favicons/...`. Those files aren't on dev-news, so these links have to leave it. A link from one dev-news page to another (a category tag, a blog ID, the way back to the news page) is relative, so on GitHub it stays on the branch being read (dev-news or a copy of it), and on the site within the site.

### dev-tools

Static pages with no build step: `index.html` (the tool list), `encrypt/index.html` and `sp_executesql/index.html`. The Pages build copies the branch into `tools/`.

dev-tools has no workflow, so a push to it does not deploy. Changes go live with the next deploy: the next news update, at most 6 hours later, or a manual run of Deploy GitHub Pages.

* * *

## Data files

### blogs.json (master)

The source of truth for every blog: an array of objects, indented with 4 spaces, ending with a newline. Order matters: within a category, blogs are rendered in file order.

```json
{
    "id": "ardalis",
    "author": "Steve Smith",
    "title": "Ardalis",
    "description": "Founder of NimblePros, long-time Microsoft MVP ...",
    "url": "https://ardalis.com/blog",
    "feed": "https://ardalis.com/index.xml",
    "extras": ["https://blog.nimblepros.com"],
    "github": "https://github.com/ardalis",
    "category": "dotnet",
    "icon": "ardalis",
    "selected": true
}
```

| Field         | Read by                                    | Meaning |
|---------------|--------------------------------------------|---------|
| `id`          | all scripts                                | Unique key. Name of `posts/<id>.json` and `blog/<id>.md`, the placeholder `<div id>`, and the feed name shown on dev-news. |
| `author`      | update_readme.js, gen_opml.js, gen_news.js | Shown before the title. Can be empty. |
| `title`       | update_readme.js, gen_opml.js, gen_news.js | Can be empty. |
| `description` | gen_news.js                                | A short bio of the author, or a note on the blog, written to stay true over time (see [Add a blog](#add-a-blog)). Shown on its blog page, below the header, in small print. Can be empty. |
| `url`         | update_readme.js, gen_opml.js, gen_news.js | Main link. |
| `feed`        | update_posts.sh, update_readme.js, render_posts.js, gen_opml.js | RSS or Atom URL. Empty: no posts are fetched, and the blog gets no Latest Posts list and isn't in `blogs.opml`. |
| `extras`      | update_readme.js                           | More URLs, one line each. |
| `github`      | update_readme.js                           | A repository URL (`owner/repo`) is shown inline after `url` as `([GitHub](...))`; a profile URL gets its own line. |
| `category`    | update_readme.js, gen_news.js              | Section, dev-news tag and category page, see [Categories](#categories). |
| `icon`        | update_readme.js, gen_news.js              | `favicons/<icon>.png`. `blank` for none. |
| `selected`    | update_readme.js                           | `true`: also listed on `README.md`. Every blog is listed on `blogs/README.md`, except those in a `*-main` category (see [Categories](#categories)). |

### Categories

A blog's category decides which section of each README it goes into, and which tag and category page it gets on dev-news. Each section is wrapped in markers named after the category in upper case:

```
<!-- BEGIN DOTNET -->
...generated by update_readme.js...
<!-- END DOTNET -->
```

update_readme.js replaces everything between the markers. Everything outside them is written by hand. A section whose category has no blogs for that file, such as after its last selected blog is deselected, is emptied; its heading and markers stay. The section of a category that no blog in `blogs.json` has any more is left as it was; empty it by hand.

| `category`       | README.md section (selected blogs)  | blogs/README.md section (all blogs) | dev-news tag and page |
|------------------|-------------------------------------|-------------------------------------|-----------------------|
| `dotnet-main`    | `DOTNET-MAIN`, in .NET              | none                                | .NET, `dotnet` |
| `sql-main`       | `SQL-MAIN`, in SQL Server           | none                                | SQL Server, `sql` |
| `arch-main`      | `ARCH-MAIN`, in Architecture        | none                                | Architecture, `architecture` |
| `ai-main`        | `AI-MAIN`, in AI                    | none                                | AI, `ai` |
| `ai`             | `AI`                                | `AI`                                | AI, `ai` |
| `dotnet`         | `DOTNET`                            | `DOTNET`                            | .NET, `dotnet` |
| `sql`            | `SQL`                               | `SQL`                               | SQL Server, `sql` |
| `general`        | `GENERAL`                           | `GENERAL`                           | General, `general` |
| `systems-data`   | `SYSTEMS-DATA`                      | `SYSTEMS-DATA`                      | Systems & Data, `systems-data` |
| `management`     | `MANAGEMENT`                        | `MANAGEMENT`                        | Management, `management` |
| `tech-companies` | none                                | `TECH-COMPANIES`                    | Tech Companies, `tech-companies` |

The last column is the tag's label and the slug of the category page, `category/<slug>/README.md` on dev-news and `/news/category/<slug>/` on the site. A `*-main` category shares its tag and page with its counterpart: the .NET page lists the posts of both `dotnet-main` and `dotnet` blogs.

- `*-main` categories are official blogs (Microsoft, Anthropic and so on), listed in the topic sections at the top of `README.md`. They appear only there, so they must be `selected: true` or they appear nowhere.
- `README.md` has no `TECH-COMPANIES` markers, so `selected` has no effect on those blogs.
- update_readme.js warns `Could not find BEGIN/END <CATEGORY> markers` for each category that has blogs for a file but no section in it. These warnings are expected. The same warning for a category that does have a section in the file, with or without blogs, means that one of its two markers is missing: the section is left as it was until the marker is put back.

### blogs.opml (master)

Every blog in `blogs.json` that has a feed, as OPML, for importing into a feed reader. Generated by gen_opml.js. Commit it with every `blogs.json` change.

### posts/\<id>.json (dev-news)

One file per blog with a feed, created on the first successful fetch. An array of at most 50 posts, sorted by `date`, newest first, posts without a date last. The blog page lists them all; the news and category pages and the Latest Posts lists take the 5 newest.

```json
[
  {
    "title": "Quoting Kyle Kingsbury",
    "link": "https://simonwillison.net/2026/Nov/1/kyle-kingsbury/",
    "pubDate": "2026-11-01T16:49:04+00:00",
    "date": "2026-11-01T16:49:04+00:00"
  }
]
```

| Field     | Meaning |
|-----------|---------|
| `title`   | From the feed, refreshed on every run. `""` if the feed item has no title. |
| `link`    | From the feed. Identifies the post, together with `title` and `pubDate` when the link changes (see [fix_post_times.js](#fix_post_timesjs)): a stored post keeps its stored dates. |
| `pubDate` | The feed's date, normalized to ISO 8601 UTC: the same instant, in one format. Kept as the raw feed value only if it can't be parsed. Never changed after the post is first stored. Nothing displays it. |
| `date`    | What dev-news sorts and displays by, in ISO 8601 UTC. Usually the same as `pubDate`; the time the post was first seen when the feed's date can't be used as is. `null` for a post without a usable feed date, first seen while its feed wasn't tracked (normally the feed's first fetch) or listed between stored posts: it sorts last and is shown without a date (see [fix_post_times.js](#fix_post_timesjs)). |

Both dates are written in UTC with an explicit offset, for example `2026-10-28T19:27:07+00:00`.

Written only by update_posts.sh, through fix_post_times.js. gen_news.js, render_posts.js and check_post_dates.js read only `date`.

The Pages build also copies these files into the site, so they are served at `/dev-links/posts/<id>.json`.

* * *

## Workflows

### Update Posts (dev-news)

File: [`.github/workflows/update_posts.yaml`](https://github.com/jurakovic/dev-links/blob/master/.github/workflows/update_posts.yaml)

**Trigger.** `workflow_dispatch` only. The GitHub `schedule` is commented out: since May 2026 an external [cron-job.org job](https://console.cron-job.org/jobs/7705033) dispatches the workflow every 6 hours. To run it by hand: Actions → Update Posts (dev-news) → Run workflow.

**Inputs:**

- `target_branch` (default `dev-news`): the branch to update. Posts are read from it and committed to it.
- `content_branch` (default `master`): the branch `blogs.json` comes from, which decides the feeds, icons and categories. The news page's links to master content point to it.

**Branches.** The branch you run it from (`github.ref_name`, normally master) supplies only the scripts. Run from a feature branch, it tests that branch's scripts with master's `blogs.json`; set `content_branch` to the feature branch too to use its `blogs.json`.

**One at a time.** A run ends with a push to `target_branch`, so runs with the same one share a concurrency group: a second run waits for the first to end, then checks out what it pushed. Only one run waits at a time: a newer one replaces it, and the replaced run ends as canceled. A run into a test branch has a group of its own and doesn't hold up dev-news. So that a stuck run doesn't block the ones behind it, the job is canceled after 30 minutes, with nothing pushed; normally it takes about one.

**Steps:**

1. **Checkout** `target_branch` with full history, using the `DEV_LINKS_PAT` secret. A push made with the default `GITHUB_TOKEN` does not start other workflows, so the PAT is what lets the bot's push trigger the Pages deploy.
2. **Git Config.** Bot name and email; `core.fileMode false`.
3. **Prepare Scripts.** `git restore --source` copies `blogs.json` from the content branch, and `src/gen_news.js`, `src/update_posts.sh` and `src/fix_post_times.js` from the run's branch, into the dev-news checkout, then `chmod +x src/update_posts.sh`.
4. **Build.**
   1. `./src/update_posts.sh` updates every feed and lists the failed ones in the run's summary.
   2. `node src/gen_news.js <content_branch>` regenerates `README.md`, `category/` and `blog/`.
   3. The restored files are deleted.
   4. If anything changed, it commits "Update posts" and pushes. The step runs with `shell: bash`, which GitHub starts with `-e`, so the first command that fails, such as gen_news.js, ends the run as failed, with nothing committed. dev-news stays as it was, and the next run fetches the posts again.

A feed that fails to download, one that times out or whose certificate doesn't verify included, is logged as `[ERROR] Failed to download <id> (<feed>)`, with curl's own message, if it gave one, on the lines above it. One that fails to parse, such as an HTTP error page, or has no items with a link, is logged as `[ERROR] Failed to process <id> (<feed>)`. Either keeps its old file, and the run's summary page lists it with the same message. The run still succeeds, unless no feed was updated at all.

### Deploy GitHub Pages

File: [`.github/workflows/github_pages.yaml`](https://github.com/jurakovic/dev-links/blob/master/.github/workflows/github_pages.yaml)

**Triggers:**

- **Push to master.**
- **Push to dev-news.** dev-news has its own `.github/workflows/github_pages.yaml` that only calls this one: `uses: jurakovic/dev-links/.github/workflows/github_pages.yaml@master`. On a push, GitHub runs the workflow file from the pushed branch, so it is that caller that fires, and master's copy lists only `master` under `push.branches`.
- **`workflow_call`**, used by that caller. No inputs are passed; the branches resolve as in the table below.
- **`workflow_dispatch`**, with three inputs:
  - `content_branch` (default `master`): the branch to take the pages, `blogs.json`, favicons and Jekyll config from.
  - `dev_news_branch` (default `dev-news`): the branch to take the posts from.
  - `dev_tools_branch` (default `dev-tools`): the branch to take the tools from.

**Branches.** Each part of the build comes from one branch, resolved once in the build job's `env`:

| Part | Variable | Push to master | Push to dev-news | Run from a `dev-news*` branch | Run from another branch |
|------|----------|----------------|------------------|-------------------------------|-------------------------|
| Pipeline: the workflow and `src/` | `PIPELINE_REF` | master | master | master | that branch |
| Content: pages, `blogs.json`, favicons, `_config.yml`, `_includes/` | `CONTENT_BRANCH` | master | master | master | `content_branch` |
| Posts | `DEV_NEWS_BRANCH` | dev-news | dev-news | that branch | `dev_news_branch` |
| Tools | `DEV_TOOLS_BRANCH` | dev-tools | dev-tools | dev-tools | `dev_tools_branch` |

Run from a `dev-news*` branch (picked in the Run workflow dropdown), the run is that branch's caller workflow, which calls master's copy with no inputs. `github.ref_name` is then that branch, so the pipeline and the content are master's and the posts are that branch's. No branch name ends up in the site's links: the news page is generated with relative links, so the site works the same whichever branches are picked.

**One at a time.** Every run publishes to the same site, so all of them, whatever started them, share the concurrency group `pages`, from build to deploy. If only the deploys took turns, a slower run with an older build could still deploy last. A second run waits for the first to end, then builds the branches as they are by then. Only one run waits at a time: a newer one replaces it, even if it is a manual run with other inputs, and the replaced run ends as canceled. The group is set in this workflow, not in dev-news's caller, which must not have one with the same name: the caller would hold the group that the workflow it calls waits for. The build job is canceled after 10 minutes, so a stuck one doesn't block the runs behind it; normally it takes under one.

**Build job:**

1. **Checkout content.** Checks out the content branch with full history.
2. **Take scripts from the pipeline.** `git checkout origin/<pipeline> -- src`, so the build runs the scripts of the branch the workflow runs from, even when the content comes from another branch.
3. **Fetch dev-news branch.**

   ```bash
   git fetch origin <dev-news branch>
   git checkout origin/<dev-news branch> -- posts   # posts/<id>.json
   git reset                                        # unstage
   node src/gen_news.js --site                      # news/README.md, news/category/<slug>/README.md, news/blog/<id>.md
   ```

   The dev-news `README.md`, `category/` and `blog/` aren't used. The site's news pages are generated from the posts, with links relative to each page's folder (`../README.md`, `../favicons/…` on the news page), so they don't depend on the branch the dev-news copies link to.

   Three `sed` calls fix links in `README.md` for the site:
   - The dev-news links (in the description and on the "news updated" badge) change from the dev-news branch on GitHub to `news/`, the news page.
   - The "blogs" badge changes from `blogs/README.md` to `blogs/`. jekyll-relative-links turns `[text](page.md)` links into page URLs, but it skips links around an image, which is what a badge is.
   - The "OPML" badge changes from the raw file on GitHub to `blogs.opml`, the site's own copy.
4. **Render latest posts.** `node src/render_posts.js` fills the Latest Posts lists in `README.md` and `blogs/README.md`. It runs after step 3, so the blog pages its "All Posts" links point to exist.
5. **Fetch dev-tools branch.** Adds the tools branch as a worktree in `/tmp/dev-tools`, deletes the placeholder `tools/README.md`, copies the branch's files into `tools/`, and deletes `tools/.git`, the copy of the worktree's link to the repo.
6. **Build with Jekyll** (`actions/jekyll-build-pages`) from `./` into `./_site`.
7. **Upload Pages artifact.**

**Deploy job:** `actions/deploy-pages` publishes the artifact. If the deployment takes longer than 10 minutes, the action gives up and cancels it. The job's own limit, 15 minutes, is above that, which leaves the action time to do that.

All of these changes stay in the build workspace and are never committed. There is no preview environment: every run publishes to the live site.

The deploy badge in `README.md` shows the latest run on dev-news. Those runs happen every 6 hours and also build master, so a broken master shows up there too.

* * *

## Site (Jekyll)

### _config.yml

| Setting | Purpose |
|---------|---------|
| `remote_theme: jurakovic/cayman-blue` | The theme, a fork of Cayman. |
| `google_analytics`                    | Analytics ID. |
| `dark_theme`, `target_blank`          | Options of the cayman-blue theme: dark mode, and opening links in the header and main content in a new tab. |
| `exclude: [src]`                      | Scripts are not published. |
| `defaults`                            | Layout `default` for every page. Pages under `news/` and `blogs/` get the titles `dev-news` and `dev-blogs` and `show_header: false`. |

### _includes

| File | Purpose |
|------|---------|
| `head-extras.html`            | The theme's hook into `<head>`. Includes `head-custom-css.html` on every page, and `head-custom-js-0-root.html` on `/` and `/blogs/`. |
| `head-custom-css.html`        | Hides `.pages-hidden`; styles the Latest Posts lists (`.blog-posts`); colors of the dev-news category tags (`kbd.tag-<class>`). |
| `head-custom-js-0-root.html`  | Adds an "Expand all blog posts" / "Collapse all blog posts" button to `<div id="posts-button">`, which opens or closes every Latest Posts list. |

On GitHub, the category tags on the news page lose their class and show as plain `<kbd>` elements.

* * *

## Scripts

All scripts are in `src/` (excluded from the site). The Node scripts use only the standard library: there is no `package.json` and nothing to install. They resolve paths from the repo root (`path.join(__dirname, '..')`), so they work from any directory.

| Script | Runs | Purpose |
|--------|------|---------|
| [update_posts.sh](#update_postssh)         | Update Posts workflow, in a dev-news checkout | Fetch every feed into `posts/*.json` |
| [fix_post_times.js](#fix_post_timesjs)     | called by update_posts.sh                     | Set each post's dates |
| [gen_news.js](#gen_newsjs)                 | Update Posts workflow, in a dev-news checkout; Deploy GitHub Pages workflow (`--site`) | Generate the news page, the category pages and the blog pages |
| [render_posts.js](#render_postsjs)         | Deploy GitHub Pages workflow                  | Fill the Latest Posts lists |
| [update_readme.js](#update_readmejs)       | by hand, on master                            | Regenerate README sections from `blogs.json` |
| [add_blog.js](#add_blogjs)                 | by hand, on master                            | Add a blog to `blogs.json` |
| [gen_opml.js](#gen_opmljs)                 | by hand, on master                            | Generate `blogs.opml` |
| [check_post_dates.js](#check_post_datesjs) | by hand, on master                            | Find posts dated later than the commit that stored them |

### update_posts.sh

```bash
bash src/update_posts.sh [blog-id ...]
```

Fetches the feeds of all blogs in `blogs.json` that have one, or only the given IDs, and writes `posts/<id>.json`.

**Requires** bash, curl, jq, node and the Go yq v4 ([mikefarah/yq](https://github.com/mikefarah/yq)). The Python `yq` (a jq wrapper) does not support `-p=xml` and fails. It also needs `posts/` next to `src/`, which only exists in a dev-news checkout with the scripts copied in, as the workflow does. The file is not executable in git, so run it with `bash` or `chmod +x` it first.

**How it works:**

1. Changes to `posts/`.
2. Reads the newest `date` across all `posts/*.json`, once, before any feed is updated. This "newest listed" date goes to fix_post_times.js to detect lagged posts.
3. For each feed:
   1. Downloads it with `curl -Ss -L` and a browser User-Agent, so sites don't block it as a bot. curl verifies the site's certificate, and refuses a redirect to plain `http` (`--proto-redir '=https'`), which has none to verify. A feed given as `http://` in `blogs.json` is still downloaded, with nothing verified, so use the `https` address. Feeds are fetched one after another, so a stalled one would block the rest: curl gives up if connecting takes longer than 15 seconds (`--connect-timeout`) or the whole download longer than 60 (`--max-time`). If curl fails, for this or any other reason, or the response is empty, prints `[ERROR] Failed to download` and goes on to the next feed.
   2. Converts the XML to JSON with yq. Takes `.rss.channel.item` (RSS 2.0) or `.feed.entry` (Atom), every item, as a list even if there is only one (yq reads a single element as a map, not an array), and maps each to `{title, link, pubDate}`, trying the shapes different feeds use (fix_post_times.js then keeps the newest 50):
      - `title`: plain text, text next to attributes (`+content`), or XHTML. An empty or missing title comes out as an object, which fix_post_times.js replaces with `""`.
      - `link`: the `href` of the first Atom `<link>` with `rel="alternate"` or no `rel`, then of the first Atom `<link>` of any other kind, then the RSS `<link>` text. An entry gives one post however many links it has, and one without a link is left out, since a post is only ever shown as a link.
      - `pubDate`: RSS `pubDate`, then Atom `published`, then `updated`.
   3. Pipes the posts to fix_post_times.js together with the stored file and the newest listed date.
   4. Writes the result to `posts/<id>.json`. The output is captured into a variable first: redirecting straight into the file would truncate it before node reads it.
   5. On any failure, or if the feed has no items with a link, prints `[ERROR]` and leaves the file as it was.
4. Prints how many feeds were updated and how many failed. In a GitHub Actions run, it also writes this to the run's summary page (`$GITHUB_STEP_SUMMARY`), with a list of the failed feeds.

The script exits with 1 if it can't read `blogs.json`, or if no feed was updated: either all of them failed, so something they all need is broken, such as yq or the network, or there was none to try, as with an unknown ID. A few feeds fail on every run, and don't change the exit status.

### fix_post_times.js

```bash
echo "$posts_json" | node src/fix_post_times.js posts/<id>.json [newest-listed]
```

Takes freshly fetched posts on stdin, compares them with the stored file, and prints the posts with `pubDate` normalized and `date` set, to `null` for a post with nothing to date it by. A title that isn't a string, incoming or stored, becomes `""`.

**The problem.** Feed dates can't be trusted as they are:

- Some feeds publish only a date, as midnight UTC, or as midnight in their own time zone, which in UTC falls on the previous day.
- Some dates are in the future.
- Some posts appear in a feed hours or days after the date they carry (caches, posts dated when written, late deploys). Sorted by that date, they would land below posts dev-news already showed.
- Some feeds alternate between a fresh and a stale copy, so posts drop out and come back.
- Some blogs change a post's link after publishing it (an edited slug, an added tracking parameter, http → https), which makes it look like a new post.
- Some feeds give no dates at all (paulgraham).
- Formats vary (ISO 8601, RFC 2822, different offsets), which breaks sorting.
- Every run re-fetches the raw values, which would undo earlier fixes.

**The rules, per incoming post:**

| Case | `pubDate` | `date` |
|------|-----------|--------|
| Known: link already stored, or title and `pubDate` (see Changed links below) | stored value (re-normalized) | stored value |
| New backfill post with no usable date | dropped | dropped |
| New, and its date is in the future, midnight today, lagged, or, on top of a tracked feed, missing or unparseable | feed date, normalized (raw if unparseable) | now: the time first seen |
| New, any other with a missing or unparseable date | raw feed value | `null` |
| New, any other date | feed date, normalized | same as `pubDate` |

- **Normalized** means parsed and written as ISO 8601 UTC (`2026-01-31T09:25:27+00:00`), the same instant. A midnight date with an offset (`Sat, 07 Feb 2026 00:00:00 +1100`) is read as its written calendar date at midnight UTC.
- **Lagged** means older than the newest listed date, at most `MAX_LAG_DAYS` (3) days old, the feed is tracked, and the post isn't backfill.
- **Tracked** means at least one incoming post is known. A feed that is new, or that rolled over completely since its last successful fetch (a short feed after a few failed runs), is not tracked: its posts are treated as historical and keep their own dates, or get none if the feed gives no usable one, so adding a blog doesn't fill the top of dev-news with old posts. A feed whose links all changed stays tracked as long as one of its posts still has its stored title and `pubDate`.
- **Backfill** means a new post that a tracked feed lists after the last stored post it lists: an older post, read because more of the feed is read than was stored, not one the feed showed late. It skips the lag check and keeps its feed date, or is dropped if it has none (paulgraham's feed has no dates at all). Genuinely new posts appear above the stored ones. This covers the deeper part of every feed when it is first read, and the posts of a feed longer than 50 that the cap drops on every run.
- **On top** means listed above every stored post the feed lists, where feeds put a genuinely new post. A new post without a usable date gets the current time only there. Between stored posts it is most likely not new, but one the cap cut on an earlier run, since the cap cuts posts without a date first, so it gets no date and sorts last, as in a feed that isn't tracked. Limits: one that was cut while the feed lists it on top can't be told from a new post, so the next run gives it the current time. The opposite also holds: a genuinely new one that the feed lists below a stored post (a pinned one, say) can't be told from one that was cut, so it gets no date, or is dropped as backfill if it is below them all.
- **Changed links.** An incoming post whose link isn't stored, but whose title and normalized `pubDate` are those of a stored post, is that post under a new link. It takes the new link and keeps its stored dates, so it doesn't move to the top of dev-news again, and the stored copy under the old link is dropped once the feed no longer lists that link. If the title or `pubDate` differs as well, the post counts as new. Title alone isn't enough, since different posts can share one (simonwillison's "Quoting …" posts), and a new post taken for a stored one would never show up as new. Untitled posts match only by link. A stored copy is compared with a listed post's `pubDate` both as the feed gives it now and as stored, so a post stored under two links with the same `pubDate` is kept once even if the feed has changed the `pubDate` of the one it still lists (an Atom feed read through `updated`).
- **Missing posts and the cap.** Stored posts the feed no longer returns are kept, whether or not the feed is tracked, except those it lists under a new link, so a post that drops out and comes back keeps its dates instead of being seen as new. Everything is then sorted by `date`, posts without one last, in the feed's order, and cut to the newest `MAX_POSTS` (50). A blog's stored list grows run by run until it reaches 50, even if its feed returns only a few items. If none of the feed's links is stored (they all changed, or the feed rolled over), title alone decides which stored posts it lists under a new link: a stored post whose title an incoming post has is dropped, even if its `pubDate` changed as well, so it isn't kept twice. An untitled post matches no stored one by title, so stored untitled posts are kept, even those the feed lists again under a new link.

The header comment in `src/fix_post_times.js` has the full rules with an example for each case.

### gen_news.js

```bash
node src/gen_news.js [content-branch]   # README.md, category/ and blog/, read on GitHub; default: master
node src/gen_news.js --site             # news/README.md, news/category/ and news/blog/, for the site
```

Generates the news page, the category pages and the blog pages into its output folder: the repo root (in Update Posts, the dev-news checkout) or, with `--site`, `news/` (in the Pages build):

1. Reads every `posts/*.json`, whether or not the blog is still in `blogs.json`, and sorts each by `date`, newest first, posts without a date last.
2. Takes the 5 newest posts of each (`NEWS_POSTS_PER_BLOG`) for the news and category pages, and sorts them the same way.
3. Writes the news page, `README.md`, with the 100 newest of them:
   1. A breadcrumb back to dev-links and dev-blogs, with the `top` anchor.
   2. Each post as two lines: favicon, date (`YYYY-MM-DD`, in UTC, left out if the post has none), blog ID and category tag, then the title linked to the post, `(untitled)` if it is empty. The blog ID links to its blog page, `blog/<id>.md`, and the tag to its category page, `category/<slug>/README.md`. In titles, the Markdown characters `*`, `_`, `` ` ``, `[`, `]` and `|` are escaped (`|` for the blog page header, step 5, which kramdown would otherwise read as a table row on the site), `<` and `>` become entities, and `{` and `}` become `&#123;` and `&#125;`, so Liquid doesn't read template tags in titles on the site. In links to posts, `{` and `}` become `%7B` and `%7D`, for the same reason.
   3. An "↑ Top" link.
4. Deletes `category/` and writes `category/<slug>/README.md` for every category with posts: the 100 newest posts of its blogs, in the same form but without the tag, under a breadcrumb that also links back to the news page (`../../README.md`). Deleting first means a renamed or emptied category leaves no stale page. Posts whose blog has no known category are on no category page.
5. Deletes `blog/` and writes `blog/<id>.md` for every posts file with posts: a breadcrumb that also links back to the news page (`../README.md`), a header with the blog's icon, `author | title` (either one alone if the other is empty), escaped like the titles and linked to its `url`, encoded like the links to posts, and its category tag, then the blog's `description`, if it has one, as a paragraph in `<small>` (the size of the post lines), escaped like the titles, then every stored post as one line, newest first, posts without a date last: date, left out if the post has none, and title linked to the post, `(untitled)` if it is empty. A blog no longer in `blogs.json` gets the blank icon and its ID, unlinked, and no description. Deleting first means a removed posts file leaves no stale page.

Links to master content (the breadcrumbs' dev-links and dev-blogs, and favicons) go through `bases(depth)`, where `depth` is the page's folder depth below the output folder: 0 for the news page, 1 for a blog page, 2 for a category page. It returns a page base and a favicon base:

- Without `--site`, they are absolute, to the content branch, whatever the depth: `https://github.com/jurakovic/dev-links/blob/<branch>/...` for pages and `https://raw.githubusercontent.com/jurakovic/dev-links/refs/heads/<branch>/favicons/` for icons.
- With `--site`, they are relative to the page's folder: `..` plus one `/..` per level, so `../README.md` and `../favicons/` on the news page, `../../README.md` and `../../favicons/` on a blog page, `../../../README.md` and `../../../favicons/` on a category page.

A link from one dev-news page to another is relative in both forms, so it stays on the same branch on GitHub and within the site on Pages.

Category tags come from `CATEGORY_TAGS`: a label, a CSS class (`tag-<class>`, colored in `_includes/head-custom-css.html`) and the slug of the category page. A post whose blog has no entry there gets no tag and is on no category page; one whose blog isn't in `blogs.json` also gets the `blank` icon.

### render_posts.js

```bash
node src/render_posts.js
```

Runs in the Pages build, after the dev-news files are copied in and gen_news.js has written the site's news pages. For `README.md` and `blogs/README.md`, replaces each `<div id="<id>" class="blog-posts"></div>` with that blog's 5 newest posts by `date` (`LATEST_POSTS`), followed by an "All Posts" link to its blog page:

```html
<div id="<id>" class="blog-posts"><blockquote><details><summary>Latest Posts</summary><div><ul><li><span>›</span><a href="..." target="_blank" rel="noopener noreferrer">2026-11-01 Title</a></li>...<li><span>›</span><a href="news/blog/<id>.html">All Posts</a></li></ul></div></details></blockquote></div>
```

- The "All Posts" link is relative to the page: `news/blog/<id>.html` in `README.md`, `../news/blog/<id>.html` in `blogs/README.md`. It is added only if `news/blog/<id>.md` exists, so a run without `gen_news.js --site` first leaves it out.
- It all stays on one line so kramdown treats it as a single raw HTML block.
- An empty title shows as `(untitled)`.
- Titles and links are HTML-escaped, curly braces included, so Liquid doesn't read template tags in titles. An entity a title already holds (`&amp;`, from a feed that encodes it twice) is kept as it is, as on the news pages; in a link, every `&` is escaped.
- Dates are in UTC. A post without a date shows only its title, below the dated ones.
- A div with no posts file or no posts is left empty. On master, where there is no `posts/`, the script changes nothing.

### update_readme.js

```bash
node src/update_readme.js [--readme | --blogs | --all] [category]
```

| Option              | Updates |
|---------------------|---------|
| `--readme` (default) | `README.md`, selected blogs only |
| `--blogs`            | `blogs/README.md`, selected or not, except the `*-main` categories |
| `--all`              | both |
| `category`           | only that section; exits with an error if no blog has that category |

Each blog is rendered as below, every line ending in two spaces (a Markdown line break), with a blank line between blogs:

```
![icon](favicons/<icon>.png)                ../favicons/ in blogs/README.md
<author> | <title>                          either one alone if the other is empty
<url> ([GitHub](<github>))                  GitHub link inline only for a repository URL
<extras[0]>                                 one line per entry in extras
<github>                                    a profile URL
<div id="<id>" class="blog-posts"></div>    only with a feed
```

Run it after every `blogs.json` change and check `git diff`. With an unchanged `blogs.json` it produces no diff.

### add_blog.js

```bash
node src/add_blog.js <url> <feed> [github] [author] [category]
node src/add_blog.js https://third-bit.com/blog/ https://third-bit.com/atom.xml https://github.com/gvwilson "Greg Wilson" general
```

1. Makes the ID from the host name without `www.` and the last part, with dots turned into dashes: `martin.kleppmann.com` → `martin-kleppmann`.
2. Takes the title from the page's `<title>`, with its HTML entities decoded. Follows up to 5 redirects, with a 10-second timeout for all of them together; the entry keeps `<url>` as given. The title is `""`, with a warning, if the page can't be fetched, answers with an error, redirects too often or takes too long.
3. Downloads a 16 px favicon from Google's favicon service into `favicons/<id>.png`. On a 404 the icon is `blank`.
4. Appends the entry to `blogs.json` with `description: ""`, `extras: []` and `selected: false`. The category defaults to `general`.
5. Stops if the ID already exists. The favicon was already downloaded by then and has overwritten `favicons/<id>.png`.

### gen_opml.js

```bash
node src/gen_opml.js
```

Writes `blogs.opml` with every blog that has a feed. `text` is the author, or the title when there is no author; `title` is the reverse.

### check_post_dates.js

```bash
git fetch origin dev-news
node src/check_post_dates.js [ref]   # default: origin/dev-news
```

Runs `git blame` on every `posts/*.json` at `ref` and reports each `"date"` later than the commit that wrote that line: a date that was in the future when it was stored. A check on fix_post_times.js. Prints `No issues found.` when there are none.

* * *

## Common tasks

### Add a blog

1. `node src/add_blog.js <url> <feed> [github] [author] [category]`
2. In `blogs.json`, fix the new entry: title, author, description, category, `selected`. The description shows on the blog's dev-news blog page, below its header. Write it so it stays true without upkeep: what the author is known for, has made and writes about, and past events with their year ("joined X in 2025"), but not how often they post, their latest or recent posts, a current job, or counts that grow. Move the entry to where it should appear in its section.
3. Check `favicons/<id>.png`. Use `blank` as the icon if there is none.
4. `node src/update_readme.js --all`
5. `node src/gen_opml.js`
6. Commit and merge to master. The site deploys right away; the blog's Latest Posts list appears after the next update run. To get it sooner, run Update Posts by hand and the deploy follows.

The first fetch of a new feed keeps the feed's own dates, so its posts sort by their real dates on dev-news instead of all appearing at the top. Posts the feed gives no usable date (paulgraham's feed has none at all) are stored without one: they come after all dated posts and show no date, and are the first left out if the feed has more than 50 posts. To date one, set its `date` in `posts/<id>.json` on dev-news by hand; later runs keep it.

### Change or remove a blog

- **New feed URL.** If the new feed's post links differ from the stored ones, posts with the same title and `pubDate` as a stored one keep the stored dates under their new link, and the feed counts as tracked. If none matches, the feed is not tracked for that run and its posts keep their feed dates, or get none if the feed gives none. Either way, stored posts the new feed doesn't list again (by title) are kept, untitled ones always.
- **Removed blog, changed ID, or removed feed.** `posts/<old-id>.json` stays on dev-news, and gen_news.js still lists its posts until newer posts push them out of the newest 100. If the ID is still in `blogs.json`, they also stay on its category page. Its blog page `blog/<old-id>.md` stays as long as the posts file does, and goes with it on the next run. If the ID is gone from `blogs.json`, they show with the blank icon and no tag. Delete the file on dev-news to remove them right away.

### Add a category

1. Add a heading, a nav entry and `<!-- BEGIN <CATEGORY> -->` / `<!-- END <CATEGORY> -->` markers to `README.md` and/or `blogs/README.md`.
2. Add the category to `CATEGORY_TAGS` in `src/gen_news.js`: label, CSS class and the slug of its category page. A new slug gets a new page on the next run; reusing one (as the `*-main` categories do) shares that page.
3. Add a `.main-content kbd.tag-<class>` color rule to `_includes/head-custom-css.html`.
4. Set the category on the blogs and run `node src/update_readme.js --all`.

### Update the news now

Actions → Update Posts (dev-news) → Run workflow, from master. The deploy runs after it.

### Redeploy the site

Actions → Deploy GitHub Pages → Run workflow, from master, with the default inputs. Use this after a dev-tools change to skip waiting for the next news update.

### Test changes to the update pipeline

1. Push the change to a feature branch.
2. Create a temporary test branch from dev-news, so the test run doesn't write to dev-news itself. Start its name with `dev-news` (`dev-news-test`): Deploy GitHub Pages treats a branch named like that as a posts branch (see the Branches table under [Deploy GitHub Pages](#deploy-github-pages)), so picking it in the Run workflow dropdown works in step 4.

   ```bash
   git fetch origin dev-news
   git push origin origin/dev-news:refs/heads/<test-branch>
   ```

3. Run Update Posts (dev-news) from the feature branch with `target_branch` set to `<test-branch>`. The scripts come from the feature branch, and `blogs.json` from `content_branch`: master, unless you set it to the feature branch. The result is committed to the test branch, where you can check the diff.
   - The news page's links on GitHub point to the content branch.
   - The push to the test branch doesn't deploy: the caller workflow it copied from dev-news only fires on pushes to dev-news.
4. To see the test data on the site, run Deploy GitHub Pages with `dev_news_branch: <test-branch>`. Run it from master to see the data as master renders it, or from the feature branch to see the feature's rendering, adding `content_branch: <feature-branch>` if the feature changes content. If the test branch's name starts with `dev-news`, picking it in the Run workflow dropdown also works: its caller deploys its posts with master's pipeline and content. With any other name, that run fails, since the branch is then taken as the pipeline and has no `src/`. This publishes to the live site; the next normal deploy puts it back.
5. Delete the test branch when you're done.

### Run locally

Content scripts run on master from the repo root, as shown above.

The news pipeline, without pushing anything:

```bash
git fetch origin dev-news
git worktree add ../dev-links-news origin/dev-news
cd ../dev-links-news
git restore --source origin/master -- blogs.json src/gen_news.js src/update_posts.sh src/fix_post_times.js
bash src/update_posts.sh simonwillison   # one feed; no arguments for all feeds
node src/gen_news.js master
git diff --stat
cd - && git worktree remove --force ../dev-links-news
```

To test uncommitted script changes, copy the files from your working tree instead of using `git restore`.

The Pages build up to Jekyll, in a throwaway worktree because it overwrites files:

```bash
git fetch origin dev-news
git worktree add ../dev-links-site HEAD
cd ../dev-links-site
git checkout origin/dev-news -- posts && git reset
node src/gen_news.js --site
node src/render_posts.js
cd - && git worktree remove --force ../dev-links-site
```

The Jekyll step itself needs the `github-pages` gem and isn't set up in this repo.

* * *

## Known quirks

- `src/update_posts.sh` is not executable in git (mode `100644`). The workflow runs `chmod +x`; locally, run it with `bash`.
- `update_posts.sh` needs the Go yq v4. The Python `yq` fails on `-p=xml`.
- Posts of a removed blog stay on dev-news until its `posts/<id>.json` is deleted there.
- `selected` has no effect on `tech-companies` blogs: `README.md` has no section for them.
- `add_blog.js` downloads the favicon before checking for a duplicate ID, so it overwrites the existing icon.

* * *

## History

| Date     | Change |
|----------|--------|
| Jun 2024 | First commit. |
| Sep 2025 | Latest Posts lists from RSS feeds (#19); news reader page (#20); news page generated as static Markdown (#21); posts moved to the dev-news branch, Deploy GitHub Pages workflow added (#22). |
| Oct 2025 | Scripts moved from dev-news to master (#25). |
| Feb 2026 | `blogs.json`, `blogs.opml` and scripted README updates (#27); dev-blogs page and `selected` (#28); fix for date-only feeds, `fix_post_times.js` (#31). |
| Mar 2026 | Fix for future dates (#33). |
| May 2026 | dev-tools added to the Pages deploy (#34, #35); update schedule moved to cron-job.org. |
| Oct 2026 | Category tags on dev-news (#37); Latest Posts lists rendered at build time instead of fetched in the browser; fix for midnight dates with a non-UTC offset. |
| Nov 2026 | Lagged posts moved to the top with their own `date`; `pubDate` stored normalized; scripts moved to `src/` (#39); the Pages build generates the news page itself, and both workflows pick the pipeline, content and data branches separately; dev-news category pages, linked from the tags; up to 50 posts stored per blog, with a blog page listing them, linked from dev-news and the Latest Posts lists. |
| Dec 2026 | Author bios on the blog pages. |
