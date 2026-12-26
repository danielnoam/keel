import { execFileSync } from "node:child_process";
const { REPO, NAME, TAG } = { waypage: { REPO: "waypage", NAME: "Waypage", TAG: "test-feature-phone-backup" }, lifelog: { REPO: "lifelog", NAME: "LifeLog", TAG: "test-feature-google-backup" },
  tripboard: { REPO: "tripboard", NAME: "Tripboard", TAG: "test-feature-google-backup" } }[process.env.APP];
const api = async (p) => (await fetch("https://api.github.com/repos/danielnoam/" + REPO + p, { headers: { authorization: "Bearer " + process.env.GH_TOKEN } })).json();
for (const [file, p] of [["old.apk", "/releases/latest"], ["new.apk", "/releases/tags/" + TAG]]) {
  let r, a;
  for (let i = 0; i < 40; i++) {
    r = await api(p); a = (r.assets || []).find((x) => x.name === NAME + ".apk");
    if (a && (file === "old.apk" || a.updated_at > "2026-12-26T11:38")) break;
    a = null; await new Promise((ok) => setTimeout(ok, 30000));
  }
  if (!a) throw new Error("no " + NAME + ".apk in " + p);
  console.log(file, r.tag_name, a.updated_at);
  execFileSync("curl", ["-sSfL", "-o", file, a.browser_download_url]);
}
