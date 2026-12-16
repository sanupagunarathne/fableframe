import { describe, expect, it } from 'vitest';
import { srtToVtt } from './subtitles.ts';

describe('srtToVtt', () => {
  it('converts SubRip cues', () => {
    const srt =
      '﻿1\r\n00:00:01,500 --> 00:00:04,000\r\nHello\r\nworld\r\n\r\n2\r\n00:01:02,003 --> 00:01:05,000\r\nබුදුසරණයි\r\n';
    expect(srtToVtt(srt)).toBe(
      'WEBVTT\n\n00:00:01.500 --> 00:00:04.000\nHello\nworld\n\n00:01:02.003 --> 00:01:05.000\nබුදුසරණයි\n',
    );
  });
  it('pads short fractions and hours', () => {
    expect(srtToVtt('1\n0:01:01,95 --> 00:01:08,9\nHi')).toBe(
      'WEBVTT\n\n00:01:01.950 --> 00:01:08.900\nHi\n',
    );
  });
  it('keeps WebVTT as it is', () => {
    expect(srtToVtt('WEBVTT\n\n00:01.000 --> 00:02.000\nHi')).toBe('WEBVTT\n\n00:01.000 --> 00:02.000\nHi\n');
  });
});
