/** Choose only a device-local English voice. Never fall back to a cloud voice. */
export function selectLocalEnglishVoice<T extends { localService: boolean; lang: string; default: boolean }>(voices: ReadonlyArray<T>): T | undefined {
  const localEnglish = voices.filter(voice => voice.localService === true && /^en(?:[-_]|$)/i.test(voice.lang));
  return localEnglish.find(voice => /^en[-_]NG$/i.test(voice.lang)) ??
    localEnglish.find(voice => voice.default) ??
    localEnglish[0];
}
