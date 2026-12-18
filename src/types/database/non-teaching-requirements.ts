export type NonTeachingRequirementsTables = {
  division_criterion_scores: {
    Row: { application_id: string; criterion_id: string; points: number; remarks: string; scored_by: string; scored_at: string };
    Insert: { application_id: string; criterion_id: string; points: number; remarks?: string; scored_by: string; scored_at?: string };
    Update: { application_id?: string; criterion_id?: string; points?: number; remarks?: string; scored_by?: string; scored_at?: string };
    Relationships: [];
  };
  division_score_changes: {
    Row: { id: string; application_id: string; criterion_id: string; old_points: number | null; new_points: number; old_remarks: string | null; new_remarks: string; changed_by: string; changed_at: string };
    Insert: { id?: string; application_id: string; criterion_id: string; old_points?: number | null; new_points: number; old_remarks?: string | null; new_remarks: string; changed_by: string; changed_at?: string };
    Update: { id?: string; application_id?: string; criterion_id?: string; old_points?: number | null; new_points?: number; old_remarks?: string | null; new_remarks?: string; changed_by?: string; changed_at?: string };
    Relationships: [];
  };
  division_assessment_results: {
    Row: { application_id: string; result: string; remarks: string; finalized_by: string; finalized_at: string; total_points: number; weight_profile_id: string };
    Insert: { application_id: string; result: string; remarks?: string; finalized_by: string; finalized_at?: string; total_points: number; weight_profile_id: string };
    Update: { application_id?: string; result?: string; remarks?: string; finalized_by?: string; finalized_at?: string; total_points?: number; weight_profile_id?: string };
    Relationships: [];
  };
  non_teaching_posting_requirements: {
    Row: { job_id: string; position_id: string; qualification_notes: string; required_document_type_ids: string[]; captured_at: string };
    Insert: { job_id: string; position_id: string; qualification_notes: string; required_document_type_ids: string[]; captured_at?: string };
    Update: { job_id?: string; position_id?: string; qualification_notes?: string; required_document_type_ids?: string[]; captured_at?: string };
    Relationships: [];
  };
  application_document_evidence: {
    Row: { application_id: string; document_type_id: string; document_id: string; captured_at: string };
    Insert: { application_id: string; document_type_id: string; document_id: string; captured_at?: string };
    Update: { application_id?: string; document_type_id?: string; document_id?: string; captured_at?: string };
    Relationships: [];
  };
  non_teaching_position_requirements: {
    Row: {
      position_id: string;
      qualification_notes: string;
      required_document_type_ids: string[];
      updated_at: string;
      updated_by: string | null;
    };
    Insert: {
      position_id: string;
      qualification_notes: string;
      required_document_type_ids?: string[];
      updated_at?: string;
      updated_by?: string | null;
    };
    Update: {
      position_id?: string;
      qualification_notes?: string;
      required_document_type_ids?: string[];
      updated_at?: string;
      updated_by?: string | null;
    };
    Relationships: [];
  };
};
