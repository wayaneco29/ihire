select
  pg_get_function_result(
    'private.application_scoring(uuid)'::regprocedure
  ) as existing_return_type,
  pg_get_functiondef(
    'private.application_scoring(uuid)'::regprocedure
  ) as existing_definition;