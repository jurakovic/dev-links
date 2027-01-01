#!/bin/bash

total=0   # feeds tried
failed=() # one message per feed that wasn't updated

function fail() {
  echo "  [ERROR] $1"
  failed+=("$1")
}

function update() {
  id=$1
  feed=$2
  total=$((total + 1))
  echo "Processing feed: $id"

  # Download the feed into a variable, giving up on one that stalls. Piped straight into yq, curl's exit
  # status would be lost, and it would be left to yq to reject a feed cut off halfway.
  # A redirect to plain http is refused, since it has no certificate to verify.
  xml=$(curl -Ss -L --proto-redir '=https' --connect-timeout 15 --max-time 60 "$feed" -H 'User-Agent: Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0')

  if [ $? -ne 0 ] || [ -z "$xml" ]; then
    fail "Failed to download $id ($feed)"
    return
  fi

  # Parse it into a variable: every item, fix_post_times.js keeps the newest MAX_POSTS
  new_json=$(printf '%s' "$xml" | yq -p=xml -o=json '
    # An array even if the feed has a single item, which yq reads as a map
    [
      .rss.channel.item // .feed.entry
    ]
    | flatten(1)
    | map(select(. != null))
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
            # Atom: the first alternate link (a link without rel is one too), else the first of any kind.
            # RSS: the text of <link>.
            [.link] | flatten(1)
            | [
                (.[] | select(tag == "!!map" and (.["+@rel"] // "alternate") == "alternate") | .["+@href"]),
                (.[] | select(tag == "!!map") | .["+@href"]),
                (.[] | select(tag == "!!str"))
              ]
            | map(select(. != null and . != ""))
            | .[0]
        ),
        "pubDate": (
               .pubDate
            // .published
            // .updated
        )
      })
    # A post is shown as a link, so an entry without one is left out
    | map(select(.link != null))
  ')

  if [ $? -ne 0 ] || [ -z "$new_json" ] || [ "$new_json" = "null" ] || [ "$new_json" = "[]" ]; then
    fail "Failed to process $id ($feed)"
    return
  fi

  # Set post dates (fix midnight, future and lagged dates) via node script.
  # Capture into variable first — redirecting stdout directly to "$id.json" would truncate
  # the file before node's synchronous read of the existing content could run.
  fixed_json=$(echo "$new_json" | node ../src/fix_post_times.js "$id.json" "$newest_listed")

  if [ $? -ne 0 ] || [ -z "$fixed_json" ]; then
    fail "Failed to process $id ($feed)"
    return
  fi

  echo "$fixed_json" > "$id.json"

  if [ ! -s "$id.json" ]; then
    fail "Failed to write $id ($feed)"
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
blogs=$(jq -b -r '.[] | "\(.id)|\(.feed)"' ../blogs.json) || exit 1

# Not piped into the loop, which would then run in a subshell and lose total and failed
while IFS='|' read -r id feed; do
  if [ -n "$feed" ]; then
    # If target_blogs is specified, only process those IDs
    if [ ${#target_blogs[@]} -gt 0 ]; then
      # Check if current id is in target_blogs array
      if [[ " ${target_blogs[@]} " =~ " ${id} " ]]; then
        update "$id" "$feed"
      fi
    else
      # No filter, update all
      update "$id" "$feed"
    fi
  fi
done <<< "$blogs"

summary="$((total - ${#failed[@]})) of $total feeds updated, ${#failed[@]} failed"
echo "Done: $summary"

# On GitHub Actions, list the failed feeds on the run's page
if [ -n "$GITHUB_STEP_SUMMARY" ]; then
  {
    echo "$summary"
    if [ ${#failed[@]} -gt 0 ]; then
      printf '\n'
      printf -- '- %s\n' "${failed[@]}"
    fi
  } >> "$GITHUB_STEP_SUMMARY"
fi

# A few feeds fail on every run, so that is no error. If all of them fail, something they all need is broken,
# such as yq or the network. None to try (an unknown ID, no feeds in blogs.json) is an error too.
if [ ${#failed[@]} -eq "$total" ]; then
  echo "[ERROR] No feed was updated"
  exit 1
fi
