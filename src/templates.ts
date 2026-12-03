// Project templates for S-4KX — real starter files, written to disk by createProject.
// Pure (only node fs/path), so unit tests can exercise them without VS Code.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

export interface TemplateFile {
  path: string;
  content: string;
}

export interface ProjectTemplate {
  id: string;
  name: string;
  description: string;
  banglaDescription: string;
  files: TemplateFile[];
}

const GITIGNORE_COMMON = 'node_modules/\n.env\n.DS_Store\n';

export const TEMPLATES: ProjectTemplate[] = [
  {
    id: 'mern-starter',
    name: 'MERN Starter',
    description: 'MongoDB + Express + React (Vite) starter: working API server with a health route, React client, JWT-ready structure.',
    banglaDescription: 'MERN অ্যাপের চালু স্টার্টার: সার্ভার + ক্লায়েন্ট।',
    files: [
      {
        path: 'README.md',
        content: `# MERN Starter\n\nCreated with S-4KX (AI Agent Skills for VS Code) — skill: mern-stack.\n\n## Run\n\n\`\`\`bash\n# server (port 5000)\ncd server && npm install && npm run dev\n\n# client (port 5173)\ncd client && npm install && npm run dev\n\`\`\`\n\nCopy \`server/.env.example\` to \`server/.env\` and set \`MONGO_URI\` and \`JWT_SECRET\`.\nThe server exposes \`GET /api/health\` which the client calls on load.\n`
      },
      {
        path: '.gitignore',
        content: GITIGNORE_COMMON + 'dist/\n'
      },
      {
        path: 'server/package.json',
        content: JSON.stringify(
          {
            name: 'mern-starter-server',
            version: '1.0.0',
            private: true,
            type: 'commonjs',
            main: 'src/index.js',
            scripts: { dev: 'node --watch src/index.js', start: 'node src/index.js' },
            dependencies: { cors: '^2.8.5', dotenv: '^16.4.5', express: '^4.19.2', mongoose: '^8.4.0' }
          },
          null,
          2
        ) + '\n'
      },
      {
        path: 'server/.env.example',
        content: 'PORT=5000\nMONGO_URI=mongodb://127.0.0.1:27017/mern-starter\nJWT_SECRET=change-me-to-a-long-random-secret\n'
      },
      {
        path: 'server/src/index.js',
        content: `// MERN starter server — Express + Mongoose. Run: npm install && npm run dev\nconst express = require('express');\nconst cors = require('cors');\nconst mongoose = require('mongoose');\nrequire('dotenv').config();\n\nconst app = express();\napp.use(cors());\napp.use(express.json());\n\napp.get('/api/health', (_req, res) => {\n  res.json({ ok: true, db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected' });\n});\n\napp.get('/api/hello', (_req, res) => {\n  res.json({ message: 'Hello from the MERN starter API' });\n});\n\nconst PORT = process.env.PORT || 5000;\nconst MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/mern-starter';\n\nmongoose\n  .connect(MONGO_URI)\n  .then(() => console.log('MongoDB connected'))\n  .catch((err) => console.warn('MongoDB not connected (API still serves /api/health):', err.message));\n\napp.listen(PORT, () => console.log('API listening on http://localhost:' + PORT));\n`
      },
      {
        path: 'client/package.json',
        content: JSON.stringify(
          {
            name: 'mern-starter-client',
            version: '1.0.0',
            private: true,
            type: 'module',
            scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
            dependencies: { axios: '^1.7.2', react: '^18.3.1', 'react-dom': '^18.3.1' },
            devDependencies: { '@vitejs/plugin-react': '^4.3.1', vite: '^5.3.0' }
          },
          null,
          2
        ) + '\n'
      },
      {
        path: 'client/index.html',
        content: `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>MERN Starter</title>\n  </head>\n  <body>\n    <div id="root"></div>\n    <script type="module" src="/src/main.jsx"></script>\n  </body>\n</html>\n`
      },
      {
        path: 'client/vite.config.js',
        content: `import { defineConfig } from 'vite';\nimport react from '@vitejs/plugin-react';\n\nexport default defineConfig({\n  plugins: [react()],\n  server: { proxy: { '/api': 'http://localhost:5000' } }\n});\n`
      },
      {
        path: 'client/src/main.jsx',
        content: `import React from 'react';\nimport ReactDOM from 'react-dom/client';\nimport App from './App.jsx';\n\nReactDOM.createRoot(document.getElementById('root')).render(\n  <React.StrictMode>\n    <App />\n  </React.StrictMode>\n);\n`
      },
      {
        path: 'client/src/App.jsx',
        content: `import { useEffect, useState } from 'react';\nimport axios from 'axios';\n\nexport default function App() {\n  const [health, setHealth] = useState('checking…');\n\n  useEffect(() => {\n    axios\n      .get('/api/health')\n      .then((res) => setHealth(JSON.stringify(res.data)))\n      .catch((err) => setHealth('API unreachable: ' + err.message));\n  }, []);\n\n  return (\n    <main style={{ fontFamily: 'system-ui', padding: 32 }}>\n      <h1>MERN Starter</h1>\n      <p>API health: {health}</p>\n    </main>\n  );\n}\n`
      }
    ]
  },
  {
    id: 'python-cli',
    name: 'Python CLI',
    description: 'argparse-based Python command-line app with a real test: greet and repeat commands, pyproject.toml, pytest-ready.',
    banglaDescription: 'Python কমান্ড-লাইন অ্যাপের স্টার্টার, টেস্টসহ।',
    files: [
      {
        path: 'README.md',
        content: `# Python CLI Starter\n\nCreated with S-4KX (AI Agent Skills for VS Code).\n\n## Run\n\n\`\`\`bash\npython main.py greet --name Nahid\npython main.py greet --name Nahid --count 3\npython main.py --help\n\`\`\`\n\n## Test\n\n\`\`\`bash\npip install pytest\npytest -q\n\`\`\`\n`
      },
      {
        path: '.gitignore',
        content: '__pycache__/\n*.pyc\n.venv/\n.pytest_cache/\n'
      },
      {
        path: 'pyproject.toml',
        content: `[project]\nname = "python-cli-starter"\nversion = "1.0.0"\ndescription = "A small argparse CLI starter created with S-4KX"\nrequires-python = ">=3.9"\ndependencies = []\n\n[project.scripts]\nmycli = "main:main"\n\n[tool.pytest.ini_options]\ntestpaths = ["test_main.py"]\n`
      },
      {
        path: 'main.py',
        content: `#!/usr/bin/env python3\n"""A small argparse CLI starter created with S-4KX. Usage: python main.py greet --name Nahid"""  # noqa: E501\nimport argparse\nimport sys\n\n\ndef build_parser() -> argparse.ArgumentParser:\n    parser = argparse.ArgumentParser(prog="mycli", description="A small CLI starter")\n    sub = parser.add_subparsers(dest="command", required=True)\n    greet = sub.add_parser("greet", help="Print a greeting")\n    greet.add_argument("--name", required=True, help="Name to greet")\n    greet.add_argument("--count", type=int, default=1, help="How many times to greet")\n    return parser\n\n\ndef greet(name: str, count: int) -> list[str]:\n    if count < 1:\n        raise ValueError("count must be at least 1")\n    return [f"Hello, {name}!" for _ in range(count)]\n\n\ndef main(argv: list[str] | None = None) -> int:\n    args = build_parser().parse_args(argv)\n    if args.command == "greet":\n        for line in greet(args.name, args.count):\n            print(line)\n    return 0\n\n\nif __name__ == "__main__":\n    sys.exit(main())\n`
      },
      {
        path: 'test_main.py',
        content: `"""Real tests for the CLI starter — run with: pytest -q"""\nfrom main import build_parser, greet\n\n\ndef test_greet_returns_one_line_by_default():\n    assert greet("Nahid", 1) == ["Hello, Nahid!"]\n\n\ndef test_greet_repeats():\n    assert greet("Asha", 3) == ["Hello, Asha!"] * 3\n\n\ndef test_greet_rejects_zero_count():\n    try:\n        greet("Nahid", 0)\n    except ValueError:\n        return\n    raise AssertionError("expected ValueError for count 0")\n\n\ndef test_parser_parses_greet_command():\n    args = build_parser().parse_args(["greet", "--name", "Nahid", "--count", "2"])\n    assert args.command == "greet"\n    assert args.name == "Nahid"\n    assert args.count == 2\n`
      }
    ]
  },
  {
    id: 'static-site',
    name: 'Static Site',
    description: 'Plain HTML + CSS + JS starter with a working dark-mode toggle and mobile-first layout — deploy free on GitHub Pages / Cloudflare Pages.',
    banglaDescription: 'সাধারণ HTML/CSS/JS সাইটের স্টার্টার, ডার্ক মোডসহ।',
    files: [
      {
        path: 'README.md',
        content: `# Static Site Starter\n\nCreated with S-4KX (AI Agent Skills for VS Code) — skills: ui-design, deploy-free.\n\nOpen \`index.html\` in a browser, or serve it:\n\n\`\`\`bash\npython -m http.server 8000\n# then open http://localhost:8000\n\`\`\`\n\nDeploy free: drag this folder into Cloudflare Pages, or push to GitHub and enable Pages.\n`
      },
      {
        path: '.gitignore',
        content: '.DS_Store\n'
      },
      {
        path: 'index.html',
        content: `<!doctype html>\n<html lang="en">\n  <head>\n    <meta charset="UTF-8" />\n    <meta name="viewport" content="width=device-width, initial-scale=1.0" />\n    <title>Static Site Starter</title>\n    <link rel="stylesheet" href="style.css" />\n  </head>\n  <body>\n    <header>\n      <h1>Static Site Starter</h1>\n      <button id="theme-toggle" type="button">Toggle dark mode</button>\n    </header>\n    <main>\n      <p>Edit <code>index.html</code>, <code>style.css</code> and <code>script.js</code> to make it yours.</p>\n      <p id="counter-line">Button clicked <span id="count">0</span> times.</p>\n      <button id="counter" type="button">Click me</button>\n    </main>\n    <script src="script.js"></script>\n  </body>\n</html>\n`
      },
      {
        path: 'style.css',
        content: `:root {\n  --bg: #ffffff;\n  --text: #1a1a1a;\n  --accent: #2563eb;\n}\n\nbody.dark {\n  --bg: #111827;\n  --text: #f3f4f6;\n  --accent: #60a5fa;\n}\n\n* {\n  box-sizing: border-box;\n}\n\nbody {\n  margin: 0;\n  font-family: system-ui, -apple-system, sans-serif;\n  background: var(--bg);\n  color: var(--text);\n  line-height: 1.6;\n}\n\nheader,\nmain {\n  max-width: 720px;\n  margin: 0 auto;\n  padding: 24px 16px;\n}\n\nbutton {\n  cursor: pointer;\n  padding: 8px 16px;\n  border: 1px solid var(--accent);\n  border-radius: 8px;\n  background: var(--accent);\n  color: #fff;\n  font-size: 1rem;\n}\n`
      },
      {
        path: 'script.js',
        content: `// Static site starter: dark-mode toggle + click counter (both really work).\nconst toggle = document.getElementById('theme-toggle');\nconst saved = localStorage.getItem('theme');\nif (saved === 'dark') {\n  document.body.classList.add('dark');\n}\n\ntoggle.addEventListener('click', () => {\n  document.body.classList.toggle('dark');\n  localStorage.setItem('theme', document.body.classList.contains('dark') ? 'dark' : 'light');\n});\n\nlet count = 0;\nconst countEl = document.getElementById('count');\ndocument.getElementById('counter').addEventListener('click', () => {\n  count += 1;\n  countEl.textContent = String(count);\n});\n`
      }
    ]
  }
];

export function getTemplate(id: string): ProjectTemplate | undefined {
  return TEMPLATES.find((t) => t.id === id);
}

export interface WriteResult {
  written: string[];
  skipped: string[];
}

/**
 * Write a template's files under `targetDir`. Existing files are never
 * overwritten — they are reported in `skipped` instead.
 */
export function writeTemplateFiles(template: ProjectTemplate, targetDir: string): WriteResult {
  const written: string[] = [];
  const skipped: string[] = [];
  for (const file of template.files) {
    const dest = join(targetDir, file.path);
    mkdirSync(dirname(dest), { recursive: true });
    if (existsSync(dest)) {
      skipped.push(file.path);
      continue;
    }
    writeFileSync(dest, file.content, 'utf8');
    written.push(file.path);
  }
  return { written, skipped };
}
