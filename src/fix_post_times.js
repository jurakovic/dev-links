#!/usr/bin/env node
//
// fix_post_times.js — Per-feed post date fixer, called by update_posts.sh
// Post fields (title, link, pubDate, date): see INTERNALS.md, "posts/<id>.json".
//
// PROBLEM
// -------
// Some RSS/Atom feeds publish only a date with no time component, expressed as
// midnight UTC in various formats:
//
//   "2023-01-13T00:00:00+00:00"       (ISO 8601)
//   "Sun, 15 Feb 2026 00:00:00 +0000" (RFC 2822)
//   "Tue, 10 Feb 2026 00:00:00 GMT"   (RFC 2822 variant)
//
// A few express it as midnight in their own timezone instead, which in UTC falls
// on the previous day:
//
//   "Sat, 07 Feb 2026 00:00:00 +1100" (brendangregg)
//   "2023-05-20T00:00:00+02:00"       (roji)
//
// Some feeds show a post hours or days after its pubDate (feed caches, posts dated
// when written rather than when published, sites deployed after the date they state).
// Sorted by pubDate, such a post lands below posts dev-news already listed instead of
// at the top.
//
// Some feeds also alternate between a fresh and a stale copy, so recent posts drop out
// of the feed and come back on a later run (azuresqlblog).
//
// Some blogs change a post's link after publishing it (an edited slug, an added tracking
// parameter, http → https), which makes it look like a new post.
//
// Some feeds give no dates at all (paulgraham).
//
// Additionally, feeds publish dates in mixed formats (ISO 8601, RFC 2822, with
// varying timezone offsets), which causes inconsistent sorting in gen_news.js.
//
// Finally, on every run update_posts.sh re-fetches live feed data, which would
// overwrite any previously fixed or normalized dates with raw feed values.
//
// HOW IT WORKS
// ------------
// This script sits in the pipeline between yq (XML extraction) and the file write
// in update_posts.sh:
//
//   curl → yq → [this script] → write to file
//
// It receives a JSON array of freshly fetched posts on stdin, reads the currently
// stored posts file for that feed, and for each incoming post applies one of three
// strategies:
//
// 1. KNOWN POST (link already in stored file, or title and pubDate, see CHANGED LINKS)
//    The stored pubDate and date are always preferred over the live feed value. This
//    is the key invariant: once a post is stored, its dates are never overwritten by
//    the raw feed again (title and link still come from the feed).
//    A stored pubDate is passed through the same normalization as new ones, which
//    leaves normalized values unchanged and repairs any stored in the feed's format.
//
// 2. NEW POST with a future date, midnight today, lagged, or, on top of a tracked feed, no usable date
//    The feed's date is wrong, late or missing, so the current time (first seen) is
//    used as a reasonable approximation of when the post was actually published.
//    → pubDate = feed date normalized as in strategy 3 (raw value if unparseable)
//    → date    = current UTC time as ISO 8601 (examples below)
//    Example: "Sun, 22 Feb 2026 00:00:00 +0000" seen on 2026-02-22
//             → "2026-02-22T14:35:12+00:00"
//    Example: "Fri, 27 Mar 2026 00:00:00 +0000" seen on 2026-03-26 (feed off by one day)
//             → "2026-03-26T05:40:05+00:00"
//
//    Four conditions trigger this:
//    a) The parsed datetime is strictly after now (covers future dates and future
//       times on the same day, e.g. feed says 23:00 but it is currently 10:00).
//    b) The pubDate is midnight on today's date (feed is date-only; midnight has
//       already passed so condition (a) would miss it).
//    c) Lagged: the date is older than the newest date dev-news listed before this run
//       (argv3), but at most MAX_LAG_DAYS old, the feed is already tracked (at least
//       one incoming post is known), and the post isn't backfill (below). Without this
//       the post would be listed below posts that were on dev-news before it.
//       Example: "Wed, 28 Oct 2026 19:27:07 GMT" (stackoverflow) seen on 2026-10-29 17:01,
//                newest listed "2026-10-29T11:01:40+00:00" → "2026-10-29T17:01:56+00:00"
//    d) The pubDate can't be parsed (or is missing), so there is no date to normalize, the
//       feed is already tracked, and it lists the post above every stored one, as it does a
//       genuinely new post.
//
//    A midnight pubDate is read as its written calendar date at midnight UTC, whatever
//    its offset, so these conditions compare the date the feed actually states.
//    Example: "Sat, 07 Feb 2026 00:00:00 +1100" seen on 2026-02-07
//             → "2026-02-07T05:04:00+00:00" (not "2026-02-06T13:00:00+00:00")
//
//    Older posts and posts of a feed that isn't tracked (feed just added, or none of its posts
//    is stored, under its link or by title and pubDate) are historical posts appearing for the
//    first time. Using the current time would assign a completely wrong date, so they fall
//    through to strategy 3. A feed that only changed its links stays tracked.
//
//    In a feed that isn't tracked, a post without a usable date has nothing to normalize, so it
//    gets no date (date = null): nothing tells how old it is, and the current time would put a
//    new feed's whole list at the top of dev-news. It sorts below every dated post, and is
//    shown without a date.
//    Example: paulgraham's feed, which has no dates, fetched for the first time
//             → all its essays get null, in the feed's order
//
//    The same goes for one that a tracked feed lists between stored posts. It is most likely not
//    new, but one that the cap cut on an earlier run (see MISSING POSTS AND THE CAP).
//    Example: position 10 of a new feed with 60 posts, the only one without a date
//             → null on the first fetch and on every later one, and cut each time
//
//    Backfill posts are historical too. In a tracked feed, a new post that the feed lists
//    after the last stored post it lists is an older post, appearing because more of the
//    feed is read than was stored, not a post the feed showed late. It skips condition (c)
//    and keeps its feed date (strategy 3); with no usable date it is dropped, since nothing
//    could place it. Genuinely new posts appear above the stored ones, so they still get
//    the lag check. This covers every post below the stored ones when a feed's deeper part
//    is first read, and the posts of a feed longer than MAX_POSTS that are cut on every run.
//    Example: position 6+ of a feed that had 5 stored, dated 2 days before newest listed
//             → keeps its own date instead of now, so it doesn't top dev-news
//    Example: paulgraham's feed has no dates: its older essays are dropped instead of all
//             getting now; a new essay listed above the stored ones still gets now (d)
//
// 3. NEW POST, everything else
//    The post is new and either has a real time or is an old midnight post. The raw
//    pubDate is parsed with new Date() and reformatted to ISO 8601 UTC. This
//    normalizes the format without changing the represented instant in time.
//    → pubDate = date = feed date normalized
//    Example: "Sat, 31 Jan 2026 10:25:27 +0100" → "2026-01-31T09:25:27+00:00"
//    Example: "Fri, 13 Jan 2023 00:00:00 +0000" → "2023-01-13T00:00:00+00:00"
//    Example: "2023-05-20T00:00:00+02:00"       → "2023-05-20T00:00:00+00:00" (written date kept)
//
// CHANGED LINKS
// -------------
// An incoming post whose link isn't stored is looked up by title and pubDate together, with
// both dates normalized. A stored post with the same two is the same post under its old link:
// the post takes the new link and keeps the stored dates, so it doesn't move to the top of
// dev-news again, and the stored copy under the old link is dropped once the feed no longer
// lists that link. In a feed without dates (paulgraham), the title is all there is to compare.
//    Example: "Developer Docs Deserve Their Own Folder" (ardalis), 2026-11-24T16:29:09+00:00,
//             stored as .../keep-developer-docs-separate-in-devdocs/ and now listed as
//             .../developer-docs-deserve-their-own-folder/ → kept once, under the new link
//
// If the title or pubDate differs as well, the post counts as new. Title alone isn't
// enough, as different posts can share one (simonwillison's "Quoting ..." posts), and a new post
// taken for a stored one would never show up as new. Untitled posts (below) match only by link,
// as two of them needn't be the same post.
//
// A stored copy is compared with a listed post's pubDate both as the feed gives it now and as
// stored, since a feed can change it later. So a post stored under two links with the same
// pubDate is kept once even if the feed has changed the pubDate of the one it still lists.
//    Example: an Atom feed with only <updated>, after an edit of a post stored that way
//             → the copy under the link it no longer lists is dropped
//
// MISSING POSTS AND THE CAP
// -------------------------
// Stored posts the feed no longer returns are kept, except those it lists under a new link
// (above). A post that drops out and comes back therefore stays stored with its dates instead
// of being seen as new (and lagged) again. All posts are then sorted by date (newest first,
// posts without a date last, in the feed's order) and cut to the newest MAX_POSTS. A blog's
// stored list thus grows run by run until it reaches MAX_POSTS, even if its feed returns only
// a few items. A post removed from the feed for good stays until newer posts push it out.
//
// Posts without a date are the first the cap cuts, wherever the feed lists them. One that the
// feed still lists is new again on the next run: between stored posts it gets no date and is cut
// again, below them it is dropped as backfill, but above them all it can't be told from a
// genuinely new post, so it gets the current time (d). The opposite also holds: a genuinely new
// post without a date that the feed lists below a stored one (a pinned post, say) can't be told
// from one the cap cut, so it gets no date, or is dropped if it is below them all.
//
// If none of the feed's links is stored (all its links changed, or a short feed rolled over
// completely since the last successful fetch), the stored posts are kept too, so the stored
// archive isn't lost, but title alone decides which of them the feed lists under a new link:
// a stored post whose title an incoming post has is dropped, even if its pubDate changed as
// well and the incoming post counts as new, so the post isn't kept twice. An untitled post is
// matched by no title, so it is kept.
//
// UNTITLED POSTS
// --------------
// A feed item with an empty or missing <title> is valid. yq gives an object as its title.
// A title that isn't a string, incoming or stored, is written as "", so title is always a string.
//
// FILE READ SAFETY
// ----------------
// The existing posts file is read synchronously at process startup, before stdin
// is consumed. This is intentional: update_posts.sh captures this script's stdout
// into a variable and only writes it to the file afterwards, so the file is not
// truncated while being read. If stdout were redirected directly to the same file,
// the shell would truncate it before this script could read it.
//
//   Safe:   fixed=$(echo "$new" | node fix_post_times.js "$id.json") && echo "$fixed" > "$id.json"
//   Unsafe: echo "$new" | node fix_post_times.js "$id.json" > "$id.json"
//
// USAGE
//   echo "$new_json" | node src/fix_post_times.js posts/<id>.json [newest-listed]
//
//   stdin:  JSON array of posts freshly parsed from the feed by yq
//   argv2:  path to the existing posts/<id>.json file for this feed
//   argv3:  newest date listed on dev-news before this run (any parseable date);
//           if left out, lagged posts are not detected
//   stdout: JSON array of posts with pubDate normalized, date set (or null) and title a string,
//           newest first, at most MAX_POSTS
//   stderr: error messages if stdin is not valid JSON or not an array
//

const fs = require('fs');

const existingFile = process.argv[2];
const newestListed = new Date(process.argv[3] || NaN);

// A post first seen more than this long after its date keeps its own date
// (e.g. an old post coming back into the feed), so it is not shown as new.
const MAX_LAG_DAYS = 3;

// Posts kept per feed, the newest by date (see MISSING POSTS AND THE CAP)
const MAX_POSTS = 50;

// Read existing posts synchronously, before stdin is consumed. The caller must not redirect
// our stdout to this file: the shell would empty it first (see FILE READ SAFETY).
let existing = [];
if (existingFile && fs.existsSync(existingFile)) {
    try { existing = JSON.parse(fs.readFileSync(existingFile, 'utf8')); } catch (_) {}
}

// Build link -> stored post map
const stored = {};
for (const post of existing) {
    if (post.link) {
        stored[post.link] = post;
    }
}

// The title if it is a string, else '' (yq gives an object for an empty or missing <title>)
function cleanTitle(title) {
    return typeof title === 'string' ? title : '';
}

const now = new Date();

function toISO(date) {
    const p = n => String(n).padStart(2, '0');
    return `${date.getUTCFullYear()}-${p(date.getUTCMonth() + 1)}-${p(date.getUTCDate())}` +
           `T${p(date.getUTCHours())}:${p(date.getUTCMinutes())}:${p(date.getUTCSeconds())}+00:00`;
}

const nowISO = toISO(now);
const todayUTC = nowISO.slice(0, 10);

// Date-only feeds emit midnight in their own timezone ("Sat, 07 Feb 2026 00:00:00 +1100",
// "2023-05-20T00:00:00+02:00"). Converting that to UTC would shift the post to the previous day,
// so it is read as the written calendar date at midnight UTC. Returns null if not midnight.
function writtenMidnight(pubDate) {
    const m = /^(.*\d)[T ]00:00:00(?:\.0+)?\s*(?:Z|[A-Z]{1,5}|[+-]\d{2}:?\d{2})?$/i.exec(pubDate || '');
    if (!m) return null;
    const d = new Date(m[1].includes('-') ? `${m[1]}T00:00:00Z` : `${m[1]} 00:00:00 GMT`);
    return isNaN(d.getTime()) ? null : d;
}

// Feed date as a Date (midnight read as its written calendar date), null if missing or unparseable
// (checked explicitly, as new Date(null) would be 1970-01-01)
function parseFeedDate(pubDate) {
    if (!pubDate) return null;
    const d = writtenMidnight(pubDate) || new Date(pubDate);
    return isNaN(d.getTime()) ? null : d;
}

// pubDate normalized to ISO 8601 UTC, kept as is if unparseable
function normalizePubDate(pubDate) {
    const d = parseFeedDate(pubDate);
    return d ? toISO(d) : pubDate;
}

// date for a new post (strategies 2 and 3), null if there is nothing to go by.
// checkLag: its feed is tracked and it isn't backfill; onTop: its feed is tracked and lists it above every stored post
function newPostDate(pubDate, checkLag, onTop) {
    const d = parseFeedDate(pubDate);
    if (!d) return onTop ? nowISO : null; // no usable date in the feed — time first seen, none if it may be an older post

    const isFutureDateTime = d > now;
    const isMidnightToday = writtenMidnight(pubDate) !== null && toISO(d).slice(0, 10) === todayUTC;
    const isLagged = checkLag && d < newestListed && now - d <= MAX_LAG_DAYS * 24 * 60 * 60 * 1000;
    if (isFutureDateTime || isMidnightToday || isLagged) {
        // Future datetime, today with no real time, or shown by the feed late — assign current time
        return nowISO;
    }

    // Normalize to ISO UTC
    return toISO(d);
}

// Title and pubDate as one key, which finds a post whose link changed (see CHANGED LINKS)
function titleDateKey(post) {
    return `${normalizePubDate(post.pubDate) || ''} ${cleanTitle(post.title)}`;
}

// Build title and pubDate -> stored post map, without the untitled posts, as two of them needn't be the same post
const storedByTitleDate = new Map(existing
    .filter(post => post.link && cleanTitle(post.title))
    .map(post => [titleDateKey(post), post]));

// The stored post an incoming post is: the one with its link, else the one with its title and pubDate
const findStored = post => stored[post.link] || storedByTitleDate.get(titleDateKey(post));

// A post's date as a number to sort by; a null date counts as 1970, so the post sorts last
const sortTime = post => {
    const t = new Date(post.date).getTime();
    return isNaN(t) ? -Infinity : t;
};

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', chunk => input += chunk);
process.stdin.on('end', () => {
    let posts;
    try {
        posts = JSON.parse(input);
    } catch (e) {
        process.stderr.write(`[fix_post_times] Failed to parse stdin: ${e.message}\n`);
        process.exit(1);
    }

    if (!Array.isArray(posts)) {
        process.stderr.write(`[fix_post_times] Expected array, got: ${typeof posts}\n`);
        process.exit(1);
    }

    posts = posts.map(post => ({ ...post, title: cleanTitle(post.title) }));

    // Tracked feed: at least one incoming post is already stored, under its link or by title and pubDate.
    // Otherwise all posts are new (feed just added, or rolled over completely) and are treated as historical.
    const tracked = posts.some(findStored);

    // Feed positions of the first and last stored post the feed lists, -1 if none. New posts above the first are
    // new even without a date, new posts below the last are backfill.
    const firstStored = posts.findIndex(findStored);
    const lastStored = posts.reduce((last, post, i) => findStored(post) ? i : last, -1);

    const result = posts.flatMap((post, i) => {
        const known = findStored(post);
        if (known) {
            // Already stored — always prefer saved dates
            return [{ ...post, pubDate: normalizePubDate(known.pubDate), date: known.date }];
        }

        // Backfill: an older post read from deeper in the feed — no lag check, dropped without a date
        const backfill = tracked && i > lastStored;
        if (backfill && !parseFeedDate(post.pubDate)) return [];

        // New post not seen before — normalize pubDate, add date
        return [{ ...post, pubDate: normalizePubDate(post.pubDate), date: newPostDate(post.pubDate, tracked && !backfill, i < firstStored) }];
    });

    // Keep stored posts the feed no longer returns, then keep the newest MAX_POSTS (see MISSING POSTS AND THE CAP).
    // Those it lists under a new link are left out, so none is kept twice: the ones with the same title and pubDate,
    // or with the same title alone if none of the feed's links is stored. A known post counts with both its pubDates,
    // the feed's (posts) and the stored one (result), as the feed may have changed it since.
    const linksKept = posts.some(post => stored[post.link]);
    const fetched = new Set(posts.map(post => post.link));
    const fetchedKeys = new Set([...posts, ...result].filter(post => post.title).map(titleDateKey));
    const fetchedTitles = new Set(posts.map(post => post.title).filter(Boolean)); // untitled posts match none
    const missing = existing
        .filter(post => stored[post.link] && !fetched.has(post.link) && !fetchedKeys.has(titleDateKey(post)) &&
                        (linksKept || !fetchedTitles.has(cleanTitle(post.title))))
        .map(post => ({ ...post, title: cleanTitle(post.title), pubDate: normalizePubDate(post.pubDate) }));
    const kept = [...result, ...missing]
        .sort((a, b) => sortTime(b) - sortTime(a))
        .slice(0, MAX_POSTS);

    process.stdout.write(JSON.stringify(kept, null, 2) + '\n');
});
