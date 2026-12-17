import { Cid } from "@atproto/lex";
import { AtUri, normalizeDatetimeAlways } from "@atproto/syntax";
import * as so from "../../../lex/so.ts";
import { BackgroundQueue } from "../../background.ts";
import { Database } from "../../db/index.ts";
import { AudioDocument } from "../../db/models.ts";
import { RecordProcessor } from "../processor.ts";

const schema = so.sprk.sound.audio.main;
type AudioRecord = so.sprk.sound.audio.Main;
type IndexedAudio = AudioDocument;

const insertFn = async (
  db: Database,
  uri: AtUri,
  cid: Cid,
  obj: AudioRecord,
  timestamp: string,
): Promise<IndexedAudio | null> => {
  const audio: Record<string, unknown> = {
    uri: uri.toString(),
    cid: cid.toString(),
    authorDid: uri.host,
    sound: obj.sound || null,
    origin: obj.origin ? { uri: obj.origin.uri, cid: obj.origin.cid } : null,
    title: obj.title,
    labels: obj.labels || null,
    details: obj.details || null,
    createdAt: normalizeDatetimeAlways(obj.createdAt),
    indexedAt: timestamp,
  };

  // Use findOneAndUpdate with upsert to handle potential duplicate key errors
  const insertedAudio = await db.models.Audio.findOneAndUpdate(
    { uri: uri.toString() },
    { $set: audio, $setOnInsert: { useCount: 0 } },
    { upsert: true, returnDocument: "after", includeResultMetadata: false },
  );
  return insertedAudio;
};

const findDuplicate = (): AtUri | null => {
  return null;
};

const notifsForInsert = () => {
  return [];
};

const deleteFn = async (
  db: Database,
  uri: AtUri,
): Promise<IndexedAudio | null> => {
  const deleted = await db.models.Audio.findOneAndDelete({
    uri: uri.toString(),
  });
  return deleted;
};

const notifsForDelete = () => {
  return { notifs: [], toDelete: [] };
};

export type PluginType = RecordProcessor<typeof schema, IndexedAudio>;

export const makePlugin = (
  db: Database,
  background: BackgroundQueue,
): PluginType => {
  return new RecordProcessor(db, background, {
    schema,
    insertFn,
    findDuplicate,
    deleteFn,
    notifsForInsert,
    notifsForDelete,
  });
};

export default makePlugin;
