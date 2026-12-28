(function (global) {
  'use strict';

  const STAGE_CONFIG = {
    viewWidth: 1400,
    viewHeight: 940,
    podiumX: 700,
    podiumY: 830,
  };

  const VOICE_SECTIONS = [
    { id: 'soprano', name: 'Soprano', code: 'S', family: 'voices', color: '#e06c75', max: 120, defaultChoir: 16, defaultCombined: 20 },
    { id: 'alto', name: 'Alto', code: 'A', family: 'voices', color: '#e5a94c', max: 120, defaultChoir: 16, defaultCombined: 20 },
    { id: 'tenor', name: 'Tenor', code: 'T', family: 'voices', color: '#56b6c2', max: 100, defaultChoir: 12, defaultCombined: 14 },
    { id: 'bass', name: 'Bass', code: 'B', family: 'voices', color: '#6188e5', max: 100, defaultChoir: 12, defaultCombined: 14 },
    { id: 'soloists', name: 'Vocal Soloists', code: 'Sol', family: 'voices', color: '#c678dd', max: 12, defaultChoir: 0, defaultCombined: 4 },
  ];

  const INSTRUMENT_SECTIONS = [
    // Strings
    { id: 'violin1', name: 'Violin I', code: 'V1', family: 'strings', color: '#d1824b', standsPerPlayer: 0.5, max: 24, defaultOrchestra: 14, defaultCombined: 12 },
    { id: 'violin2', name: 'Violin II', code: 'V2', family: 'strings', color: '#df9c62', standsPerPlayer: 0.5, max: 22, defaultOrchestra: 12, defaultCombined: 10 },
    { id: 'viola', name: 'Viola', code: 'Va', family: 'strings', color: '#c46f50', standsPerPlayer: 0.5, max: 18, defaultOrchestra: 10, defaultCombined: 8 },
    { id: 'cello', name: 'Cello', code: 'Vc', family: 'strings', color: '#a8533b', standsPerPlayer: 0.5, max: 16, defaultOrchestra: 8, defaultCombined: 8 },
    { id: 'doubleBass', name: 'Double Bass', code: 'Cb', family: 'strings', color: '#833f2e', standsPerPlayer: 0.5, max: 12, defaultOrchestra: 6, defaultCombined: 6 },

    // Woodwinds
    { id: 'flute', name: 'Flute / Piccolo', code: 'Fl', family: 'woodwinds', color: '#45b07e', standsPerPlayer: 1, max: 8, defaultOrchestra: 3, defaultCombined: 2 },
    { id: 'oboe', name: 'Oboe / Eng. Horn', code: 'Ob', family: 'woodwinds', color: '#399771', standsPerPlayer: 1, max: 8, defaultOrchestra: 3, defaultCombined: 2 },
    { id: 'clarinet', name: 'Clarinet', code: 'Cl', family: 'woodwinds', color: '#2d8267', standsPerPlayer: 1, max: 8, defaultOrchestra: 3, defaultCombined: 2 },
    { id: 'bassoon', name: 'Bassoon', code: 'Bn', family: 'woodwinds', color: '#216957', standsPerPlayer: 1, max: 8, defaultOrchestra: 3, defaultCombined: 2 },

    // Brass
    { id: 'horn', name: 'French Horn', code: 'Hn', family: 'brass', color: '#d9b44a', standsPerPlayer: 1, max: 10, defaultOrchestra: 4, defaultCombined: 4 },
    { id: 'trumpet', name: 'Trumpet', code: 'Tp', family: 'brass', color: '#c99b34', standsPerPlayer: 1, max: 8, defaultOrchestra: 3, defaultCombined: 2 },
    { id: 'trombone', name: 'Trombone', code: 'Tb', family: 'brass', color: '#b58326', standsPerPlayer: 1, max: 8, defaultOrchestra: 3, defaultCombined: 3 },
    { id: 'tuba', name: 'Tuba', code: 'Tu', family: 'brass', color: '#996a1c', standsPerPlayer: 1, max: 4, defaultOrchestra: 1, defaultCombined: 1 },

    // Percussion & Keys
    { id: 'timpani', name: 'Timpani', code: 'Ti', family: 'percussion', color: '#9c78d6', standsPerPlayer: 1, max: 4, defaultOrchestra: 1, defaultCombined: 1 },
    { id: 'percussion', name: 'Percussion', code: 'Pc', family: 'percussion', color: '#7f5ec2', standsPerPlayer: 1, max: 10, defaultOrchestra: 3, defaultCombined: 2 },
    { id: 'harp', name: 'Harp', code: 'Hp', family: 'percussion', color: '#b68ce8', standsPerPlayer: 1, max: 4, defaultOrchestra: 1, defaultCombined: 1 },
    { id: 'organ', name: 'Organ (Left)', code: 'Org', family: 'percussion', color: '#7e6fa8', standsPerPlayer: 0, max: 2, defaultOrchestra: 0, defaultCombined: 1 },
    { id: 'piano', name: 'Piano (Right)', code: 'Pn', family: 'percussion', color: '#5f7aa0', standsPerPlayer: 0, max: 2, defaultOrchestra: 1, defaultCombined: 1 },
  ];

  const ALL_SECTIONS = [...VOICE_SECTIONS, ...INSTRUMENT_SECTIONS];
  const SECTION_MAP = Object.fromEntries(ALL_SECTIONS.map((s) => [s.id, s]));

  const FAMILIES = [
    { id: 'voices', label: 'Choir Voices', modes: ['choir', 'combined'] },
    { id: 'strings', label: 'Strings', modes: ['orchestra', 'combined'] },
    { id: 'woodwinds', label: 'Woodwinds', modes: ['orchestra', 'combined'] },
    { id: 'brass', label: 'Brass', modes: ['orchestra', 'combined'] },
    { id: 'percussion', label: 'Percussion, Harp & Keys', modes: ['orchestra', 'combined'] },
  ];

  const PRESETS = [
    {
      id: 'chamber-choir',
      name: 'Chamber Choir (24)',
      mode: 'choir',
      choirFormation: 'satb',
      choirTiers: 3,
      riserShape: 'curved',
      includeOrgan: false,
      includePiano: true,
      counts: { soprano: 7, alto: 7, tenor: 5, bass: 5, soloists: 0 },
    },
    {
      id: 'full-choir',
      name: 'Full Symphonic Choir (64)',
      mode: 'choir',
      choirFormation: 'satb',
      choirTiers: 4,
      riserShape: 'curved',
      includeOrgan: true,
      includePiano: true,
      counts: { soprano: 18, alto: 18, tenor: 14, bass: 14, soloists: 0 },
    },
    {
      id: 'double-choir',
      name: 'Antiphonal Double Choir (48)',
      mode: 'choir',
      choirFormation: 'antiphonal',
      choirTiers: 3,
      riserShape: 'curved',
      includeOrgan: true,
      includePiano: false,
      counts: { soprano: 14, alto: 14, tenor: 10, bass: 10, soloists: 2 },
    },
    {
      id: 'chamber-orchestra',
      name: 'Chamber Orchestra (33)',
      mode: 'orchestra',
      orchestraSeating: 'american',
      includeOrgan: false,
      includePiano: false,
      counts: {
        violin1: 8, violin2: 6, viola: 4, cello: 4, doubleBass: 2,
        flute: 2, oboe: 2, clarinet: 2, bassoon: 2,
        horn: 2, trumpet: 0, trombone: 0, tuba: 0,
        timpani: 1, percussion: 0, harp: 0, organ: 0, piano: 0,
      },
    },
    {
      id: 'symphony-orchestra',
      name: 'Full Symphony Orchestra (79)',
      mode: 'orchestra',
      orchestraSeating: 'american',
      includeOrgan: false,
      includePiano: true,
      counts: {
        violin1: 14, violin2: 12, viola: 10, cello: 8, doubleBass: 6,
        flute: 3, oboe: 3, clarinet: 3, bassoon: 3,
        horn: 4, trumpet: 3, trombone: 3, tuba: 1,
        timpani: 1, percussion: 3, harp: 1, organ: 0, piano: 1,
      },
    },
    {
      id: 'oratorio-messiah',
      name: 'Oratorio / Messiah (Choir + Orch)',
      mode: 'combined',
      choirFormation: 'satb',
      orchestraSeating: 'american',
      choirTiers: 4,
      riserShape: 'curved',
      includeOrgan: true,
      includePiano: true,
      counts: {
        soprano: 20, alto: 20, tenor: 14, bass: 14, soloists: 4,
        violin1: 12, violin2: 10, viola: 8, cello: 8, doubleBass: 6,
        flute: 2, oboe: 2, clarinet: 2, bassoon: 2,
        horn: 4, trumpet: 2, trombone: 3, tuba: 1,
        timpani: 1, percussion: 2, harp: 1, organ: 1, piano: 1,
      },
    },
    {
      id: 'grand-gala',
      name: 'Grand Choral Symphony (190+)',
      mode: 'combined',
      choirFormation: 'wedges',
      orchestraSeating: 'european',
      choirTiers: 5,
      riserShape: 'curved',
      includeOrgan: true,
      includePiano: true,
      counts: {
        soprano: 32, alto: 32, tenor: 24, bass: 24, soloists: 4,
        violin1: 16, violin2: 14, viola: 12, cello: 10, doubleBass: 8,
        flute: 3, oboe: 3, clarinet: 3, bassoon: 3,
        horn: 6, trumpet: 4, trombone: 3, tuba: 1,
        timpani: 1, percussion: 4, harp: 2, organ: 1, piano: 1,
      },
    },
  ];

  global.StagePlanConfig = {
    STAGE_CONFIG,
    VOICE_SECTIONS,
    INSTRUMENT_SECTIONS,
    ALL_SECTIONS,
    SECTION_MAP,
    FAMILIES,
    PRESETS,
  };
})(window);
