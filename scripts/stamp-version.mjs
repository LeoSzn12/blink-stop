import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

// Names the offline copy (service-worker.js BUILD) after the content of the files in it, so
// any change to the game, however small, reaches players who already have a saved copy.
export function stampVersion(dir = 'www', source = 'service-worker.js', output = 'service-worker.js') {
    const worker = readFileSync(source, 'utf8');
    const list = worker.split('const ASSETS_TO_CACHE = [')[1].split('];')[0];
    const files = [...list.matchAll(/'\.\/([^']+)'/g)].map(match => match[1]).sort();
    const hash = createHash('sha256').update(worker);
    for (const file of files) hash.update(file).update(readFileSync(`${dir}/${file}`));
    const version = hash.digest('hex').slice(0, 12);
    const stamped = worker.replace("const BUILD = 'dev';", `const BUILD = '${version}';`);
    if (stamped === worker) throw new Error('service-worker.js has no BUILD line to stamp');
    writeFileSync(`${dir}/${output}`, stamped);
    return version;
}
