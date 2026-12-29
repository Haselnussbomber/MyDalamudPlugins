import { writeFile } from "node:fs/promises";

const user = "Haselnussbomber";
const repos = ["HaselDebug", "HaselTweaks", "LeveHelper"];

const clearText = (str: string) =>
  str
    .replace(/\p{Extended_Pictographic}/gu, "")
    .replace(/\*\*(.*)\*\*/g, "$1")
    .replace(/\[([^\)]+)\]\([^\)]+\)/g, "$1")
    .split(/\r?\n/g)
    .map((line) => line.replace(/^#+\s+/g, ""))
    .join("\n");

async function fetchManifest(url: string, label: string) {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${label} (${res.status} ${res.statusText}) from ${url}`);
  }
  return res.json();
}

const output = await Promise.all(
  repos.map(async (repo) => {
    const releaseRes = await fetch(
      `https://api.github.com/repos/${user}/${repo}/releases/latest`,
    );
    if (!releaseRes.ok) {
      throw new Error(`Failed to fetch latest release for ${repo} (${releaseRes.status})`);
    }
    const latest = await releaseRes.json();

    const manifestAsset = latest.assets?.find(
      (asset: { name: string }) => asset.name === "manifest.json",
    );
    if (!manifestAsset) {
      throw new Error(`Missing manifest.json asset in latest release for ${repo}`);
    }
    const manifest = await fetchManifest(
      manifestAsset.browser_download_url,
      `${repo} release manifest`,
    );

    const out: Record<string, unknown> = {
      ...manifest,
      Changelog: clearText(latest.body ?? ""),
      DownloadCount: latest.assets[0].download_count,
      LastUpdate: new Date(latest.published_at).valueOf() / 1000,
      DownloadLinkInstall: latest.assets[0].browser_download_url,
      DownloadLinkUpdate: latest.assets[0].browser_download_url,
    };

    const prereleaseRes = await fetch(
      `https://api.github.com/repos/${user}/${repo}/releases/tags/prerelease`,
    );
    if (prereleaseRes.ok) {
      const prerelease = await prereleaseRes.json();
      const prereleaseManifestAsset = prerelease.assets?.find(
        (asset: { name: string }) => asset.name === "manifest.json",
      );
      if (!prereleaseManifestAsset) {
        throw new Error(`Missing manifest.json asset in prerelease for ${repo}`);
      }
      const prereleaseManifest = await fetchManifest(
        prereleaseManifestAsset.browser_download_url,
        `${repo} prerelease manifest`,
      );

      out.DownloadLinkTesting = prerelease.assets[0].browser_download_url;
      out.TestingAssemblyVersion = prereleaseManifest.AssemblyVersion;
    }

    return out;
  }),
);

await writeFile("repo.json", JSON.stringify(output, null, 2) + "\n", "utf8");
