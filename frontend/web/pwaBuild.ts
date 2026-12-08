import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import type { Plugin } from 'vite';

export function publicShellWorker(): Plugin {
  let output = '';
  return {
    name: 'leaseguard-public-shell-worker',
    apply: 'build',
    configResolved(config) {
      output = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const urls = ['/offline.html', '/offline.css', '/theme-init.js'];
      for (const dir of ['assets', 'icons']) {
        for (const name of fs.readdirSync(path.join(output, dir))) {
          urls.push(`/${dir}/${name}`);
        }
      }
      const digest = createHash('sha256');
      for (const url of urls)
        digest.update(fs.readFileSync(path.join(output, url)));
      const template = fs.readFileSync(
        path.join(output, 'sw.template.js'),
        'utf8',
      );
      fs.writeFileSync(
        path.join(output, 'sw.js'),
        template
          .replace(
            '__CACHE_VERSION__',
            `leaseguard-shell-${digest.digest('hex').slice(0, 16)}`,
          )
          .replace('__PUBLIC_URLS__', JSON.stringify(urls)),
      );
      fs.unlinkSync(path.join(output, 'sw.template.js'));
    },
  };
}
