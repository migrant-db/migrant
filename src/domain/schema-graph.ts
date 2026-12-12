// ==============================
// Columns & Constraints
// ==============================

  export interface Column {
    name: string;
    type: string;
    nullable: boolean;
    default: string | null;
    position: number;
  }
  
  export interface PrimaryKey {
    name: string;
    columns: string[];
  }
  
  export interface ForeignKey {
    name: string;
    columns: string[];
    referencesTable: string;
    referencesColumns: string[];
    onDelete: string;
    onUpdate: string;
  }
  
  export interface UniqueConstraint {
    name: string;
    columns: string[];
  }
  
  export interface CheckConstraint {
    name: string;
    expression: string;
  }
  
  
  // ==============================
  // Indexes
  // ==============================
  
  export interface Index {
    name: string;
    columns: string[];
    unique: boolean;
    method: string;
    definition: string;
  }
  
  
  // ==============================
  // Tables
  // ==============================
  
  export interface Table {
    schemaName: string;
    name: string;
    columns: Column[];
    primaryKey: PrimaryKey | null;
    foreignKeys: ForeignKey[];
    uniqueConstraints: UniqueConstraint[];
    checkConstraints: CheckConstraint[];
    indexes: Index[];
    rowSecurity: { enabled: boolean; forced: boolean };
  }
  
  // ==============================
  // Views
  // ==============================
  
  export interface View {
    schemaName: string;
    name: string;
    definition: string;
    referencedTables: string[];
  }
  
  
  // ==============================
  // Functions & Triggers
  // ==============================
  
  export interface DatabaseFunction {
    schemaName: string;
    name: string;
    arguments: string[];
    returnType: string;
    language: string;
    body: string;
  }
  
  export interface Trigger {
    schemaName: string;
    name: string;
    table: string;
    events: string[];
    timing: string;
    functionName: string;
    enabled: boolean;
    definition: string;
  }
  
  export interface Rls {
    schemaname: string;
    tablename: string;
    policyname: string;
    roles: string[];
    cmd: string;
    qual: string | null;
    with_check: string | null;
    permissive: "PERMISSIVE" | "RESTRICTIVE";
  }
  
  // ==============================
  // Types & Objects
  // ==============================
  
  export interface EnumType {
    schemaName: string;
    name: string;
    values: string[];
  }
  
  export interface Sequence {
    schemaName: string;
    name: string;
    dataType: string;
    startValue: number;
    increment: number;
    minValue: number;
    maxValue: number;
    cycle: boolean;
  }
  
  export interface Extension {
    name: string;
    version: string;
  }
  // ==============================
  // Schema
  // ==============================
  
export interface SchemaGraph {
    schema: string;
    tables: Record<string, Table>;
    views: Record<string, View>;
    triggers: Trigger[];
    functions: DatabaseFunction[];
    enums: EnumType[];
    sequences: Sequence[];
    rls: Rls[];
    generatedAt: string;
}

export interface DatabaseGraph {
  schemas: SchemaGraph[];
  extensions: Extension[];
  generatedAt: string;
}