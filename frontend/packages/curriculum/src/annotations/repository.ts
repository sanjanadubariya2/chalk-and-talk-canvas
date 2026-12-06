/**
 * Annotation persistence port.
 *
 * There is no approved server API for annotations yet (change request CR-002).
 * `InMemoryAnnotationRepository` is the only implementation. It keeps data for
 * the current session only, and its `durability` field says so, so the UI can
 * show an honest "Annotations are not saved yet" notice. Do not present it as
 * saved.
 */
import { annotationSchema, documentKey, type DocumentRef } from './model';
import { emptyAnnotationSet, type AnnotationSet } from './operations';

export interface AnnotationRepository {
  /** `session`: lost on reload. `server`: persisted per user. */
  readonly durability: 'session' | 'server';
  load(document: DocumentRef): Promise<AnnotationSet>;
  save(set: AnnotationSet): Promise<void>;
}

export class InMemoryAnnotationRepository implements AnnotationRepository {
  readonly durability = 'session' as const;
  private readonly store = new Map<string, AnnotationSet>();

  async load(document: DocumentRef): Promise<AnnotationSet> {
    return this.store.get(documentKey(document)) ?? emptyAnnotationSet(document);
  }

  async save(set: AnnotationSet): Promise<void> {
    const key = documentKey(set.document);
    for (const a of set.items) {
      annotationSchema.parse(a);
      if (documentKey(a.document) !== key)
        throw new Error(`annotation ${a.id} belongs to another document`);
    }
    this.store.set(key, { document: set.document, items: [...set.items] });
  }
}
