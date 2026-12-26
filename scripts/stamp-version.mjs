import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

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

// Every version keeps its scripts and styles at an address of its own: v/<version>/src/...
// Browsers (Safari above all) can hand a page a script they already had under the same address,
// and one old file among new ones stops the whole game from starting. An address that has never
// been used before can only hold the file it was made with. src/ stays where it was, for pages
// of an older version that are still open.
export function versionedCopy(version, dir = 'www') {
    const home = `v/${version}`;
    rmSync(`${dir}/v`, { recursive: true, force: true });
    mkdirSync(`${dir}/${home}`, { recursive: true });
    cpSync(`${dir}/src`, `${dir}/${home}/src`, { recursive: true });
    if (existsSync(`${dir}/vendor/native.js`)) cpSync(`${dir}/vendor/native.js`, `${dir}/${home}/vendor/native.js`);
    const edit = (file, change) => writeFileSync(file, change(readFileSync(file, 'utf8')));
    edit(`${dir}/${home}/src/style.css`, css => css.replaceAll('url(../icons/', 'url(../../../icons/'));
    for (const page of readdirSync(dir).filter(name => name.endsWith('.html'))) {
        edit(`${dir}/${page}`, html => html.replace(/((?:src|href)=")(src\/)/g, `$1${home}/$2`));
    }
    edit(`${dir}/service-worker.js`, worker => worker.replaceAll("'./src/", `'./${home}/src/`).replaceAll("'./vendor/native.js'", `'./${home}/vendor/native.js'`));
    return home;
}
