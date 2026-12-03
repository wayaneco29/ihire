import type { PublicEnums } from "../database-enums";

export type ProfileRolesTable = {
  Row: {
    profile_id: string;
    role: PublicEnums["user_role"];
    granted_at: string;
    granted_by: string | null;
  };
  Insert: {
    profile_id: string;
    role: PublicEnums["user_role"];
    granted_at?: string;
    granted_by?: string | null;
  };
  Update: {
    profile_id?: string;
    role?: PublicEnums["user_role"];
    granted_at?: string;
    granted_by?: string | null;
  };
  Relationships: [
    {
      foreignKeyName: "profile_roles_profile_id_fkey";
      columns: ["profile_id"];
      isOneToOne: false;
      referencedRelation: "profiles";
      referencedColumns: ["id"];
    },
    {
      foreignKeyName: "profile_roles_granted_by_fkey";
      columns: ["granted_by"];
      isOneToOne: false;
      referencedRelation: "profiles";
      referencedColumns: ["id"];
    },
  ];
};

export type SchoolsTable = {
  Row: {
    id: string;
    iad: number;
    district: string;
    school_code: string | null;
    name: string;
    level: string;
    sector: string;
    latitude: number | null;
    longitude: number | null;
    coordinate_precision: string | null;
    is_active: boolean;
    created_at: string;
  };
  Insert: {
    id?: string;
    iad: number;
    district: string;
    school_code?: string | null;
    name: string;
    level: string;
    sector: string;
    latitude?: number | null;
    longitude?: number | null;
    coordinate_precision?: string | null;
    is_active?: boolean;
    created_at?: string;
  };
  Update: {
    id?: string;
    iad?: number;
    district?: string;
    school_code?: string | null;
    name?: string;
    level?: string;
    sector?: string;
    latitude?: number | null;
    longitude?: number | null;
    coordinate_precision?: string | null;
    is_active?: boolean;
    created_at?: string;
  };
  Relationships: [];
};

export type SchoolEvaluatorAssignmentsTable = {
  Row: {
    school_id: string;
    evaluator_id: string;
    assigned_at: string;
    assigned_by: string | null;
  };
  Insert: {
    school_id: string;
    evaluator_id: string;
    assigned_at?: string;
    assigned_by?: string | null;
  };
  Update: {
    school_id?: string;
    evaluator_id?: string;
    assigned_at?: string;
    assigned_by?: string | null;
  };
  Relationships: [
    {
      foreignKeyName: "school_evaluator_assignments_school_id_fkey";
      columns: ["school_id"];
      isOneToOne: true;
      referencedRelation: "schools";
      referencedColumns: ["id"];
    },
    {
      foreignKeyName: "school_evaluator_assignments_evaluator_id_fkey";
      columns: ["evaluator_id"];
      isOneToOne: false;
      referencedRelation: "profiles";
      referencedColumns: ["id"];
    },
    {
      foreignKeyName: "school_evaluator_assignments_assigned_by_fkey";
      columns: ["assigned_by"];
      isOneToOne: false;
      referencedRelation: "profiles";
      referencedColumns: ["id"];
    },
  ];
};

export type ApplicationDocumentAuthenticityReviewsTable = {
  Row: {
    id: string;
    application_id: string;
    document_id: string;
    evaluator_id: string;
    finding: string;
    remarks: string | null;
    reviewed_at: string;
  };
  Insert: {
    id?: string;
    application_id: string;
    document_id: string;
    evaluator_id: string;
    finding: string;
    remarks?: string | null;
    reviewed_at?: string;
  };
  Update: {
    id?: string;
    application_id?: string;
    document_id?: string;
    evaluator_id?: string;
    finding?: string;
    remarks?: string | null;
    reviewed_at?: string;
  };
  Relationships: [
    {
      foreignKeyName: "application_document_authenticity_reviews_application_id_fkey";
      columns: ["application_id"];
      isOneToOne: false;
      referencedRelation: "applications";
      referencedColumns: ["id"];
    },
    {
      foreignKeyName: "application_document_authenticity_reviews_document_id_fkey";
      columns: ["document_id"];
      isOneToOne: false;
      referencedRelation: "documents";
      referencedColumns: ["id"];
    },
    {
      foreignKeyName: "application_document_authenticity_reviews_evaluator_id_fkey";
      columns: ["evaluator_id"];
      isOneToOne: false;
      referencedRelation: "profiles";
      referencedColumns: ["id"];
    },
  ];
};

export type DatabaseTables07 = {
  profile_roles: ProfileRolesTable;
  schools: SchoolsTable;
  school_evaluator_assignments: SchoolEvaluatorAssignmentsTable;
  application_document_authenticity_reviews: ApplicationDocumentAuthenticityReviewsTable;
};
