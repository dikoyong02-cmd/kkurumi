import { afterEach, describe, expect, it, vi } from "vitest";
import { searchCommonsImages } from "./worldbuilding-image-search";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function response(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const imagePage = (title: string, mime: string, thumburl: string) => ({
  title,
  ns: 6,
  imageinfo: [
    {
      thumburl,
      descriptionurl: "https://commons.wikimedia.org/wiki/File:Reference.jpg",
      mime,
      extmetadata: {
        Artist: { value: "A. Creator" },
        LicenseShortName: { value: "CC BY 4.0" },
        LicenseUrl: { value: "https://creativecommons.org/licenses/by/4.0" },
        DeletionReason: { value: "" },
      },
    },
  ],
});

describe("Wikimedia Commons image search", () => {
  it("keeps Commons thumbnails, source and available license metadata while filtering non-images and unsafe hosts", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          response({
            query: {
              pages: [
                imagePage(
                  "File:Reference.jpg",
                  "image/jpeg",
                  "https://thumb.wikimedia.org/thumb.jpg"
                ),
                imagePage(
                  "File:Audio.mp3",
                  "audio/mpeg",
                  "https://commons.wikimedia.org/audio.mp3"
                ),
                imagePage(
                  "File:Untrusted.jpg",
                  "image/jpeg",
                  "https://example.com/image.jpg"
                ),
              ],
            },
          })
        )
    );

    const results = await searchCommonsImages("film noir lighting");
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      title: "Reference.jpg",
      thumbnailUrl: "https://thumb.wikimedia.org/thumb.jpg",
      sourceUrl: "https://commons.wikimedia.org/wiki/File:Reference.jpg",
      author: "A. Creator",
      license: "CC BY 4.0",
    });
    expect(results[0]?.licenseUrl).toContain(
      "creativecommons.org/licenses/by/4.0"
    );
  });

  it("returns an empty result list separately from an HTTP search failure", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(response({ query: { pages: [] } }))
    );
    await expect(searchCommonsImages("empty query")).resolves.toEqual([]);

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(response({ error: { info: "blocked" } }, 403))
    );
    await expect(searchCommonsImages("film stills")).rejects.toThrow(
      "검색 서비스에 연결하지 못했어요."
    );
  });

  it("rejects empty search phrases before making a network request", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(searchCommonsImages(" ")).rejects.toThrow(
      "검색어를 두 글자 이상 입력해 주세요."
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
