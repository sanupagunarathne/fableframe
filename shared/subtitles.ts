/**
 * Converts SubRip (.srt) subtitles to WebVTT, the only format browsers' <track>
 * elements accept. WebVTT input is returned unchanged.
 */
export function srtToVtt(input: string): string {
  const text = input
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (text.startsWith('WEBVTT')) return text + '\n';
  const cues = text
    .split(/\n{2,}/)
    .map((block) => {
      const lines = block.split('\n');
      // Drop the numeric cue index line if present.
      if (/^\d+$/.test(lines[0]!.trim())) lines.shift();
      if (!lines[0]?.includes('-->')) return null;
      // Some files use 1–2 fraction digits ("00:01:01,95" = 950 ms).
      lines[0] = lines[0].replace(
        /(\d{1,2}:\d{2}:\d{2})[,.](\d{1,3})\b/g,
        (_m, t: string, f: string) => `${t.padStart(8, '0')}.${f.padEnd(3, '0')}`,
      );
      return lines.join('\n');
    })
    .filter(Boolean);
  return `WEBVTT\n\n${cues.join('\n\n')}\n`;
}
