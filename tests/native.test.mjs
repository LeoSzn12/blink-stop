import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

test('native icon and splash assets are branded PNGs, with adaptive icon safe area', () => {
    const png = path => {
        const data = readFileSync(new URL(`../${path}`, import.meta.url));
        assert.equal(data.subarray(1, 4).toString(), 'PNG', path);
        return { width: data.readUInt32BE(16), height: data.readUInt32BE(20),
            hash: createHash('sha256').update(data).digest('hex') };
    };
    const icon = png('ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png');
    assert.deepEqual([icon.width, icon.height], [1024, 1024]);
    const splash = png('ios/App/App/Assets.xcassets/Splash.imageset/splash-2732x2732.png');
    assert.deepEqual([splash.width, splash.height], [2732, 2732]);
    assert.notEqual(icon.hash, splash.hash);
    const android = png('android/app/src/main/res/mipmap-xxxhdpi/ic_launcher.png');
    const foreground = png('android/app/src/main/res/mipmap-xxxhdpi/ic_launcher_foreground.png');
    assert.deepEqual([android.width, android.height], [192, 192]);
    assert.deepEqual([foreground.width, foreground.height], [432, 432]);
    assert.notEqual(android.hash, foreground.hash);
    const background = readFileSync(new URL('../android/app/src/main/res/values/ic_launcher_background.xml', import.meta.url), 'utf8');
    assert.match(background, /#FFA83F/);
});

test('Android declares camera permission and iOS explains camera use', () => {
    const android = readFileSync(new URL('../android/app/src/main/AndroidManifest.xml', import.meta.url), 'utf8');
    const ios = readFileSync(new URL('../ios/App/App/Info.plist', import.meta.url), 'utf8');
    assert.match(android, /android\.permission\.CAMERA/);
    assert.match(ios, /NSCameraUsageDescription/);
    assert.match(android, /android:allowBackup="false"/);
});

test('the iPhone app stays upright, keeps light status bar text, and both build settings carry one version', () => {
    const plist = readFileSync(new URL('../ios/App/App/Info.plist', import.meta.url), 'utf8');
    const list = key => [...plist.split(`<key>${key}</key>`)[1].split('</array>')[0].matchAll(/<string>([^<]+)<\/string>/g)].map(m => m[1]);
    // Turning the phone while passing it used to squeeze the game and stretch the camera picture.
    assert.deepEqual(list('UISupportedInterfaceOrientations'), ['UIInterfaceOrientationPortrait']);
    // iPad multitasking needs all four.
    assert.equal(list('UISupportedInterfaceOrientations~ipad').length, 4);
    assert.match(plist, /<key>UIUserInterfaceStyle<\/key>\s*<string>Dark<\/string>/);
    const versions = [...readFileSync(new URL('../ios/App/App.xcodeproj/project.pbxproj', import.meta.url), 'utf8')
        .matchAll(/MARKETING_VERSION = ([\d.]+);/g)].map(m => m[1]);
    assert.equal(versions.length, 2);
    assert.equal(new Set(versions).size, 1);
});

test('the iPhone app can answer the age range question, and still opens on iPhones without it', () => {
    const swift = readFileSync(new URL('../ios/App/App/AppDelegate.swift', import.meta.url), 'utf8');
    const project = readFileSync(new URL('../ios/App/App.xcodeproj/project.pbxproj', import.meta.url), 'utf8');
    assert.match(swift, /registerPluginInstance\(AgeRangePlugin\(\)\)/);
    assert.match(swift, /guard #available\(iOS 26\.2, \*\)/);
    assert.equal(project.match(/CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;/g).length, 2);
    assert.equal(project.match(/"-weak_framework",\s*DeclaredAgeRange,/g).length, 2, 'older iPhones don\'t have this part of iOS');
    assert.match(readFileSync(new URL('../ios/App/App/App.entitlements', import.meta.url), 'utf8'), /com\.apple\.developer\.declared-age-range<\/key><true\/>/);
});

test('the help and policy pages keep their Back link clear of the clock in the app', () => {
    for (const page of ['privacy', 'support', 'tos', 'notices', 'how-to-play']) {
        const html = readFileSync(new URL(`../${page}.html`, import.meta.url), 'utf8');
        assert.match(html, /viewport-fit=cover/, page);
        assert.match(html, /body \{[^}]*padding: ?calc\([\d.]+rem \+ var\(--safe-top\)\)/, page);
    }
});
