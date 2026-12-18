import type { PublicEnums } from "./database-enums";
import type { Json } from "./database-json";

export type PublicFunctions = {
    "set_division_assessment_lead": { Args: { p_job_id: string; p_lead_profile_id: string | null }; Returns: boolean };
    "get_division_assessment_lead": { Args: { p_job_id: string }; Returns: string | null };
    "save_division_criterion_score": { Args: { p_application_id: string; p_criterion_id: string; p_points: number; p_remarks: string }; Returns: boolean };
    "finalize_division_assessment": { Args: { p_application_id: string; p_result: string; p_remarks: string }; Returns: boolean };
    "save_division_application_administration": { Args: { p_application_id: string; p_background_investigation: string; p_appointment_notes: string; p_probation_notes: string; p_district: string }; Returns: boolean };
    "get_my_division_assessment_queue": { Args: Record<PropertyKey, never>; Returns: Array<{ application_id: string; job_id: string; job_title: string; position_id: string; position_title: string; applicant_number: string; application_status: string; assigned_assessor_id: string | null; is_lead: boolean; score_complete: boolean; total_points: number }> };
    "get_division_assessment_case": { Args: { p_application_id: string }; Returns: import("./database-json").Json };
    "get_division_car": { Args: { p_job_id: string; p_position_id: string }; Returns: import("./database-json").Json };
    save_non_teaching_criterion_guidance: { Args: { p_position_id: string; p_descriptions: Json }; Returns: boolean };
    get_division_assessor_roster: { Args: { p_job_id: string }; Returns: { application_id: string; applicant_number: string; position_title: string; assessor_profile_id: string | null; assessor_email: string | null }[] };
    get_available_division_assessors: { Args: Record<PropertyKey, never>; Returns: { profile_id: string; email: string; is_active: boolean }[] };
    clear_division_application_assessor: { Args: { p_application_id: string }; Returns: boolean };
    save_non_teaching_position_requirements: { Args: { p_position_id: string; p_qualification_notes: string; p_document_type_ids: string[] }; Returns: boolean };
    set_division_assessor_active: { Args: { p_profile_id: string; p_active: boolean }; Returns: boolean };
    apply_to_job_positions_for_division: { Args: { p_job_id: string; p_position_ids: string[] }; Returns: string[] };
    assign_division_application_assessor: { Args: { p_application_id: string; p_assessor_profile_id: string }; Returns: boolean };
    get_reviewer_resubmission_context: { Args: { p_document_ids: string[] }; Returns: { document_id: string; previous_version: number; previous_status: string | null; remarks: string | null; reviewed_at: string | null }[] };
    save_job_posting_draft: { Args: { p_job_id: string | null; p_data: Json }; Returns: string };
    get_my_school_workspace: { Args: Record<PropertyKey, never>; Returns: { school_id: string; school_name: string; is_head: boolean; school_roles: string[] }[] };
    assign_school_head: { Args: { p_school_id: string; p_head_profile_id: string | null }; Returns: boolean };
    set_school_role_member: { Args: { p_profile_id: string; p_school_role: string }; Returns: boolean };
    remove_school_role_member: { Args: { p_profile_id: string; p_school_role: string }; Returns: boolean };
    save_school_criterion_score: { Args: { p_application_id: string; p_criterion_id: string; p_points: number }; Returns: boolean };
    record_school_head_decision: { Args: { p_application_id: string; p_result: string; p_remarks?: string | null }; Returns: boolean };
    assign_school_evaluator: { Args: { p_school_id: string; p_evaluator_id: string | null }; Returns: boolean };
    set_job_evaluation_schedule: { Args: { p_job_id: string; p_scheduled_at: string | null }; Returns: boolean };
    grant_profile_role: { Args: { p_profile_id: string; p_role: PublicEnums["user_role"] }; Returns: boolean };
    revoke_profile_role: { Args: { p_profile_id: string; p_role: PublicEnums["user_role"] }; Returns: boolean };
    record_application_document_authenticity_finding: { Args: { p_application_id: string; p_document_id: string; p_finding: string; p_remarks?: string | null }; Returns: boolean };
    apply_to_job_positions_for_school: { Args: { p_job_id: string; p_school_id: string; p_position_ids: string[] }; Returns: string[] };
    save_position_scoring_profile: { Args: { p_position_id: string; p_rules: Json }; Returns: string };
    save_scored_posting: { Args: { p_job_id: string | null; p_title: string; p_description: string; p_requirements: string | null; p_slots: number; p_status: PublicEnums["job_status"]; p_deadline: string | null; p_position_ids: string[]; p_scoring: Json | null }; Returns: string };
    save_scored_posting_with_minimums: { Args: { p_job_id: string | null; p_title: string; p_description: string; p_requirements: string | null; p_slots: number; p_status: PublicEnums["job_status"]; p_deadline: string | null; p_position_ids: string[]; p_scoring: Json | null; p_minimum_scores: Json }; Returns: string };
    issue_applicant_otp_challenge: { Args: { p_id: string; p_purpose: string; p_user_id: string | null; p_email: string; p_phone_number: string; p_code_hash: string }; Returns: string };
    consume_applicant_otp_challenge: { Args: { p_id: string; p_code_hash: string }; Returns: { is_valid: boolean; purpose: string; user_id: string | null; email: string; phone_number: string }[] };
    authorize_applicant_session: { Args: { p_user_id: string; p_session_id: string }; Returns: undefined };
    is_applicant_session_verified: { Args: Record<PropertyKey, never>; Returns: boolean };
    application_scoring: { Args: { p_application_id: string }; Returns: { criterion_key: string; applicant_level: number | null; minimum_level: number | null; maximum_points: number; points: number | null; matched_threshold: number | null }[] };

    "education_points": {
        Args: {
            "p_applicant_level": number;
            "p_position_id": string;
        };
        Returns: number | null;
    };
    "education_equivalent_points": {
        Args: {
            "p_applicant_level": number;
            "p_maximum_points": number;
            "p_position_id": string;
        };
        Returns: number | null;
    };
    "training_equivalent_points": {
        Args: {
            "p_maximum_points": number;
            "p_position_id": string;
            "p_training_hours": number;
        };
        Returns: number | null;
    };
    "experience_equivalent_points": {
        Args: {
            "p_applicant_level": number;
            "p_maximum_points": number;
            "p_position_id": string;
        };
        Returns: number | null;
    };
    "apply_to_job_positions_with_review_status": {
        Args: {
            "p_job_id": string;
            "p_position_ids": string[];
        };
        Returns: string[];
    };
    "get_posting_hiring_readiness": {
        Args: {
            "p_job_id": string;
        };
        Returns: {
            "can_hire": boolean;
            "hired_count": number;
            "intake_closed": boolean;
            "pending_applications": number;
            "pending_document_corrections": number;
            "pending_required_documents": number;
            "slot_count": number;
        }[];
    };
    "close_job_posting_intake": {
        Args: {
            "p_job_id": string;
        };
        Returns: boolean;
    };
    "reassign_application_evaluator": {
        Args: {
            "p_application_id": string;
            "p_evaluator_id": string | null;
        };
        Returns: boolean;
    };
    "save_application_assessment_scores": {
        Args: {
            "p_application_id": string;
            "p_scores": Json;
        };
        Returns: undefined;
    };
    "clone_pds_version": {
        Args: Record<PropertyKey, never>;
        Returns: string;
    };
    "create_job_posting_with_positions": {
        Args: {
            "p_deadline": string | null;
            "p_description": string;
            "p_position_ids": string[];
            "p_requirements": string | null;
            "p_slots": number;
            "p_status": PublicEnums["job_status"];
            "p_title": string;
        };
        Returns: string;
    };
    "complete_pds_step": {
        Args: {
            "p_pds_version_id": string;
            "p_step_number": number;
        };
        Returns: number;
    };
    "create_initial_pds_draft": {
        Args: Record<PropertyKey, never>;
        Returns: string;
    };
    "set_pds_current_step": {
        Args: {
            "p_pds_version_id": string;
            "p_step_number": number;
        };
        Returns: number;
    };
    "set_pds_current_step_v2": {
        Args: {
            "p_pds_version_id": string;
            "p_step_number": number;
        };
        Returns: number;
    };
    "save_pds_step_draft": {
        Args: {
            "p_payload": import("./database-json").Json;
            "p_pds_version_id": string;
            "p_step_number": number;
        };
        Returns: string;
    };
    "save_pds_step_draft_v2": {
        Args: {
            "p_payload": import("./database-json").Json;
            "p_pds_version_id": string;
            "p_step_number": number;
        };
        Returns: string;
    };
    "record_hr_hiring_decision": {
        Args: {
            "target_application_id": string;
            "target_decision": string;
        };
        Returns: string;
    };
    "hire_qualified_applicant": {
        Args: {
            "p_application_id": string;
            "p_remarks": string;
        };
        Returns: string;
    };
    "save_position_weight_profile": {
        Args: {
            "p_position_id": string;
            "p_weights": import("./database-json").Json;
        };
        Returns: string;
    };
    "set_job_posting_positions": {
        Args: {
            "p_job_id": string;
            "p_position_ids": string[];
        };
        Returns: undefined;
    };
    "submit_pds_version": {
        Args: {
            "p_pds_version_id": string;
        };
        Returns: string;
    };
    "submit_applicant_documents_for_review": {
        Args: Record<PropertyKey, never>;
        Returns: number;
    };
    "update_job_posting_with_positions": {
        Args: {
            "p_deadline": string | null;
            "p_description": string;
            "p_job_id": string;
            "p_position_ids": string[];
            "p_requirements": string | null;
            "p_slots": number;
            "p_status": PublicEnums["job_status"];
            "p_title": string;
        };
        Returns: string;
    };
    "update_hr_position": {
      Args: {
        "p_is_active": boolean | null;
        "p_position_id": string;
        "p_title": string | null;
      };
      Returns: undefined;
    };
};
