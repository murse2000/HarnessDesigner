import { afterEach, describe, expect, it } from "vitest";
import { getLocale, setLocale, t, translate } from "./i18n";
import { defaultSettings2D, normalizeSettings2D } from "./settings";

describe("i18n", () => {
  afterEach(() => setLocale("ko"));

  it("switches between Korean and English and interpolates parameters", () => {
    expect(t("새 프로젝트")).toBe("새 프로젝트");
    setLocale("en");
    expect(getLocale()).toBe("en");
    expect(t("새 프로젝트")).toBe("New project");
    expect(t("{count}핀 커넥터를 추가했습니다.", { count: 4 })).toBe("Added a 4-pin connector.");
    expect(translate("저장", undefined, "ko")).toBe("저장");
  });

  it("falls back to the source text when a translation is missing", () => {
    expect(translate("번역 없는 문구", undefined, "en")).toBe("번역 없는 문구");
  });

  it("persists the locale in 2D settings and defaults to Korean", () => {
    expect(defaultSettings2D.locale).toBe("ko");
    expect(normalizeSettings2D({ locale: "en" }).locale).toBe("en");
    expect(normalizeSettings2D({ locale: "fr" as "en" }).locale).toBe("ko");
  });
});
