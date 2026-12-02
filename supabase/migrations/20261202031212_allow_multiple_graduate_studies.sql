alter table public.pds_education
  drop constraint pds_education_pds_version_id_level_key;

create unique index pds_education_one_non_graduate_level_per_version_idx
  on public.pds_education (pds_version_id, level)
  where level <> 'GRADUATE_STUDIES'::public.education_level;
