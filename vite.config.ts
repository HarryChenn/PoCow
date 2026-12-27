import { readFileSync } from 'node:fs';
import { defineConfig, Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import pkg from './package.json' with { type: 'json' };

/** 用到的字体和程序库的许可文件，合成一份 licenses.txt 随网站发布 */
function licenses(): Plugin {
  return {
    name: 'licenses',
    generateBundle() {
      const source = Object.keys(pkg.dependencies)
        .map((n) => {
          const text = readFileSync(`node_modules/${n}/LICENSE`, 'utf8').trim();
          return `${n}\n${'='.repeat(n.length)}\n${text}\n`;
        })
        .join('\n\n');
      this.emitFile({ type: 'asset', fileName: 'licenses.txt', source });
    },
  };
}

export default defineConfig({
  // GitHub Pages 项目站点路径：https://<user>.github.io/PoCow/
  base: '/PoCow/',
  plugins: [react(), licenses()],
});
