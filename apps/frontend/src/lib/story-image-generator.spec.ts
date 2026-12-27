import type { Match } from '@heimspielradar/shared-types';
import {
  splitTeamName,
  getClubMonogram,
  getSquadBadgeLabel,
  isHalloweenSeason,
  resolveStoryTheme,
  formatGamedayDateTime,
  generateStoryImageBlob,
  parseMatchScore,
} from './story-image-generator';

const mockMatch: Match = {
  id: 101,
  leagueId: 1,
  confirmed: true,
  homeTeam: { id: 1, dbbId: 1001, name: 'TSG Reutlingen 2' },
  guestTeam: { id: 2, dbbId: 1002, name: 'VfL Kirchheim Knights' },
  kickoffDate: '2026-10-31',
  kickoffTime: '17:30',
  league: {
    id: 1,
    dbbId: 501,
    name: 'Regionalliga Baden-Württemberg',
    geschlecht: 'm',
    akName: 'senioren',
  },
  venue: {
    id: 5,
    name: 'Theodor-Heuss-Sporthalle',
    street: 'Kanzleistraße 12',
    postalCode: '72764',
    city: 'Reutlingen',
    latitude: 48.49,
    longitude: 9.21,
  },
  matchDay: 3,
};

describe('story-image-generator', () => {
  describe('splitTeamName', () => {
    it('splits numbers or roman numeral suffixes from club names', () => {
      expect(splitTeamName('TSG Reutlingen 2')).toEqual({
        base: 'TSG Reutlingen',
        suffix: '2',
      });
      expect(splitTeamName('SV 03 Tigers Tübingen IV')).toEqual({
        base: 'SV 03 Tigers Tübingen',
        suffix: 'IV',
      });
      expect(splitTeamName('SG Mannheim B')).toEqual({
        base: 'SG Mannheim',
        suffix: 'B',
      });
    });

    it('returns untouched base when no suffix exists', () => {
      expect(splitTeamName('VfL Kirchheim Knights')).toEqual({
        base: 'VfL Kirchheim Knights',
      });
    });
  });

  describe('getClubMonogram', () => {
    it('generates 3-letter monograms for German basketball clubs', () => {
      expect(getClubMonogram('SV Möhringen 1')).toBe('SVM');
      expect(getClubMonogram('TSG Schwäbisch Hall 1')).toBe('TSG');
      expect(getClubMonogram('SV 03 Tigers Tübingen 3')).toBe('SVT');
      expect(getClubMonogram('VfL Kirchheim Knights')).toBe('VFL');
    });
  });

  describe('getSquadBadgeLabel', () => {
    it('combines league gender or age class with team suffix', () => {
      expect(
        getSquadBadgeLabel('2', {
          id: 1,
          dbbId: 101,
          name: 'Oberliga Württemberg Herren',
          geschlecht: 'm',
          akName: 'senioren',
        })
      ).toBe('HERREN 2');
      expect(
        getSquadBadgeLabel(undefined, {
          id: 2,
          dbbId: 102,
          name: 'Landesliga Damen',
          geschlecht: 'w',
          akName: 'senioren',
        })
      ).toBe('DAMEN 1');
    });
  });

  describe('formatGamedayDateTime', () => {
    it('formats date and time cleanly without repeating UHR', () => {
      const formatted = formatGamedayDateTime('2026-10-31', '17:00');

      expect(formatted).not.toContain('Uhr UHR');
      expect(formatted).not.toContain('UHR UHR');
      expect(formatted).toContain('17:00 UHR');
    });

    it('handles open time gracefully', () => {
      const formatted = formatGamedayDateTime('2026-10-31', null);

      expect(formatted).toContain('UHRZEIT OFFEN');
    });
  });

  describe('isHalloweenSeason', () => {
    it('returns true during October 24-31', () => {
      const oct31 = new Date(2026, 9, 31); // 9 is October

      expect(isHalloweenSeason(oct31)).toBe(true);

      const oct24 = new Date(2026, 9, 24);

      expect(isHalloweenSeason(oct24)).toBe(true);
    });

    it('returns false outside October 24-31', () => {
      const oct23 = new Date(2026, 9, 23);

      expect(isHalloweenSeason(oct23)).toBe(false);

      const nov1 = new Date(2026, 10, 1);

      expect(isHalloweenSeason(nov1)).toBe(false);

      const sep15 = new Date(2026, 8, 15);

      expect(isHalloweenSeason(sep15)).toBe(false);
    });
  });

  describe('resolveStoryTheme', () => {
    it('honors explicit theme choice', () => {
      expect(resolveStoryTheme('classic')).toBe('classic');
      expect(resolveStoryTheme('halloween')).toBe('halloween');
    });

    it('resolves auto based on seasonal date', () => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date(2026, 9, 30));
      expect(resolveStoryTheme('auto')).toBe('halloween');
      expect(resolveStoryTheme(undefined)).toBe('halloween');

      vi.setSystemTime(new Date(2026, 2, 15));
      expect(resolveStoryTheme('auto')).toBe('classic');
      expect(resolveStoryTheme(undefined)).toBe('classic');
      vi.useRealTimers();
    });
  });

  describe('generateStoryImageBlob', () => {
    it('creates an offscreen canvas and converts to Blob', async () => {
      const mockBlob = new Blob(['fake-image'], { type: 'image/png' });

      const mockToBlob = vi.fn((callback: (blob: Blob | null) => void) => {
        callback(mockBlob);
      });

      const fakeCanvas = {
        width: 0,
        height: 0,
        getContext: vi.fn().mockReturnValue({
          createLinearGradient: () => ({ addColorStop: vi.fn() }),
          createRadialGradient: () => ({ addColorStop: vi.fn() }),
          fillRect: vi.fn(),
          beginPath: vi.fn(),
          moveTo: vi.fn(),
          lineTo: vi.fn(),
          quadraticCurveTo: vi.fn(),
          arc: vi.fn(),
          closePath: vi.fn(),
          fill: vi.fn(),
          stroke: vi.fn(),
          save: vi.fn(),
          restore: vi.fn(),
          setLineDash: vi.fn(),
          translate: vi.fn(),
          scale: vi.fn(),
          fillText: vi.fn(),
          measureText: (text: string) => ({ width: text.length * 10 }),
        }),
        toBlob: mockToBlob,
      };

      const fakeDoc = {
        createElement: vi.fn().mockImplementation((tag: string) => {
          if (tag === 'canvas') {
            return fakeCanvas;
          }

          return {};
        }),
      };

      Object.defineProperty(globalThis, 'document', {
        value: fakeDoc,
        configurable: true,
        writable: true,
      });

      const blob = await generateStoryImageBlob(mockMatch, {
        theme: 'classic',
        customNote: '🎟️ Eintritt frei',
      });

      expect(blob).toBeDefined();
      expect(blob.type).toBe('image/png');
      expect(mockToBlob).toHaveBeenCalled();
    });

    it('generates final score story with parsed match result and winner highlighting', async () => {
      const mockBlob = new Blob(['fake-image-result'], { type: 'image/png' });

      const mockToBlob = vi.fn((callback: (blob: Blob | null) => void) => {
        callback(mockBlob);
      });

      const fillTextSpy = vi.fn();

      const fakeCanvas = {
        width: 0,
        height: 0,
        getContext: vi.fn().mockReturnValue({
          createLinearGradient: () => ({ addColorStop: vi.fn() }),
          createRadialGradient: () => ({ addColorStop: vi.fn() }),
          fillRect: vi.fn(),
          beginPath: vi.fn(),
          moveTo: vi.fn(),
          lineTo: vi.fn(),
          quadraticCurveTo: vi.fn(),
          arc: vi.fn(),
          closePath: vi.fn(),
          fill: vi.fn(),
          stroke: vi.fn(),
          save: vi.fn(),
          restore: vi.fn(),
          setLineDash: vi.fn(),
          translate: vi.fn(),
          scale: vi.fn(),
          fillText: fillTextSpy,
          measureText: (text: string) => ({ width: text.length * 10 }),
        }),
        toBlob: mockToBlob,
      };

      const fakeDoc = {
        createElement: vi.fn().mockImplementation((tag: string) => {
          if (tag === 'canvas') {
            return fakeCanvas;
          }

          return {};
        }),
      };

      Object.defineProperty(globalThis, 'document', {
        value: fakeDoc,
        configurable: true,
        writable: true,
      });

      const finishedMatch: Match = {
        ...mockMatch,
        result: '78:72',
      };

      const blob = await generateStoryImageBlob(finishedMatch, {
        theme: 'classic',
        customNote: '🔥 HEIMSIEG!',
      });

      expect(blob).toBeDefined();
      expect(blob.type).toBe('image/png');

      // Verify FINAL SCORE headline was rendered
      expect(fillTextSpy).toHaveBeenCalledWith('FINAL SCORE', 540, 275);
      // Verify MATCH RESULT category was rendered
      expect(fillTextSpy).toHaveBeenCalledWith('MATCH RESULT', 540, 145);
      // Verify final score home and guest numbers were drawn
      expect(fillTextSpy).toHaveBeenCalledWith('78', 540 - 32, expect.any(Number));
      expect(fillTextSpy).toHaveBeenCalledWith(':', 540, expect.any(Number));
      expect(fillTextSpy).toHaveBeenCalledWith('72', 540 + 32, expect.any(Number));
      // Verify ENDERGEBNIS was rendered in the info card
      expect(fillTextSpy).toHaveBeenCalledWith(
        expect.stringContaining('ENDERGEBNIS'),
        540,
        expect.any(Number)
      );
      // Verify custom note chip (prepended with megaphone if no megaphone present)
      expect(fillTextSpy).toHaveBeenCalledWith(
        '📣  🔥 HEIMSIEG!',
        540,
        expect.any(Number)
      );
    });
  });

  describe('parseMatchScore', () => {
    it('correctly parses colon score with home winner', () => {
      const score = parseMatchScore('78:72');

      expect(score).toEqual({
        home: 78,
        guest: 72,
        winner: 'home',
        raw: '78:72',
      });
    });

    it('correctly parses guest winner and spaces', () => {
      const score = parseMatchScore('65 : 81');

      expect(score).toEqual({
        home: 65,
        guest: 81,
        winner: 'guest',
        raw: '65 : 81',
      });
    });

    it('correctly parses tie score', () => {
      const score = parseMatchScore('70-70');

      expect(score).toEqual({
        home: 70,
        guest: 70,
        winner: 'tie',
        raw: '70-70',
      });
    });

    it('returns null for null, empty or invalid strings', () => {
      expect(parseMatchScore(null)).toBeNull();
      expect(parseMatchScore('')).toBeNull();
      expect(parseMatchScore('invalid')).toBeNull();
    });
  });
});
