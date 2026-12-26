// What __NAME__ adds to its own builds, where a value in keel.config.json
// won't do: keel's build tools ask here (tools/app-config.js says for what).
module.exports = {
  // __NAME__'s entries in the generated AndroidManifest.xml
  // (tools/android-manifest.js).
  android: { entries: [], attrs: [] },
  // Info.plist keys (tools/ios-project.js), as [key, value in XML].
  ios: { plist: [] },
};
