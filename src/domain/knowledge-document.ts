export type KnowledgeDocumentType =
    | 'table'
    | 'view'
    | 'function'
    | 'enum'
    | 'trigger'
    | 'sequence'
    | 'rls'
    | 'extension';

export interface KnowledgeDocument {
  id: string;
  type: KnowledgeDocumentType;
  schema: string;
  name: string;
  content: string;
  metadata: Record<string, any>;
}