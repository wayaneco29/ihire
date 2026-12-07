import * as yup from "yup";
import {
  isFuturePhilippineDate,
  validIsoDate,
} from "@/utils/philippine-time";

export const jobEvaluationScheduleSchema = yup.object({
  scheduledAt: yup
    .string()
    .required("Choose an evaluation start date.")
    .test(
      "valid-date",
      "Choose a valid evaluation date.",
      (value) => value === undefined || validIsoDate(value),
    )
    .test(
      "future-philippine-date",
      "Choose a future evaluation date.",
      (value) =>
        value === undefined ||
        !validIsoDate(value) ||
        isFuturePhilippineDate(value),
    ),
});

export type JobEvaluationScheduleValues = yup.InferType<
  typeof jobEvaluationScheduleSchema
>;
