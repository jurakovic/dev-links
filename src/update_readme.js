const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.join(__dirname, '..'); // repo root (this script lives in src/)

// Get command line arguments
const args = process.argv.slice(2);
const flag = args[0];
const targetCategory = flag && flag.startsWith('--') ? args[1] : args[0];

// Determine which files to update
let updateReadme = false;
let updateBlogs = false;

if (flag === '--readme') {
    updateReadme = true;
} else if (flag === '--blogs') {
    updateBlogs = true;
} else if (flag === '--all') {
    updateReadme = true;
    updateBlogs = true;
} else {
    // Default: update README.md if no flag provided
    updateReadme = true;
}

const allBlogs = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'blogs.json'), 'utf8'));

// Extract all unique categories, from all blogs: one without selected blogs still has a README.md section to clear
const allCategories = [...new Set(allBlogs.map(blog => blog.category))];

if (targetCategory && !allCategories.includes(targetCategory)) {
    console.error(`Error: Category "${targetCategory}" not found in blogs.json`);
    console.error(`Available categories: ${allCategories.join(', ')}`);
    process.exit(1);
}

// Function to update a file
function updateFile(outputFile, filterSelected) {
    const blogs = allBlogs.filter(blog => filterSelected ? blog.selected === true : true);
    let readme = fs.readFileSync(path.join(ROOT_DIR, outputFile), 'utf8');

    // Determine which categories to process
    const categories = targetCategory ? [targetCategory] : allCategories;

    if (targetCategory) {
        console.log(`[${outputFile}] Updating category: ${targetCategory}`);
    } else {
        console.log(`[${outputFile}] Found ${categories.length} categories: ${categories.join(', ')}`);
    }

    // Process each category
    categories.forEach(category => {
        // Filter blogs by category
        const categoryBlogs = blogs.filter(blog => blog.category === category);

        // Generate markdown for each blog
        const categoryMarkdown = categoryBlogs.map(blog => {
            const lines = [];
            const faviconPath = outputFile === 'README.md' ? `favicons/${blog.icon}.png` : `../favicons/${blog.icon}.png`;
            lines.push(`![icon](${faviconPath})`);

            // Author | Title line (handle empty name case)
            if (blog.author && blog.title) {
                lines.push(`${blog.author} | ${blog.title}  `);
            } else if (blog.author) {
                lines.push(`${blog.author}  `);
            } else {
                lines.push(`${blog.title}  `);
            }

            // GitHub repository links go inline after the URL, profile links on a separate line
            const githubPath = blog.github ? new URL(blog.github).pathname.split('/').filter(Boolean) : [];
            const isGithubRepo = githubPath.length > 1;

            lines.push(isGithubRepo ? `<${blog.url}> ([GitHub](${blog.github}))  ` : `<${blog.url}>  `);

            // Add extra URLs if they exist
            if (blog.extras && blog.extras.length > 0) {
                blog.extras.forEach(url => {
                    lines.push(`<${url}>  `);
                });
            }

            // Add GitHub profile URL if it exists
            if (blog.github && !isGithubRepo) {
                lines.push(`<${blog.github}>  `);
            }

            // Add blog posts div if feed exists
            if (blog.feed) {
                lines.push(`<div id="${blog.id}" class="blog-posts"></div>`);
            }

            return lines.join('\n');
        }).join('\n\n');

        // Replace content between markers
        const categoryUpper = category.toUpperCase();
        const beginMarker = `<!-- BEGIN ${categoryUpper} -->`;
        const endMarker = `<!-- END ${categoryUpper} -->`;

        const beginIndex = readme.indexOf(beginMarker);
        const endIndex = readme.indexOf(endMarker);

        if (beginIndex === -1 || endIndex === -1) {
            // With neither blogs nor markers there is nothing to list, so no section is missing.
            // With one marker of the two there is a section, which can't be updated or cleared
            if (categoryBlogs.length > 0 || beginIndex !== endIndex) {
                console.warn(`[${outputFile}] Warning: Could not find BEGIN/END ${categoryUpper} markers`);
            }
            return;
        }

        const before = readme.substring(0, beginIndex + beginMarker.length);
        const after = readme.substring(endIndex);

        if (categoryBlogs.length === 0) {
            readme = before + '\n\n' + after;
            console.log(`[${outputFile}] Cleared ${category}: no blogs`);
            return;
        }

        readme = before + '\n\n' + categoryMarkdown + '\n\n' + after;

        console.log(`[${outputFile}] Updated with ${categoryBlogs.length} ${category} blogs`);
    });

    // Write updated file
    fs.writeFileSync(path.join(ROOT_DIR, outputFile), readme);
    console.log(`[${outputFile}] Update complete\n`);
}

// Execute updates based on flags
if (updateReadme) {
    updateFile('README.md', true);  // true = filter selected only
}

if (updateBlogs) {
    updateFile('blogs/README.md', false);  // false = all blogs
}
