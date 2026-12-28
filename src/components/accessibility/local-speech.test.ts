import { describe, it, expect } from "vitest";
import { selectLocalEnglishVoice } from "./local-speech";

describe("Private device read-aloud", () => {
  const online = { localService: false, lang: "en-NG", default: true };
  const localEnglish = { localService: true, lang: "en-GB", default: true };
  const localNigerian = { localService: true, lang: "en-NG", default: false };
  it("prefers a local Nigerian English voice, then a local English default", () => {
    expect(selectLocalEnglishVoice([online, localEnglish, localNigerian])).toBe(localNigerian);
    expect(selectLocalEnglishVoice([online, localEnglish])).toBe(localEnglish);
  });
  it("never selects a remote or unrelated-language voice", () => {
    expect(selectLocalEnglishVoice([online, { localService: true, lang: "fr-FR", default: false }])).toBeUndefined();
    expect(selectLocalEnglishVoice([])).toBeUndefined();
  });
});
