import type { GameStory } from './story';
import { L } from './lines';

/**
 * The story's items and hotspots as data (story/items.json, copied to /story/ by
 * scripts/build_story.mjs; checked by scripts/story_lint.mjs) and the satchel's view of them.
 * Every name and description is a line id (story/lines.en.json, through L): an item may name
 * other lines while a story flag is set (`variants`: the wet note once dried). What the items
 * do is in Ink (story/items.ink); the satchel's contents are GameStory.items.
 */
export interface ItemVariant { flag: string; name?: string; desc?: string; inline?: string }
export interface ItemDef {
  id: string;
  name: string;
  desc: string;
  /** Using it on a person: shown or given (the hover label; Ink decides what happens). */
  verb: 'show' | 'give';
  /** Line id of its name inside a sentence, with its article ("Give a few groschen to ..."). */
  inline?: string;
  /** Taking it up jingles (metal) or rustles (default). */
  sound?: 'metal';
  /** In the satchel when the game starts. */
  start?: boolean;
  variants?: ItemVariant[];
}
export interface HotspotModel { model: string; if?: string; unless?: string }
export interface HotspotDef {
  id: string;
  /** item: an item lying there (picked up); fixed: an object to look at and use things on. */
  kind: 'item' | 'fixed';
  item?: string;
  /** Line id of its name (items: the item's), and of its name inside a sentence. */
  name?: string;
  inline?: string;
  model?: string;
  models?: HotspotModel[];
  at: [number, number, number];
  yaw?: number;
  scale?: number;
  /** The pick-up (or use) animation: bending to the ground or reaching to a table. */
  reach?: 'ground' | 'table';
  stand?: [number, number];
  if?: string;
  unless?: string;
  withdraw?: number;
  /** A fixed hotspot with no model of its own (M6): a place on something the town already
   *  draws (a mill wheel's grate, a mark carved over a door, a stall's bales), `radius` m round
   *  `at` for picking; never outlined. */
  marker?: boolean;
  radius?: number;
}
export interface ItemsData { items: ItemDef[]; hotspots: HotspotDef[] }

/** Default world scale of an item lying in the town (seen from the camera's distance). */
export const ITEM_SCALE = 1.6;

export async function loadItems(base = '/story/'): Promise<ItemsData> {
  return fetch(`${base}items.json`).then((r) => r.json() as Promise<ItemsData>);
}

/** The items.glb nodes a hotspot draws, each with the flag it needs or must not have. */
export function hotspotModels(h: HotspotDef): HotspotModel[] {
  if (h.marker) return [];
  if (h.models?.length) return h.models;
  return [{ model: h.model ?? `item_${h.item}` }];
}

export class Inventory {
  readonly data: ItemsData;
  private defs = new Map<string, ItemDef>();
  private story: GameStory;

  constructor(data: ItemsData, story: GameStory) {
    this.data = data;
    this.story = story;
    for (const d of data.items) this.defs.set(d.id, d);
    for (const d of data.items) if (d.start) story.give(d.id);
  }

  def(id: string): ItemDef | null { return this.defs.get(id) ?? null; }

  /** The satchel's contents, in the order they went in. */
  get list(): string[] { return [...this.story.items]; }

  has(id: string): boolean { return this.story.items.has(id); }

  private variant(id: string): ItemVariant | null {
    const d = this.defs.get(id);
    return d?.variants?.find((v) => this.story.flags.has(v.flag)) ?? null;
  }

  /** Line id of its name / description now (a variant's while its flag is set). */
  nameId(id: string): string { return this.variant(id)?.name ?? this.defs.get(id)?.name ?? id; }
  descId(id: string): string { return this.variant(id)?.desc ?? this.defs.get(id)?.desc ?? id; }

  name(id: string): string { return L(this.nameId(id)); }
  desc(id: string): string { return L(this.descId(id)); }
  /** Its name inside a sentence ("the register keys"; its name if it has none). */
  inline(id: string): string { return L(this.variant(id)?.inline ?? this.defs.get(id)?.inline ?? this.nameId(id)); }

  verb(id: string): 'show' | 'give' { return this.defs.get(id)?.verb ?? 'show'; }
  /** The sound of taking it up. */
  sound(id: string): 'take' | 'take_metal' { return this.defs.get(id)?.sound === 'metal' ? 'take_metal' : 'take'; }
}

/** A label from a template line ("Show {item} to {who}"). */
export function fill(id: string, vars: Record<string, string>): string {
  return L(id).replace(/\{(\w+)\}/g, (_m, k: string) => vars[k] ?? '');
}
