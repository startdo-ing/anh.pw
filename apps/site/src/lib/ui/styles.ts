export const globalStyles = `
:root {
  --color-primary: #191918;
  --color-secondary: #706A60;
  --color-tertiary: #B55C4D;
  --color-neutral: #F7F6F3;
  --color-surface: #FFFFFF;
  --color-on-primary: #FFFFFF;
  --font-size-body: 0.95rem;
  --font-size-h1: 2rem;
  --font-size-display: 3.5rem;
  --font-size-label: 0.72rem;
  --spacing-sm: 8px;
  --spacing-md: 16px;
  --spacing-lg: 32px;
  --content-width: 800px;
  --rounded-sm: 4px;
  --rounded-md: 6px;
  --rounded-lg: 10px;
}

*, *::before, *::after { box-sizing: border-box; }

html, body {
  margin: 0;
  padding: 0;
  font-family: Inter, system-ui, -apple-system, sans-serif;
  font-size: var(--font-size-body);
  line-height: 1.6;
  color: var(--color-primary);
  background: var(--color-neutral);
}

a { color: var(--color-tertiary); text-decoration: none; }
a:hover { text-decoration: underline; }

h1 { font-size: var(--font-size-h1); font-weight: 700; letter-spacing: -0.02em; margin: 0 0 var(--spacing-md); }
h2 { font-size: 1.25rem; font-weight: 700; margin: 0 0 var(--spacing-sm); }

.shell { max-width: var(--content-width); margin: 0 auto; padding: var(--spacing-lg) var(--spacing-md); }
.shell--wide { max-width: 1200px; }

.site-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--spacing-md);
  background: var(--color-surface);
  border-bottom: 1px solid color-mix(in srgb, var(--color-secondary) 20%, transparent);
}

.site-header nav { display: flex; gap: var(--spacing-md); align-items: center; }
.site-header nav a { color: var(--color-secondary); font-size: var(--font-size-label); letter-spacing: 0.02em; text-transform: uppercase; font-weight: 500; }
.site-header nav a:hover { color: var(--color-primary); }
.site-header nav a[data-active="true"] { color: var(--color-primary); font-weight: 700; }

.brand { font-weight: 700; color: var(--color-primary); text-decoration: none; }
.brand:hover { text-decoration: none; }

.card {
  background: var(--color-surface);
  color: var(--color-primary);
  border-radius: var(--rounded-lg);
  padding: 24px;
  margin-bottom: var(--spacing-md);
  box-shadow: 0 1px 3px color-mix(in srgb, var(--color-primary) 6%, transparent);
}

.card h2 a { color: var(--color-primary); text-decoration: none; }
.card h2 a:hover { color: var(--color-tertiary); }

.meta { color: var(--color-secondary); font-size: var(--font-size-label); letter-spacing: 0.02em; }

button, .button {
  display: inline-block;
  background: var(--color-tertiary);
  color: var(--color-on-primary);
  border: none;
  border-radius: var(--rounded-md);
  padding: 12px 20px;
  font-size: var(--font-size-body);
  font-family: inherit;
  cursor: pointer;
  text-decoration: none;
}

button[data-variant="secondary"], .button[data-variant="secondary"] {
  background: transparent;
  color: var(--color-secondary);
  border: 1px solid color-mix(in srgb, var(--color-secondary) 30%, transparent);
}

button:hover, .button:hover { opacity: 0.9; text-decoration: none; }

input[type="text"], input[type="email"], input[type="url"], textarea, select {
  width: 100%;
  padding: 10px 12px;
  border: 1px solid color-mix(in srgb, var(--color-secondary) 25%, transparent);
  border-radius: var(--rounded-md);
  font-family: inherit;
  font-size: var(--font-size-body);
  background: var(--color-surface);
  color: var(--color-primary);
}

textarea { min-height: 200px; resize: vertical; }

label { display: block; margin-bottom: var(--spacing-sm); color: var(--color-secondary); font-size: var(--font-size-label); letter-spacing: 0.02em; text-transform: uppercase; }

.form-row { margin-bottom: var(--spacing-md); }

.banner {
  padding: var(--spacing-sm) var(--spacing-md);
  border-radius: var(--rounded-md);
  margin-bottom: var(--spacing-md);
}

.banner--error { background: #fde8e6; color: #8b2e24; }
.banner--notice { background: #e8f4e8; color: #2e5c2e; }

.badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: var(--rounded-sm);
  font-size: var(--font-size-label);
  background: color-mix(in srgb, var(--color-secondary) 15%, transparent);
  color: var(--color-secondary);
  margin-right: 4px;
}

.badge--published { background: color-mix(in srgb, var(--color-tertiary) 15%, transparent); color: var(--color-tertiary); }
.badge--draft { background: color-mix(in srgb, var(--color-secondary) 15%, transparent); }
.badge[data-type] { background: color-mix(in srgb, var(--type-color) 12%, transparent); color: var(--type-color); }
[data-type="post"] { --type-color: var(--color-secondary); }
[data-type="article"] { --type-color: #4a7c59; }
[data-type="image"] { --type-color: #5b6bbf; }
[data-type="link"] { --type-color: var(--color-tertiary); }
[data-type="code"] { --type-color: #7c5cbf; }
[data-type="video"] { --type-color: #bf5c5c; }
[data-type="quote"] { --type-color: #a67c3d; }

.table { width: 100%; border-collapse: collapse; }
.table th, .table td { text-align: left; padding: var(--spacing-sm); border-bottom: 1px solid color-mix(in srgb, var(--color-secondary) 15%, transparent); }
.table th { font-size: var(--font-size-label); color: var(--color-secondary); text-transform: uppercase; letter-spacing: 0.02em; }

.row-actions { display: flex; gap: var(--spacing-sm); flex-wrap: wrap; }

.tabs { display: flex; gap: var(--spacing-sm); margin-bottom: var(--spacing-md); border-bottom: 1px solid color-mix(in srgb, var(--color-secondary) 15%, transparent); }
.tabs a { padding: var(--spacing-sm) var(--spacing-md); color: var(--color-secondary); text-decoration: none; border-bottom: 2px solid transparent; margin-bottom: -1px; }
.tabs a.active { color: var(--color-primary); border-bottom-color: var(--color-tertiary); }

.prose { line-height: 1.7; }
.prose img { max-width: 100%; border-radius: var(--rounded-md); }
.prose pre { background: var(--color-surface); padding: var(--spacing-md); border-radius: var(--rounded-md); overflow-x: auto; }
.prose blockquote { border-left: 3px solid var(--color-tertiary); margin-left: 0; padding-left: var(--spacing-md); color: var(--color-secondary); }

.tag-list { display: flex; flex-wrap: wrap; gap: 4px; margin-top: var(--spacing-sm); }

.canvas-page { position: relative; height: calc(100vh - 57px); overflow: hidden; }
`
