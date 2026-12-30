import { defineConfig, type Plugin } from 'vite';
import vue from '@vitejs/plugin-vue';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

function getGitCommitShortSha(): string {
  // 優先使用 GitHub Actions 環境變數，其次取本地 git short SHA
  if (process.env.GITHUB_SHA) {
    return process.env.GITHUB_SHA.slice(0, 7);
  }
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })
      .toString()
      .trim();
  } catch {
    return Date.now().toString(36);
  }
}

function injectIconVersionPlugin(): Plugin {
  const version = getGitCommitShortSha();

  return {
    name: 'inject-icon-version',
    transformIndexHtml(html) {
      return html.replace(/__ICON_VERSION__/g, version);
    },
    closeBundle() {
      const manifestPath = path.resolve(import.meta.dirname, 'dist/manifest.webmanifest');
      if (fs.existsSync(manifestPath)) {
        const content = fs.readFileSync(manifestPath, 'utf8');
        fs.writeFileSync(manifestPath, content.replace(/__ICON_VERSION__/g, version));
      }
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [vue(), injectIconVersionPlugin()],
  base: '/taiwan-stock-reviewer/',
});
