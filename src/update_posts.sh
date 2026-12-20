#!/bin/bash

function update() {
  id=$1
  feed=$2
  top=$3
  link=$4
  echo "Processing feed: $id"

  # Fetch and parse feed into a variable: every item (a ranked feed's first feed_top, cut below),
  # fix_post_times.js keeps the newest MAX_POSTS.
  # FEED_LINK (feed_link in blogs.json) names the item element to take each link from, before the
  # usual ones; an item that doesn't have it as plain text (missing, empty, with attributes or
  # repeated) falls back to them.
  new_json=$(curl -Ss -k -L "$feed" -H 'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0' | \
  FEED_LINK="$link" yq -p=xml -o=json '
    (
      .rss.channel.item // .feed.entry
    )
    | select(length > 0)
    | map({
        "title": (
               .title.__text
            // .title["+content"]
            // .title["xhtml:div"]["xhtml:a"]["+content"]
            // .title.div.a["+content"]
            // .title
        ),
        "link": (
              (select(strenv(FEED_LINK) != "") | .[strenv(FEED_LINK)] | select(tag == "!!str"))
            // (.link[] | select(.["+@rel"] == "alternate")["+@href"])
            // .link["+@href"]
            // .link.href
            // .link._href
            // .link
        ),
        "pubDate": (
               .pubDate
            // .published
            // .updated
        )
      })
  ')

  if [ $? -ne 0 ] || [ -z "$new_json" ] || [ "$new_json" = "null" ]; then
    echo "  [ERROR] Failed to process $id ($feed)"
    return
  fi

  # A ranked feed (feed_top in blogs.json) lists its items by rank: keep only its first feed_top.
  # If jq fails, new_json is empty and the fix_post_times.js check below reports it.
  if [ -n "$top" ]; then
    new_json=$(echo "$new_json" | jq --argjson n "$top" '.[:$n]')
  fi

  # Set post dates (fix midnight, future and lagged dates) via node script.
  # Capture into variable first — redirecting stdout directly to "$id.json" would truncate
  # the file before node's synchronous read of the existing content could run.
  # For a ranked feed, --only-fetched drops the stored posts the feed no longer lists.
  fixed_json=$(echo "$new_json" | node ../src/fix_post_times.js "$id.json" "$newest_listed" ${top:+--only-fetched})

  if [ $? -ne 0 ] || [ -z "$fixed_json" ]; then
    echo "  [ERROR] Failed to process $id ($feed)"
    return
  fi

  echo "$fixed_json" > "$id.json"

  if [ ! -s "$id.json" ]; then
    echo "  [ERROR] Failed to write $id"
    git restore "$id.json"
  fi
}

# posts/ is in the repo root (this script lives in src/)
cd "$(dirname "$0")/../posts" || exit 1

# Newest date listed on dev-news, read once before any feed is updated.
# fix_post_times.js moves new posts dated before it (shown by their feed late) to the top.
newest_listed=$(node -e '
  const fs = require("fs");
  let newest = -Infinity;
  for (const file of fs.readdirSync(".").filter(f => f.endsWith(".json"))) {
    let posts = [];
    try { posts = JSON.parse(fs.readFileSync(file, "utf8")); } catch (_) {}
    for (const post of Array.isArray(posts) ? posts : []) {
      const t = new Date(post.date).getTime();
      if (t > newest) newest = t;
    }
  }
  if (isFinite(newest)) console.log(new Date(newest).toISOString());
')
echo "Newest listed: ${newest_listed:-none}"

# Get blog IDs from CLI arguments (if any)
target_blogs=("$@")

# Read blogs from blogs.json and process each one
# --binary / -b:
# Windows users using WSL, MSYS2, or Cygwin, should use this option when using a native jq.exe, otherwise jq will turn newlines (LFs) into carriage-return-then-newline (CRLF).
# feed_top and feed_link are optional: empty for a blog that doesn't set them
jq -b -r '.[] | "\(.id)|\(.feed)|\(.feed_top // "")|\(.feed_link // "")"' ../blogs.json | while IFS='|' read -r id feed top link; do
  if [ -n "$feed" ]; then
    # If target_blogs is specified, only process those IDs
    if [ ${#target_blogs[@]} -gt 0 ]; then
      # Check if current id is in target_blogs array
      if [[ " ${target_blogs[@]} " =~ " ${id} " ]]; then
        update "$id" "$feed" "$top" "$link"
      fi
    else
      # No filter, update all
      update "$id" "$feed" "$top" "$link"
    fi
  fi
done

echo "Done"
