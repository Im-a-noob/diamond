import {
  ChainPhysicsConfig,
  CrystalPreset,
  OpticalConfig,
  WallLightConfig,
} from './types';

const SUN_NORM = Math.hypot(-0.42, -0.5, -0.76);

export const DEFAULT_OPTICAL_CONFIG: OpticalConfig = {
  ior: 1.66,
  spread: 0.07,
  bands: 24,
  wave: 0.039,
  bevel: 0.007,
  absorb: [0.279, 0.189, 0.207],
  contrast: 1.325,
  gain: 2.6,
  glow: 0.9,
  cloud: 2.475,
  prism: 0.184,
  inner: 0.145,
  shade: 0.945,
  bubbles: 0.55,
  chroma: 1.9,
};

export const DEFAULT_WALL_LIGHT_CONFIG: WallLightConfig = {
  sunDirection: [
    -0.42 / SUN_NORM,
    -0.5 / SUN_NORM,
    -0.76 / SUN_NORM,
  ],
  slope: [0.42, 1],
  bands: [
    [-1.38, -0.2, 0.09, 1.0],
    [0.5, 0.74, 0.12, 0.5],
  ],
  upright: [1.72, 2.06, 0.05, 0.9],
  shadeColor: [0.805, 0.8, 0.795],
  sunnyColor: [0.985, 0.95, 0.885],
};

export const DEFAULT_PHYSICS_CONFIG: ChainPhysicsConfig = {
  gravity: 8.2,
  yawHalfLife: 5.0,
  yawFreq: (Math.PI * 2) / 6.5,
};

export const CRYSTAL_PRESETS: CrystalPreset[] = [
  {
    id: 'codevember-018',
    name: '018 · Old Lead Crystal',
    subtitle: 'Bản gốc Codevember 018 (64 mm Briolette)',
    description:
      'Thông số chuẩn từ mã nguồn Codevember 018: pha lê chì cổ 41 mặt giác (IOR 1.66, Δn 0.07) treo trên dây bạc 58 mắt xích trước tường thạch cao nắng xiên.',
    cutType: 'briolette-41',
    optical: { ...DEFAULT_OPTICAL_CONFIG },
    wallLight: { ...DEFAULT_WALL_LIGHT_CONFIG },
    physics: { ...DEFAULT_PHYSICS_CONFIG },
  },
  {
    id: 'strontium-titanate',
    name: 'Strontium Titanate · Fire Prism',
    subtitle: 'Tán sắc quang phổ cực đại (IOR 2.24, Δn 0.135)',
    description:
      'Tinh thể quang học chiết suất cao với độ tán sắc gấp 4 lần kim cương, tách chùm sáng thành dải cầu vồng sắc nét trên tường.',
    cutType: 'pendeloque-57',
    optical: {
      ...DEFAULT_OPTICAL_CONFIG,
      ior: 2.24,
      spread: 0.135,
      gain: 3.3,
      glow: 1.15,
      chroma: 2.35,
      wave: 0.024,
      cloud: 1.1,
      absorb: [0.16, 0.14, 0.19],
    },
    wallLight: { ...DEFAULT_WALL_LIGHT_CONFIG },
    physics: { ...DEFAULT_PHYSICS_CONFIG },
  },
  {
    id: 'murano-amber-rose',
    name: 'Murano Antique Rose',
    subtitle: 'Thủy tinh thủ công Venice có bọt khí & vân sóng',
    description:
      'Thủy tinh thổi thủ công với hệ số hấp thụ Beer-Lambert tông hổ phách hồng, vân dây (glass cords) đậm và bọt khí lớn bên trong.',
    cutType: 'briolette-41',
    optical: {
      ...DEFAULT_OPTICAL_CONFIG,
      ior: 1.58,
      spread: 0.055,
      wave: 0.062,
      bubbles: 0.92,
      cloud: 3.4,
      gain: 2.8,
      absorb: [0.12, 0.36, 0.42],
      chroma: 1.85,
    },
    wallLight: {
      ...DEFAULT_WALL_LIGHT_CONFIG,
      sunnyColor: [0.99, 0.94, 0.86],
      shadeColor: [0.79, 0.775, 0.765],
    },
    physics: { ...DEFAULT_PHYSICS_CONFIG },
  },
  {
    id: 'emerald-step-prism',
    name: 'Architectural Step-Cut',
    subtitle: 'Lăng kính bát giác 26 mặt phẳng song song',
    description:
      'Giác cắt bậc thang Emerald 26 mặt tạo ra các dải sáng caustic hình chữ nhật sắc gọn và phản xạ gương lớn.',
    cutType: 'emerald-26',
    optical: {
      ...DEFAULT_OPTICAL_CONFIG,
      ior: 1.76,
      spread: 0.085,
      wave: 0.016,
      bevel: 0.005,
      gain: 3.0,
      bubbles: 0.25,
      cloud: 1.4,
      chroma: 2.05,
    },
    wallLight: { ...DEFAULT_WALL_LIGHT_CONFIG },
    physics: { ...DEFAULT_PHYSICS_CONFIG },
  },
  {
    id: 'stardrop-twilight',
    name: 'Star Drop · Golden Shutters',
    subtitle: 'Giác cắt sao 49 mặt dưới khe nắng chiều',
    description:
      'Giác cắt xoay lệch pha 1/4 bước tạo phản xạ toàn phần đa tầng dưới các vệt nắng chiều qua khung cửa chớp.',
    cutType: 'stardrop-49',
    optical: {
      ...DEFAULT_OPTICAL_CONFIG,
      ior: 1.84,
      spread: 0.098,
      gain: 3.1,
      glow: 1.1,
      wave: 0.032,
      chroma: 2.15,
    },
    wallLight: {
      ...DEFAULT_WALL_LIGHT_CONFIG,
      bands: [
        [-1.45, -0.75, 0.06, 1.0],
        [-0.45, 0.15, 0.06, 0.92],
        [0.42, 0.82, 0.08, 0.7],
      ],
      sunnyColor: [0.995, 0.935, 0.84],
      shadeColor: [0.78, 0.77, 0.76],
    },
    physics: { ...DEFAULT_PHYSICS_CONFIG },
  },
];
