import * as yup from "yup";

export const applicationSchema = yup.object({
  schoolId: yup.string().uuid("Choose a school.").required("Choose a school."),
  positionIds: yup
    .array()
    .of(yup.string().uuid("Choose a valid position.").required())
    .min(1, "Choose at least one position.")
    .required("Choose at least one position.")
    .test(
      "unique-position-ids",
      "Choose each position only once.",
      (positionIds) =>
        !positionIds || new Set(positionIds).size === positionIds.length,
    ),
});

export type ApplicationValues = yup.InferType<typeof applicationSchema>;
