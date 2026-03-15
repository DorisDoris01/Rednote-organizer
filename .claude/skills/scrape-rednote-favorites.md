# Skill: Scrape Rednote Favorites

## Prerequisites
- User must be logged into https://www.xiaohongshu.com in Chrome
- Chrome DevTools MCP must be connected

## Goal
Scrape the user's Xiaohongshu favorites page and update `rednote_favorites.json` with new bookmarks.

## Data Schema

Each post in `rednote_favorites.json` is an object with these fields:

```json
{
  "noteId": "69b1390f000000001b016e3b",
  "title": "TikTok DS NG面已过，timeline+3轮复盘",
  "author": "Ashley",
  "likes": "7",
  "image": "https://sns-webpic-qc.xhscdn.com/...",
  "hasVideo": false,
  "url": "https://www.xiaohongshu.com/explore/69b1390f000000001b016e3b",
  "body": "optional full text of the post"
}
```

Field details:
- `noteId` — Unique post ID, extracted from the post URL. This is the primary key.
- `title` — Post title text
- `author` — Author display name
- `likes` — Like count as string (may contain "万" for 10k+)
- `image` — Cover image URL from xhscdn.com
- `hasVideo` — Whether the post is a video
- `url` — Full web URL (format: `https://www.xiaohongshu.com/explore/{noteId}`)
- `body` — (Optional) Full post body text. Only populated if individual posts are visited.

## Deep Link Format

Web URLs don't work outside mainland China. For linking back to posts, use the app deep link:
```
xhsdiscover://item/{noteId}
```
This opens the post directly in the Xiaohongshu mobile app.

## Step-by-Step Scraping Process

### Step 1: Navigate to Favorites Page

```
navigate_page → https://www.xiaohongshu.com/user/self/favorites
```

If redirected to login, STOP and ask the user to log in first.

### Step 2: Take Snapshot and Identify Page Structure

```
take_snapshot
```

The favorites page shows a grid/list of saved posts. Look for:
- Post card elements (usually buttons or links)
- Each card contains: title, author, like count, cover image
- The card link URL contains the noteId

### Step 3: Extract Post Data from Current View

Use `evaluate_script` to extract all visible post data:

```javascript
// This script may need adjustment if Xiaohongshu changes their DOM.
// Take a snapshot first to understand the current page structure,
// then adapt the selectors accordingly.
//
// General approach:
// 1. Find all post card elements in the favorites grid
// 2. For each card, extract:
//    - noteId from the href (the 24-char hex string after /explore/ or /discovery/item/)
//    - title from the card's title text element
//    - author from the author name element
//    - likes from the like count element
//    - image from the cover image src
//    - hasVideo from the presence of a video indicator
//
// Common selectors to look for:
// - Post cards: section.note-item, a[href*="/explore/"], div.note-card
// - Title: .title, .note-title, span with title text
// - Author: .author, .name, span with author name
// - Likes: .like-count, .engagement, span with number
// - Image: img.cover, img[src*="xhscdn"], the first img in each card
// - Video indicator: .video-icon, svg play icon, video tag
```

### Step 4: Scroll to Load More Posts

Xiaohongshu uses infinite scroll. After extracting visible posts:

```javascript
// Scroll to bottom to trigger lazy loading
window.scrollTo(0, document.body.scrollHeight);
```

Wait 2-3 seconds, then take another snapshot to check if new posts loaded. Repeat until no new posts appear.

### Step 5: Merge with Existing Data

After collecting all posts:
1. Read existing `rednote_favorites.json`
2. Create a Set of existing noteIds
3. Append only new posts (noteIds not in the existing set)
4. Write the merged array back to `rednote_favorites.json`
5. Report: "Found X new bookmarks, total now Y"

```typescript
const existing = JSON.parse(readFileSync("rednote_favorites.json", "utf-8"));
const existingIds = new Set(existing.map(p => p.noteId));
const newPosts = scraped.filter(p => !existingIds.has(p.noteId));
const merged = [...existing, ...newPosts];
writeFileSync("rednote_favorites.json", JSON.stringify(merged, null, 2));
```

### Step 6 (Optional): Scrape Post Body Text

For richer knowledge extraction, visit individual posts to get body text:

```
navigate_page → https://www.xiaohongshu.com/explore/{noteId}
```

Extract the post body text from the detail page and update the `body` field. This is slow (1 page per post), so only do it for new posts or when explicitly requested.

## Important Notes

- **Rate limiting**: Don't navigate too fast. Wait 1-2 seconds between page loads.
- **Anti-bot**: If you see a CAPTCHA or verification page, STOP and ask the user to solve it.
- **DOM changes**: Xiaohongshu frequently updates their frontend. Always take a snapshot first and adapt selectors to the current DOM structure rather than relying on hardcoded selectors.
- **Incremental updates**: Always merge, never overwrite. The user may have manually added body text to existing entries.
- **After scraping**: Remind the user to run `build-knowledge-graph.ts` to regenerate the knowledge graph with the new data.
