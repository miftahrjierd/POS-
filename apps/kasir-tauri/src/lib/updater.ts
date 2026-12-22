export const APP_VERSION_FALLBACK = "2.3.0";
export const GITHUB_RELEASES_API =
  "https://api.github.com/repos/miftahrjierd/POS-/releases/latest";

export interface AndroidUpdaterBridge {
  getAppVersion: () => string;
  exitApp: () => void;
  setQrisDisplayMode: (enabled: boolean) => void;
  shareLocalFile: (filePath: string, mimeType: string, chooserTitle: string) => void;
  pickBackupFile: () => void;
  canInstallPackages: () => boolean;
  openInstallPermissionSettings: () => void;
  downloadAndInstall: (apkUrl: string, expectedSha256: string | null) => void;
}

declare global {
  interface Window {
    AndroidUpdater?: AndroidUpdaterBridge;
    __onApkUpdateProgress?: (pct: number) => void;
    __onApkUpdateStatus?: (status: string, message: string) => void;
    __onBackupFilePicked?: (filePath: string) => void;
    __onNativeError?: (message: string) => void;
    __handleAndroidBack?: () => boolean;
  }
}

export interface ReleaseUpdateInfo {
  currentVersion: string;
  latestVersion: string;
  hasUpdate: boolean;
  apkUrl: string | null;
  expectedSha256: string | null;
  releaseUrl: string;
  releaseNotes: string;
  publishedAt: string | null;
}

export function getInstalledVersion(): string {
  try {
    const nativeVer = window.AndroidUpdater?.getAppVersion?.();
    if (nativeVer && nativeVer.trim()) {
      return nativeVer.trim().replace(/^v/i, "");
    }
  } catch {
    // Desktop / non-Android fallback
  }
  return APP_VERSION_FALLBACK;
}

export function isAndroidUpdaterAvailable(): boolean {
  return typeof window !== "undefined" && Boolean(window.AndroidUpdater);
}

export function compareSemver(a: string, b: string): number {
  const pa = a
    .replace(/^v/i, "")
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const pb = b
    .replace(/^v/i, "")
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length, 3);
  for (let i = 0; i < len; i++) {
    const va = pa[i] ?? 0;
    const vb = pb[i] ?? 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
}

export async function checkGithubReleaseUpdate(): Promise<ReleaseUpdateInfo> {
  const currentVersion = getInstalledVersion();
  const res = await fetch(GITHUB_RELEASES_API, {
    headers: {
      Accept: "application/vnd.github+json",
    },
    cache: "no-store",
  });

  if (res.status === 404) {
    throw new Error(
      "Belum ada rilis di GitHub (atau repo masih Private). Pastikan repo miftahrjierd/POS- bersifat Public dan sudah ada minimal 1 Release."
    );
  }
  if (!res.ok) {
    throw new Error(`Gagal mengecek update (HTTP ${res.status})`);
  }

  const data = (await res.json()) as {
    tag_name?: string;
    html_url?: string;
    body?: string;
    published_at?: string;
    assets?: Array<{ name?: string; browser_download_url?: string }>;
  };

  const latestVersion = (data.tag_name ?? "").replace(/^v/i, "").trim() || currentVersion;
  const apkAsset = (data.assets ?? []).find((a) =>
    (a.name ?? "").toLowerCase().endsWith(".apk")
  );
  const apkUrl =
    apkAsset?.browser_download_url &&
    apkAsset.browser_download_url.startsWith("https://")
      ? apkAsset.browser_download_url
      : null;

  const releaseNotes = (data.body ?? "").trim();
  const shaMatch = releaseNotes.match(/SHA256:\s*([a-fA-F0-9]{64})/);
  const expectedSha256 = shaMatch ? shaMatch[1].toLowerCase() : null;

  return {
    currentVersion,
    latestVersion,
    hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
    apkUrl,
    expectedSha256,
    releaseUrl:
      data.html_url ?? "https://github.com/miftahrjierd/POS-/releases/latest",
    releaseNotes,
    publishedAt: data.published_at ?? null,
  };
}
