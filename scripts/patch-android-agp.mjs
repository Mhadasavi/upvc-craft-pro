import fs from 'node:fs';
import path from 'node:path';

const target = path.resolve('android/capacitor-cordova-android-plugins/build.gradle');
if (fs.existsSync(target)) {
  const prev = fs.readFileSync(target, 'utf8');
  const next = prev.replace(
    "classpath 'com.android.tools.build:gradle:9.4.1'",
    "classpath 'com.android.tools.build:gradle:9.0.0'"
  );
  if (next !== prev) {
    fs.writeFileSync(target, next, 'utf8');
    console.log('[cap:sync] Pinned AGP 9.0.0 in android/capacitor-cordova-android-plugins/build.gradle');
  }
}
