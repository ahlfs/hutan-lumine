export type EntityType =
  | 'player_start'
  | 'spore'
  | 'spore_hidden'
  | 'enemy_slime'
  | 'enemy_moth'
  | 'enemy_plant'
  | 'lucky_box'
  | 'boss'
  | 'checkpoint'
  | 'goal_portal'
  | 'platform_move'
  | 'hazard_thorn'
  | 'sign';

export interface EntityDef {
  type: EntityType;
  x: number;
  y: number;
  dx?: number;
  dy?: number;
  text?: string;
}

export interface DarkZone {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LevelData {
  name: string;
  width: number;
  height: number;
  tile: number;
  rows: string[];
  entities: EntityDef[];
  darkZones: DarkZone[];
  music: string;
}

export type TileKind = 'empty' | 'solid' | 'oneway' | 'reveal' | 'thorn';

export interface ParsedLevel {
  data: LevelData;
  tiles: TileKind[][];
  spawn: { x: number; y: number };
}

const CHAR: Record<string, TileKind> = {
  '.': 'empty',
  '#': 'solid',
  '=': 'oneway',
  'R': 'reveal',
  '^': 'thorn',
};

export function parseLevel(data: LevelData): ParsedLevel {
  if (data.rows.length !== data.height) {
    throw new Error(`height mismatch: ${data.rows.length} != ${data.height}`);
  }
  const tiles: TileKind[][] = data.rows.map((row, y) => {
    if (row.length !== data.width) {
      throw new Error(`row ${y} width ${row.length} != ${data.width}`);
    }
    return [...row].map((ch, x) => {
      const k = CHAR[ch];
      if (!k) throw new Error(`unknown tile char '${ch}' at ${x},${y}`);
      return k;
    });
  });
  for (const e of data.entities) {
    if (e.x < 0 || e.y < 0 || e.x >= data.width || e.y >= data.height) {
      throw new Error(`entity ${e.type} out of bounds at ${e.x},${e.y}`);
    }
  }
  const start = data.entities.find((e) => e.type === 'player_start');
  if (!start) throw new Error('level needs player_start');
  return { data, tiles, spawn: { x: start.x, y: start.y } };
}
