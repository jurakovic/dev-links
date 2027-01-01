const fs = require('fs');
const https = require('https');
const http = require('http');
const path = require('path');

const ROOT_DIR = path.join(__dirname, '..'); // repo root (this script lives in src/)

// Usage: node src/add_blog.js <url> <feed> [github] [author] [category]
const args = process.argv.slice(2);

if (args.length < 2) {
  console.log('Usage: node src/add_blog.js <url> <feed> [github] [author] [category]');
  console.log('Example: node src/add_blog.js https://third-bit.com/blog/ https://third-bit.com/atom.xml https://github.com/gvwilson "Greg Wilson" general');
  process.exit(1);
}

const url = args[0];
const feed = args[1];
const github = args[2] || '';
const author = args[3] || '';
const category = args[4] || 'general';

// Extract id from hostname (without TLD)
function getIdFromUrl(urlString) {
  try {
    const hostname = new URL(urlString).hostname.replace('www.', '');
    const parts = hostname.split('.');
    // Remove last part (TLD like .com, .net, .org)
    return parts.length > 1 ? parts.slice(0, -1).join('-') : hostname;
  } catch (e) {
    return 'unknown';
  }
}

// Named HTML entities common in titles
const ENTITIES = new Map([
  ['amp', '&'],
  ['lt', '<'],
  ['gt', '>'],
  ['quot', '"'],
  ['apos', "'"],
  ['nbsp', ' '],
  ['ndash', '–'],
  ['mdash', '—'],
  ['lsquo', '‘'],
  ['rsquo', '’'],
  ['ldquo', '“'],
  ['rdquo', '”'],
  ['hellip', '…'],
  ['middot', '·'],
  ['bull', '•'],
  ['laquo', '«'],
  ['raquo', '»']
]);

// Characters of the numeric entities 128 to 159: as in browsers, the Windows-1252 ones, not Unicode's
// invisible control characters. Empty where it has none. Listed here, as TextDecoder gives the control
// characters in some Node versions (22.13, 23.7)
const WINDOWS_1252 = [
  '€', '', '‚', 'ƒ', '„', '…', '†', '‡', 'ˆ', '‰', 'Š', '‹', 'Œ', '', 'Ž', '',
  '', '‘', '’', '“', '”', '•', '–', '—', '˜', '™', 'š', '›', 'œ', '', 'ž', 'Ÿ'
];

// Decode HTML entities once, so &amp;lt; becomes &lt; and not <. Unknown ones stay as they are
function decodeEntities(s) {
  return s.replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (entity, dec, hex, name) => {
    if (name) {
      return ENTITIES.get(name) || entity;
    }
    const code = dec ? parseInt(dec, 10) : parseInt(hex, 16);
    if (code >= 128 && code <= 159) {
      return WINDOWS_1252[code - 128] || entity;
    }
    return code > 0 && code <= 0x10FFFF ? String.fromCodePoint(code) : entity;
  });
}

// Get the title from a page's HTML, empty if it has none
function getTitle(html) {
  const match = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  return match ? decodeEntities(match[1]).replace(/\s+/g, ' ').trim() : '';
}

// Fetch page title from HTML, following up to 5 redirects. Empty, with a warning, if that fails
function fetchTitle(urlString) {
  return new Promise((resolve) => {
    let req;
    let finished = false;

    // Only the first call counts: a request destroyed halfway reports an error afterwards
    const finish = (title, warning) => {
      if (finished) {
        return;
      }
      finished = true;
      clearTimeout(timeout);
      req.destroy();
      if (warning) {
        console.log(`Warning: Could not fetch title - ${warning}`);
      }
      resolve(title);
    };

    // A refused connection can have an empty message
    const fail = (err) => finish('', err.message || err.code);

    // 10 second timeout, for the page and its redirects together
    const timeout = setTimeout(() => finish('', 'timed out'), 10000);

    const get = (pageUrl, redirectCount = 0) => {
      const client = new URL(pageUrl).protocol === 'https:' ? https : http;

      req = client.get(pageUrl, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
        const location = res.headers.location;

        if ([301, 302, 303, 307, 308].includes(res.statusCode) && location) {
          if (redirectCount >= 5) {
            finish('', 'too many redirects');
            return;
          }
          req.destroy(); // The redirect's own page isn't needed
          try {
            const redirectUrl = new URL(location, pageUrl).href;
            console.log(`Following redirect to: ${redirectUrl}`);
            get(redirectUrl, redirectCount + 1);
          } catch (err) {
            fail(err); // Not a valid http(s) address
          }
          return;
        }

        if (res.statusCode < 200 || res.statusCode > 299) {
          finish('', `HTTP ${res.statusCode}`);
          return;
        }

        let data = '';
        res.setEncoding('utf8'); // Keeps a character split between two chunks intact

        res.on('data', (chunk) => {
          data += chunk;
          // Stop early if we found the title
          if (/<\/title>/i.test(data)) {
            finish(getTitle(data));
          }
        });

        res.on('end', () => finish(getTitle(data)));
        res.on('error', fail);
      });

      req.on('error', fail);
    };

    get(urlString);
  });
}

// Download favicon
function downloadFavicon(urlString, iconName) {
  return new Promise((resolve, reject) => {
    const domain = new URL(urlString).hostname.replace('www.', '');
    const faviconUrl = `https://www.google.com/s2/favicons?sz=16&domain=${domain}`;
    const outputPath = path.join(ROOT_DIR, 'favicons', `${iconName}.png`);
    
    const downloadFile = (url, redirectCount = 0) => {
      if (redirectCount > 5) {
        reject(new Error('Too many redirects'));
        return;
      }
      
      https.get(url, { headers: { 'User-Agent': 'Mozilla/5.0' } }, (res) => {
        // Handle redirects
        if (res.statusCode === 301 || res.statusCode === 302 || res.statusCode === 307 || res.statusCode === 308) {
          const redirectUrl = res.headers.location;
          if (redirectUrl) {
            console.log(`Following redirect to: ${redirectUrl}`);
            downloadFile(redirectUrl, redirectCount + 1);
            return;
          }
        }
        
        // Handle 404 - use blank icon
        if (res.statusCode === 404) {
          console.log(`✗ Favicon not found (404), using blank icon`);
          resolve('blank');
          return;
        }
        
        if (res.statusCode !== 200) {
          reject(new Error(`Failed to download: ${res.statusCode}`));
          return;
        }
        
        const fileStream = fs.createWriteStream(outputPath);
        res.pipe(fileStream);
        
        fileStream.on('finish', () => {
          fileStream.close();
          console.log(`✓ Downloaded favicon: ${path.relative(ROOT_DIR, outputPath)}`);
          resolve(iconName);
        });
        
        fileStream.on('error', reject);
      }).on('error', reject);
    };
    
    downloadFile(faviconUrl);
  });
}

async function addBlog() {
  try {
    const id = getIdFromUrl(url);
    console.log(`ID: ${id}`);
    
    console.log('Fetching page title...');
    const title = await fetchTitle(url);
    console.log(`Title: ${title || '(empty)'}`);
    
    console.log('Downloading favicon...');
    const icon = await downloadFavicon(url, id);
    
    // Create new blog entry
    const newBlog = {
      id,
      author,
      title,
      description: '',
      url,
      feed,
      extras: [],
      github,
      category,
      icon,
      selected: false
    };
    
    // Read existing blogs
    const blogsPath = path.join(ROOT_DIR, 'blogs.json');
    const blogs = JSON.parse(fs.readFileSync(blogsPath, 'utf8'));
    
    // Check if blog already exists
    const exists = blogs.some(b => b.id === id);
    if (exists) {
      console.log(`\n⚠ Blog with id "${id}" already exists!`);
      return;
    }
    
    // Add new blog
    blogs.push(newBlog);
    
    // Save updated blogs
    fs.writeFileSync(blogsPath, JSON.stringify(blogs, null, 4), 'utf8');
    fs.appendFileSync(blogsPath, '\n', 'utf8'); // Add newline at end of file
    
    console.log('\n✓ Blog added successfully!');
    console.log(JSON.stringify(newBlog, null, 4));
    
    process.exit(0);
    
  } catch (error) {
    console.error('Error:', error.message);
    process.exit(1);
  }
}

addBlog();
