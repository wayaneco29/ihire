import type { PublicEnums } from './database-enums';
import type { Json } from './database-json';

export type PublicViews = {
    "v_hr_school_directory": {
        Row: {
            school_id: string;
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
            school_head_id: string | null;
            school_head_name: string | null;
            school_head_email: string | null;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_hr_school_evaluator_accounts": {
        Row: { evaluator_id: string; email: string; work_school_id: string | null };
        ComputedFields: never;
        Relationships: [];
    };
    "v_super_admin_evaluator_accounts": {
        Row: { id: string; email: string };
        ComputedFields: never;
        Relationships: [];
    };
    "v_super_admin_role_accounts": {
        Row: {
            profile_id: string;
            email: string;
            default_role: PublicEnums["user_role"];
            roles: string[];
            is_active: boolean;
        };
        ComputedFields: never;
        Relationships: [];
    };
    v_application_scoring: { Row: { application_id: string; criterion_key: string; applicant_level: number | null; minimum_level: number | null; maximum_points: number; points: number | null; matched_threshold: number | null }; Relationships: [] };

    "v_admin_application_assignment_history": {
        Row: {
            "application_id": string;
            "assigned_at": string;
            "assigned_by_email": string | null;
            "assignment_source": string;
            "evaluator_email": string | null;
            "id": string;
            "previous_evaluator_email": string | null;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_admin_application_assignments": {
        Row: {
            "applicant_number": string;
            "application_id": string;
            "application_status": PublicEnums["application_status"];
            "applied_at": string;
            "assigned_evaluator_email": string | null;
            "assigned_evaluator_id": string | null;
            "job_id": string;
            "job_title": string;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_admin_evaluator_assignment_counts": {
        Row: {
            "assigned_count": number;
            "evaluator_email": string;
            "evaluator_id": string;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_anonymized_applicants": {
        Row: {
            "applicant_number": string;
            "application_id": string;
            "application_status": PublicEnums["application_status"];
            "applied_at": string;
            "education_levels": (string)[] | null;
            "experience_years": number | null;
            "job_id": string;
            "position_title": string | null;
            "position_track": string | null;
            "skills": (string)[] | null;
            "training_hours": number | null;
        };
        ComputedFields: never;
        Relationships: [
        ];
    };
    "v_staff_application_reviews": {
        Row: {
            "application_id": string;
            "applicant_id": string;
            "applicant_name": string;
            "applicant_number": string;
            "application_status": PublicEnums["application_status"];
            "applied_at": string;
            "current_position_title": string | null;
            "job_id": string;
            "job_title": string;
            "pds_version_id": string;
            "position_title": string | null;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_staff_application_scores": {
        Row: {
            "application_id": string;
            "criterion_key": string;
            "criterion_title": string;
            "is_complete": boolean;
            "maximum_points": number;
            "minimum_total_points": number | null;
            "points": number | null;
            "total_points": number;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_hr_school_head_accounts": {
        Row: { head_id: string; email: string; staff_display_name: string | null; work_school_id: string | null };
        ComputedFields: never;
        Relationships: [];
    };
    "v_hr_school_staff_directory": {
        Row: {
            staff_id: string;
            email: string;
            staff_display_name: string | null;
            work_school_id: string | null;
            current_position_title: string | null;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_school_head_staff_accounts": {
        Row: { profile_id: string; email: string; staff_display_name: string | null; school_roles: string[] };
        ComputedFields: never;
        Relationships: [];
    };
    "v_school_application_queue": {
        Row: {
            application_id: string;
            applicant_number: string;
            job_id: string;
            job_title: string;
            position_title: string | null;
            application_status: PublicEnums["application_status"];
            applied_at: string;
            school_role: string;
            is_head_review: boolean;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_school_application_role_assignments": {
        Row: {
            application_id: string;
            school_role: string;
            assignee_profile_id: string;
            display_name_snapshot: string;
            assigned_at: string;
            submitted_at: string | null;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_school_application_document_findings": {
        Row: {
            application_id: string;
            document_id: string;
            finding: string;
            remarks: string | null;
            reviewed_at: string;
            reviewer_name: string;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_application_criterion_raters": {
        Row: {
            application_id: string;
            criterion_id: string;
            criterion_key: string;
            school_role: string;
            scorer_name: string;
            points: number | null;
            submitted_at: string | null;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_school_application_score_summary": {
        Row: {
            application_id: string;
            criterion_id: string;
            criterion_key: string;
            criterion_title: string;
            maximum_points: number;
            points: number | null;
            is_complete: boolean;
            total_points: number | null;
            minimum_total_points: number | null;
            meets_minimum_score: boolean | null;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_staff_sds_decision_history": {
        Row: {
            "applicant_name": string;
            "applicant_number": string;
            "application_id": string;
            "decision": string;
            "decision_id": string;
            "decision_remarks": string;
            "decided_at": string;
            "decided_by_email": string;
            "job_id": string;
            "job_title": string;
            "position_title": string | null;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_anonymized_credibility": {
        Row: {
            "applicant_number": string;
            "application_id": string;
            "education_levels": (string)[] | null;
            "experience_years": number | null;
            "job_id": string;
            "skills": (string)[] | null;
            "training_hours": number | null;
        };
        ComputedFields: never;
        Relationships: [
        ];
    };
    "v_anonymized_documents": {
        Row: {
            "applicant_number": string;
            "application_id": string;
            "document_id": string;
            "document_status": PublicEnums["document_status"];
            "document_type": string;
            "job_id": string;
            "storage_key": string;
            "total_units": number | null;
            "training_hours": number | null;
            "uploaded_at": string;
        };
        ComputedFields: never;
        Relationships: [
        ];
    };
    "v_anonymized_document_metrics": {
        Row: {
            "document_id": string;
            "current_highest_education_level": PublicEnums["education_level"] | null;
            "education_details": Json | null;
            "is_graduated": boolean | null;
            "ocr_confidence": number | null;
            "ocr_processed_at": string | null;
            "ocr_total_units": number | null;
            "ocr_training_hours": number | null;
            "total_units": number | null;
            "training_hours": number | null;
        };
        ComputedFields: never;
        Relationships: [
        ];
    };
    "v_document_review_queue": {
        Row: {
            "applicant_number": string;
            "document_id": string;
            "document_status": PublicEnums["document_status"];
            "document_type": string;
            "storage_key": string;
            "uploaded_at": string;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_applicant_document_status": {
        Row: {
            "applicant_id": string;
            "required_document_count": number;
            "status": PublicEnums["document_package_status"];
            "verified_required_count": number;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_applicant_document_resubmissions": {
        Row: {
            "applicant_id": string;
            "document_id": string;
            "document_type_id": string;
            "document_type_name": string;
            "due_at": string | null;
            "request_id": string;
            "requested_at": string;
            "resubmission_submitted_at": string | null;
            "resubmission_submitted_document_id": string | null;
        };
        ComputedFields: never;
        Relationships: [];
    };
    "v_anonymized_education": {
        Row: {
            "application_id": string;
            "college_degree_completed": boolean | null;
            "degree_course": string | null;
            "education_id": string;
            "graduate_degree_completed": boolean | null;
            "graduate_degree_type": string | null;
            "graduate_units_earned": number | null;
            "highest_level_units_earned": string | null;
            "honors_received": string | null;
            "level": string;
            "period_from": number | null;
            "period_to": number | null;
            "qualification_description": string | null;
            "qualification_level": number | null;
            "school_name": string | null;
            "sort_order": number;
            "year_graduated": number | null;
        };
        ComputedFields: never;
        Relationships: [
        ];
    };
    "v_anonymized_application_education_points": {
        Row: {
            "applicant_qualification_level": number | null;
            "application_id": string;
            "base_qualification_level": number | null;
            "education_points": number | null;
        };
        ComputedFields: never;
        Relationships: [
        ];
    };
    "v_anonymized_application_training_points": {
        Row: {
            "applicant_training_increment_level": number | null;
            "application_id": string;
            "maximum_training_points": number | null;
            "minimum_training_increment_level": number | null;
            "training_hours": number | null;
            "training_points": number | null;
        };
        Relationships: [];
    };
    "v_anonymized_application_experience_standards": {
        Row: {
            "application_id": string;
            "maximum_experience_points": number | null;
            "minimum_experience_increment_level": number | null;
            "position_id": string | null;
        };
        Relationships: [];
    };
    "v_anonymized_questionnaire": {
        Row: {
            "answer": boolean;
            "applicant_number": string;
            "application_id": string;
            "job_id": string;
            "question_code": PublicEnums["question_code"];
        };
        ComputedFields: never;
        Relationships: [
        ];
    };
    "v_anonymized_work_experience": {
        Row: {
            "agency_company": string;
            "application_id": string;
            "appointment_status": string | null;
            "date_from": string;
            "date_to": string | null;
            "duties_description": string | null;
            "experience_id": string;
            "is_gov_service": boolean;
            "position_title": string;
            "sort_order": number;
        };
        ComputedFields: never;
        Relationships: [
        ];
    };
};
