const COMMONS_API = "https://commons.wikimedia.org/w/api.php";

export type CommonsReferenceImage = {
  title: string;
  thumbnailUrl: string;
  sourceUrl: string;
  author: string;
  license: string;
  licenseUrl: string;
};

type MetadataValue = { value?: unknown };
type CommonsImageInfo = {
  thumburl?: string;
  descriptionurl?: string;
  mime?: string;
  extmetadata?: Record<string, MetadataValue>;
};
type CommonsPage = {
  title?: string;
  ns?: number;
  imageinfo?: CommonsImageInfo[];
};
type CommonsResponse = {
  query?: { pages?: CommonsPage[] };
  error?: { info?: string };
};

function metadataText(metadata: CommonsImageInfo["extmetadata"], key: string) {
  const value = metadata?.[key]?.value;
  if (typeof value !== "string" || !value.trim()) return "";
  if (typeof DOMParser === "undefined")
    return value
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const documentValue = new DOMParser().parseFromString(value, "text/html");
  return (documentValue.body.textContent ?? "").replace(/\s+/g, " ").trim();
}

function trustedHttpsUrl(
  raw: unknown,
  allowedHostnames: string | readonly string[]
) {
  if (typeof raw !== "string") return "";
  try {
    const url = new URL(raw);
    const hostnames =
      typeof allowedHostnames === "string"
        ? [allowedHostnames]
        : allowedHostnames;
    if (url.protocol !== "https:" || !hostnames.includes(url.hostname))
      return "";
    return url.toString();
  } catch {
    return "";
  }
}

/** Search Wikimedia Commons for reference images and retain available attribution data. */
export async function searchCommonsImages(
  query: string,
  signal?: AbortSignal
): Promise<CommonsReferenceImage[]> {
  const searchTerm = query.trim().slice(0, 180);
  if (searchTerm.length < 2)
    throw new Error("검색어를 두 글자 이상 입력해 주세요.");

  const params = new URLSearchParams({
    action: "query",
    format: "json",
    formatversion: "2",
    generator: "search",
    gsrsearch: searchTerm,
    gsrnamespace: "6",
    gsrlimit: "12",
    prop: "imageinfo",
    iiprop: "url|mime|extmetadata",
    iiurlwidth: "640",
    iiextmetadatalanguage: "en",
    iiextmetadatafilter:
      "Artist|Attribution|Credit|LicenseShortName|LicenseUrl|UsageTerms|AttributionRequired|DeletionReason|Restrictions",
    origin: "*",
  });
  const response = await fetch(`${COMMONS_API}?${params.toString()}`, {
    method: "GET",
    credentials: "omit",
    headers: { Accept: "application/json" },
    signal,
  });
  if (!response.ok)
    throw new Error("참고 이미지 검색 서비스에 연결하지 못했어요.");
  const payload = (await response.json()) as CommonsResponse;
  if (payload.error)
    throw new Error("참고 이미지 검색 요청을 처리하지 못했어요.");

  const pages = Array.isArray(payload.query?.pages) ? payload.query.pages : [];
  return pages
    .flatMap(page => {
      const imageInfo = page.imageinfo?.[0];
      if (!imageInfo || !imageInfo.mime?.startsWith("image/")) return [];
      const metadata = imageInfo.extmetadata;
      if (metadataText(metadata, "DeletionReason")) return [];

      const thumbnailUrl = trustedHttpsUrl(imageInfo.thumburl, [
        "thumb.wikimedia.org",
        "upload.wikimedia.org",
      ]);
      const sourceUrl = trustedHttpsUrl(
        imageInfo.descriptionurl,
        "commons.wikimedia.org"
      );
      if (!thumbnailUrl || !sourceUrl) return [];

      const title = (page.title ?? "")
        .replace(/^File:/i, "")
        .replace(/_/g, " ")
        .trim();
      if (!title) return [];
      const attribution =
        metadataText(metadata, "Attribution") ||
        metadataText(metadata, "Artist") ||
        metadataText(metadata, "Credit");
      const license =
        metadataText(metadata, "LicenseShortName") ||
        metadataText(metadata, "UsageTerms") ||
        "라이선스 정보 미표시 — 출처 페이지에서 확인 필요";
      const licenseUrl = trustedHttpsUrl(metadataText(metadata, "LicenseUrl"), [
        "creativecommons.org",
        "www.gnu.org",
        "artlibre.org",
        "commons.wikimedia.org",
      ]);

      return [
        {
          title,
          thumbnailUrl,
          sourceUrl,
          author: attribution,
          license,
          licenseUrl,
        },
      ];
    })
    .slice(0, 9);
}
